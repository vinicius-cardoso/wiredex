import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ToolError
from PIL import Image

from wiredex_mcp import workshop
from wiredex_mcp.api import Api, Json

SHELF = {"id": "shelf", "parent_id": None, "name": "Shelf", "code": "WX-L-0001"}


def item(**given: Any) -> Json:
    held = {"id": "i1", "section": "tool", "name": "Pliers", "brand": None, "model": None,
            "quantity": 1, "location_id": "shelf", "access": "owned", "notes": "blue"}  # fmt: skip
    return held | given


@pytest.fixture
def seen(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    requests: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        path = request.url.path.removeprefix("/api")
        if path == "/inventory/locations":
            return httpx.Response(200, json=[SHELF])
        if path == "/files/attachments":
            return httpx.Response(409, json={"detail": "the quota is full"})
        if path == "/workshop/items" and request.method == "GET":
            return httpx.Response(200, json=[item(), item(id="i2", location_id="gone")])
        sent = json.loads(request.content) if request.content else {}
        return httpx.Response(200, json=item() | sent)

    client = httpx.Client(base_url="http://localhost/api", transport=httpx.MockTransport(answer))
    monkeypatch.setattr(workshop, "api", lambda: Api(client))
    return requests


def test_items_come_with_their_place(seen: list[httpx.Request]) -> None:
    found = workshop.workshop_items("tool")

    assert [entry["location"] for entry in found] == ["Shelf", None]
    assert seen[-1].url.params["section"] == "tool"


def test_an_item_is_added_and_a_failed_photo_is_reported(
    seen: list[httpx.Request], tmp_path: Path
) -> None:
    photo = tmp_path / "laser.jpg"
    Image.new("RGB", (8, 8)).save(photo)

    added = workshop.register_workshop_item(
        "machine", "Laser", location="Shelf", access="company", photos=[str(photo)]
    )

    sent = next(json.loads(r.content) for r in seen if r.url.path.endswith("/workshop/items")
                and r.method == "POST")  # fmt: skip
    assert (sent["location_id"], sent["access"], sent["quantity"]) == ("shelf", "company", 1)
    assert added["url"].endswith("/workshop/machines/i1")
    assert added["photo_problems"] == ["laser: Wiredex refused (409): the quota is full"]
    assert b"workshop_item:i1" in seen[-1].content


def test_the_same_name_is_refused(seen: list[httpx.Request]) -> None:
    with pytest.raises(ToolError, match="already there"):
        workshop.register_workshop_item("tool", " pliers ")
    assert all(request.method == "GET" for request in seen)


def test_a_correction_keeps_the_rest(seen: list[httpx.Request]) -> None:
    corrected = workshop.correct_workshop_item("i1", quantity=0)

    assert seen[-1].method == "PUT"
    assert (corrected["quantity"], corrected["notes"], corrected["location_id"]) == (
        0,
        "blue",
        "shelf",
    )


def test_a_supply_is_counted(seen: list[httpx.Request]) -> None:
    workshop.count_supply("i1", -1)

    assert seen[-1].url.path.endswith("/i1/count")
    assert json.loads(seen[-1].content) == {"change": -1}
