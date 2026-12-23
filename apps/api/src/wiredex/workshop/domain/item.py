"""What the bench works with, as opposed to what it builds with: tools, supplies and machines.

These are not parts. A part goes into a project, so it is reserved, consumed and counted per
place; a pair of pliers or a 3D printer never is. An item here is only described: what it is,
how many there are, where it is kept and whose it is. A supply (glue, solder, tape) is the one
kind that runs out, so its quantity can be used up and restocked.
"""

from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum
from typing import NewType
from uuid import UUID

# The workshop declares its own ids, as every module does: modules don't import each other's
# domain.
WorkspaceId = NewType("WorkspaceId", UUID)
ItemId = NewType("ItemId", UUID)
LocationId = NewType("LocationId", UUID)

MAX_NAME = 120
MAX_NOTES = 4_000
MAX_QUANTITY = 1_000_000


class WorkshopError(ValueError):
    """A refused value or change. The message is safe to show to users."""


class ItemNotFoundError(WorkshopError):
    def __init__(self) -> None:
        super().__init__("that item doesn't exist")


class LocationNotFoundError(WorkshopError):
    def __init__(self) -> None:
        super().__init__("that location doesn't exist")


class NotASupplyError(WorkshopError):
    def __init__(self) -> None:
        super().__init__("only a supply is used up and restocked")


class NotEnoughError(WorkshopError):
    def __init__(self, held: int) -> None:
        super().__init__(f"there are only {held} left")


class Section(StrEnum):
    """The tab an item is listed under."""

    TOOL = "tool"
    SUPPLY = "supply"
    MACHINE = "machine"


class Access(StrEnum):
    """Whose the item is. `COMPANY` is one the owner may use but doesn't have."""

    OWNED = "owned"
    COMPANY = "company"


@dataclass(frozen=True, slots=True)
class ItemDetails:
    """Everything a person says about an item, checked and tidied together."""

    section: Section
    name: str
    brand: str | None = None
    model: str | None = None
    quantity: int = 1
    location_id: LocationId | None = None
    access: Access = Access.OWNED
    notes: str | None = None

    def __post_init__(self) -> None:
        name = _line(self.name, "a name")
        if name is None:
            raise WorkshopError("an item needs a name")
        object.__setattr__(self, "name", name)
        object.__setattr__(self, "brand", _line(self.brand, "a brand"))
        object.__setattr__(self, "model", _line(self.model, "a model"))
        notes = (self.notes or "").replace("\r\n", "\n").strip()
        if len(notes) > MAX_NOTES:
            raise WorkshopError(f"notes have at most {MAX_NOTES} characters")
        object.__setattr__(self, "notes", notes or None)
        if not 0 <= self.quantity <= MAX_QUANTITY:
            raise WorkshopError(f"a quantity is from 0 to {MAX_QUANTITY}")


@dataclass(eq=False)
class Item:
    id: ItemId
    workspace_id: WorkspaceId
    section: Section
    name: str
    brand: str | None
    model: str | None
    quantity: int
    location_id: LocationId | None
    access: Access
    notes: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def describe(
        cls, item_id: ItemId, workspace_id: WorkspaceId, details: ItemDetails, now: datetime
    ) -> Item:
        return cls(
            id=item_id,
            workspace_id=workspace_id,
            section=details.section,
            name=details.name,
            brand=details.brand,
            model=details.model,
            quantity=details.quantity,
            location_id=details.location_id,
            access=details.access,
            notes=details.notes,
            created_at=now,
            updated_at=now,
        )

    @property
    def details(self) -> ItemDetails:
        return ItemDetails(
            section=self.section,
            name=self.name,
            brand=self.brand,
            model=self.model,
            quantity=self.quantity,
            location_id=self.location_id,
            access=self.access,
            notes=self.notes,
        )

    def change(self, details: ItemDetails, now: datetime) -> None:
        """Replaces the whole description, as the form sends it."""
        self.section = details.section
        self.name = details.name
        self.brand = details.brand
        self.model = details.model
        self.quantity = details.quantity
        self.location_id = details.location_id
        self.access = details.access
        self.notes = details.notes
        self.updated_at = now

    def count(self, change: int, now: datetime) -> None:
        """Uses up a supply (a negative change) or restocks it (a positive one)."""
        if self.section is not Section.SUPPLY:
            raise NotASupplyError
        if self.quantity + change < 0:
            raise NotEnoughError(self.quantity)
        self.change(replace(self.details, quantity=self.quantity + change), now)


def _line(text: str | None, what: str) -> str | None:
    """One line of text with its spaces collapsed; blank is none."""
    line = " ".join((text or "").split())
    if len(line) > MAX_NAME:
        raise WorkshopError(f"{what} has at most {MAX_NAME} characters")
    return line or None
