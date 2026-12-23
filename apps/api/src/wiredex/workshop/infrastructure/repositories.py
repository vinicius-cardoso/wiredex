from sqlalchemy import Select, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from wiredex.workshop.domain.item import Item, ItemId, Section, WorkspaceId
from wiredex.workshop.infrastructure.orm import workshop_items


class SqlItems:
    def __init__(self, session: AsyncSession, workspace_id: WorkspaceId) -> None:
        self._session = session
        self._workspace_id = workspace_id

    async def add(self, item: Item) -> None:
        self._session.add(item)

    async def get(self, item_id: ItemId) -> Item | None:
        found = await self._session.execute(self._mine().where(workshop_items.c.id == item_id))
        return found.scalar_one_or_none()

    async def get_to_change(self, item_id: ItemId) -> Item | None:
        found = await self._session.execute(
            self._mine().where(workshop_items.c.id == item_id).with_for_update()
        )
        return found.scalar_one_or_none()

    async def all(self, section: Section | None) -> list[Item]:
        query = self._mine().order_by(func.lower(workshop_items.c.name), workshop_items.c.id)
        if section is not None:
            query = query.where(workshop_items.c.section == section)
        return list((await self._session.execute(query)).scalars())

    async def remove(self, item: Item) -> None:
        await self._session.delete(item)

    async def remove_all(self) -> None:
        await self._session.execute(
            delete(workshop_items).where(workshop_items.c.workspace_id == self._workspace_id)
        )

    def _mine(self) -> Select[tuple[Item]]:
        # Filtered here as well as by row-level security, ADR 0007's two gates.
        return select(Item).where(workshop_items.c.workspace_id == self._workspace_id)
