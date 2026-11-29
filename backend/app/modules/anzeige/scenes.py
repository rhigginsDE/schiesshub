"""Szenen-Register der Anzeige: Szenenarten, die Apps anmelden (Anbieter).

Die Anzeige kennt selbst nur den Hinweis (`notice`) und die Ruhe-Szene (`idle`). Alle anderen
Szenenarten bringen Apps mit, z. B. Turniere die Live-Wertung. Ein Anbieter (`SceneProvider`)
nennt seine Art (`kind`), die App, aus der er kommt, das Schema seiner Einstellungen
(`config_model`), das Schema seiner Seiten im Feed (`feed_model`) und den Aufbau (`build`), der
für eine Szene Seiten in den Feed schreibt oder sie mit Grund überspringt.

Angemeldet wird einmal beim Import, in fester Reihenfolge (`anzeige.schemas`). Daraus entstehen
die Unions über `kind` für `DisplayConfig` und `FeedOut`; danach ist das Register geschlossen.
Die Reihenfolge der Anmeldung ist die Reihenfolge in OpenAPI.
"""

import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Annotated, Any, Literal, get_args
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.localtime import DEFAULT_TIMEZONE, zone
from app.modules.teilnehmer.names import abbreviate_name
from app.modules.turnier.models import Competition, Range, Tournament
from app.modules.turnier.schemas import Id, StrictModel

if TYPE_CHECKING:
    from app.modules.anzeige.schemas import DisplayConfig

SceneId = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", min_length=1, max_length=60)]
# Anzeigedauer einer Szene, bevor die nächste kommt.
Seconds = Annotated[int, Field(ge=5, le=600)]
Title = Annotated[str, Field(min_length=1, max_length=120)]
IdList = Annotated[list[Id], Field(max_length=100)]

MIN_SECONDS = 5
MAX_SECONDS = 600


def unique(values: list[Any], what: str) -> None:
    """Fehler, wenn ein Wert mehrfach in einer Liste steht (für Prüfungen der Szenen)."""
    if len(set(values)) != len(values):
        raise ValueError(f"{what} ist mehrfach angegeben.")


# --- Bausteine der Szenen -------------------------------------------------------


class SceneBase(StrictModel):
    """Gemeinsame Einstellungen jeder Szene. Unterklassen setzen `kind` als Literal."""

    id: SceneId
    seconds: Seconds = 20
    # Eigene Überschrift; ohne Angabe nennt der Feed eine passende (z. B. den Wettbewerb).
    title: Title | None = None


class FeedSceneBase(BaseModel):
    scene_id: str
    seconds: int
    title: str
    # Eine Szene kann mehrere Seiten ergeben (z. B. ein Wettbewerb je Seite): 1 … parts.
    part: int
    parts: int


@dataclass(slots=True)
class Context:
    """Was beim Aufbau eines Feeds für alle Szenen gilt.

    Das Turnier gilt heute je Anzeige (`display.tournament_id` oder das aktive Turnier). Später
    bekommt jede Szene ihren eigenen Kontext (z. B. Turnier oder Verein); bis dahin steht er hier.
    """

    session: AsyncSession
    config: DisplayConfig
    tournament: Tournament | None
    # Grund, warum kein Turnier gezeigt wird.
    no_tournament: str | None
    competitions: list[Competition] = field(default_factory=list)
    ranges: dict[uuid.UUID, Range] = field(default_factory=dict)
    # Eine gezeigte Zeile ist vorläufig (Hinweis „Ergebnisse vorläufig“ im Feed).
    provisional: bool = False
    tz: ZoneInfo = field(default_factory=lambda: zone(DEFAULT_TIMEZONE))
    # Zwischenspeicher der Anbieter für diesen Feed (z. B. alle Starts des Turniers).
    cache: dict[str, Any] = field(default_factory=dict)

    # --- Namen ---------------------------------------------------------------

    def name(self, display_name: str | None) -> str | None:
        if display_name is not None and self.config.name_mode == "short":
            return abbreviate_name(display_name)
        return display_name

    def club(self, display_name: str | None, club: str | None) -> str | None:
        """Ohne Namen (`hidden`) auch kein Verein: dann steht nur die Startnummer da."""
        if display_name is None or self.config.show_club is False:
            return None
        return club


@dataclass(frozen=True, slots=True)
class Skip:
    """Eine Szene (oder ein Teil davon) zeigt nichts; im Feed unter `skipped`."""

    scene_id: str
    kind: str
    reason: str
    competition_id: uuid.UUID | None = None


@dataclass(slots=True)
class Pages:
    """Seiten des Feeds in Reihenfolge und übersprungene Szenen mit Grund."""

    scenes: list[Any] = field(default_factory=list)
    skipped: list[Skip] = field(default_factory=list)

    def skip(
        self, scene_id: str, kind: str, reason: str, competition_id: uuid.UUID | None = None
    ) -> None:
        self.skipped.append(Skip(scene_id, kind, reason, competition_id))


# --- Verweise ------------------------------------------------------------------

RefTarget = Literal["competition", "class", "range"]


@dataclass(frozen=True, slots=True)
class SceneRef:
    """Verweis einer Szene auf Daten eines Turniers (für Prüfung und Löschschutz).

    `field` ist der Name in der Szene; `single`: das Feld ist eine einzelne ID, keine Liste.
    """

    field: str
    target: RefTarget
    ids: tuple[uuid.UUID, ...]
    single: bool = False


# --- Anbieter ------------------------------------------------------------------

SceneBuild = Callable[[Context, Any, Pages], Awaitable[None]]
SceneRefs = Callable[[Any], list[SceneRef]]


@dataclass(frozen=True, slots=True)
class SceneProvider:
    """Eine Szenenart, angemeldet von einer App.

    `build(context, scene, pages)` hängt die Seiten der Szene an `pages.scenes` an (Modell
    `feed_model`, `part`/`parts` zählt der Feed) oder meldet über `pages.skip`, warum nichts zu
    zeigen ist. `title_default`: Name der Szenenart, wenn die Szene keinen eigenen Titel hat
    (der Feed nennt oft einen genaueren, z. B. den Stand). `reload_events`: Ereignismuster, bei
    denen ein Bildschirm mit dieser Szene neu laden soll. `references`: Verweise der Szene auf
    Turnierdaten, geprüft beim Speichern und beim Löschen im Turnier.
    """

    kind: str
    app: str
    config_model: type[SceneBase]
    feed_model: type[FeedSceneBase]
    build: SceneBuild
    title_default: str | None = None
    reload_events: tuple[str, ...] = ()
    references: SceneRefs | None = None


_providers: dict[str, SceneProvider] = {}
_closed = False


def _literal_kind(model: type[BaseModel]) -> str | None:
    info = model.model_fields.get("kind")
    values = get_args(info.annotation) if info is not None else ()
    return values[0] if len(values) == 1 and isinstance(values[0], str) else None


def register(*providers: SceneProvider) -> None:
    """Meldet Szenenarten an. Nur beim Import, bevor die Unions gebaut sind."""
    if _closed:
        raise RuntimeError(
            "Szenenarten werden beim Import angemeldet; das Register ist schon geschlossen."
        )
    for provider in providers:
        if provider.kind in _providers:
            raise ValueError(f"Szenenart „{provider.kind}“ ist schon angemeldet.")
        for model in (provider.config_model, provider.feed_model):
            if _literal_kind(model) != provider.kind:
                raise ValueError(
                    f"{model.__name__}.kind muss Literal['{provider.kind}'] sein "
                    f"(Szenenart „{provider.kind}“)."
                )
        _providers[provider.kind] = provider


def close() -> None:
    """Schließt das Register; danach sind die Unions über `kind` vollständig."""
    global _closed
    _closed = True


def providers() -> tuple[SceneProvider, ...]:
    """Alle Szenenarten in der Reihenfolge der Anmeldung."""
    return tuple(_providers.values())


def get_provider(kind: str) -> SceneProvider:
    return _providers[kind]


def kinds() -> tuple[str, ...]:
    return tuple(_providers)


def references_of(scene: SceneBase) -> list[SceneRef]:
    """Verweise einer Szene auf Turnierdaten (leer, wenn die Szenenart keine hat)."""
    provider = _providers[scene.kind]  # type: ignore[attr-defined]
    return provider.references(scene) if provider.references is not None else []
