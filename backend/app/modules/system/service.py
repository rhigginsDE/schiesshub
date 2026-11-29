"""Status des Servers."""

import logging
from collections.abc import Sequence

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.apps import APPS, enabled_apps
from app.core.module import ModuleManifest
from app.modules.katalog import service as katalog_service
from app.modules.system.schemas import AppOut, HealthOut

logger = logging.getLogger("schiesshub.system")


async def get_health(session: AsyncSession) -> HealthOut:
    try:
        await session.execute(text("SELECT 1"))
        katalog = await katalog_service.get_status(session)
    except Exception:
        logger.exception("Health: Datenbank nicht erreichbar.")
        return HealthOut(status="fehler", version=__version__, db="fehler", katalog=None)
    return HealthOut(
        status="eingeschraenkt" if katalog.fehler else "ok",
        version=__version__,
        db="ok",
        katalog=katalog,
    )


async def list_apps(session: AsyncSession, modules: Sequence[ModuleManifest]) -> list[AppOut]:
    """Alle Apps in ihrer Reihenfolge, mit Schalter und Fachpaketen aus den Manifesten."""
    enabled = await enabled_apps(session)
    return [
        AppOut(
            id=app.id,
            title=app.title,
            description=app.description,
            order=app.order,
            enabled=app.id in enabled,
            modules=[module.name for module in modules if module.app == app.id],
        )
        for app in sorted(APPS, key=lambda item: item.order)
    ]
