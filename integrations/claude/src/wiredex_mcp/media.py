"""Turns what a phone sends (HEIC photos, voice notes, videos) into what Claude and Wiredex read.

Everything here runs on this machine: speech is transcribed locally.
"""

import io
import os
import subprocess
import tempfile
from functools import cache
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

PHOTOS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
AUDIO = {".mp3", ".m4a", ".ogg", ".oga", ".opus", ".wav", ".aac", ".flac", ".amr"}
VIDEO = {".mp4", ".mov", ".mkv", ".webm", ".3gp", ".m4v"}
# Enough to read the marking on a chip, and well under the workspace's storage quota.
LONGEST_SIDE = 2400
MAX_FRAMES = 24
DEFAULT_MODEL = "large-v3-turbo"
# Steers the transcription to the words of a bench, in the two languages it is described in.
VOCABULARY = "ESP32, Arduino, resistor, capacitor, sensor, módulo, placa, gaveta, caixa, MOSFET"


class MediaError(Exception):
    """A file that can't be read."""


def existing(path: str) -> Path:
    file = Path(path).expanduser()
    if not file.is_file():
        raise MediaError(f"There is no file at {path}")
    return file


def clean_photo(file: Path) -> bytes:
    """An upright JPEG of a sensible size, without metadata: phones write the GPS position."""
    try:
        with Image.open(file) as image:
            upright = ImageOps.exif_transpose(image).convert("RGB")
    except (OSError, ValueError) as error:
        raise MediaError(f"{file.name} isn't a photo that can be read") from error
    upright.thumbnail((LONGEST_SIDE, LONGEST_SIDE))
    plain = Image.new("RGB", upright.size)
    plain.paste(upright)
    out = io.BytesIO()
    plain.save(out, "JPEG", quality=88)
    return out.getvalue()


def prepare(file: Path) -> dict[str, Any]:
    suffix = file.suffix.lower()
    if suffix in PHOTOS:
        photo = _workdir(file) / f"{file.stem}.jpg"
        photo.write_bytes(clean_photo(file))
        return {"file": str(file), "kind": "photo", "view": [str(photo)]}
    if suffix in AUDIO:
        return {"file": str(file), "kind": "audio", "speech": transcribe(file)}
    if suffix in VIDEO:
        speech = transcribe(file) if _has_audio(file) else []
        return {"file": str(file), "kind": "video", "view": frames(file), "speech": speech}
    raise MediaError(f"{file.name}: not a photo, audio or video this can read")


def frames(file: Path) -> list[dict[str, Any]]:
    """Stills spread evenly over the video, each with its second, to line up with the speech."""
    seconds = float(_run("ffprobe", "-v", "error", "-show_entries", "format=duration",
                         "-of", "csv=p=0", str(file)) or 0)  # fmt: skip
    step = max(2.0, seconds / MAX_FRAMES)
    folder = _workdir(file)
    stills: list[dict[str, Any]] = []
    second = min(0.5, seconds / 2)
    while second < seconds and len(stills) < MAX_FRAMES:
        still = folder / f"at-{second:07.1f}s.jpg"
        _run("ffmpeg", "-v", "error", "-ss", f"{second:.2f}", "-i", str(file),
             "-frames:v", "1", "-q:v", "2", "-y", str(still))  # fmt: skip
        if still.exists():
            stills.append({"second": round(second, 1), "path": str(still)})
        second += step
    return stills


def transcribe(file: Path) -> list[dict[str, Any]]:
    segments, _ = _model().transcribe(samples(file), vad_filter=True, initial_prompt=VOCABULARY)
    return [{"second": round(part.start, 1), "text": part.text.strip()} for part in segments]


def samples(file: Path) -> Any:
    """The sound as Whisper takes it: mono, 16 kHz, -1 to 1.

    Decoded with ffmpeg, not by faster-whisper, whose own decoder breaks with newer PyAV.
    """
    sound = _output("ffmpeg", "-v", "error", "-i", str(file), "-vn",
                    "-ac", "1", "-ar", "16000", "-f", "s16le", "-")  # fmt: skip
    return np.frombuffer(sound, np.int16).astype(np.float32) / 32768


@cache
def _model() -> Any:
    # Imported on first use: it is slow to load, and photos alone never need it.
    from faster_whisper import WhisperModel

    name = os.environ.get("WIREDEX_WHISPER_MODEL", DEFAULT_MODEL)
    threads = min(8, os.cpu_count() or 4)
    return WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=threads)


def _has_audio(file: Path) -> bool:
    return bool(_run("ffprobe", "-v", "error", "-select_streams", "a", "-show_entries",
                     "stream=index", "-of", "csv=p=0", str(file)))  # fmt: skip


def _workdir(file: Path) -> Path:
    return Path(tempfile.mkdtemp(prefix=f"wiredex-{file.stem[:20]}-"))


def _run(*command: str) -> str:
    return _output(*command).decode().strip()


def _output(*command: str) -> bytes:
    try:
        # No stdin: ffmpeg reads it, and this server's is the channel Claude talks on.
        done = subprocess.run(  # noqa: S603
            command, stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=120
        )
    except FileNotFoundError as error:
        raise MediaError(f"{command[0]} isn't installed; audio and video need ffmpeg") from error
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        raise MediaError(f"{command[0]} couldn't read that audio or video") from error
    return done.stdout
