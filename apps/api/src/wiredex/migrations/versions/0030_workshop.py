"""The workshop: tools, supplies and machines

`workshop_items` holds what the bench works with, apart from the parts it builds with: a
section (tool, supply or machine), a description, how many, where, and whose. Isolated by
workspace. `location_id` is a plain id, since no key crosses modules.

`ck_attachments_subject_kind` is dropped and created again, wider, so an item can have photos
and manuals. The previous release never reads or writes either.

`downgrade` drops the items and the rows of the files attached to them.

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op

from wiredex.shared_kernel.infrastructure.row_security import isolate_by_workspace

revision: str = "0030"
down_revision: str | None = "0029"
branch_labels: str | None = None
depends_on: str | None = None

SUBJECT = "ck_attachments_subject_kind"
SUBJECTS = "'part', 'project', 'revision', 'firmware_version'"


def _subjects(listed: str) -> None:
    op.drop_constraint(op.f(SUBJECT), "attachments", type_="check")
    op.create_check_constraint(op.f(SUBJECT), "attachments", f"subject_kind IN ({listed})")


def upgrade() -> None:
    op.create_table(
        "workshop_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("section", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("brand", sa.String(length=120), nullable=True),
        sa.Column("model", sa.String(length=120), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=True),
        sa.Column("access", sa.String(length=16), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "section IN ('tool', 'supply', 'machine')", name=op.f("ck_workshop_items_section")
        ),
        sa.CheckConstraint("access IN ('owned', 'company')", name=op.f("ck_workshop_items_access")),
        sa.CheckConstraint(
            "quantity >= 0 AND quantity <= 1000000", name=op.f("ck_workshop_items_quantity_range")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workshop_items")),
    )
    op.create_index(
        op.f("ix_workshop_items_workspace_id"), "workshop_items", ["workspace_id", "section"]
    )
    isolate_by_workspace(op.execute, "workshop_items")
    _subjects(f"{SUBJECTS}, 'workshop_item'")


def downgrade() -> None:
    op.execute("DELETE FROM attachments WHERE subject_kind = 'workshop_item'")
    _subjects(SUBJECTS)
    op.drop_table("workshop_items")
