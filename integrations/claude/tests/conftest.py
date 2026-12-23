import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest


@pytest.fixture
def make_video() -> Callable[[Path], None]:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        pytest.skip("needs ffmpeg")

    def make(path: Path) -> None:
        source = "testsrc=duration=6:size=320x240:rate=5"
        subprocess.run([ffmpeg, "-v", "error", "-f", "lavfi", "-i", source, str(path)], check=True)  # noqa: S603

    return make
