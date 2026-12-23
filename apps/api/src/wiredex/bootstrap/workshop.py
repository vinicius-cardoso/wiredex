"""Wire the workshop module: tools, supplies and machines over Postgres, with inventory
answering whether a location exists."""

from collections.abc import Callable

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from wiredex.inventory.domain.values import LocationId as InventoryLocationId
from wiredex.inventory.domain.values import WorkspaceId as InventoryWorkspaceId
from wiredex.inventory.infrastructure.unit_of_work import SqlInventoryUnitOfWork
from wiredex.shared_kernel.infrastructure.clock import SystemClock
from wiredex.shared_kernel.infrastructure.ids import Uuid7Generator
from wiredex.workshop.api.router import WorkshopUseCases
from wiredex.workshop.application.items import (
    AddItem,
    ChangeItem,
    CountItem,
    DeleteItem,
    GetItem,
    ItemExists,
    ListItems,
)
from wiredex.workshop.domain.item import LocationId, WorkspaceId
from wiredex.workshop.infrastructure.unit_of_work import SqlWorkshopUnitOfWork

type SessionFactory = async_sessionmaker[AsyncSession]


class InventoryLocations:
    """The workshop's `Locations` over inventory's tree, read in a transaction of its own."""

    def __init__(self, session_factory: SessionFactory) -> None:
        self._session_factory = session_factory

    async def exists(self, workspace_id: WorkspaceId, location_id: LocationId) -> bool:
        scope = InventoryWorkspaceId(workspace_id)
        async with SqlInventoryUnitOfWork(self._session_factory, scope) as work:
            return await work.locations.get(InventoryLocationId(location_id)) is not None


def workshop_use_cases(session_factory: SessionFactory) -> WorkshopUseCases:
    work = _unit_of_work(session_factory)
    locations = InventoryLocations(session_factory)
    clock = SystemClock()
    return WorkshopUseCases(
        list_items=ListItems(work),
        get_item=GetItem(work),
        add_item=AddItem(work, locations, clock, Uuid7Generator()),
        change_item=ChangeItem(work, locations, clock),
        count_item=CountItem(work, clock),
        delete_item=DeleteItem(work),
    )


def item_exists(session_factory: SessionFactory) -> ItemExists:
    """Whether an item is there, for the files attached to it."""
    return ItemExists(_unit_of_work(session_factory))


def _unit_of_work(
    session_factory: SessionFactory,
) -> Callable[[WorkspaceId], SqlWorkshopUnitOfWork]:
    return lambda workspace_id: SqlWorkshopUnitOfWork(session_factory, workspace_id)
