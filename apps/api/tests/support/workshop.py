"""The workshop's fakes: every workspace's items in memory."""

from datetime import UTC, datetime
from types import TracebackType
from typing import Self
from uuid import UUID, uuid7

from wiredex.workshop.domain.item import (
    Item,
    ItemDetails,
    ItemId,
    LocationId,
    Section,
    WorkspaceId,
)

NOW = datetime(2026, 12, 23, 15, tzinfo=UTC)


class InMemoryWorkshop:
    """Every workspace's items, a unit of work scoped to one of them, and the known places."""

    def __init__(self) -> None:
        self.saved: dict[ItemId, Item] = {}
        self.commits = 0
        self.places: set[UUID] = set()

    def for_workspace(self, workspace_id: WorkspaceId) -> Scoped:
        return Scoped(self, workspace_id)

    def hold(self, workspace_id: WorkspaceId, name: str, section: Section = Section.TOOL) -> Item:
        item = Item.describe(ItemId(uuid7()), workspace_id, ItemDetails(section, name), NOW)
        self.saved[item.id] = item
        return item

    async def exists(self, workspace_id: WorkspaceId, location_id: LocationId) -> bool:  # noqa: ARG002
        return location_id in self.places


class Scoped:
    def __init__(self, store: InMemoryWorkshop, workspace_id: WorkspaceId) -> None:
        self._store = store
        self._workspace_id = workspace_id
        self.items = self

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
        self._store.commits += 1

    async def add(self, item: Item) -> None:
        self._store.saved[item.id] = item

    async def get(self, item_id: ItemId) -> Item | None:
        item = self._store.saved.get(item_id)
        return item if item is not None and item.workspace_id == self._workspace_id else None

    async def get_to_change(self, item_id: ItemId) -> Item | None:
        return await self.get(item_id)

    async def all(self, section: Section | None) -> list[Item]:
        mine = [
            item
            for item in self._store.saved.values()
            if item.workspace_id == self._workspace_id and section in (None, item.section)
        ]
        return sorted(mine, key=lambda item: item.name.lower())

    async def remove(self, item: Item) -> None:
        del self._store.saved[item.id]

    async def remove_all(self) -> None:
        for item in await self.all(None):
            await self.remove(item)
