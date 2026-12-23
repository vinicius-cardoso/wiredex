"""The workshop over HTTP: tools, supplies and machines.

A factory, as the other routers are: the use cases and the workspace dependency come in as
arguments.
"""

from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status

from wiredex.workshop.api.schemas import (
    SectionName,
    WorkshopCountRequest,
    WorkshopItemRequest,
    WorkshopItemResponse,
)
from wiredex.workshop.application.items import (
    AddItem,
    ChangeItem,
    CountItem,
    DeleteItem,
    GetItem,
    ListItems,
)
from wiredex.workshop.domain.item import (
    ItemId,
    ItemNotFoundError,
    NotASupplyError,
    NotEnoughError,
    Section,
    WorkshopError,
    WorkspaceId,
)


@dataclass(frozen=True, slots=True)
class WorkshopUseCases:
    list_items: ListItems
    get_item: GetItem
    add_item: AddItem
    change_item: ChangeItem
    count_item: CountItem
    delete_item: DeleteItem


type CurrentWorkspaceDependency = Callable[[Request], Awaitable[WorkspaceId]]


def create_router(
    use_cases: WorkshopUseCases, current_workspace: CurrentWorkspaceDependency
) -> APIRouter:
    router = APIRouter(prefix="/workshop/items", tags=["workshop"])
    _add_reads(router, use_cases, current_workspace)
    _add_writes(router, use_cases, current_workspace)
    return router


def _add_reads(
    router: APIRouter, use_cases: WorkshopUseCases, current_workspace: CurrentWorkspaceDependency
) -> None:
    @router.get("")
    async def list_workshop_items(
        workspace_id: Annotated[WorkspaceId, Depends(current_workspace)],
        section: SectionName | None = None,
    ) -> list[WorkshopItemResponse]:
        """The workspace's items by name, of one section or of all three."""
        wanted = None if section is None else Section(section)
        items = await use_cases.list_items(workspace_id, wanted)
        return [WorkshopItemResponse.from_item(item) for item in items]

    @router.get("/{item_id}")
    async def get_workshop_item(
        item_id: UUID, workspace_id: Annotated[WorkspaceId, Depends(current_workspace)]
    ) -> WorkshopItemResponse:
        with _refusals():
            item = await use_cases.get_item(workspace_id, ItemId(item_id))
        return WorkshopItemResponse.from_item(item)


def _add_writes(
    router: APIRouter, use_cases: WorkshopUseCases, current_workspace: CurrentWorkspaceDependency
) -> None:
    @router.post("", status_code=status.HTTP_201_CREATED)
    async def add_workshop_item(
        body: WorkshopItemRequest,
        workspace_id: Annotated[WorkspaceId, Depends(current_workspace)],
    ) -> WorkshopItemResponse:
        with _refusals():
            item = await use_cases.add_item(workspace_id, body.details())
        return WorkshopItemResponse.from_item(item)

    @router.put("/{item_id}")
    async def change_workshop_item(
        item_id: UUID,
        body: WorkshopItemRequest,
        workspace_id: Annotated[WorkspaceId, Depends(current_workspace)],
    ) -> WorkshopItemResponse:
        """Replaces the item's description whole."""
        with _refusals():
            item = await use_cases.change_item(workspace_id, ItemId(item_id), body.details())
        return WorkshopItemResponse.from_item(item)

    @router.post("/{item_id}/count")
    async def count_workshop_item(
        item_id: UUID,
        body: WorkshopCountRequest,
        workspace_id: Annotated[WorkspaceId, Depends(current_workspace)],
    ) -> WorkshopItemResponse:
        """Uses up or restocks a supply. 409 for a tool or a machine, which don't run out, and
        for more than is left."""
        with _refusals():
            item = await use_cases.count_item(workspace_id, ItemId(item_id), body.change)
        return WorkshopItemResponse.from_item(item)

    @router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
    async def delete_workshop_item(
        item_id: UUID, workspace_id: Annotated[WorkspaceId, Depends(current_workspace)]
    ) -> None:
        """Deletes the item for good: the workshop has no trash."""
        with _refusals():
            await use_cases.delete_item(workspace_id, ItemId(item_id))


@contextmanager
def _refusals() -> Iterator[None]:
    """The domain's refusals as HTTP ones: 404, 409, and 422 for a value that isn't one."""
    try:
        yield
    except ItemNotFoundError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(error)) from error
    except (NotASupplyError, NotEnoughError) as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    except WorkshopError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from error
