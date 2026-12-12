"""Normalize response start and completion times to ISO 8601 UTC."""

from alembic import op
import sqlalchemy as sa

from app.core.timestamps import iso_utc


revision = "5c1a7d9e2b40"
down_revision = "00cf5ebd1b12"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    responses = sa.table(
        "responses",
        sa.column("id", sa.Integer),
        sa.column("started_at", sa.Text),
        sa.column("completed_at", sa.Text),
    )
    rows = connection.execute(sa.select(responses.c.id, responses.c.started_at, responses.c.completed_at))
    for row in rows:
        started_at = iso_utc(row.started_at)
        completed_at = iso_utc(row.completed_at)
        if started_at != row.started_at or completed_at != row.completed_at:
            connection.execute(
                responses.update().where(responses.c.id == row.id).values(
                    started_at=started_at, completed_at=completed_at
                )
            )


def downgrade() -> None:
    # The original format was inconsistent, so normalized UTC values are retained.
    pass
