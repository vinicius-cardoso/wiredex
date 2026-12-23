from typing import Self

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from wiredex.shared_kernel.infrastructure.unit_of_work import SqlUnitOfWork
from wiredex.workshop.domain.item import WorkspaceId
from wiredex.workshop.infrastructure.repositories import SqlItems


class SqlWorkshopUnitOfWork(SqlUnitOfWork):
    """One transaction scoped to a workspace, with its workshop bound to the session."""

    items: SqlItems

    def __init__(
        self, session_factory: async_sessionmaker[AsyncSession], workspace_id: WorkspaceId
    ) -> None:
        super().__init__(session_factory, workspace_id)
        self._scope = workspace_id

    async def __aenter__(self) -> Self:
        await super().__aenter__()
        self.items = SqlItems(self.session, self._scope)
        return self
