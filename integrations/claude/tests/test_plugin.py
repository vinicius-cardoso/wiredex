import json
import stat
import wave
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image

from wiredex_mcp import media, projects, server, session
from wiredex_mcp.api import Api, Json, Tree, WiredexError

NODES: list[Json] = [
    {"id": "lab", "parent_id": None, "name": "Lab", "code": "WX-L-0001"},
    {"id": "a", "parent_id": "lab", "name": "Cabinet A", "code": "WX-L-0002"},
    {"id": "a3", "parent_id": "a", "name": "Drawer 3", "code": "WX-L-0003"},
    {"id": "b", "parent_id": "lab", "name": "Cabinet B", "code": "WX-L-0004"},
    {"id": "b3", "parent_id": "b", "name": "Drawer 3", "code": "WX-L-0005"},
    {"id": "box", "parent_id": "b", "name": "Blue box", "code": "WX-L-0006"},
]
CATEGORIES: list[Json] = [{"id": "sensors", "parent_id": None, "name": "Sensors"}]


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    """A Wiredex with one part, `BME280`, where any upload fails."""
    seen: list[httpx.Request] = []
    part = {
        "id": "p1", "name": "BME280", "manufacturer": "Bosch", "mpn": None, "package": "LGA",
        "category_id": "sensors", "minimum_stock": 2,
        "attributes": {"vcc": {"value": "3.3"}, "bus": {"value": "I2C"}},
    }  # fmt: skip
    answers: dict[tuple[str, str], Any] = {
        ("GET", "/api/catalog/categories"): CATEGORIES,
        ("GET", "/api/inventory/locations"): NODES,
        ("GET", "/api/catalog/parts"): {"total": 1, "items": [part]},
        ("GET", "/api/catalog/parts/p1"): part,
        ("PATCH", "/api/catalog/parts/p1"): part,
        ("POST", "/api/inventory/quick-add"): {"part_id": "p2", "name": "x", "units": []},
        ("POST", "/api/inventory/locations"): NODES[0] | {"id": "new", "name": "Shelf"},
    }

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        body = answers.get((request.method, request.url.path))
        return (
            httpx.Response(200, json=body) if body else httpx.Response(507, json={"detail": "no"})
        )

    client = httpx.Client(base_url="http://localhost/api", transport=httpx.MockTransport(answer))
    for module in (server, projects):
        monkeypatch.setattr(module, "api", lambda: Api(client))
    return seen


def writes(calls: list[httpx.Request]) -> list[httpx.Request]:
    return [call for call in calls if call.method != "GET"]


@pytest.mark.parametrize(
    ("text", "found"),
    [("lab/cabinet a / drawer 3", "a3"), ("Blue Box", "box"), ("wx-l-0005", "b3"),
     ("Cabinet B / Drawer 3", "b3")],
)  # fmt: skip
def test_a_location_is_found_by_path_name_or_code(text: str, found: str) -> None:
    assert Tree(NODES, "location").find(text)["id"] == found


@pytest.mark.parametrize("text", ["Drawer 3", "Drawer 9", ""])
def test_an_ambiguous_or_unknown_location_is_refused(text: str) -> None:
    with pytest.raises(WiredexError):
        Tree(NODES, "location").find(text)


def test_registering_a_name_twice_is_refused_before_writing(calls: list[httpx.Request]) -> None:
    with pytest.raises(Exception, match="already registered"):
        server.register_part("bme280", "Sensors")
    assert writes(calls) == []


def test_a_missing_photo_is_refused_before_writing(calls: list[httpx.Request]) -> None:
    with pytest.raises(Exception, match="no file"):
        server.register_part("DHT22", "Sensors", photos=["/nowhere.jpg"])
    assert calls == []


def test_a_quantity_needs_a_location(calls: list[httpx.Request]) -> None:
    with pytest.raises(Exception, match="both the location"):
        server.register_part("DHT22", "Sensors", quantity=2)
    assert writes(calls) == []


def test_a_failed_photo_still_reports_the_saved_part(
    calls: list[httpx.Request], tmp_path: Path
) -> None:
    photo = tmp_path / "dht.png"
    Image.new("RGB", (10, 10)).save(photo)
    added = server.register_part(
        "DHT22", "Sensors", location="Blue box", quantity=2, photos=[str(photo)]
    )
    assert (added["part_id"], added["photos"], len(added["photo_problems"])) == ("p2", 0, 1)
    sent = json.loads(writes(calls)[0].content)
    assert sent["stock"] == {"location_id": "box", "quantity": 2}


def test_a_correction_keeps_everything_else(calls: list[httpx.Request]) -> None:
    server.correct_part("p1", mpn="0330", attributes={"bus": None})
    assert json.loads(writes(calls)[0].content) == {
        "name": "BME280", "manufacturer": "Bosch", "mpn": "0330", "package": "LGA",
        "category_id": "sensors", "minimum_stock": 2, "attributes": {"vcc": "3.3"},
    }  # fmt: skip


def test_creating_a_location_reuses_its_parents(calls: list[httpx.Request]) -> None:
    server.create_location("lab / Cabinet A / Shelf")
    assert [json.loads(call.content) for call in writes(calls)] == [
        {"name": "Shelf", "parent_id": "a"}
    ]


def test_a_broken_write_says_it_may_have_been_saved() -> None:
    def broken(_: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow")

    api = Api(httpx.Client(base_url="http://x", transport=httpx.MockTransport(broken)))
    with pytest.raises(WiredexError, match="may have been saved"):
        api.post("/inventory/quick-add", {})


def test_a_photo_loses_its_metadata_and_shrinks(tmp_path: Path) -> None:
    photo = tmp_path / "phone.heic"
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"
    exif.get_ifd(0x8825)[1] = "S"
    Image.new("RGB", (4000, 3000), "red").save(photo, exif=exif)
    clean = media.clean_photo(photo)
    (tmp_path / "clean.jpg").write_bytes(clean)
    with Image.open(tmp_path / "clean.jpg") as image:
        assert max(image.size) == media.LONGEST_SIDE
        assert dict(image.getexif()) == {}
    assert b"PhoneMaker" not in clean


def test_the_token_is_private_and_kept_per_wiredex(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    with pytest.raises(session.NotLoggedInError):
        session.load_token("https://a")
    path = session.save_token("https://a", "one")
    session.save_token("https://b", "two")
    assert session.load_token("https://a") == "one"
    assert stat.S_IMODE(path.stat().st_mode) == stat.S_IRUSR | stat.S_IWUSR


def test_a_token_never_goes_over_plain_http(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WIREDEX_URL", "http://wiredex.example")
    with pytest.raises(ValueError, match="https"):
        session.base_url()


def test_sound_is_decoded_for_whisper(tmp_path: Path) -> None:
    note = tmp_path / "note.wav"
    with wave.open(str(note), "wb") as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(8000)
        file.writeframes(b"\x00\x40" * 2 * 8000)
    sound = media.samples(note)
    assert len(sound) == pytest.approx(16000, abs=50)
    assert 0.4 < sound.max() < 0.6


def test_a_broken_recording_is_refused(tmp_path: Path) -> None:
    note = tmp_path / "note.mp3"
    note.write_bytes(b"not sound")
    with pytest.raises(media.MediaError, match="couldn't read"):
        media.samples(note)


def test_videos_become_stills(tmp_path: Path, make_video: Callable[[Path], None]) -> None:
    video = tmp_path / "bench.mp4"
    make_video(video)
    ready = media.prepare(video)
    assert ready["speech"] == []
    assert len(ready["view"]) == 3
    assert all(Path(still["path"]).stat().st_size for still in ready["view"])
