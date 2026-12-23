"""The tools for projects: what the stock allows, parts lists, builds and wiring.

A project has revisions (A, B...). A draft's parts list and wiring can change; reserving it
sets its parts aside, building it consumes them, and dismantling it returns them.
"""

from typing import Any, Literal

from pydantic import BaseModel, Field

from wiredex_mcp.api import Api, Json, WiredexError
from wiredex_mcp.app import api, categories, locations, tool
from wiredex_mcp.session import NotLoggedInError, base_url

PAGE = 100


class Line(BaseModel):
    """One part of a parts list."""

    part_id: str
    designators: str = Field(default="", description="`U1` or `R1-R4`; needed for wiring")
    quantity: int | None = Field(default=None, description="Only for a line without designators")
    notes: str | None = None


class Wire(BaseModel):
    """Pins joined together, on a net."""

    pins: str = Field(description="`U1.21, U2.3`: designator, a dot, the pin's number")
    name: str | None = Field(default=None, description="Short and upper-case: `SDA`, `GND`")
    color: (
        Literal["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey",
                "white", "pink"] | None
    ) = None  # fmt: skip
    notes: str | None = None


@tool
def stock_overview(category: str | None = None) -> Json:
    """Every part there is some of, by category, with how many are free to use.

    The start of any "what can I build" or "do I have" question. `available` leaves out what
    projects reserved. Consumables (wire, solder) have no count: `available` is null.
    """
    wiredex = api()
    tree = categories(wiredex)
    chosen = tree.find(category)["id"] if category else None
    consumable = {node["id"]: node["not_stocked_resolved"] for node in tree.nodes()}
    parts = _all_parts(wiredex, chosen)
    free = _available(wiredex, [part["id"] for part in parts])
    shelf: dict[str, list[Json]] = {}
    for part in parts:
        uncounted = consumable[part["category_id"]]
        if uncounted or free.get(part["id"], 0) > 0:
            available = None if uncounted else free[part["id"]]
            row = _brief(part) | {"available": available}
            shelf.setdefault(tree.path(part["category_id"]), []).append(row)
    listed = sum(len(rows) for rows in shelf.values())
    return {"parts": listed, "out_of_stock": len(parts) - listed, "by_category": shelf}


def _all_parts(wiredex: Api, category_id: str | None) -> list[Json]:
    parts: list[Json] = []
    page = 1
    while True:
        body = {"category_id": category_id, "sort": "name", "direction": "asc"}
        found = wiredex.post("/catalog/parts/search", body | {"page": page, "page_size": PAGE})
        parts += found["items"]
        # A page past the end answers the last one again, so the total decides, not the page.
        if page * PAGE >= found["total"]:
            return parts
        page += 1


def _available(wiredex: Api, part_ids: list[str]) -> dict[str, int]:
    """On hand less reserved, in a few requests however many parts there are."""
    free: dict[str, int] = {}
    for start in range(0, len(part_ids), PAGE):
        chunk = part_ids[start : start + PAGE]
        for total in wiredex.get("/inventory/parts/stock", part_id=chunk):
            free[total["part_id"]] = total["on_hand"]
    held = wiredex.get("/projects/holdings", limit=PAGE)
    if held["more"]:
        # Too many reserved parts for one answer: ask about each part there is some of.
        return {
            part_id: wiredex.get(f"/inventory/parts/{part_id}/stock")["available"]
            for part_id in free
        }
    for part in held["parts"]:
        if part["part_id"] in free:
            free[part["part_id"]] -= part["reserved"]
    return free


def _brief(part: Json) -> Json:
    """What tells one part from another, without the empty fields: there may be hundreds."""
    values = part["attributes"].items()
    details = {key: " ".join(filter(None, (v["display"], v["unit"]))) for key, v in values}
    row = {"id": part["id"], "name": part["name"], "mpn": part["mpn"], "package": part["package"]}
    return {key: value for key, value in (row | {"details": details}).items() if value}


@tool
def list_projects(text: str | None = None) -> Json:
    """The projects, newest activity first, and the drafts that are short of parts."""
    wiredex = api()
    found = wiredex.get("/projects", **({"q": text} if text else {}))
    short = wiredex.get("/projects/shortages", limit=PAGE)["revisions"]
    return {"projects": found, "short_drafts": short}


@tool
def read_project(project_id: str) -> Json:
    """A project with its revisions, their status and what each is for."""
    project: Json = api().get(f"/projects/{project_id}")
    return project | {"url": f"{base_url()}/projects/{project_id}"}


@tool
def read_revision(revision_id: str) -> Json:
    """A revision's parts list, what is missing from stock, and what it holds of the stock."""
    wiredex = api()
    return {
        "revision": wiredex.get(f"/projects/revisions/{revision_id}"),
        "parts_list": wiredex.get(f"/projects/revisions/{revision_id}/bom"),
        "build": wiredex.get(f"/projects/revisions/{revision_id}/lifecycle"),
    }


@tool
def create_project(
    name: str,
    description: str | None = None,
    tags: list[str] | None = None,
    parts: list[Line] | None = None,
) -> Json:
    """Create a project with its first draft and parts list. It takes nothing out of stock.

    The answer says what is short. Parts have to be registered; list any that aren't in the
    description, so what has to be bought is written down.
    """
    wiredex = api()
    _check_parts(wiredex, parts or [])
    body = {"name": name, "description": description, "tags": tags or []}
    project = wiredex.post("/projects", body)
    revision_id = project["latest_revision_id"]
    return {
        "project_id": project["id"],
        "revision_id": revision_id,
        "url": f"{base_url()}/projects/{project['id']}/revisions/{revision_id}",
        **_add_lines(wiredex, revision_id, parts or []),
    }


@tool
def update_project(
    project_id: str,
    name: str | None = None,
    description: str | None = None,
    tags: list[str] | None = None,
) -> Json:
    """Change a project's name, description or tags. What isn't given stays."""
    wiredex = api()
    project = wiredex.get(f"/projects/{project_id}")
    given = {"name": name, "description": description, "tags": tags}
    body = {key: project[key] if value is None else value for key, value in given.items()}
    updated: Json = wiredex.patch(f"/projects/{project_id}", body)
    return updated


@tool
def new_revision(project_id: str, copy_of: str | None = None, summary: str | None = None) -> Json:
    """Start a new draft of a project: empty, or a copy of a revision's parts and wiring.

    This is how a project that was already built or dismantled is changed or built again.
    """
    path = f"/projects/revisions/{copy_of}/fork" if copy_of else f"/projects/{project_id}/revisions"
    revision: Json = api().post(path, {"summary": summary})
    return revision


@tool
def add_project_parts(revision_id: str, parts: list[Line]) -> Json:
    """Add parts to a draft's parts list. The answer says what is short."""
    wiredex = api()
    _check_parts(wiredex, parts)
    return _add_lines(wiredex, revision_id, parts)


def _check_parts(wiredex: Api, lines: list[Line]) -> None:
    """Before anything is written, so a wrong id can't leave a project half made."""
    for part_id in {line.part_id for line in lines}:
        wiredex.get(f"/catalog/parts/{part_id}")


def _add_lines(wiredex: Api, revision_id: str, lines: list[Line]) -> Json:
    """The lines one by one, going on past a refused one: the project is already saved."""
    problems = []
    for line in lines:
        try:
            wiredex.post(f"/projects/revisions/{revision_id}/bom/lines", line.model_dump())
        except (WiredexError, NotLoggedInError) as error:
            problems.append(f"{line.designators or line.part_id}: {error}")
    report = wiredex.get(f"/projects/revisions/{revision_id}/bom")["report"]
    return {"added": len(lines) - len(problems), "line_problems": problems, "stock": report}


@tool
def change_project_part(revision_id: str, line_id: str, line: Line) -> Json:
    """Replace one line of a draft's parts list whole. Line ids are in read_revision."""
    path = f"/projects/revisions/{revision_id}/bom/lines/{line_id}"
    changed: Json = api().patch(path, line.model_dump())
    return changed


@tool
def remove_project_part(revision_id: str, line_id: str) -> str:
    """Take one line off a draft's parts list. Stock doesn't change."""
    api().delete(f"/projects/revisions/{revision_id}/bom/lines/{line_id}")
    return "Removed"


@tool
def reserve_parts(revision_id: str, unit_ids: list[str] | None = None) -> Json:
    """Set a draft's parts aside, so no other project counts on them. Confirm first.

    All or nothing: refused, with the report, when any part is short. The parts list and the
    wiring lock. `unit_ids` picks which boards to use; otherwise Wiredex picks.
    """
    return _step(revision_id, "reserve", {"units": unit_ids or []})


@tool
def cancel_reservation(revision_id: str) -> Json:
    """Free a reserved revision's parts and make it a draft again."""
    return _step(revision_id, "cancel", {})


@tool
def mark_built(revision_id: str) -> Json:
    """Consume a reserved revision's parts: they leave the stock. Confirm first.

    Only when the owner says it is physically built. A draft has to be reserved before.
    """
    return _step(revision_id, "build", {})


@tool
def dismantle(revision_id: str, location: str) -> Json:
    """Return a built revision's parts to one location. Confirm first: it can't be undone.

    Every part comes back. Afterwards use remove_stock for any that didn't survive.
    """
    place = locations(api()).find(location)["id"]
    return _step(revision_id, "dismantle", {"location_id": place})


def _step(revision_id: str, step: str, body: dict[str, Any]) -> Json:
    wiredex = api()
    wiredex.post(f"/projects/revisions/{revision_id}/{step}", body)
    held: Json = wiredex.get(f"/projects/revisions/{revision_id}/lifecycle")
    return held


@tool
def read_wiring(revision_id: str) -> Json:
    """A revision's nets, the problems found in them, and the pins of each part on its list.

    Read it before wiring: pins are named by their number here. `findings` includes voltage
    mismatches and pins used twice. A part with `has_pinout` false isn't checked.
    """
    wiring: Json = api().get(f"/projects/revisions/{revision_id}/netlist")
    return wiring


@tool
def wire(revision_id: str, wires: list[Wire]) -> Json:
    """Connect pins in a draft, all of the wires or none. Naming an existing net adds to it.

    Read `findings` in the answer and tell the owner about every error and warning.
    """
    rows = {"rows": [row.model_dump() for row in wires]}
    wiring: Json = api().post(f"/projects/revisions/{revision_id}/netlist/paste", rows)
    return {key: wiring[key] for key in ("summary", "findings", "nets")}


@tool
def remove_net(revision_id: str, net_id: str) -> str:
    """Take one net off a draft's wiring, to wire it again another way."""
    api().delete(f"/projects/revisions/{revision_id}/netlist/nets/{net_id}")
    return "Removed"
