"""The tools for the workshop: tools, supplies and machines, which are never parts.

A part goes into a project; these don't, so nothing here reserves them or touches the stock.
"""

from pathlib import Path
from typing import Literal

from wiredex_mcp import media
from wiredex_mcp.api import Api, Json, WiredexError
from wiredex_mcp.app import api, locations, tool
from wiredex_mcp.session import NotLoggedInError, base_url

type Section = Literal["tool", "supply", "machine"]
type Access = Literal["owned", "company"]

ITEMS = "/workshop/items"
TABS = {"tool": "tools", "supply": "supplies", "machine": "machines"}


@tool
def workshop_items(section: Section | None = None) -> list[Json]:
    """The owner's tools, supplies and machines, apart from their parts.

    Read it before registering one, and to answer what they can solder, cut or print with.
    `access` is `company` for one they may use but don't own.
    """
    wiredex = api()
    asked = {} if section is None else {"section": section}
    tree = locations(wiredex)
    known = {node["id"] for node in tree.nodes()}
    return [
        item
        | {"location": tree.path(item["location_id"]) if item["location_id"] in known else None}
        for item in wiredex.get(ITEMS, **asked)
    ]


@tool
def register_workshop_item(
    section: Section,
    name: str,
    brand: str | None = None,
    model: str | None = None,
    quantity: int = 1,
    location: str | None = None,
    access: Access = "owned",
    notes: str | None = None,
    photos: list[str] | None = None,
    allow_same_name: bool = False,
) -> Json:
    """Add a tool, a supply or a machine. Use it, not register_part, for anything that isn't
    built into a project.

    A tool is held in the hand (pliers, soldering iron); a supply runs out (solder, glue,
    tape); a machine does the work or measures it (printer, laser, multimeter, power supply).
    """
    wiredex = api()
    # Checked before anything is written, so a bad path can't leave an item without its photo.
    pictures = [(Path(path).stem, media.clean_photo(media.existing(path))) for path in photos or []]
    if not allow_same_name:
        _refuse_same_name(wiredex, section, name)
    place = None if location is None else locations(wiredex).find(location)["id"]
    body = {
        "section": section,
        "name": name,
        "brand": brand,
        "model": model,
        "quantity": quantity,
        "location_id": place,
        "access": access,
        "notes": notes,
    }
    added: Json = wiredex.post(ITEMS, body)
    added["url"] = f"{base_url()}/workshop/{TABS[section]}/{added['id']}"
    added["photo_problems"] = _add_photos(wiredex, added["id"], pictures)
    return added


@tool
def correct_workshop_item(
    item_id: str,
    section: Section | None = None,
    name: str | None = None,
    brand: str | None = None,
    model: str | None = None,
    quantity: int | None = None,
    location: str | None = None,
    access: Access | None = None,
    notes: str | None = None,
    photos: list[str] | None = None,
) -> Json:
    """Change only what is given; the rest stays. Photos are added to the ones it has."""
    wiredex = api()
    pictures = [(Path(path).stem, media.clean_photo(media.existing(path))) for path in photos or []]
    item = wiredex.get(f"{ITEMS}/{item_id}")
    given = {
        "section": section,
        "name": name,
        "brand": brand,
        "model": model,
        "quantity": quantity,
        "location_id": None if location is None else locations(wiredex).find(location)["id"],
        "access": access,
        "notes": notes,
    }
    # The API replaces the whole description, so what isn't changing is sent back as it was.
    body = {key: item[key] if value is None else value for key, value in given.items()}
    corrected: Json = wiredex.put(f"{ITEMS}/{item_id}", body)
    corrected["photo_problems"] = _add_photos(wiredex, item_id, pictures)
    return corrected


@tool
def count_supply(item_id: str, change: int) -> Json:
    """Use up a supply (a negative change) or restock it (a positive one). Supplies only."""
    counted: Json = api().post(f"{ITEMS}/{item_id}/count", {"change": change})
    return counted


def _refuse_same_name(wiredex: Api, section: Section, name: str) -> None:
    for item in wiredex.get(ITEMS, section=section):
        if item["name"].casefold() == " ".join(name.split()).casefold():
            raise WiredexError(
                f"{item['name']} is already there (id {item['id']}). Use correct_workshop_item, "
                "or allow_same_name if it really is another one."
            )


def _add_photos(wiredex: Api, item_id: str, pictures: list[tuple[str, bytes]]) -> list[str]:
    """The item is saved by now: a photo that fails is reported, so nobody adds it twice."""
    problems = []
    for title, data in pictures:
        fields = {"subject": f"workshop_item:{item_id}", "kind": "image", "title": title[:120]}
        try:
            wiredex.upload(fields, f"{title}.jpg", data)
        except (WiredexError, NotLoggedInError) as error:
            problems.append(f"{title}: {error}")
    return problems
