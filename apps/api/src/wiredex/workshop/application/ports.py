from typing import Protocol

from wiredex.shared_kernel.application.ports import UnitOfWork
from wiredex.workshop.domain.item import Item, ItemId, LocationId, Section, WorkspaceId


class Items(Protocol):
    async def add(self, item: Item) -> None: ...

    async def get(self, item_id: ItemId) -> Item | None: ...

    async def get_to_change(self, item_id: ItemId) -> Item | None:
        """The item, locked until the transaction ends, so two uses of a supply both count."""
        ...

    async def all(self, section: Section | None) -> list[Item]:
        """The workspace's items by name, of one section or of all of them."""
        ...

    async def remove(self, item: Item) -> None: ...

    async def remove_all(self) -> None: ...


class WorkshopUnitOfWork(UnitOfWork, Protocol):
    @property
    def items(self) -> Items: ...


class Locations(Protocol):
    """Where things are kept, which is inventory's to know."""

    async def exists(self, workspace_id: WorkspaceId, location_id: LocationId) -> bool: ...
