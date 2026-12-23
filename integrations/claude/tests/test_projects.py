import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from wiredex_mcp import projects, server
from wiredex_mcp.api import Api, Json

type Answers = dict[tuple[str, str], Any]
type Bench = Callable[[Answers], list[httpx.Request]]

SHELF = {"id": "shelf", "parent_id": None, "name": "Shelf", "code": "WX-L-0001"}


@pytest.fixture
def bench(monkeypatch: pytest.MonkeyPatch) -> Bench:
    """A Wiredex that gives these answers, and 409 to anything else."""

    def start(answers: Answers) -> list[httpx.Request]:
        seen: list[httpx.Request] = []

        def answer(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            body = answers.get((request.method, request.url.path.removeprefix("/api")))
            if body is None:
                return httpx.Response(409, json={"detail": "refused"})
            return httpx.Response(200, json=body(request) if callable(body) else body)

        transport = httpx.MockTransport(answer)
        client = httpx.Client(base_url="http://localhost/api", transport=transport)
        for module in (server, projects):
            monkeypatch.setattr(module, "api", lambda: Api(client))
        return seen

    return start


def writes(seen: list[httpx.Request]) -> list[tuple[str, Any]]:
    return [(r.url.path.removeprefix("/api"), json.loads(r.content)) for r in seen
            if r.method != "GET" and not r.url.path.endswith("/search")]  # fmt: skip


def part(number: int, category: str = "chips") -> Json:
    return {"id": f"p{number}", "category_id": category, "name": f"Part {number}", "mpn": None,
            "package": None, "attributes": {"vcc": {"display": "3.3", "unit": "V"}}}  # fmt: skip


def stocked(parts: list[Json], more: int = 0) -> Answers:
    def page(request: httpx.Request) -> Json:
        asked = json.loads(request.content)
        start = (asked["page"] - 1) * asked["page_size"]
        return {"total": len(parts), "items": parts[start : start + asked["page_size"]]}

    def totals(request: httpx.Request) -> list[Json]:
        ids = request.url.params.get_list("part_id")
        return [{"part_id": id_, "on_hand": 5} for id_ in ids if id_ not in ("p2", "p3")]

    return {
        ("GET", "/catalog/categories"): [
            {"id": "chips", "parent_id": None, "name": "Chips", "not_stocked_resolved": False},
            {"id": "wire", "parent_id": None, "name": "Wire", "not_stocked_resolved": True},
        ],
        ("POST", "/catalog/parts/search"): page,
        ("GET", "/inventory/parts/stock"): totals,
        ("GET", "/projects/holdings"): {"parts": [{"part_id": "p1", "reserved": 2}], "more": more},
        ("GET", "/inventory/parts/p1/stock"): {"available": 1},
    }


def test_the_overview_counts_what_is_free_and_leaves_out_what_is_gone(bench: Bench) -> None:
    bench(stocked([part(1), part(2), part(3, "wire")]))
    overview = projects.stock_overview()
    assert (overview["parts"], overview["out_of_stock"]) == (2, 1)
    assert overview["by_category"] == {
        "Chips": [{"id": "p1", "name": "Part 1", "details": {"vcc": "3.3 V"}, "available": 3}],
        "Wire": [{"id": "p3", "name": "Part 3", "details": {"vcc": "3.3 V"}, "available": None}],
    }


def test_the_overview_reads_every_page_once(bench: Bench) -> None:
    bench(stocked([part(number) for number in range(10, 260)]))
    rows = projects.stock_overview()["by_category"]["Chips"]
    assert len({row["id"] for row in rows}) == len(rows) == 250


def test_with_many_reservations_each_part_is_asked_about(bench: Bench) -> None:
    bench(stocked([part(1)], more=3))
    assert projects.stock_overview()["by_category"]["Chips"][0]["available"] == 1


def test_a_project_with_an_unknown_part_is_never_created(bench: Bench) -> None:
    seen = bench({("GET", "/catalog/parts/p1"): part(1)})
    with pytest.raises(Exception, match="refused"):
        projects.create_project(
            "Weather", parts=[projects.Line(part_id=id_) for id_ in ("p1", "x")]
        )
    assert writes(seen) == []


def test_a_refused_line_is_reported_with_the_project_that_was_saved(bench: Bench) -> None:
    bench({
        ("GET", "/catalog/parts/p1"): part(1),
        ("POST", "/projects"): {"id": "w", "latest_revision_id": "a"},
        ("GET", "/projects/revisions/a/bom"): {"report": {"parts": []}},
    })  # fmt: skip
    made = projects.create_project("W", parts=[projects.Line(part_id="p1", designators="U1")])
    assert (made["project_id"], made["added"]) == ("w", 0)
    assert made["line_problems"] == ["U1: Wiredex refused (409): refused"]


def test_updating_a_project_keeps_what_is_not_given(bench: Bench) -> None:
    project = {"id": "w", "name": "Weather", "description": "Old", "tags": ["esp32"]}
    seen = bench({("GET", "/projects/w"): project, ("PATCH", "/projects/w"): project})
    projects.update_project("w", description="New")
    assert writes(seen) == [
        ("/projects/w", {"name": "Weather", "description": "New", "tags": ["esp32"]})
    ]


def lot(on_hand: int, reserved: int, *, tracked: bool = False) -> Answers:
    free = on_hand - reserved
    row = {"location": SHELF, "on_hand": on_hand, "reserved": reserved, "available": free}
    return {
        ("GET", "/catalog/parts/p1"): part(1) | {"tracked_individually": tracked},
        ("GET", "/inventory/locations"): [SHELF],
        ("GET", "/inventory/parts/p1/stock"): {"breakdown": [row]},
        ("POST", "/inventory/adjust"): {"on_hand": 0},
    }


def test_removing_stock_recounts_the_lot(bench: Bench) -> None:
    seen = bench(lot(on_hand=5, reserved=2))
    server.remove_stock("p1", "Shelf", 3, "damaged", "burned")
    assert writes(seen) == [
        ("/inventory/adjust", {"part_id": "p1", "location_id": "shelf", "counted": 2,
                               "reason": "damaged", "note": "burned"})
    ]  # fmt: skip


@pytest.mark.parametrize(
    ("answers", "quantity", "why"),
    [
        (lot(5, 2), 4, "Only 3"),
        (lot(5, 0), 0, "at least 1"),
        (lot(5, 0, tracked=True), 1, "retire"),
    ],
)
def test_stock_that_cannot_go_stays(
    bench: Bench, answers: Answers, quantity: int, why: str
) -> None:
    seen = bench(answers)
    with pytest.raises(Exception, match=why):
        server.remove_stock("p1", "Shelf", quantity, "lost", "gone")
    assert writes(seen) == []
