"""What the catalog takes and gives over HTTP, in primitives only.

No domain object reaches a field: the `from_*` classmethods do the converting, as
identity's do. Attribute values are the one thing with two shapes on purpose — a request
carries whatever the owner typed, a response carries the stored value, its engineering
notation and its unit (design §6, requirements 3.9 and 3.10).
"""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field

from wiredex.catalog.application.attributes import CategorySchema
from wiredex.catalog.application.categories import CategoryNode, CategoryView
from wiredex.catalog.application.parts import PartView
from wiredex.catalog.application.reorder import ReorderView
from wiredex.catalog.application.search import (
    BoolCounts,
    Facets,
    NumberRange,
)
from wiredex.catalog.domain.category import Category
from wiredex.catalog.domain.errors import InvalidPinoutError, PartInUseError, PinField
from wiredex.catalog.domain.notation import format_si
from wiredex.catalog.domain.part import PartDefinition
from wiredex.catalog.domain.pinout import Pin, Pinout, PinType, VoltageLevel
from wiredex.catalog.domain.reorder import ReorderLine, StockBasis
from wiredex.catalog.domain.schema import (
    AttributeDefinition,
    AttributeProblem,
    AttributeSchema,
    AttributeValues,
)
from wiredex.catalog.domain.usage import PartUse
from wiredex.catalog.domain.values import (
    MAX_MINIMUM_STOCK,
    AttributeKey,
    AttributeKind,
    SiValue,
    Unit,
)
from wiredex.shared_kernel.api.paging import PagedResponse
from wiredex.shared_kernel.domain.paging import DEFAULT_PAGE_SIZE, MAX_PAGE, MAX_PAGE_SIZE, Page

# The kinds and problem names spelled out for the wire, so the generated client gets a
# union it can switch on. A test keeps each list in step with the enum it mirrors.
type AttributeKindName = Literal["number", "enum", "text", "bool"]
type AttributeProblemName = Literal[
    "missing_required", "wrong_kind", "not_in_options", "unknown_key"
]
# The same, for pins: the eight types a stored pin comes back as, and the five cells a
# refused table can point at.
type PinTypeName = Literal["power", "ground", "io", "input", "output", "analog", "nc", "other"]
type PinFieldName = Literal["number", "label", "type", "functions", "voltage"]

# What a request may carry for one attribute, before the schema says what it means. A
# string is the usual one ("4k7"), a bool is a switch, and null is nothing sent.
type RawAttributeValue = str | bool | int | float | None


class CreateCategoryRequest(BaseModel):
    name: str
    # No parent makes it a root category (requirements 1.1, 1.2).
    parent_id: UUID | None = None


class UpdateCategoryRequest(BaseModel):
    """A rename, a move, a flag change, or a mix. What the body left out is left alone.

    `parent_id: null` is a move to the root, which is a different thing from not sending
    it, so the handler asks `moves()` rather than reading the value. `tracked_individually`,
    `not_stocked` and `mechanical` are tri-state the same way: `null` clears the flag back to
    inheriting, `true`/`false` overrides, and leaving it out changes nothing — so the handler
    asks `sets_tracking()`, `sets_stocking()` and `sets_kind()`.
    """

    name: str | None = None
    parent_id: UUID | None = None
    tracked_individually: bool | None = None
    not_stocked: bool | None = None
    mechanical: bool | None = None
    # The default minimum stock of its parts: null inherits the parent's, 0 says its parts
    # aren't watched, and leaving it out changes nothing (24-minimum-stock).
    minimum_stock: int | None = Field(default=None, ge=0, le=MAX_MINIMUM_STOCK)
    # Whether the web shows it in the main navigation. Nothing to inherit, so null is the
    # same as leaving it out.
    shown_as_tab: bool | None = None

    def moves(self) -> bool:
        return "parent_id" in self.model_fields_set

    def sets_tracking(self) -> bool:
        return "tracked_individually" in self.model_fields_set

    def sets_stocking(self) -> bool:
        return "not_stocked" in self.model_fields_set

    def sets_kind(self) -> bool:
        return "mechanical" in self.model_fields_set

    def sets_minimum(self) -> bool:
        return "minimum_stock" in self.model_fields_set


class DefineAttributeRequest(BaseModel):
    key: str
    label: str
    kind: AttributeKindName
    # The SI symbol the numbers are stored in. It labels values; it never converts them.
    unit: str | None = None
    required: bool = False
    options: list[str] = Field(default_factory=list)
    position: int = 0


class UpdateAttributeRequest(BaseModel):
    """Label, required, options and position. `key` and `kind` are refused (requirement 2.9)."""

    label: str | None = None
    required: bool | None = None
    options: list[str] | None = None
    position: int | None = None
    key: str | None = None
    kind: AttributeKindName | None = None


class DefinePartRequest(BaseModel):
    category_id: UUID
    name: str
    # Keyed by attribute key, holding what was typed: "4k7" stays "4k7" until the
    # category's schema reads it.
    attributes: dict[str, RawAttributeValue] = Field(default_factory=dict)
    manufacturer: str | None = None
    mpn: str | None = None
    package: str | None = None
    # The least to keep on hand: null takes the category's default, 0 watches nothing.
    minimum_stock: int | None = Field(default=None, ge=0, le=MAX_MINIMUM_STOCK)


class UpdatePartRequest(BaseModel):
    """Replaces the details and the whole attribute map (requirement 4.8).

    `category_id` left out keeps the part where it is; sent, it moves the part and the
    values are validated against the new category's schema (requirement 4.10).
    """

    name: str
    attributes: dict[str, RawAttributeValue] = Field(default_factory=dict)
    manufacturer: str | None = None
    mpn: str | None = None
    package: str | None = None
    category_id: UUID | None = None
    # Replaced with the rest: null takes the category's default, 0 watches nothing.
    minimum_stock: int | None = Field(default=None, ge=0, le=MAX_MINIMUM_STOCK)


class PinRequest(BaseModel):
    """One row of a pin table, every cell as the owner typed or pasted it.

    Nothing here is checked beyond being text, on purpose, `type` included: the domain is
    the one authority on what a pin number or a voltage is, and it is the only thing that
    can say which row and which cell a refusal is about (requirement 3.1). A `Literal` on
    `type` would answer a pasted `GPIO` with a validation error naming neither.
    """

    number: str
    label: str
    type: str
    functions: list[str] = Field(default_factory=list)
    # As printed: "3V3", "3.3", "500mV". Nothing typed is a pin with no level (2.11).
    voltage: str | None = None


class ReplacePinoutRequest(BaseModel):
    """The part's whole pinout, because a pinout is replaced and never patched (design §2).

    No pins at all is a table cleared, not a body left out, so the field has a default and
    `{"pins": []}` and `{}` mean the same thing (requirement 1.4).
    """

    pins: list[PinRequest] = Field(default_factory=list)


class CategoryResponse(BaseModel):
    """A category on the wire. `tracked_individually` and `not_stocked` are the flags the
    owner set on this category, `null` when it inherits; the `_resolved` pair are the answers
    along the chain the web shows and inventory reads (requirements 6.1, 6.2; 09's 1.4)."""

    id: UUID
    parent_id: UUID | None
    name: str
    created_at: datetime
    tracked_individually: bool | None
    tracked_individually_resolved: bool
    not_stocked: bool | None
    not_stocked_resolved: bool
    # The kind set here, null when it inherits, and the one it resolves to: false is
    # electronic (21-part-kinds, requirement 1.2).
    mechanical: bool | None
    mechanical_resolved: bool
    # The default minimum stock set here, null when it inherits, and the one its parts take:
    # null when nothing along the chain sets one (24-minimum-stock).
    minimum_stock: int | None
    minimum_stock_resolved: int | None
    # Whether the web gives it its own entry in the main navigation.
    shown_as_tab: bool

    @classmethod
    def from_view(cls, view: CategoryView) -> Self:
        category = view.category
        return cls(
            id=category.id,
            parent_id=category.parent_id,
            name=category.name.value,
            created_at=category.created_at,
            tracked_individually=category.tracked_individually,
            tracked_individually_resolved=view.flags.tracked_individually,
            not_stocked=category.not_stocked,
            not_stocked_resolved=view.flags.not_stocked,
            mechanical=category.mechanical,
            mechanical_resolved=view.flags.mechanical,
            minimum_stock=category.minimum_stock,
            shown_as_tab=category.shown_as_tab,
            minimum_stock_resolved=view.flags.minimum_stock,
        )


class CategoryNodeResponse(CategoryResponse):
    """A category as the tree shows it, with the counts requirement 1.11 asks for."""

    child_count: int
    part_count: int

    @classmethod
    def from_node(cls, node: CategoryNode) -> Self:
        view = CategoryView(node.category, node.flags)
        base = CategoryResponse.from_view(view)
        return cls(
            **base.model_dump(),
            child_count=node.child_count,
            part_count=node.part_count,
        )


class AttributeResponse(BaseModel):
    id: UUID
    category_id: UUID
    key: str
    label: str
    kind: AttributeKindName
    unit: str | None
    required: bool
    options: list[str]
    position: int

    @classmethod
    def from_definition(cls, definition: AttributeDefinition) -> Self:
        return cls(
            id=definition.id,
            category_id=definition.category_id,
            key=definition.key.value,
            label=definition.label.value,
            kind=_kind_name(definition),
            unit=_unit_text(definition.unit),
            required=definition.required,
            options=list(definition.options),
            position=definition.position,
        )


class SchemaAttributeResponse(AttributeResponse):
    """A field of a resolved schema, marked when it comes from a category above this one."""

    inherited: bool

    @classmethod
    def from_inherited(cls, definition: AttributeDefinition, category: Category) -> Self:
        field = AttributeResponse.from_definition(definition)
        return cls(**field.model_dump(), inherited=definition.category_id != category.id)


class ShadowedAttributeResponse(AttributeResponse):
    """One of the category's own fields that doesn't apply, because a category above it
    defines the same key: the field, and the category whose field hides it."""

    hidden_by: UUID


class CategorySchemaResponse(BaseModel):
    """Every field a category's parts have, its ancestors' included (requirement 2.7), and
    the category's own fields an inherited one hides, for the owner to remove."""

    category: CategoryResponse
    attributes: list[SchemaAttributeResponse]
    shadowed: list[ShadowedAttributeResponse]

    @classmethod
    def from_schema(cls, resolved: CategorySchema) -> Self:
        category = resolved.category
        return cls(
            category=CategoryResponse.from_view(CategoryView(category, resolved.flags)),
            attributes=[
                SchemaAttributeResponse.from_inherited(definition, category)
                for definition in resolved.schema
            ],
            # Only the category's own: one hidden higher up is removed on its own category.
            shadowed=[
                ShadowedAttributeResponse(
                    **AttributeResponse.from_definition(hidden.definition).model_dump(),
                    hidden_by=hidden.by.category_id,
                )
                for hidden in resolved.schema.shadowed
                if hidden.definition.category_id == category.id
            ],
        )


class AttributeValueResponse(BaseModel):
    """One stored value, in the three forms the web needs (requirements 3.9, 3.10).

    `value` is the exact stored value, a string for a number because JSON numbers are
    doubles in every client we generate and exactness is the whole point. `display` is the
    same number in engineering notation, so 4700 reads as `4.7k`, and `unit` labels it.
    """

    value: str | bool
    display: str
    unit: str | None

    @classmethod
    def from_stored(cls, value: object, unit: Unit | None) -> Self:
        if isinstance(value, SiValue):
            # Without the symbol: the unit travels in its own field, so the web can show
            # "4.7k Ω" or "4.7k" as it likes.
            return cls(value=str(value), display=format_si(value), unit=_unit_text(unit))
        if isinstance(value, bool):
            return cls(value=value, display="true" if value else "false", unit=_unit_text(unit))
        return cls(value=str(value), display=str(value), unit=_unit_text(unit))


class AttributeProblemResponse(BaseModel):
    """One attribute of a part that no longer fits its schema (requirement 5.3)."""

    key: str
    problem: AttributeProblemName
    message: str

    @classmethod
    def from_problem(cls, problem: AttributeProblem) -> Self:
        return cls(
            key=problem.key.value,
            problem=_problem_name(problem),
            message=problem.message,
        )


class PartSummaryResponse(BaseModel):
    """A part as the list shows it: no attribute values, because a page of rows must not
    resolve one schema per row (requirement 8.2)."""

    id: UUID
    category_id: UUID
    name: str
    manufacturer: str | None
    mpn: str | None
    package: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_part(cls, part: PartDefinition) -> Self:
        return cls(
            id=part.id,
            category_id=part.category_id,
            name=part.name.value,
            manufacturer=_text(part.manufacturer),
            mpn=_text(part.mpn),
            package=_text(part.package),
            created_at=part.created_at,
            updated_at=part.updated_at,
        )


class PartPageResponse(PagedResponse):
    """A page of the list, with how many parts it holds in all and which page it is
    (requirement 4.11)."""

    items: list[PartSummaryResponse]

    @classmethod
    def from_page(cls, page: Page[PartDefinition]) -> Self:
        return cls(
            items=[PartSummaryResponse.from_part(part) for part in page.items],
            total=page.total,
            page=page.request.number,
            page_size=page.request.size,
        )


class CategoryRefResponse(BaseModel):
    """A category by its id and name, enough to name it and link to it."""

    id: UUID
    name: str

    @classmethod
    def of(cls, category: Category | None) -> Self | None:
        return None if category is None else cls(id=category.id, name=category.name.value)


class PartResponse(PartSummaryResponse):
    """One part with its values, and whatever no longer fits its schema (requirement 5.2).

    A value stored under a key nothing defines any more is still here, with no unit: it is
    listed as a problem, never dropped (design §2.5).
    """

    attributes: dict[str, AttributeValueResponse]
    needs_review: bool
    problems: list[AttributeProblemResponse]
    # How many pins the part has, so a part page can say "no pinout yet" without asking for
    # the table (requirement 1.8). A part just defined has none, which is what 0 says.
    pin_count: int
    # Its category's resolved flags, so the part page knows how its stock is counted and
    # whether it is stocked at all without reading the category (09's requirement 1.5).
    tracked_individually: bool
    not_stocked: bool
    # Whether it is a mechanical part: no pinout, never wired (21-part-kinds, 1.2).
    mechanical: bool
    # The minimum set on the part itself, null when it takes its category's; the one it is
    # held to, null when it isn't watched; and the category that one comes from, null when it
    # is the part's own (24-minimum-stock).
    minimum_stock: int | None
    minimum_stock_resolved: int | None
    minimum_stock_from: CategoryRefResponse | None
    # Whether that minimum is the workspace's default, from its settings.
    minimum_stock_from_workspace: bool

    @classmethod
    def from_view(cls, view: PartView, resolved: CategorySchema) -> Self:
        summary = PartSummaryResponse.from_part(view.part)
        return cls(
            **summary.model_dump(),
            attributes=_values(view.part.attributes, resolved.schema),
            needs_review=view.needs_review,
            problems=[AttributeProblemResponse.from_problem(p) for p in view.problems],
            pin_count=view.pin_count,
            tracked_individually=resolved.flags.tracked_individually,
            not_stocked=resolved.flags.not_stocked,
            mechanical=resolved.flags.mechanical,
            minimum_stock=view.part.minimum_stock,
            minimum_stock_resolved=None if view.minimum is None else view.minimum.quantity,
            minimum_stock_from=None
            if view.minimum is None
            else CategoryRefResponse.of(view.minimum.inherited_from),
            minimum_stock_from_workspace=view.minimum is not None and view.minimum.from_workspace,
        )


class VoltageResponse(BaseModel):
    """A pin's stored level in the two forms requirement 2.13 asks for.

    A string and not a JSON number, for the reason `AttributeValueResponse.value` is one:
    JSON numbers are doubles in every client we generate, and the level is exact.
    """

    value: str
    display: str

    @classmethod
    def from_level(cls, voltage: VoltageLevel) -> Self:
        return cls(value=str(voltage), display=voltage.display())


class PinResponse(BaseModel):
    """One stored pin. `number` comes back upper-cased and `voltage` in volts, whatever
    was typed: normalizing is the domain's, and this is what it kept (requirements 2.1, 2.9)."""

    number: str
    label: str
    type: PinTypeName
    functions: list[str]
    voltage: VoltageResponse | None

    @classmethod
    def from_pin(cls, pin: Pin) -> Self:
        return cls(
            number=str(pin.number),
            label=str(pin.label),
            type=_pin_type_name(pin.type),
            functions=[str(function) for function in pin.functions],
            voltage=None if pin.voltage is None else VoltageResponse.from_level(pin.voltage),
        )


class PinoutResponse(BaseModel):
    """A part's pins in their saved order; `[]` for a part with none, never a 404 (1.2)."""

    pins: list[PinResponse]

    @classmethod
    def from_pinout(cls, pinout: Pinout) -> Self:
        return cls(pins=[PinResponse.from_pin(pin) for pin in pinout])


class PinoutRefusalResponse(BaseModel):
    """The `detail` of a refused pin table (requirements 3.1 to 3.3).

    Every other catalog refusal is a sentence, and the part form finds the field it is about
    by the attribute name in it. Forty rows can't be read that way, so this one carries the
    row and the cell as data and the editor marks them. Both are null when the pinout is
    refused as a whole, as too many pins is.
    """

    message: str
    row: int | None
    field: PinFieldName | None

    @classmethod
    def from_error(cls, error: InvalidPinoutError) -> Self:
        return cls(message=str(error), row=error.row, field=_pin_field_name(error.field))


class PartUseResponse(BaseModel):
    """A bill of materials that keeps a part: its project and revision, which the part page
    links to unless the project is in the trash (16-soft-delete-and-trash, decision 4)."""

    project_id: UUID
    project_name: str
    revision_id: UUID
    revision_label: str
    in_trash: bool

    @classmethod
    def from_use(cls, use: PartUse) -> Self:
        return cls(
            project_id=use.project_id,
            project_name=use.project_name,
            revision_id=use.revision_id,
            revision_label=use.revision_label,
            in_trash=use.in_trash,
        )


class PartInUseResponse(BaseModel):
    """The `detail` of a part deletion refused because BOMs name it (09's requirement 8.1).

    Like `PinoutRefusalResponse`, it rides an HTTPException rather than the route's response
    model, so the generated client doesn't change and the part page reads it by hand. The
    first three BOMs are named; `more` counts the rest.
    """

    message: str
    uses: list[PartUseResponse]
    more: int

    @classmethod
    def from_error(cls, error: PartInUseError) -> Self:
        return cls(
            message=str(error),
            uses=[PartUseResponse.from_use(use) for use in error.usage.uses],
            more=error.usage.more,
        )


def _values(values: AttributeValues, schema: AttributeSchema) -> dict[str, AttributeValueResponse]:
    return {
        key.value: AttributeValueResponse.from_stored(value, _unit_of(schema, key))
        for key, value in values.items()
    }


def _unit_of(schema: AttributeSchema, key: AttributeKey) -> Unit | None:
    definition = schema.get(key)
    return None if definition is None else definition.unit


def _kind_name(definition: AttributeDefinition) -> AttributeKindName:
    # An enum's value is the literal it holds, so a fifth kind stops type-checking here
    # until the wire contract above lists it too.
    name: AttributeKindName = definition.kind.value
    return name


def _problem_name(problem: AttributeProblem) -> AttributeProblemName:
    name: AttributeProblemName = problem.problem.value
    return name


def _pin_type_name(kind: PinType) -> PinTypeName:
    # As `_kind_name` does: a ninth pin type stops type-checking here until the wire
    # contract above lists it too.
    name: PinTypeName = kind.value
    return name


def _pin_field_name(field: PinField | None) -> PinFieldName | None:
    if field is None:
        return None
    name: PinFieldName = field.value
    return name


def _unit_text(unit: Unit | None) -> str | None:
    return None if unit is None else unit.value


def _text(value: object) -> str | None:
    return None if value is None else str(value)


# --- Search and facets --------------------------------------------------------------------
#
# A search is a POST with a typed body, because a list of filters is structured data and the
# generated client then types it end to end (design's HTTP API). The filter is a
# discriminated union on `type`, one shape per kind, so a client switches on it rather than
# guessing which fields a filter carries. The two responses mirror `Page[PartDefinition]` and
# `Facets` from the application, in primitives only, as the rest of this module is.


class RangeFilterRequest(BaseModel):
    """A number range on an attribute: a minimum, a maximum, or both, as the owner typed them.

    The bounds stay text (`1k`, `4k7`) until the category's schema reads them with the
    attribute's unit — the same reason a part's values arrive as text (requirement 2.2).
    """

    type: Literal["range"]
    key: str
    minimum: str | None = None
    maximum: str | None = None


class OptionsFilterRequest(BaseModel):
    """One or more enum options; a part matching any of them is in (requirement 2.3)."""

    type: Literal["options"]
    key: str
    options: list[str] = Field(default_factory=list)


class BoolFilterRequest(BaseModel):
    """A boolean attribute set to true or false (requirement 2.4)."""

    type: Literal["bool"]
    key: str
    value: bool


class TextFilterRequest(BaseModel):
    """A fragment a text attribute has to contain, ignoring case (requirement 2.5)."""

    type: Literal["text"]
    key: str
    text: str


# The union the body carries per filter, discriminated on `type` so each shape is its own.
type FilterRequest = Annotated[
    RangeFilterRequest | OptionsFilterRequest | BoolFilterRequest | TextFilterRequest,
    Field(discriminator="type"),
]


class PartSearchRequest(BaseModel):
    """One search: text, a category and its subtree, a pin, a manufacturer, the stock, typed
    filters, a sort, a page.

    Everything the web keeps in the address, as one body (design's Web). `manufacturer` is a
    fragment of the maker's name; `stock` is `in_stock` or `out_of_stock`, counted as the
    parts list's stock column is; `kind` is `electronic` or `mechanical`, as the part's
    category resolves it; `sort` is `newest`, `name` or `attribute:<key>`; `direction`
    is `asc` or `desc`; `page` and `page_size` say which page to read. Nothing here is
    validated against a schema — that is the use case's job, the only place that can read one.
    """

    text: str | None = None
    category_id: UUID | None = None
    exact_category: bool = False
    pin: str | None = None
    manufacturer: str | None = None
    stock: Literal["in_stock", "out_of_stock"] | None = None
    kind: Literal["electronic", "mechanical"] | None = None
    filters: list[FilterRequest] = Field(default_factory=list)
    sort: str = "newest"
    direction: str = "desc"
    page: int = Field(default=1, ge=1, le=MAX_PAGE)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)


class SearchResultResponse(PartSummaryResponse):
    """A part as the results table shows it: the summary, plus the values of the category's
    number and enum attributes, for the columns the web adds when a category is chosen
    (requirement 6.3). Empty when no category was searched, since there is no schema then."""

    attributes: dict[str, AttributeValueResponse]

    @classmethod
    def from_part(cls, part: PartDefinition, schema: AttributeSchema | None = None) -> Self:
        summary = PartSummaryResponse.from_part(part)
        return cls(**summary.model_dump(), attributes=_column_values(part.attributes, schema))


class PartSearchResponse(PagedResponse):
    """One page of results, with how many parts the search matches in all and which page it is
    (requirement 4.11): the last one when the request lay past the end."""

    items: list[SearchResultResponse]

    @classmethod
    def from_page(cls, page: Page[PartDefinition], schema: AttributeSchema | None) -> Self:
        return cls(
            items=[SearchResultResponse.from_part(part, schema) for part in page.items],
            total=page.total,
            page=page.request.number,
            page_size=page.request.size,
        )


class NumberBoundResponse(BaseModel):
    """One end of a number facet: the exact stored value and its engineering notation.

    A string, not a JSON number, for the reason `AttributeValueResponse.value` is: JSON
    numbers are doubles in every client we generate, and a facet bound is exact. `display`
    carries no unit, as a part value's does not: the unit is the attribute's, and the web
    reads it from the schema it already has, so `4700` reads as `4.7k`.
    """

    value: str
    display: str

    @classmethod
    def from_value(cls, value: SiValue) -> Self:
        return cls(value=str(value), display=format_si(value))


class NumberRangeResponse(BaseModel):
    """The lowest and highest value some part holds for a number attribute (requirement 5.1)."""

    min: NumberBoundResponse
    max: NumberBoundResponse

    @classmethod
    def from_range(cls, number_range: NumberRange) -> Self:
        return cls(
            min=NumberBoundResponse.from_value(number_range.minimum),
            max=NumberBoundResponse.from_value(number_range.maximum),
        )


class BoolCountsResponse(BaseModel):
    """How many parts hold true and how many hold false for a boolean attribute."""

    true: int
    false: int

    @classmethod
    def from_counts(cls, counts: BoolCounts) -> Self:
        return cls(true=counts.true, false=counts.false)


class EnumCountResponse(BaseModel):
    """One enum option and how many parts have it (requirement 5.1)."""

    option: str
    count: int


class FacetsResponse(BaseModel):
    """What a category's parts actually hold, per attribute of its resolved schema.

    `enums[key]` is each option with its count, `bools[key]` the true/false counts,
    `numbers[key]` the range some part covers or `None` when no part has a value
    (requirement 5.3). Keyed by the attribute key so the web lines each facet up with the
    filter it belongs to.
    """

    enums: dict[str, list[EnumCountResponse]]
    bools: dict[str, BoolCountsResponse]
    numbers: dict[str, NumberRangeResponse | None]

    @classmethod
    def from_facets(cls, facets: Facets) -> Self:
        return cls(
            enums={
                key.value: [
                    EnumCountResponse(option=option, count=count)
                    for option, count in counts.items()
                ]
                for key, counts in facets.enums.items()
            },
            bools={
                key.value: BoolCountsResponse.from_counts(counts)
                for key, counts in facets.bools.items()
            },
            numbers={
                key.value: None
                if number_range is None
                else NumberRangeResponse.from_range(number_range)
                for key, number_range in facets.numbers.items()
            },
        )


def _column_values(
    values: AttributeValues, schema: AttributeSchema | None
) -> dict[str, AttributeValueResponse]:
    """The number and enum values a results row shows, in wire shape, keyed by attribute key.

    Only number and enum, because those are the columns the web adds for a category
    (requirement 6.3); text and boolean attributes aren't columns. No schema — a search with
    no category — means no columns at all.
    """
    if schema is None:
        return {}
    columns = {
        definition.key
        for definition in schema
        if definition.kind in (AttributeKind.NUMBER, AttributeKind.ENUM)
    }
    return {
        key.value: AttributeValueResponse.from_stored(value, _unit_of(schema, key))
        for key, value in values.items()
        if key in columns
    }


type StockBasisName = Literal["free", "total"]


class ReorderLineResponse(BaseModel):
    """One part below its minimum: how many there are by the workspace's basis, the minimum,
    how many are missing to reach it, and the category the minimum comes from when it isn't
    the part's own."""

    part_id: UUID
    name: str
    mpn: str | None
    category: CategoryRefResponse
    minimum: int
    minimum_from: CategoryRefResponse | None
    # Whether the minimum is the workspace's default, from its settings.
    minimum_from_workspace: bool
    have: int
    missing: int

    @classmethod
    def from_line(cls, line: ReorderLine) -> Self:
        category = CategoryRefResponse.of(line.category)
        if category is None:  # unreachable: a line always has its category
            raise ValueError("a reorder line names its category")
        return cls(
            part_id=line.part.id,
            name=line.part.name.value,
            mpn=_text(line.part.mpn),
            category=category,
            minimum=line.minimum.quantity,
            minimum_from=CategoryRefResponse.of(line.minimum.inherited_from),
            minimum_from_workspace=line.minimum.from_workspace,
            have=line.have,
            missing=line.missing,
        )


class ReorderResponse(BaseModel):
    """The parts below their minimum, the emptiest first, and what they were compared by:
    `free` is on hand and not reserved, `total` everything on hand."""

    basis: StockBasisName
    items: list[ReorderLineResponse]

    @classmethod
    def from_view(cls, view: ReorderView) -> Self:
        basis: StockBasisName = "total" if view.basis is StockBasis.TOTAL else "free"
        return cls(basis=basis, items=[ReorderLineResponse.from_line(line) for line in view.lines])
