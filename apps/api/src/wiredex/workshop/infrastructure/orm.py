"""The `workshop_items` table: a workspace's tools, supplies and machines.

Workspace-scoped, so migration `0030` ends with `isolate_by_workspace` (ADR 0007).
`location_id` has no foreign key: no key crosses modules, and locations are inventory's.
"""

from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    Enum,
    Index,
    Integer,
    String,
    Table,
    Text,
    Uuid,
)

from wiredex.shared_kernel.infrastructure.orm import mapper_registry, metadata
from wiredex.workshop.domain.item import MAX_NAME, MAX_QUANTITY, Access, Item, Section


def _choice(enum: type[StrEnum], name: str) -> Enum:
    # Text with a CHECK, never a Postgres enum type, as everywhere else.
    return Enum(
        enum,
        name=name,
        native_enum=False,
        create_constraint=True,
        values_callable=lambda members: [member.value for member in members],
        length=16,
    )


workshop_items = Table(
    "workshop_items",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("workspace_id", Uuid, nullable=False),
    Column("section", _choice(Section, "section"), nullable=False),
    Column("name", String(MAX_NAME), nullable=False),
    Column("brand", String(MAX_NAME), nullable=True),
    Column("model", String(MAX_NAME), nullable=True),
    Column("quantity", Integer, nullable=False),
    Column("location_id", Uuid, nullable=True),
    Column("access", _choice(Access, "access"), nullable=False),
    Column("notes", Text, nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"quantity >= 0 AND quantity <= {MAX_QUANTITY}", name="quantity_range"),
    Index(None, "workspace_id", "section"),
)

mapper_registry.map_imperatively(Item, workshop_items)
