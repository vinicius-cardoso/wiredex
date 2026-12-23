from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field

from wiredex.workshop.domain.item import (
    MAX_QUANTITY,
    Access,
    Item,
    ItemDetails,
    LocationId,
    Section,
)

# Spelled out here so the generated client types them; a test keeps each in step with its enum.
type SectionName = Literal["tool", "supply", "machine"]
type AccessName = Literal["owned", "company"]


class WorkshopItemResponse(BaseModel):
    """A tool, a supply or a machine.

    `access` is `owned`, or `company` for one the owner may use but doesn't have.
    """

    id: UUID
    section: SectionName
    name: str
    brand: str | None
    model: str | None
    quantity: int
    location_id: UUID | None
    access: AccessName
    notes: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_item(cls, item: Item) -> Self:
        return cls.model_validate(
            {
                "id": item.id,
                "section": item.section.value,
                "name": item.name,
                "brand": item.brand,
                "model": item.model,
                "quantity": item.quantity,
                "location_id": item.location_id,
                "access": item.access.value,
                "notes": item.notes,
                "created_at": item.created_at,
                "updated_at": item.updated_at,
            }
        )


class WorkshopItemRequest(BaseModel):
    """An item's whole description. What is left out takes its default."""

    section: SectionName
    # Lengths are the domain's to check, once spaces are collapsed.
    name: str
    brand: str | None = None
    model: str | None = None
    quantity: int = Field(default=1, ge=0, le=MAX_QUANTITY)
    location_id: UUID | None = None
    access: AccessName = "owned"
    notes: str | None = None

    def details(self) -> ItemDetails:
        return ItemDetails(
            section=Section(self.section),
            name=self.name,
            brand=self.brand,
            model=self.model,
            quantity=self.quantity,
            location_id=None if self.location_id is None else LocationId(self.location_id),
            access=Access(self.access),
            notes=self.notes,
        )


class WorkshopCountRequest(BaseModel):
    """How many of a supply were used up (negative) or restocked (positive)."""

    change: int = Field(ge=-MAX_QUANTITY, le=MAX_QUANTITY)
