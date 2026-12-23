"""A category the owner made a tab: its own entry in the web's navigation, never inherited."""

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from support.catalog import BENCH, World
from wiredex.catalog.api.router import create_router
from wiredex.catalog.domain.values import WorkspaceId

CATEGORIES = "/api/catalog/categories"


async def the_bench(_request: Request) -> WorkspaceId:
    return BENCH


@pytest.fixture
def world() -> World:
    return World()


@pytest.fixture
def client(world: World) -> TestClient:
    app = FastAPI()
    app.include_router(create_router(world.catalog_use_cases(), the_bench), prefix="/api")
    return TestClient(app)


def test_a_category_becomes_a_tab_without_making_its_children_tabs(
    client: TestClient, world: World
) -> None:
    body = client.patch(f"{CATEGORIES}/{world.passives.id}", json={"shown_as_tab": True}).json()
    assert body["shown_as_tab"] is True

    tree = {node["name"]: node["shown_as_tab"] for node in client.get(CATEGORIES).json()}
    assert tree["Passives"] is True
    assert tree["Resistors"] is False


@pytest.mark.parametrize("body", [{"name": "Networks"}, {"name": "Networks", "shown_as_tab": None}])
def test_a_patch_that_says_nothing_of_the_tab_leaves_it_alone(
    client: TestClient, world: World, body: dict[str, str | None]
) -> None:
    world.resistors.shown_as_tab = True
    answer = client.patch(f"{CATEGORIES}/{world.resistors.id}", json=body)
    assert answer.json()["shown_as_tab"] is True


@pytest.mark.anyio
async def test_showing_a_tab_twice_commits_once() -> None:
    world = World()
    await world.show_category_as_tab(BENCH, world.passives.id, True)
    await world.show_category_as_tab(BENCH, world.passives.id, True)
    assert world.catalog.commits == 1

    view = await world.show_category_as_tab(BENCH, world.passives.id, False)
    assert view.category.shown_as_tab is False
    assert world.catalog.commits == 2
