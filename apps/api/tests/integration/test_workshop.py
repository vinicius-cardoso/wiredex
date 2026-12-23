"""The workshop against Postgres: saved and read back, isolated by workspace, with a place
checked in inventory, files of its own, and gone when the workspace is wiped."""

from collections.abc import AsyncIterator
from uuid import uuid7

import pytest
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from wiredex.bootstrap.database import create_engine, create_session_factory
from wiredex.bootstrap.inventory import inventory_use_cases
from wiredex.bootstrap.settings import Environment, Settings
from wiredex.bootstrap.wipe import wipe_workspace
from wiredex.bootstrap.workshop import item_exists, workshop_use_cases
from wiredex.inventory.application.ports import NewLocation
from wiredex.inventory.domain.values import LocationName
from wiredex.inventory.domain.values import WorkspaceId as InventoryWorkspaceId
from wiredex.workshop.domain.item import (
    Access,
    ItemDetails,
    ItemNotFoundError,
    LocationId,
    LocationNotFoundError,
    Section,
    WorkspaceId,
)

pytestmark = [pytest.mark.integration, pytest.mark.anyio]

MINE = WorkspaceId(uuid7())
OTHER = WorkspaceId(uuid7())


@pytest.fixture
async def admin(migrated_database_url: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(migrated_database_url)
    yield engine
    async with engine.begin() as connection:
        await connection.execute(text("TRUNCATE workshop_items, locations CASCADE"))
    await engine.dispose()


@pytest.fixture
def settings(app_database_url: str) -> Settings:
    return Settings(environment=Environment.TEST, database_url=SecretStr(app_database_url))


@pytest.fixture
async def app(
    settings: Settings,
    admin: AsyncEngine,  # noqa: ARG001  the owner empties the tables once the test ends
) -> AsyncIterator[AsyncEngine]:
    engine = create_engine(settings)
    yield engine
    await engine.dispose()


async def test_an_item_is_kept_whole_and_only_for_its_workspace(app: AsyncEngine) -> None:
    sessions = create_session_factory(app)
    workshop = workshop_use_cases(sessions)
    drawer = await inventory_use_cases(sessions).create_location(
        InventoryWorkspaceId(MINE), NewLocation(LocationName("Drawer"), None)
    )
    details = ItemDetails(
        Section.SUPPLY,
        "Solder wire",
        brand="Best",
        model="63/37",
        quantity=3,
        location_id=LocationId(drawer.id),
        access=Access.COMPANY,
        notes="0.5 mm",
    )
    item = await workshop.add_item(MINE, details)
    await workshop.add_item(MINE, ItemDetails(Section.TOOL, "Pliers"))

    assert (await workshop.get_item(MINE, item.id)).details == details
    assert (await workshop.count_item(MINE, item.id, -2)).quantity == 1
    assert [found.name for found in await workshop.list_items(MINE, Section.TOOL)] == ["Pliers"]
    assert len(await workshop.list_items(MINE, None)) == 2
    assert await workshop.list_items(OTHER, None) == []
    assert not await item_exists(sessions)(OTHER, item.id)
    with pytest.raises(ItemNotFoundError):
        await workshop.delete_item(OTHER, item.id)
    # A place of another workspace is no place.
    with pytest.raises(LocationNotFoundError):
        await workshop.add_item(OTHER, details)

    changed = ItemDetails(Section.MACHINE, "Solder pot")
    assert (await workshop.change_item(MINE, item.id, changed)).details == changed
    await workshop.delete_item(MINE, item.id)
    assert not await item_exists(sessions)(MINE, item.id)


async def test_an_item_takes_files(app: AsyncEngine, admin: AsyncEngine) -> None:
    item = await workshop_use_cases(create_session_factory(app)).add_item(
        MINE, ItemDetails(Section.TOOL, "Pliers")
    )
    # The CHECK migration 0030 widened.
    async with admin.begin() as connection:
        accepted = await connection.scalar(
            text(
                "SELECT pg_get_constraintdef(oid) LIKE '%workshop_item%' FROM pg_constraint"
                " WHERE conname = 'ck_attachments_subject_kind'"
            )
        )
    assert accepted
    assert item.quantity == 1


async def test_wiping_a_workspace_empties_its_workshop_alone(
    app: AsyncEngine, settings: Settings
) -> None:
    workshop = workshop_use_cases(create_session_factory(app))
    await workshop.add_item(MINE, ItemDetails(Section.TOOL, "Pliers"))
    await workshop.add_item(OTHER, ItemDetails(Section.TOOL, "Hammer"))

    await wipe_workspace(settings, MINE)

    assert await workshop.list_items(MINE, None) == []
    assert len(await workshop.list_items(OTHER, None)) == 1
