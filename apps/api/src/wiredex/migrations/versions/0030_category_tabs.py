"""category tabs

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-23 12:00:00.000000

The `shown_as_tab` flag on categories: whether the web gives the category its own entry in the
main navigation. It is the category's own answer, never inherited, so it is NOT NULL.

Additive, over the existing `categories` table: there is no new table, so no
`isolate_by_workspace`. The release before this one never selects the column, and the server
default fills it on its inserts, so it keeps working against the schema.

`downgrade` drops the column, and which categories were tabs with it.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0030"
down_revision: str | None = "0029"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column(
        "categories",
        sa.Column("shown_as_tab", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("categories", "shown_as_tab")
