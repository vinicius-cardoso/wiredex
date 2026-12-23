"""Tools, supplies and machines: what an item is, what only a supply does, and the wire."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import TypeAliasType, get_args
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from support.workshop import InMemoryWorkshop
from wiredex.workshop.api.router import WorkshopUseCases, create_router
from wiredex.workshop.api.schemas import AccessName, SectionName
from wiredex.workshop.application.items import (
    AddItem,
    ChangeItem,
    CountItem,
    DeleteItem,
    GetItem,
    ListItems,
)
from wiredex.workshop.domain.item import (
    Access,
    ItemDetails,
    Section,
    WorkshopError,
    WorkspaceId,
)

BENCH = WorkspaceId(uuid7())
OTHER = WorkspaceId(uuid7())
LATER = datetime(2026, 12, 24, 9, tzinfo=UTC)
ITEMS = "/api/workshop/items"


class FixedClock:
    def now(self) -> datetime:
        return LATER


class Ids:
    def new_id(self) -> UUID:
        return uuid7()


@pytest.fixture
def store() -> InMemoryWorkshop:
    return InMemoryWorkshop()


@pytest.fixture
def client(store: InMemoryWorkshop) -> TestClient:
    work = store.for_workspace
    use_cases = WorkshopUseCases(
        list_items=ListItems(work),
        get_item=GetItem(work),
        add_item=AddItem(work, store, FixedClock(), Ids()),
        change_item=ChangeItem(work, store, FixedClock()),
        count_item=CountItem(work, FixedClock()),
        delete_item=DeleteItem(work),
    )

    async def bench(request: Request) -> WorkspaceId:  # noqa: ARG001
        return BENCH

    app = FastAPI()
    app.include_router(create_router(use_cases, bench), prefix="/api")
    return TestClient(app)


@pytest.mark.parametrize(("name", "enum"), [(SectionName, Section), (AccessName, Access)])
def test_the_wire_names_every_choice(name: TypeAliasType, enum: type[StrEnum]) -> None:
    assert list(get_args(name.__value__)) == [member.value for member in enum]


def test_a_description_is_tidied() -> None:
    details = ItemDetails(
        Section.TOOL, "  Needle-nose   pliers ", brand=" ", model=" X1 ", notes=" a\r\nb "
    )

    assert details.name == "Needle-nose pliers"
    assert (details.brand, details.model, details.notes) == (None, "X1", "a\nb")


def test_a_description_that_isnt_one_is_refused() -> None:
    with pytest.raises(WorkshopError, match="needs a name"):
        ItemDetails(Section.TOOL, "  ")
    with pytest.raises(WorkshopError, match="at most 120"):
        ItemDetails(Section.TOOL, "x" * 121)
    with pytest.raises(WorkshopError, match="at most 4000"):
        ItemDetails(Section.TOOL, "x", notes="n" * 4001)
    with pytest.raises(WorkshopError, match="from 0"):
        ItemDetails(Section.TOOL, "x", quantity=-1)


def test_an_item_is_added_read_changed_and_deleted(
    client: TestClient, store: InMemoryWorkshop
) -> None:
    drawer = uuid7()
    store.places.add(drawer)
    body = {
        "section": "machine",
        "name": "Laser cutter",
        "brand": "Visutec",
        "model": "6090",
        "location_id": str(drawer),
        "access": "company",
    }

    added = client.post(ITEMS, json=body)
    assert added.status_code == 201
    item = added.json()
    assert item["quantity"] == 1
    assert {key: item[key] for key in body} == body
    path = f"{ITEMS}/{item['id']}"
    assert client.get(path).json() == item

    # The place is gone since: correcting the notes still works, and a new unknown one doesn't.
    store.places.clear()
    changed = client.put(path, json={**body, "notes": "Uses LightBurn"})
    assert changed.json()["notes"] == "Uses LightBurn"
    moved = client.put(path, json={**body, "location_id": str(uuid7())})
    assert moved.status_code == 422
    assert "location" in moved.json()["detail"]

    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404


def test_each_section_lists_its_own_items_by_name(
    client: TestClient, store: InMemoryWorkshop
) -> None:
    store.hold(BENCH, "tweezers")
    store.hold(BENCH, "Pliers")
    store.hold(BENCH, "Glue", Section.SUPPLY)
    store.hold(OTHER, "Hammer")

    tools = client.get(ITEMS, params={"section": "tool"}).json()
    assert [item["name"] for item in tools] == ["Pliers", "tweezers"]
    assert len(client.get(ITEMS).json()) == 3
    assert client.get(ITEMS, params={"section": "part"}).status_code == 422


def test_a_supply_is_used_up_and_restocked(client: TestClient, store: InMemoryWorkshop) -> None:
    glue = store.hold(BENCH, "Glue", Section.SUPPLY)
    count = f"{ITEMS}/{glue.id}/count"

    assert client.post(count, json={"change": 4}).json()["quantity"] == 5
    assert client.post(count, json={"change": -5}).json()["quantity"] == 0
    refused = client.post(count, json={"change": -1})
    assert refused.status_code == 409
    assert "only 0 left" in refused.json()["detail"]


@pytest.mark.parametrize("section", [Section.TOOL, Section.MACHINE])
def test_a_tool_and_a_machine_are_never_used_up(
    client: TestClient, store: InMemoryWorkshop, section: Section
) -> None:
    item = store.hold(BENCH, "Printer", section)

    refused = client.post(f"{ITEMS}/{item.id}/count", json={"change": -1})

    assert refused.status_code == 409
    assert item.quantity == 1
    assert store.commits == 0


def test_another_workspaces_item_isnt_there(client: TestClient, store: InMemoryWorkshop) -> None:
    path = f"{ITEMS}/{store.hold(OTHER, 'Hammer').id}"

    assert client.get(path).status_code == 404
    assert client.put(path, json={"section": "tool", "name": "Mine"}).status_code == 404
    assert client.post(f"{path}/count", json={"change": 1}).status_code == 404
    assert client.delete(path).status_code == 404
