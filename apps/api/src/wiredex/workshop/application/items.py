"""List, describe, change, count and delete what is in the workshop."""

from collections.abc import Callable

from wiredex.shared_kernel.application.ports import Clock, IdGenerator
from wiredex.workshop.application.ports import Locations, WorkshopUnitOfWork
from wiredex.workshop.domain.item import (
    Item,
    ItemDetails,
    ItemId,
    ItemNotFoundError,
    LocationNotFoundError,
    Section,
    WorkspaceId,
)

type UnitOfWorkFactory = Callable[[WorkspaceId], WorkshopUnitOfWork]


class ListItems:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._unit_of_work = unit_of_work

    async def __call__(self, workspace_id: WorkspaceId, section: Section | None) -> list[Item]:
        async with self._unit_of_work(workspace_id) as work:
            return await work.items.all(section)


class GetItem:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._unit_of_work = unit_of_work

    async def __call__(self, workspace_id: WorkspaceId, item_id: ItemId) -> Item:
        async with self._unit_of_work(workspace_id) as work:
            return _found(await work.items.get(item_id))


class AddItem:
    def __init__(
        self,
        unit_of_work: UnitOfWorkFactory,
        locations: Locations,
        clock: Clock,
        ids: IdGenerator,
    ) -> None:
        self._unit_of_work = unit_of_work
        self._locations = locations
        self._clock = clock
        self._ids = ids

    async def __call__(self, workspace_id: WorkspaceId, details: ItemDetails) -> Item:
        await _check_location(self._locations, workspace_id, details)
        item_id = ItemId(self._ids.new_id())
        item = Item.describe(item_id, workspace_id, details, self._clock.now())
        async with self._unit_of_work(workspace_id) as work:
            await work.items.add(item)
            await work.commit()
        return item


class ChangeItem:
    """Replaces an item's description. A place it already had isn't checked again: one deleted
    since must not stop a correction to the name."""

    def __init__(self, unit_of_work: UnitOfWorkFactory, locations: Locations, clock: Clock) -> None:
        self._unit_of_work = unit_of_work
        self._locations = locations
        self._clock = clock

    async def __call__(
        self, workspace_id: WorkspaceId, item_id: ItemId, details: ItemDetails
    ) -> Item:
        async with self._unit_of_work(workspace_id) as work:
            item = _found(await work.items.get_to_change(item_id))
            if details.location_id != item.location_id:
                await _check_location(self._locations, workspace_id, details)
            item.change(details, self._clock.now())
            await work.commit()
            return item


class CountItem:
    """Uses up or restocks a supply."""

    def __init__(self, unit_of_work: UnitOfWorkFactory, clock: Clock) -> None:
        self._unit_of_work = unit_of_work
        self._clock = clock

    async def __call__(self, workspace_id: WorkspaceId, item_id: ItemId, change: int) -> Item:
        async with self._unit_of_work(workspace_id) as work:
            item = _found(await work.items.get_to_change(item_id))
            item.count(change, self._clock.now())
            await work.commit()
            return item


class DeleteItem:
    """Deletes an item for good. Its files go with the nightly prune, as every orphan's do."""

    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._unit_of_work = unit_of_work

    async def __call__(self, workspace_id: WorkspaceId, item_id: ItemId) -> None:
        async with self._unit_of_work(workspace_id) as work:
            await work.items.remove(_found(await work.items.get_to_change(item_id)))
            await work.commit()


class ItemExists:
    """Whether the workspace has the item, for the files attached to it."""

    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._unit_of_work = unit_of_work

    async def __call__(self, workspace_id: WorkspaceId, item_id: ItemId) -> bool:
        async with self._unit_of_work(workspace_id) as work:
            return await work.items.get(item_id) is not None


def _found(item: Item | None) -> Item:
    if item is None:
        raise ItemNotFoundError
    return item


async def _check_location(
    locations: Locations, workspace_id: WorkspaceId, details: ItemDetails
) -> None:
    if details.location_id is not None and not await locations.exists(
        workspace_id, details.location_id
    ):
        raise LocationNotFoundError
