"""Der Feed einer Anzeige: alles, was der Bildschirm zum Zeichnen braucht, in einem Abruf.

Die Seiten bauen die Anbieter der Szenenarten (`scenes`, angemeldet in `schemas`): Turniere
bringt Live-Wertung, Startliste, Ergebnisliste und Standanzeige mit, die Anzeige selbst nur den
Hinweis. Kommt eine Szenenart aus einer ausgeschalteten App, wird die Szene übersprungen.

Leere Szenen erscheinen nicht, sondern unter `skipped` mit Grund. Bleibt nichts übrig, kommt eine
Ruhe-Szene mit dem Turniernamen, damit der Bildschirm nie leer ist.

Uhrzeiten stehen als UTC-Zeitpunkt und zusätzlich in Ortszeit des Turniers (`*_local`,
`settings.timezone`). `reload_on` nennt genaue Ereignisnamen: die Muster aus
`defaults.RELOAD_EVENTS` und den Szenenarten, aufgelöst gegen die bekannten Namen des Servers.
"""

import hashlib
import json
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.apps import enabled_apps, get_app
from app.core.events import match_names
from app.core.localtime import DEFAULT_TIMEZONE, zone_of
from app.modules.anzeige import defaults, scenes
from app.modules.anzeige.models import Display
from app.modules.anzeige.scenes import Context, Pages
from app.modules.anzeige.schemas import (
    DisplayConfig,
    FeedHeader,
    FeedIdleScene,
    FeedOut,
    FeedScene,
    FeedSkipped,
    FeedWarning,
)
from app.modules.anzeige.service import config_of
from app.modules.ergebnisse.service import server_now
from app.modules.turnier.models import Competition, Range, Tournament


@dataclass(frozen=True, slots=True)
class BackupInfo:
    """Was das Modul `backup` gerade meldet (oder nichts, wenn es nicht läuft)."""

    warning_code: str | None = None
    warning_message: str | None = None
    warn_on_display: bool = False


def app_disabled_reason(app_id: str) -> str:
    return f"Das Modul „{get_app(app_id).title}“ ist ausgeschaltet."


# --- Turnier -----------------------------------------------------------------
# Das Turnier gilt heute je Anzeige (`display.tournament_id` oder das aktive Turnier) und steht
# im Kopf des Feeds. Später bekommt jede Szene ihren eigenen Kontext.


async def _resolve_tournament(
    session: AsyncSession, tournament_id: uuid.UUID | None
) -> tuple[Tournament | None, str | None]:
    if tournament_id is not None:
        tournament = await session.get(Tournament, tournament_id)
        if tournament is not None:
            return tournament, None
    active = list(
        await session.scalars(select(Tournament).where(Tournament.status == "active").limit(2))
    )
    if len(active) == 1:
        return active[0], None
    if not active:
        return None, defaults.IDLE_NO_TOURNAMENT
    return None, defaults.IDLE_MANY_TOURNAMENTS


def _header(
    display: Display, tournament_id: uuid.UUID | None, tournament: Tournament | None
) -> FeedHeader:
    mode = "fixed" if tournament_id is not None else "auto"
    if tournament is None:
        return FeedHeader(
            tournament_id=None,
            title=display.name,
            organizer=None,
            date_from=None,
            date_to=None,
            tournament_status=None,
            tournament_mode=mode,
            timezone=DEFAULT_TIMEZONE,
        )
    return FeedHeader(
        tournament_id=tournament.id,
        title=tournament.name,
        organizer=tournament.organizer,
        date_from=tournament.date_from,
        date_to=tournament.date_to,
        tournament_status=tournament.status,  # type: ignore[arg-type]
        tournament_mode=mode,
        timezone=str(zone_of(tournament.settings)),
        is_practice=bool(tournament.is_practice),
    )


async def _context(
    session: AsyncSession, config: DisplayConfig, tournament_id: uuid.UUID | None
) -> Context:
    tournament, no_tournament = await _resolve_tournament(session, tournament_id)
    context = Context(session, config, tournament, no_tournament)
    if tournament is not None:
        context.tz = zone_of(tournament.settings)
        context.competitions = list(
            await session.scalars(
                select(Competition)
                .where(Competition.tournament_id == tournament.id)
                .order_by(Competition.sort, Competition.name)
            )
        )
        context.ranges = {
            item.id: item
            for item in await session.scalars(
                select(Range).where(Range.tournament_id == tournament.id)
            )
        }
    return context


# --- Zusammenbau -------------------------------------------------------------


def _number_parts(pages: list[FeedScene]) -> None:
    totals: dict[str, int] = {}
    for page in pages:
        totals[page.scene_id] = totals.get(page.scene_id, 0) + 1
    seen: dict[str, int] = {}
    for page in pages:
        seen[page.scene_id] = seen.get(page.scene_id, 0) + 1
        page.part = seen[page.scene_id]
        page.parts = totals[page.scene_id]


def _idle(context: Context, header: FeedHeader) -> FeedIdleScene:
    if context.no_tournament is not None:
        text = context.no_tournament
    elif not context.config.scenes:
        text = defaults.IDLE_NO_SCENES
    else:
        text = defaults.IDLE_NOTHING_YET
    return FeedIdleScene(
        kind="idle",
        scene_id="ruhe",
        seconds=60,
        title=header.title,
        part=1,
        parts=1,
        heading=header.title,
        text=text,
    )


def _version(feed: FeedOut) -> str:
    content = feed.model_dump(mode="json", exclude={"version", "server_time"})
    encoded = json.dumps(content, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:32]


def reload_patterns() -> tuple[str, ...]:
    """Ereignismuster der Anzeige und aller Szenenarten."""
    patterns = list(defaults.RELOAD_EVENTS)
    for provider in scenes.providers():
        patterns += [item for item in provider.reload_events if item not in patterns]
    return tuple(patterns)


_UNSET: Any = object()


async def build_feed(
    session: AsyncSession,
    display: Display,
    backup: BackupInfo,
    known_events: Sequence[str] = (),
    *,
    config: DisplayConfig | None = None,
    tournament_id: uuid.UUID | None = _UNSET,
) -> FeedOut:
    """Feed einer Anzeige. `config` und `tournament_id` ersetzen die gespeicherten Werte (für
    die Vorschau ungespeicherter Änderungen); `known_events` sind die bekannten Ereignisnamen
    des Servers, gegen die `reload_on` aufgelöst wird."""
    config = config if config is not None else config_of(display)
    if tournament_id is _UNSET:
        tournament_id = display.tournament_id
    context = await _context(session, config, tournament_id)
    header = _header(display, tournament_id, context.tournament)
    enabled = await enabled_apps(session)

    pages = Pages()
    for scene in config.scenes:
        provider = scenes.get_provider(scene.kind)
        if provider.app not in enabled:
            pages.skip(scene.id, scene.kind, app_disabled_reason(provider.app))
            continue
        await provider.build(context, scene, pages)
    feed_pages: list[FeedScene] = list(pages.scenes)
    if not feed_pages:
        feed_pages.append(_idle(context, header))
    _number_parts(feed_pages)

    warnings = []
    show_backup = (
        config.show_backup_warning
        if config.show_backup_warning is not None
        else backup.warn_on_display
    )
    if show_backup and backup.warning_code is not None:
        warnings.append(
            FeedWarning(code=f"backup_{backup.warning_code}", message=backup.warning_message or "")
        )
    if config.show_provisional_note and context.provisional:
        warnings.append(FeedWarning(code="provisional", message=defaults.PROVISIONAL_NOTE))

    now: datetime = await server_now(session)
    feed = FeedOut(
        display_id=display.id,
        display_name=display.name,
        version="",
        server_time=now,
        theme=config.theme,
        header=header,
        scenes=feed_pages,
        skipped=[
            FeedSkipped(
                scene_id=item.scene_id,
                kind=item.kind,  # type: ignore[arg-type]
                reason=item.reason,
                competition_id=item.competition_id,
            )
            for item in pages.skipped
        ],
        ticker=config.ticker or None,
        warnings=warnings,
        reload_on=match_names(reload_patterns(), known_events),
        poll_seconds=defaults.POLL_SECONDS,
    )
    feed.version = _version(feed)
    return feed
