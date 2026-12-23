"""In-memory stand-ins for the catalog ports, shared by the use-case tests.

Each store is one workspace's rows, because that is what a real catalog unit of work sees
(ADR 0007): the workspace it was opened for is recorded rather than filtered on, so a test
can still assert that a use case scoped itself to the caller's bench.
"""

from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from decimal import Decimal
from functools import cmp_to_key
from types import TracebackType
from typing import Self
from uuid import UUID, uuid7

# A clock and an id generator are nobody's module in particular; identity's fakes are
# simply where they already live.
from support.identity import ManualClock, NewIds
from wiredex.catalog.api.router import CatalogUseCases
from wiredex.catalog.application.attributes import (
    DefineAttribute,
    GetCategorySchema,
    RemoveAttribute,
    UpdateAttribute,
)
from wiredex.catalog.application.categories import (
    CreateCategory,
    DeleteCategory,
    ListCategories,
    MoveCategory,
    RenameCategory,
    SetCategoryKind,
    SetCategoryMinimum,
    SetCategoryStocking,
    SetCategoryTracking,
    ShowCategoryAsTab,
)
from wiredex.catalog.application.parts import (
    DefinePart,
    DeletePart,
    DescribeParts,
    GetPart,
    ListParts,
    NameParts,
    UpdatePart,
)
from wiredex.catalog.application.pinouts import GetPinout, ReplacePinout
from wiredex.catalog.application.ports import PartQuery, StockCounted
from wiredex.catalog.application.reorder import ListReorder
from wiredex.catalog.application.search import (
    BoolCounts,
    CategoryFacets,
    Facets,
    NumberRange,
    SearchParts,
)
from wiredex.catalog.domain.category import Category
from wiredex.catalog.domain.part import PartDefinition, PartDetails
from wiredex.catalog.domain.pinout import Pinout
from wiredex.catalog.domain.reorder import ReorderSettings, StockBasis
from wiredex.catalog.domain.schema import AttributeDefinition, AttributeSchema, AttributeValues
from wiredex.catalog.domain.search import PartSort, SortDirection, SortField, Spec
from wiredex.catalog.domain.usage import PartUsage, PartUse
from wiredex.catalog.domain.values import (
    AttributeDefinitionId,
    AttributeKey,
    AttributeKind,
    AttributeLabel,
    CategoryId,
    CategoryName,
    Manufacturer,
    Mpn,
    PartDefinitionId,
    PartName,
    SiValue,
    Unit,
    WorkspaceId,
)
from wiredex.shared_kernel.domain.paging import PageRequest
from wiredex.shared_kernel.domain.text import holds_words
from wiredex.shared_kernel.domain.trash import TrashedSlice, TrashPosition

NOW = datetime(2026, 9, 25, 10, 0, tzinfo=UTC)
BENCH = WorkspaceId(uuid7())
OHM = Unit("Ω")


def found_first(title: str, wanted: str, record_id: UUID) -> tuple[bool, str, UUID]:
    """A find's order, as the SQL orders it (19-command-palette, decision 2): the titles
    starting with the folded text first, then by the title folded, then by id."""
    folded = title.lower()
    return (not folded.startswith(wanted), folded, record_id)


class InMemoryCategories:
    def __init__(self) -> None:
        self.saved: dict[CategoryId, Category] = {}

    async def add(self, category: Category) -> None:
        self.saved[category.id] = category

    async def get(self, category_id: CategoryId) -> Category | None:
        return self.saved.get(category_id)

    async def all(self) -> list[Category]:
        return list(self.saved.values())

    async def find(self, text: str, limit: int) -> list[Category]:
        wanted = text.lower()
        found = [c for c in self.saved.values() if holds_words(text, [c.name])]
        return sorted(found, key=lambda c: found_first(str(c.name), wanted, c.id))[:limit]

    async def ancestors(self, category_id: CategoryId) -> list[Category]:
        # Root first, as the recursive query returns it: the order a schema resolves in.
        chain: list[Category] = []
        current = self.saved.get(category_id)
        while current is not None and current.parent_id is not None:
            current = self.saved.get(current.parent_id)
            if current is not None:
                chain.append(current)
        chain.reverse()
        return chain

    async def descendants(self, category_id: CategoryId) -> list[CategoryId]:
        # The category and everything under it, as the recursive CTE returns it: walk the
        # tree level by level from the category itself, which is included in the result.
        found = [category_id]
        frontier = [category_id]
        while frontier:
            frontier = [child.id for child in self.saved.values() if child.parent_id in frontier]
            found.extend(frontier)
        return found

    async def children_of(self, category_id: CategoryId) -> list[Category]:
        return [child for child in self.saved.values() if child.parent_id == category_id]

    async def sibling_named(
        self, parent_id: CategoryId | None, name: CategoryName
    ) -> Category | None:
        siblings = (c for c in self.saved.values() if c.parent_id == parent_id and c.name == name)
        return next(siblings, None)

    async def remove(self, category: Category) -> None:
        del self.saved[category.id]

    async def remove_all(self) -> None:
        self.saved.clear()


class InMemoryAttributeDefinitions:
    def __init__(self) -> None:
        self.saved: dict[AttributeDefinitionId, AttributeDefinition] = {}

    async def add(self, definition: AttributeDefinition) -> None:
        self.saved[definition.id] = definition

    async def get(self, definition_id: AttributeDefinitionId) -> AttributeDefinition | None:
        return self.saved.get(definition_id)

    async def of_categories(self, category_ids: Sequence[CategoryId]) -> list[AttributeDefinition]:
        wanted = set(category_ids)
        return [d for d in self.saved.values() if d.category_id in wanted]

    async def remove(self, definition: AttributeDefinition) -> None:
        del self.saved[definition.id]

    async def remove_all(self) -> None:
        self.saved.clear()


class InMemoryPinouts:
    """One pinout per part, as the `pins` table holds one group of rows per part."""

    def __init__(self) -> None:
        self.saved: dict[PartDefinitionId, Pinout] = {}

    async def of_part(self, part_id: PartDefinitionId) -> Pinout:
        return self.saved.get(part_id, Pinout.empty())

    async def replace(self, part_id: PartDefinitionId, pinout: Pinout) -> None:
        # The whole table at once, as the DELETE and the bulk INSERT do: no pin of the old
        # pinout can survive a replace, whatever its number.
        self.saved[part_id] = pinout

    async def count_of(self, part_id: PartDefinitionId) -> int:
        return len(self.saved.get(part_id, Pinout.empty()))

    async def of_parts(
        self, part_ids: Sequence[PartDefinitionId]
    ) -> dict[PartDefinitionId, Pinout]:
        return {
            part_id: self.saved[part_id]
            for part_id in part_ids
            if len(self.saved.get(part_id, Pinout.empty()))
        }

    def drop(self, part_id: PartDefinitionId) -> None:
        """What the composite foreign key's ON DELETE CASCADE does (requirement 1.7)."""
        self.saved.pop(part_id, None)


class InMemoryPartDefinitions:
    """Every part of the bench in `saved`, the trash's included; every read but the MPN check,
    the trash's counts and the trash's own leaves a part in the trash out, as the SQL does."""

    def __init__(self, pinouts: InMemoryPinouts) -> None:
        self.saved: dict[PartDefinitionId, PartDefinition] = {}
        # Every paged read, in order: the step ("count_matching", "search", "count_listed" or
        # "listed"), what narrowed it (the spec or the query), and the page (None for a count).
        self.asked: list[tuple[str, Spec | PartQuery, PageRequest | None]] = []
        # The pins go when the part goes, because in Postgres they do: a fake that kept them
        # would let a use case relying on the cascade look correct here and leak rows there.
        self._pinouts = pinouts

    async def add(self, part: PartDefinition) -> None:
        self.saved[part.id] = part

    async def get(self, part_id: PartDefinitionId) -> PartDefinition | None:
        return self._live().get(part_id)

    async def locked(self, part_id: PartDefinitionId) -> PartDefinition | None:
        return self._live().get(part_id)

    async def in_categories(self, category_ids: Sequence[CategoryId]) -> list[PartDefinition]:
        return [part for part in self._live().values() if part.category_id in category_ids]

    async def watched(self, defaulted: Sequence[CategoryId]) -> list[PartDefinition]:
        return [
            part
            for part in self._live().values()
            if (part.minimum_stock or 0) > 0
            or (part.minimum_stock is None and part.category_id in defaulted)
        ]

    async def with_ids(self, part_ids: Sequence[PartDefinitionId]) -> list[PartDefinition]:
        live = self._live()
        return [live[part_id] for part_id in dict.fromkeys(part_ids) if part_id in live]

    async def find(self, text: str, limit: int) -> list[PartDefinition]:
        wanted = text.lower()
        found = [
            part
            for part in self._live().values()
            if holds_words(text, (part.name, part.mpn, part.manufacturer))
        ]
        return sorted(found, key=lambda part: found_first(str(part.name), wanted, part.id))[:limit]

    async def count_listed(self, query: PartQuery) -> int:
        self.asked.append(("count_listed", query, None))
        return len(self._listed(query))

    async def listed(self, query: PartQuery, page: PageRequest) -> list[PartDefinition]:
        self.asked.append(("listed", query, page))
        return self._listed(query)[page.offset : page.offset + page.size]

    async def count_matching(self, spec: Spec) -> int:
        self.asked.append(("count_matching", spec, None))
        return len(self._matching(spec))

    async def search(self, spec: Spec, sort: PartSort, page: PageRequest) -> list[PartDefinition]:
        """The parts the spec matches, ordered as the SQL orders them, one page of them.

        `matches` decides membership, pins and all; the order is the sort's, parts without
        the sort value last, the id breaking ties; the page is sliced as OFFSET/LIMIT does.
        """
        self.asked.append(("search", spec, page))
        matching = self._matching(spec)
        matching.sort(key=cmp_to_key(_ordering(sort)))
        return matching[page.offset : page.offset + page.size]

    async def facets(self, spec: Spec, schema: AttributeSchema) -> Facets:
        """One count per enum option, true/false per boolean, a range per number attribute.

        Over the parts the spec matches — category, text and pin only, since the application
        keeps the attribute filters out of it (requirement 5.2). A number attribute with no
        values gets no range (requirement 5.3).
        """
        matching = self._matching(spec)
        facets = Facets()
        for definition in schema:
            values = [part.attributes.get(definition.key) for part in matching]
            if definition.kind is AttributeKind.ENUM:
                facets.enums[definition.key] = _enum_counts(definition.options, values)
            elif definition.kind is AttributeKind.BOOL:
                facets.bools[definition.key] = _bool_counts(values)
            elif definition.kind is AttributeKind.NUMBER:
                facets.numbers[definition.key] = _number_range(values)
        return facets

    async def with_mpn(self, manufacturer: Manufacturer | None, mpn: Mpn) -> PartDefinition | None:
        wanted = (_folded(manufacturer), mpn.fold())
        return next((p for p in self.saved.values() if _mpn_key(p) == wanted), None)

    async def count_in(self, category_ids: Sequence[CategoryId]) -> int:
        wanted = set(category_ids)
        return sum(1 for part in self._live().values() if part.category_id in wanted)

    async def count_in_trash(self, category_ids: Sequence[CategoryId]) -> int:
        wanted = set(category_ids)
        return sum(1 for part in self._trash() if part.category_id in wanted)

    async def counts_by_category(self) -> dict[CategoryId, int]:
        return dict(Counter(part.category_id for part in self._live().values()))

    async def remove(self, part: PartDefinition) -> None:
        del self.saved[part.id]
        self._pinouts.drop(part.id)

    async def remove_all(self) -> None:
        # Through `remove`, so a demo bench being restored drops its sample pinouts too.
        for part in list(self.saved.values()):
            await self.remove(part)

    async def trashed(self, count: int, text: str | None) -> TrashedSlice[PartDefinition]:
        # lower(), not casefold(): what PostgreSQL's ILIKE compares. `in` takes % and _ as
        # themselves, which the SQL escapes to match.
        held = [
            part
            for part in self._trash()
            if text is None or holds_words(text, (part.name, part.mpn))
        ]
        return TrashedSlice(tuple(sorted(held, key=_position, reverse=True)[:count]), len(held))

    async def ids_named(self, text: str) -> frozenset[PartDefinitionId]:
        return frozenset(
            part.id for part in self._live().values() if holds_words(text, [part.name])
        )

    async def in_trash(self, part_id: PartDefinitionId) -> PartDefinition | None:
        found = self.saved.get(part_id)
        return found if found is not None and found.in_trash else None

    async def empty_trash(self, before: datetime | None = None) -> int:
        trashed = [
            row
            for row in self._trash()
            if before is None or (row.trashed_at is not None and row.trashed_at < before)
        ]
        for part in trashed:
            await self.remove(part)
        return len(trashed)

    async def kept(self, part_id: PartDefinitionId) -> bool:
        return part_id in self.saved

    def _listed(self, query: PartQuery) -> list[PartDefinition]:
        # By id, which for UUIDv7 is by when the part was defined, as the SQL orders it.
        ordered = sorted(self._live().values(), key=lambda part: part.id)
        return [part for part in ordered if _matches(query, part)]

    def _matching(self, spec: Spec) -> list[PartDefinition]:
        return [
            part
            for part in self._live().values()
            if spec.matches(part, self._pinouts.saved.get(part.id, Pinout.empty()))
        ]

    def _live(self) -> dict[PartDefinitionId, PartDefinition]:
        return {part_id: part for part_id, part in self.saved.items() if not part.in_trash}

    def _trash(self) -> list[PartDefinition]:
        return [part for part in self.saved.values() if part.in_trash]


def _position(part: PartDefinition) -> TrashPosition:
    assert part.trashed_at is not None  # only a part in the trash has a position in it
    return TrashPosition(part.trashed_at, part.id)


def _sort_value(part: PartDefinition, sort: PartSort) -> Decimal | str | None:
    """What a part is ordered by under this sort, or `None` when it has no value.

    `None` only ever comes from an attribute sort a part has no number for; it sorts last in
    either direction. Newest orders by id alone (UUIDv7 is creation order), so its value is
    the id — never missing — and name orders by the folded name.
    """
    if sort.field is SortField.NEWEST:
        return str(part.id)
    if sort.field is SortField.NAME:
        return part.name.value.casefold()
    assert sort.key is not None  # an attribute sort always carries its key
    value = part.attributes.get(sort.key)
    return value.value if isinstance(value, SiValue) else None


def _compare_values(left: object, right: object) -> int:
    # Both are present here (the caller ranks nulls last first), so they compare directly.
    if left == right:
        return 0
    return -1 if left < right else 1  # type: ignore[operator]


def _ordering(sort: PartSort) -> Callable[[PartDefinition, PartDefinition], int]:
    """A comparator matching the SQL: value in the sort direction, nulls last, id ascending.

    The id tie-break is always ascending, whatever the value direction, so two parts sharing
    a sort value keep one stable order and a page neither repeats nor skips one of them.
    """
    descending = sort.direction is SortDirection.DESC

    def compare(left: PartDefinition, right: PartDefinition) -> int:
        left_value, right_value = _sort_value(left, sort), _sort_value(right, sort)
        if (left_value is None) != (right_value is None):
            # The one without a value sorts last, whichever way the values go.
            return 1 if left_value is None else -1
        if left_value is not None and right_value is not None:
            order = _compare_values(left_value, right_value)
            if order != 0:
                return -order if descending else order
        return _compare_values(str(left.id), str(right.id))

    return compare


def _enum_counts(options: tuple[str, ...], values: list[object]) -> dict[str, int]:
    """Each declared option and how many parts hold it; an option nobody has counts zero."""
    held = Counter(value for value in values if isinstance(value, str))
    return {option: held.get(option, 0) for option in options}


def _bool_counts(values: list[object]) -> BoolCounts:
    # `is`, so a stored 1 or "true" of the wrong kind counts as neither true nor false.
    return BoolCounts(
        true=sum(1 for value in values if value is True),
        false=sum(1 for value in values if value is False),
    )


def _number_range(values: list[object]) -> NumberRange | None:
    numbers = [value.value for value in values if isinstance(value, SiValue)]
    if not numbers:
        return None
    return NumberRange(SiValue(min(numbers)), SiValue(max(numbers)))


def _matches(query: PartQuery, part: PartDefinition) -> bool:
    if query.category_id is not None and part.category_id != query.category_id:
        return False
    if query.text is None:
        return True
    return holds_words(query.text, [part.name])


def _mpn_key(part: PartDefinition) -> tuple[str, str] | None:
    """What the partial unique index compares, or None for a part the index doesn't cover."""
    if part.mpn is None:
        return None
    return _folded(part.manufacturer), part.mpn.fold()


def _folded(manufacturer: Manufacturer | None) -> str:
    # lower(coalesce(manufacturer, '')), as the index spells it.
    return "" if manufacturer is None else manufacturer.value.lower()


class InMemoryCatalog:
    """A unit of work over shared in-memory stores; counts commits and who it was opened for."""

    def __init__(self) -> None:
        self.categories = InMemoryCategories()
        self.attribute_definitions = InMemoryAttributeDefinitions()
        self.pinouts = InMemoryPinouts()
        self.parts = InMemoryPartDefinitions(self.pinouts)
        self.commits = 0
        self.opened_for: list[WorkspaceId] = []

    def for_workspace(self, workspace_id: WorkspaceId) -> Self:
        """The `UnitOfWorkFactory` a use case takes, recording the bench it asked for."""
        self.opened_for.append(workspace_id)
        return self

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        return None

    async def commit(self) -> None:
        self.commits += 1


class FakePartStock:
    """Catalog's `PartStock` over a dict of what is on hand of each part, as inventory would
    answer. Every question is recorded."""

    def __init__(self) -> None:
        self.held: dict[PartDefinitionId, int] = {}
        # What builds have set aside of each part, out of what is held.
        self.reserved: dict[PartDefinitionId, int] = {}
        self.asked_levels: list[tuple[WorkspaceId, StockBasis]] = []
        # How each part's stock is counted, for the parts a test gives loose pieces or units.
        self.kinds: dict[PartDefinitionId, StockCounted] = {}
        # The workspaces asked how parts are counted, one entry a question.
        self.asked_kinds: list[WorkspaceId] = []
        self.asked: list[tuple[WorkspaceId, PartDefinitionId]] = []
        # The workspaces asked for every stocked part, one entry a question.
        self.asked_stocked: list[WorkspaceId] = []

    async def on_hand(self, workspace_id: WorkspaceId, part_id: PartDefinitionId) -> int:
        self.asked.append((workspace_id, part_id))
        return self.held.get(part_id, 0)

    async def counted(
        self, workspace_id: WorkspaceId, part_ids: Sequence[PartDefinitionId]
    ) -> Mapping[PartDefinitionId, StockCounted]:
        self.asked_kinds.append(workspace_id)
        return {part_id: self.kinds[part_id] for part_id in part_ids if part_id in self.kinds}

    async def level(
        self, workspace_id: WorkspaceId, part_ids: Sequence[PartDefinitionId], basis: StockBasis
    ) -> Mapping[PartDefinitionId, int]:
        self.asked_levels.append((workspace_id, basis))
        reserved = self.reserved if basis is StockBasis.FREE else {}
        return {
            part_id: self.held[part_id] - reserved.get(part_id, 0)
            for part_id in part_ids
            if part_id in self.held
        }

    async def stocked(self, workspace_id: WorkspaceId) -> frozenset[PartDefinitionId]:
        self.asked_stocked.append(workspace_id)
        return frozenset(part_id for part_id, held in self.held.items() if held > 0)


class FakePartUses:
    """Catalog's `PartUses` over a dict of the BOMs naming each part, as projects would
    answer: the first `limit`, and how many in all. Every question is recorded."""

    def __init__(self) -> None:
        self.boms: dict[PartDefinitionId, list[PartUse]] = {}
        # The parts a net's pin names, as projects would answer.
        self.on_nets: set[PartDefinitionId] = set()
        self.asked: list[tuple[WorkspaceId, PartDefinitionId, int]] = []
        self.asked_wired: list[WorkspaceId] = []

    async def of_part(
        self, workspace_id: WorkspaceId, part_id: PartDefinitionId, limit: int
    ) -> PartUsage:
        self.asked.append((workspace_id, part_id, limit))
        naming = self.boms.get(part_id, [])
        return PartUsage(tuple(naming[:limit]), len(naming))

    async def wired(
        self, workspace_id: WorkspaceId, part_ids: Sequence[PartDefinitionId]
    ) -> frozenset[PartDefinitionId]:
        self.asked_wired.append(workspace_id)
        return frozenset(part_id for part_id in part_ids if part_id in self.on_nets)

    def name(self, part: PartDefinition, project: str, *labels: str) -> list[PartUse]:
        """BOMs of one project naming the part, one per revision label."""
        project_id = uuid7()
        uses = [PartUse(project_id, project, uuid7(), label) for label in labels]
        self.boms.setdefault(part.id, []).extend(uses)
        return uses


class World:
    """The catalog fakes over a bench that already holds *Passives → Resistors*.

    The seed is written straight to the stores, not through use cases: a test of one use
    case shouldn't depend on another one working, and the tree is the same either way.
    """

    def __init__(self) -> None:
        self.catalog = InMemoryCatalog()
        self.clock = ManualClock(NOW)
        self.ids = NewIds()
        self.passives = self.add_category("Passives")
        self.resistors = self.add_category("Resistors", self.passives)
        self.resistance = self.add_attribute(self.resistors, "resistance", required=True)
        work = self.catalog.for_workspace
        self.create_category = CreateCategory(work, self.clock, self.ids)
        self.rename_category = RenameCategory(work)
        self.part_stock = FakePartStock()
        self.part_uses = FakePartUses()
        self.move_category = MoveCategory(work, self.part_stock, self.part_uses)
        self.set_category_tracking = SetCategoryTracking(work, self.part_stock)
        self.set_category_stocking = SetCategoryStocking(work)
        self.set_category_kind = SetCategoryKind(work, self.part_uses)
        self.set_category_minimum = SetCategoryMinimum(work)
        self.show_category_as_tab = ShowCategoryAsTab(work)
        # What the workspace chose about minimums; a test changes them.
        self.stock_basis = StockBasis.FREE
        self.default_minimum: int | None = None

        async def settings_of(_workspace_id: WorkspaceId) -> ReorderSettings:
            return ReorderSettings(self.stock_basis, self.default_minimum)

        self.list_reorder = ListReorder(work, self.part_stock, settings_of)
        self.delete_category = DeleteCategory(work)
        self.list_categories = ListCategories(work)
        self.define_attribute = DefineAttribute(work, self.ids)
        self.update_attribute = UpdateAttribute(work)
        self.remove_attribute = RemoveAttribute(work)
        self.get_category_schema = GetCategorySchema(work)
        self.define_part = DefinePart(work, self.clock, self.ids)
        self.update_part = UpdatePart(
            work, self.clock, self.part_stock, self.part_uses, settings_of
        )
        self.get_part = GetPart(work, settings_of)
        self.list_parts = ListParts(work)
        self.delete_part = DeletePart(work, self.part_uses, self.part_stock, self.clock)
        self.describe_parts = DescribeParts(work)
        self.name_parts = NameParts(work)
        self.get_pinout = GetPinout(work)
        self.replace_pinout = ReplacePinout(work, self.clock)
        self.search_parts = SearchParts(work, self.part_stock)
        self.category_facets = CategoryFacets(work)

    def catalog_use_cases(self) -> CatalogUseCases:
        """What `create_router` takes, so the API test mounts these same fakes."""
        return CatalogUseCases(
            create_category=self.create_category,
            rename_category=self.rename_category,
            move_category=self.move_category,
            set_category_tracking=self.set_category_tracking,
            set_category_stocking=self.set_category_stocking,
            set_category_kind=self.set_category_kind,
            set_category_minimum=self.set_category_minimum,
            show_category_as_tab=self.show_category_as_tab,
            list_reorder=self.list_reorder,
            delete_category=self.delete_category,
            list_categories=self.list_categories,
            define_attribute=self.define_attribute,
            update_attribute=self.update_attribute,
            remove_attribute=self.remove_attribute,
            get_category_schema=self.get_category_schema,
            define_part=self.define_part,
            update_part=self.update_part,
            get_part=self.get_part,
            list_parts=self.list_parts,
            delete_part=self.delete_part,
            get_pinout=self.get_pinout,
            replace_pinout=self.replace_pinout,
            search_parts=self.search_parts,
            category_facets=self.category_facets,
        )

    def add_category(self, name: str, parent: Category | None = None) -> Category:
        category = Category(
            CategoryId(uuid7()),
            BENCH,
            None if parent is None else parent.id,
            CategoryName(name),
            self.clock.now(),
        )
        self.catalog.categories.saved[category.id] = category
        return category

    def add_attribute(
        self, category: Category, key: str, *, required: bool = False
    ) -> AttributeDefinition:
        """A seeded number attribute in ohms — the resistance every test bench needs."""
        definition = AttributeDefinition(
            AttributeDefinitionId(uuid7()),
            category.workspace_id,
            category.id,
            AttributeKey(key),
            AttributeLabel(key.capitalize()),
            AttributeKind.NUMBER,
            OHM,
            required,
        )
        self.catalog.attribute_definitions.saved[definition.id] = definition
        return definition

    def add_part(
        self,
        category: Category,
        name: str = "R 4k7 0805",
        attributes: AttributeValues | None = None,
    ) -> PartDefinition:
        part = PartDefinition.define(
            PartDefinitionId(uuid7()),
            category,
            PartDetails(PartName(name)),
            AttributeValues() if attributes is None else attributes,
            self.clock.now(),
        )
        self.catalog.parts.saved[part.id] = part
        return part
