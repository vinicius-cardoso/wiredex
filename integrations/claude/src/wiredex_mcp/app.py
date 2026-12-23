"""The server both tool modules register on, and what every tool needs."""

import functools
from collections.abc import Callable

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from wiredex_mcp.api import Api, Tree, WiredexError
from wiredex_mcp.media import MediaError
from wiredex_mcp.session import NotLoggedInError, base_url, load_token

server = MCPServer(
    "wiredex",
    instructions="The owner's Wiredex: their parts, where they are, and the projects they build.",
)


def tool[**P, R](function: Callable[P, R]) -> Callable[P, R]:
    """A tool whose expected failures reach Claude as sentences, not as a crash."""

    @functools.wraps(function)
    def run(*args: P.args, **kwargs: P.kwargs) -> R:
        try:
            return function(*args, **kwargs)
        except (WiredexError, NotLoggedInError, MediaError) as error:
            raise ToolError(str(error)) from error

    server.tool()(run)
    return run


def api() -> Api:
    # The token is read each time, so logging in again works without restarting Claude.
    url = base_url()
    return Api.connect(url, load_token(url))


def categories(wiredex: Api) -> Tree:
    return Tree(wiredex.get("/catalog/categories"), "category")


def locations(wiredex: Api) -> Tree:
    return Tree(wiredex.get("/inventory/locations"), "location")
