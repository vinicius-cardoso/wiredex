"""Which Wiredex to talk to, and the token to do it with.

The token is a normal device session (ADR 0008): the Devices page lists and revokes it. It
lives in a file only the owner can read, and never in a tool's answer.
"""

import json
import os
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_URL = "https://wiredex.vinilabs.cc"
LOOPBACK = {"localhost", "127.0.0.1", "::1"}


class NotLoggedInError(Exception):
    """There is no token for this Wiredex, or it stopped working."""

    def __init__(self) -> None:
        super().__init__(
            "Not logged in to Wiredex. Ask the owner to run `wiredex-mcp-login` in a terminal "
            "of their own (the plugin's README has the command). Never ask for the password."
        )


def base_url() -> str:
    url = os.environ.get("WIREDEX_URL", DEFAULT_URL).rstrip("/")
    parts = urlsplit(url)
    if parts.scheme != "https" and parts.hostname not in LOOPBACK:
        raise ValueError("WIREDEX_URL must be https, or the token would travel in the clear")
    return url


def _token_file() -> Path:
    home = os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config"
    return Path(home) / "wiredex" / "mcp-tokens.json"


def _tokens() -> dict[str, str]:
    try:
        return dict(json.loads(_token_file().read_text()))
    except FileNotFoundError:
        return {}


def load_token(url: str) -> str:
    token = _tokens().get(url)
    if not token:
        raise NotLoggedInError
    return token


def save_token(url: str, token: str) -> Path:
    path = _token_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(_tokens() | {url: token})
    # Created 0600 and then renamed, so the token is never readable by others, even briefly.
    draft = path.with_suffix(".new")
    draft.unlink(missing_ok=True)
    with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as file:
        file.write(content)
    draft.replace(path)
    return path
