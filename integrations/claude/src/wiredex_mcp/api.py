"""Wiredex's HTTP API, in the few shapes the tools need."""

from collections.abc import Callable
from typing import Any

import httpx

from wiredex_mcp.session import NotLoggedInError

type Json = dict[str, Any]


class WiredexError(Exception):
    """A refusal, in words Claude can act on."""


def _reason(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail", response.text)
    except ValueError:
        detail = response.text[:300]
    return f"Wiredex refused ({response.status_code}): {detail}"


class Api:
    def __init__(self, client: httpx.Client) -> None:
        self._client = client

    @classmethod
    def connect(cls, url: str, token: str) -> "Api":
        headers = {"Authorization": f"Bearer {token}", "User-Agent": "Claude Code plugin"}
        return cls(httpx.Client(base_url=f"{url}/api", headers=headers, timeout=60))

    def get(self, path: str, **params: Any) -> Any:
        return self._send("GET", path, params=params)

    def post(self, path: str, body: Json) -> Any:
        return self._send("POST", path, json=body)

    def patch(self, path: str, body: Json) -> Any:
        return self._send("PATCH", path, json=body)

    def put(self, path: str, body: Json) -> Any:
        return self._send("PUT", path, json=body)

    def delete(self, path: str) -> None:
        self._send("DELETE", path)

    def upload(self, fields: dict[str, str], name: str, data: bytes) -> Any:
        return self._send("POST", "/files/attachments", data=fields, files={"file": (name, data)})

    def _send(self, method: str, path: str, **request: Any) -> Any:
        try:
            response = self._client.request(method, path, **request)
        except httpx.TransportError as error:
            # A write may have landed before the connection broke, so it's never retried here.
            hint = "" if method == "GET" else " It may have been saved: look before trying again."
            raise WiredexError(f"No answer from Wiredex ({type(error).__name__}).{hint}") from error
        if response.status_code == httpx.codes.UNAUTHORIZED:
            raise NotLoggedInError
        if response.is_error:
            raise WiredexError(_reason(response))
        return response.json() if response.content else None


class Tree:
    """Categories or locations: a flat list of nodes, addressed by path (`Lab / Drawer 3`)."""

    def __init__(self, nodes: list[Json], kind: str) -> None:
        self._nodes = {node["id"]: node for node in nodes}
        self._kind = kind

    def nodes(self) -> list[Json]:
        return list(self._nodes.values())

    def path(self, node_id: str) -> str:
        names: list[str] = []
        current: str | None = node_id
        while current is not None:
            node = self._nodes[current]
            names.append(node["name"])
            current = node["parent_id"]
        return " / ".join(reversed(names))

    def listing(self, describe: Callable[[Json], Json]) -> list[Json]:
        rows = [{"path": self.path(id_), **describe(node)} for id_, node in self._nodes.items()]
        return sorted(rows, key=lambda row: str(row["path"]).casefold())

    def child(self, parent_id: str | None, name: str) -> Json | None:
        wanted = _folded(name)
        for node in self._nodes.values():
            if node["parent_id"] == parent_id and _folded(node["name"]) == wanted:
                return node
        return None

    def find(self, text: str) -> Json:
        """The node with this path, short code, or name when only one node has it."""
        wanted = [_folded(name) for name in split_path(text)]
        matches = []
        for id_, node in self._nodes.items():
            path = [_folded(name) for name in split_path(self.path(id_))]
            if path == wanted or _folded(node.get("code", "")) == _folded(text):
                return node
            if wanted and path[-len(wanted) :] == wanted:
                matches.append(node)
        if len(matches) == 1:
            return matches[0]
        if matches:
            paths = "; ".join(self.path(node["id"]) for node in matches)
            raise WiredexError(f"More than one {self._kind} matches {text!r}: {paths}")
        raise WiredexError(f"There is no {self._kind} {text!r}. See bench_overview.")

    def add(self, node: Json) -> None:
        self._nodes[node["id"]] = node


def split_path(text: str) -> list[str]:
    return [name.strip() for name in text.split("/") if name.strip()]


def _folded(text: str) -> str:
    return " ".join(text.split()).casefold()
