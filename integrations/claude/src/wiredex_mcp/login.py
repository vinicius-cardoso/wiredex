"""`wiredex-mcp-login`: run once by the owner, so the password never passes through Claude."""

import getpass
import sys

import httpx

from wiredex_mcp.session import base_url, save_token


def main() -> None:
    if not sys.stdin.isatty():
        sys.exit("Run this in a terminal of your own: it asks for your password.")
    url = base_url()
    print(f"Logging in to {url}")
    credentials = {"email": input("Email: ").strip(), "password": getpass.getpass("Password: ")}
    response = httpx.post(
        f"{url}/api/auth/tokens",
        json=credentials,
        headers={"User-Agent": "Claude Code plugin"},
        timeout=30,
    )
    if response.status_code != httpx.codes.OK:
        sys.exit(f"Login refused ({response.status_code}): {response.json().get('detail')}")
    path = save_token(url, response.json()["token"])
    print(f"Logged in. The token is in {path}; revoke it any time on the Devices page.")
