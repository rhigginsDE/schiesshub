"""Apps (für Nutzer: „Module“): die oberste Ebene über den Fachpaketen.

Eine App fasst Fachpakete unter `app/modules/` zu einem Bereich zusammen, den ein Verein nutzt,
z. B. „Turniere“ oder „Anzeige“. Welches Fachpaket zu welcher App gehört, steht in dessen
Manifest (`ModuleManifest.app`); Pakete ohne App (System, Anmeldung, Sicherung) sind Plattform.

Jede App ist abschaltbar vorbereitet: Ausgeschaltete Apps stehen in der Einstellung `apps`
(Tabelle `setting`). Ohne Eintrag sind alle an. Einen Schalter gibt es noch nicht.
"""

from dataclasses import dataclass

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.settings_store import get_setting


@dataclass(frozen=True, slots=True)
class AppInfo:
    """Eine App: Kennung (auch im Code), Name, ein Satz zur Beschreibung, Reihenfolge."""

    id: str
    title: str
    description: str
    order: int


APPS: tuple[AppInfo, ...] = (
    AppInfo(
        id="turniere",
        title="Turniere",
        description=(
            "Turniere und Vereinsmeisterschaften einrichten, Schützen anmelden, Ergebnisse "
            "erfassen und auswerten."
        ),
        order=10,
    ),
    AppInfo(
        id="anzeige",
        title="Anzeige",
        description="Bildschirme im Schützenhaus mit Inhalten aus den anderen Modulen bespielen.",
        order=20,
    ),
)

APP_IDS: frozenset[str] = frozenset(app.id for app in APPS)

# Schlüssel in der Tabelle `setting`.
SETTING_KEY = "apps"


class AppSettings(BaseModel):
    """Eintrag `apps` in der Tabelle `setting`: ausgeschaltete Apps (Standard: keine)."""

    disabled: list[str] = []


def get_app(app_id: str) -> AppInfo:
    for app in APPS:
        if app.id == app_id:
            return app
    raise KeyError(app_id)


async def enabled_apps(session: AsyncSession) -> frozenset[str]:
    """Kennungen der eingeschalteten Apps."""
    settings = await get_setting(session, SETTING_KEY, AppSettings)
    return APP_IDS - set(settings.disabled)
