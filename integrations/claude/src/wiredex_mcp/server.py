"""The tools for parts and stock, and the entry point. No tool deletes a part."""

from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from wiredex_mcp import media, projects, workshop
from wiredex_mcp.api import Api, Json, Tree, WiredexError, split_path
from wiredex_mcp.app import api, categories, locations, server, tool
from wiredex_mcp.session import NotLoggedInError, base_url

type Values = dict[str, str | bool | None]
type FileKind = Literal["image", "datasheet", "pinout_diagram", "schematic", "other"]


class Unit(BaseModel):
    """One physical board, with what is printed on it, if anything."""

    serial: str | None = None
    mac: str | None = None


class Pin(BaseModel):
    number: str
    label: str
    type: Literal["power", "ground", "io", "input", "output", "analog", "nc", "other"]
    functions: list[str] = []
    voltage: str | None = None


@tool
def prepare_media(paths: list[str]) -> list[Json]:
    """Make photos, voice notes and videos usable. Do this first with any media.

    Photos become JPEGs and videos become stills: open every path under `view` with Read.
    Speech is transcribed on this machine, with the second each sentence starts at. The first
    transcription ever downloads the speech model (about 1.6 GB), so it can take minutes.
    """
    return [media.prepare(media.existing(path)) for path in paths]


@tool
def bench_overview() -> Json:
    """Every category and location. Read it before registering, to reuse what exists.

    `units` marks categories whose items are tracked one by one (boards).
    """
    wiredex = api()
    return {
        "wiredex": base_url(),
        "categories": categories(wiredex).listing(
            lambda node: {
                "parts": node["part_count"],
                "units": node["tracked_individually_resolved"],
                "mechanical": node["mechanical_resolved"],
            }
        ),
        "locations": locations(wiredex).listing(lambda node: {"code": node["code"]}),
    }


@tool
def category_fields(category: str) -> list[Json]:
    """The attributes parts in a category have: key, kind, unit, options, required."""
    wiredex = api()
    found = categories(wiredex).find(category)
    schema = wiredex.get(f"/catalog/categories/{found['id']}/schema")
    keys = ("key", "label", "kind", "unit", "options", "required")
    return [{key: field[key] for key in keys} for field in schema["attributes"]]


@tool
def find_parts(text: str) -> Json:
    """Parts whose name or part number contains the text. Use before registering a part."""
    wiredex = api()
    by_name = wiredex.get("/catalog/parts", q=text, page_size=25)
    groups = wiredex.get("/search", q=text, limit=10)["groups"]
    hits = [hit for group in groups if group["kind"] == "part" for hit in group["hits"]]
    return {"total_by_name": by_name["total"], "parts": by_name["items"], "search": hits}


@tool
def read_part(part_id: str) -> Json:
    """One part with its attributes, pins, stock per location, boards and attachments."""
    wiredex = api()
    part = wiredex.get(f"/catalog/parts/{part_id}")
    tracked = part["tracked_individually"]
    return {
        "part": part,
        "pins": wiredex.get(f"/catalog/parts/{part_id}/pinout")["pins"],
        "units": wiredex.get(f"/inventory/parts/{part_id}/units") if tracked else [],
        "stock": wiredex.get(f"/inventory/parts/{part_id}/stock"),
        "files": wiredex.get("/files/attachments", subject=f"part:{part_id}"),
    }


@tool
def create_location(path: str) -> Json:
    """Create a location by path, like `Lab / Cabinet A / Drawer 3`, with any missing parents."""
    wiredex = api()
    return _grow(wiredex, locations(wiredex), "/inventory/locations", path)


@tool
def create_category(path: str) -> Json:
    """Create a category by path, like `Sensors / Temperature`, with any missing parents."""
    wiredex = api()
    return _grow(wiredex, categories(wiredex), "/catalog/categories", path)


def _grow(wiredex: Api, tree: Tree, endpoint: str, path: str) -> Json:
    names = split_path(path)
    if not names:
        raise WiredexError("A path needs at least one name")
    node: Json | None = None
    created = []
    for name in names:
        parent = node["id"] if node else None
        node = tree.child(parent, name)
        if node is None:
            node = wiredex.post(endpoint, {"name": name, "parent_id": parent})
            tree.add(node)
            created.append(tree.path(node["id"]))
    assert node is not None  # noqa: S101 - there is at least one name
    return {"path": tree.path(node["id"]), "code": node.get("code"), "created": created}


@tool
def define_field(
    category: str,
    key: str,
    label: str,
    kind: Literal["number", "text", "enum", "bool"],
    unit: str | None = None,
    options: list[str] | None = None,
) -> Json:
    """Add an attribute to a category; its children inherit it. Numbers take an SI unit."""
    wiredex = api()
    found = categories(wiredex).find(category)
    body = {"key": key, "label": label, "kind": kind, "unit": unit, "options": options or []}
    created: Json = wiredex.post(f"/catalog/categories/{found['id']}/attributes", body)
    return created


@tool
def register_part(
    name: str,
    category: str,
    location: str | None = None,
    quantity: int | None = None,
    manufacturer: str | None = None,
    mpn: str | None = None,
    package: str | None = None,
    attributes: Values | None = None,
    photos: list[str] | None = None,
    allow_same_name: bool = False,
) -> Json:
    """Define a new part, with its first stock and photos.

    Category and location are paths, unique names or short codes that already exist. Give
    location and quantity together, or neither. In a `units` category each item gets its own
    code. Attribute values are text as engineers write it: `4k7`, `100n`, `3.3`.
    """
    wiredex = api()
    # Checked before anything is written, so a bad path can't leave a part without its photo.
    pictures = [(Path(path).stem, media.clean_photo(media.existing(path))) for path in photos or []]
    if not allow_same_name:
        _refuse_same_name(wiredex, name)
    body: Json = {
        "part": {
            "category_id": categories(wiredex).find(category)["id"],
            "name": name,
            "manufacturer": manufacturer,
            "mpn": mpn,
            "package": package,
            "attributes": attributes or {},
        },
        "stock": _stock(wiredex, location, quantity),
    }
    added: Json = wiredex.post("/inventory/quick-add", body)
    added["url"] = f"{base_url()}/parts/{added['part_id']}"
    added["photos"], added["photo_problems"] = _add_photos(wiredex, added["part_id"], pictures)
    return added


def _refuse_same_name(wiredex: Api, name: str) -> None:
    for part in wiredex.get("/catalog/parts", q=name, page_size=100)["items"]:
        if part["name"].casefold() == name.strip().casefold():
            raise WiredexError(
                f"{part['name']} is already registered (id {part['id']}). Use add_stock for more "
                "of it, or allow_same_name if it really is another part."
            )


def _stock(wiredex: Api, location: str | None, quantity: int | None) -> Json | None:
    if location is None and quantity is None:
        return None
    if location is None or quantity is None:
        raise WiredexError("Give both the location and the quantity, or neither")
    return {"location_id": locations(wiredex).find(location)["id"], "quantity": quantity}


def _add_photos(
    wiredex: Api, part_id: str, pictures: list[tuple[str, bytes]]
) -> tuple[int, list[str]]:
    """The part is saved by now: a photo that fails is reported, so nobody registers it twice."""
    problems = []
    for title, data in pictures:
        try:
            _upload(wiredex, part_id, "image", (title, f"{title}.jpg", data))
        except (WiredexError, NotLoggedInError) as error:
            problems.append(f"{title}: {error}")
    return len(pictures) - len(problems), problems


def _upload(wiredex: Api, part_id: str, kind: str, file: tuple[str, str, bytes]) -> Json:
    title, filename, data = file
    fields = {"subject": f"part:{part_id}", "kind": kind, "title": title[:120]}
    attached: Json = wiredex.upload(fields, filename, data)
    return attached


@tool
def attach_file(
    part_id: str, path: str, kind: FileKind = "image", title: str | None = None
) -> Json:
    """Attach a photo or a PDF datasheet on this machine to a part."""
    file = media.existing(path)
    is_photo = file.suffix.lower() in media.PHOTOS
    if not is_photo and file.suffix.lower() != ".pdf":
        raise WiredexError("Only photos and PDFs can be attached")
    data = media.clean_photo(file) if is_photo else file.read_bytes()
    filename = f"{file.stem}.jpg" if is_photo else file.name
    return _upload(api(), part_id, kind, (title or file.stem, filename, data))


@tool
def add_stock(
    part_id: str,
    location: str,
    quantity: int | None = None,
    units: list[Unit] | None = None,
    note: str | None = None,
) -> Json:
    """Receive more of a part that is already registered.

    Give `quantity` for parts that are counted, or `units`, one entry per board, for a part in
    a `units` category (an empty entry when nothing is printed on it).
    """
    if (quantity is None) == (not units):
        raise WiredexError("Give either a quantity or units")
    wiredex = api()
    body: Json = {"part_id": part_id, "location_id": locations(wiredex).find(location)["id"]}
    if units:
        body["units"] = [unit.model_dump() for unit in units]
        received: Json = wiredex.post("/inventory/units", body)
    else:
        received = wiredex.post("/inventory/receive", body | {"quantity": quantity, "note": note})
    return received


@tool
def label_unit(unit_id: str, serial: str | None = None, mac: str | None = None) -> Json:
    """Set the serial and MAC of one board. Both are replaced, so give both when it has both."""
    relabelled: Json = api().patch(f"/inventory/units/{unit_id}", {"serial": serial, "mac": mac})
    return relabelled


@tool
def remove_stock(
    part_id: str,
    location: str,
    quantity: int,
    reason: Literal["damaged", "lost", "correction"],
    note: str,
) -> Json:
    """Take parts out of stock outside a project: burned, lost, given away, used up.

    Confirm with the owner first. Say what happened in the note, and use `correction` when it
    was neither damaged nor lost. For parts that go into a project use reserve_parts and
    mark_built, and for a board tracked as a unit use retire_unit.
    """
    if quantity < 1:
        raise WiredexError("Give how many to remove, at least 1")
    wiredex = api()
    if wiredex.get(f"/catalog/parts/{part_id}")["tracked_individually"]:
        raise WiredexError("That part is tracked board by board: use retire_unit")
    place = locations(wiredex).find(location)["id"]
    lots = wiredex.get(f"/inventory/parts/{part_id}/stock")["breakdown"]
    lot = next((lot for lot in lots if lot["location"]["id"] == place), None)
    if lot is None or lot["available"] < quantity:
        free = lot["available"] if lot else 0
        raise WiredexError(f"Only {free} available there; what a project reserved doesn't count")
    # The API takes a recount, not a difference.
    counted = lot["on_hand"] - quantity
    body = {"part_id": part_id, "location_id": place, "counted": counted}
    left: Json = wiredex.post("/inventory/adjust", body | {"reason": reason, "note": note})
    return left


@tool
def retire_unit(unit_id: str, reason: Literal["damaged", "lost"]) -> Json:
    """Take one tracked board out of stock: burned or lost. Confirm with the owner first."""
    retired: Json = api().post(f"/inventory/units/{unit_id}/retire", {"reason": reason})
    return retired


@tool
def correct_part(
    part_id: str,
    name: str | None = None,
    category: str | None = None,
    manufacturer: str | None = None,
    mpn: str | None = None,
    package: str | None = None,
    attributes: Values | None = None,
) -> Json:
    """Change only what is given; the rest stays. An attribute set to null is removed."""
    wiredex = api()
    part = wiredex.get(f"/catalog/parts/{part_id}")
    # The API replaces the whole part, so what isn't changing is sent back as it was read.
    values = {key: value["value"] for key, value in part["attributes"].items()}
    values |= attributes or {}
    given = {"name": name, "manufacturer": manufacturer, "mpn": mpn, "package": package}
    body = {key: part[key] for key in (*given, "category_id", "minimum_stock")}
    body |= {key: value for key, value in given.items() if value is not None}
    body["attributes"] = {key: value for key, value in values.items() if value is not None}
    if category is not None:
        body["category_id"] = categories(wiredex).find(category)["id"]
    corrected: Json = wiredex.patch(f"/catalog/parts/{part_id}", body)
    return corrected


@tool
def set_pinout(part_id: str, pins: list[Pin]) -> Json:
    """Replace a part's whole pin table. Only from a datasheet or the board's own silkscreen."""
    if not pins:
        raise WiredexError("Give the pins; a pinout is cleared in the app")
    rows = [pin.model_dump() for pin in pins]
    saved = api().put(f"/catalog/parts/{part_id}/pinout", {"pins": rows})
    return {"pins": len(saved["pins"])}


def main() -> None:
    # Importing the modules is what registers their tools.
    assert projects  # noqa: S101
    assert workshop  # noqa: S101
    server.run("stdio")
