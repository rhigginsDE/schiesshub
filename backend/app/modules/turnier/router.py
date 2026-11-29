"""HTTP-Schnittstelle des Moduls `turnier`."""

from collections.abc import Mapping
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Request, Response, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionDep
from app.core.errors import ConflictError
from app.core.events import EventHubDep
from app.core.security import Actor, require
from app.modules.turnier import announcement, copying, practice, service, tournament_templates
from app.modules.turnier.models import Competition, Range, Tournament, TournamentClass
from app.modules.turnier.schemas import (
    Announcement,
    AnnouncementDocument,
    CaptureMode,
    CatalogDiffOut,
    ClassCreate,
    ClassImport,
    ClassOut,
    ClassUpdate,
    CompetitionCreate,
    CompetitionOut,
    CompetitionUpdate,
    CopiedCompetitionOut,
    DefinitionReset,
    FormPreviewRequest,
    Order,
    PracticeExistsOut,
    RangeCreate,
    RangeOut,
    RangeUpdate,
    RevisionOut,
    StatusChange,
    TemplateUnavailableOut,
    TournamentCopy,
    TournamentCopyOut,
    TournamentCreate,
    TournamentFromTemplate,
    TournamentOut,
    TournamentOverview,
    TournamentTemplateOut,
    TournamentUpdate,
)
from app.scoring import DefinitionError, FormDescription, describe_form

PERMISSION_READ = "tournament.read"
PERMISSION_EDIT = "tournament.edit"
PERMISSION_REOPEN = "tournament.reopen"

Reader = Annotated[Actor, Depends(require(PERMISSION_READ))]
Editor = Annotated[Actor, Depends(require(PERMISSION_EDIT))]

router = APIRouter(prefix="/tournaments", tags=["turnier"])

NOT_FOUND = {status.HTTP_404_NOT_FOUND: {"description": "Nicht gefunden"}}
CONFLICT = {status.HTTP_409_CONFLICT: {"description": "Im aktuellen Zustand nicht möglich"}}
WRITE = {**NOT_FOUND, **CONFLICT}
# Nicht gesetzte Katalogfelder in `definition` fehlen in der Antwort, wie im Katalog.
COMPETITION_RESPONSE = {"response_model_exclude_unset": True}

TOURNAMENT = "/{tournament_id}"
RANGES = "/{tournament_id}/ranges"
CLASSES = "/{tournament_id}/classes"
COMPETITIONS = "/{tournament_id}/competitions"
COMPETITION = "/{tournament_id}/competitions/{competition_id}"


async def _competition(
    session: AsyncSession, item: Competition, cache: service.CatalogCache | None = None
) -> CompetitionOut:
    """Wettbewerb mit dem je Abruf berechneten Vermerk „Katalog seit der Übernahme geändert“."""
    status_ = await service.catalog_status(session, item, cache)
    return CompetitionOut.model_validate(item).model_copy(
        update={
            "catalog_changed": status_.changed,
            "catalog_stand_then": status_.stand_then,
            "catalog_stand_now": status_.stand_now,
        }
    )


async def _competitions(session: AsyncSession, items: list[Competition]) -> list[CompetitionOut]:
    cache: service.CatalogCache = {}
    return [await _competition(session, item, cache) for item in items]


async def _overview(
    session: AsyncSession,
    tournament: Tournament,
    ranges: list[Range],
    classes: list[TournamentClass],
    competitions: list[Competition],
) -> TournamentOverview:
    return TournamentOverview.model_validate(
        {
            **TournamentOut.model_validate(tournament).model_dump(),
            "ranges": [RangeOut.model_validate(item) for item in ranges],
            "classes": [ClassOut.model_validate(item) for item in classes],
            "competitions": await _competitions(session, competitions),
        }
    )


async def _overview_of(session: AsyncSession, tournament_id: UUID) -> TournamentOverview:
    return await _overview(session, *await service.get_overview(session, tournament_id))


def _template_unavailable(exc: tournament_templates.TemplateUnavailableError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_409_CONFLICT, content=jsonable_encoder(exc.out()))


def _person_index(request: Request) -> object:
    """Suchindex der Teilnehmer (Modul `teilnehmer`), für die Übungspersonen."""
    return request.app.state.person_index


# --- Turnier -----------------------------------------------------------------


@router.get("", summary="Alle Turniere")
async def list_tournaments(session: SessionDep, _: Reader) -> list[TournamentOut]:
    return [TournamentOut.model_validate(t) for t in await service.list_tournaments(session)]


DUPLICATE = (
    "Gibt es schon ein Turnier mit gleichem Namen (ohne Groß-/Kleinschreibung und Leerzeichen am "
    "Rand) und gleichem Anfangsdatum, antwortet der Server 409 mit Feldfehler `name` („Ein "
    "Turnier mit diesem Namen und Datum gibt es schon.“). Gleicher Name an einem anderen Tag ist "
    "erlaubt; das Übungsturnier zählt nicht mit."
)


@router.post(
    "",
    summary="Turnier anlegen",
    description=DUPLICATE,
    status_code=status.HTTP_201_CREATED,
    responses=CONFLICT,
)
async def create_tournament(
    data: TournamentCreate, session: SessionDep, events: EventHubDep, _: Editor
) -> TournamentOut:
    return TournamentOut.model_validate(await service.create_tournament(session, events, data))


@router.post(
    "/from-template",
    summary="Turnier aus einer fertigen Vorlage anlegen",
    description=(
        "Legt ein Turnier im Entwurf aus einer Vorlage von `GET /tournament-templates` an: "
        "Grundeinstellungen, Schießstände, Klassen und Wettbewerbe. Die Wettbewerbe entstehen "
        "frisch "
        "aus dem aktuellen Katalog (wie `POST …/competitions`). 422 bei unbekannter Vorlage. "
        "409 mit `code` `template_unavailable`, wenn der Katalog etwas der Vorlage nicht hat "
        "(dann wird nichts angelegt): `missing` nennt je Lücke die Art (`competition`: "
        "Kennziffer oder Variante, `classes`: Klassen des Verbands), Verband, Kennziffer, "
        "Variante und `message_de`. 409 mit Feldfehler `name`, wenn es ein Turnier mit diesem "
        "Namen und Anfangsdatum schon gibt. Antwort: das Turnier mit Schießständen, Klassen und "
        "Wettbewerben."
    ),
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_409_CONFLICT: {
            "description": "Vorlage passt nicht zum Katalog (`template_unavailable`) oder "
            "Turnier gibt es schon (Feldfehler `name`)",
            "model": TemplateUnavailableOut,
        }
    },
    response_model=TournamentOverview,
    **COMPETITION_RESPONSE,
)
async def create_from_template(
    data: TournamentFromTemplate, session: SessionDep, events: EventHubDep, actor: Editor
) -> TournamentOverview | JSONResponse:
    try:
        tournament = await tournament_templates.create_from_template(session, events, actor, data)
    except tournament_templates.TemplateUnavailableError as exc:
        return _template_unavailable(exc)
    return await _overview_of(session, tournament.id)


@router.post(
    "/practice",
    summary="Übungsturnier mit Beispieldaten anlegen",
    description=(
        "Legt das Übungsturnier an (`is_practice: true`, Status aktiv, heutiges Datum): zwei "
        "Schießstände, drei Wettbewerbe aus dem Katalog (Fallscheibe Flinte 15 m 4401 und 4403 "
        "nach Reihenfolge, Präzision 1001 nach Zeitplan mit Durchgängen um die aktuelle Uhrzeit), "
        "zwölf erfundene Personen in drei erfundenen Vereinen (Mitgliedsnummer `ÜBUNG-…`, kein "
        "Geburtsdatum) und Starts in allen Zuständen mit Ergebnissen, Korrektur und Abbruch – "
        "alles über die echten Abläufe, also mit Wertung, Ranglisten und Protokoll. Es gibt "
        "höchstens ein Übungsturnier: Ein zweiter Aufruf antwortet 409 mit `code` "
        "`practice_exists` und der `tournament_id` des bestehenden. Entfernen mit "
        "`DELETE /tournaments/{id}`."
    ),
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_409_CONFLICT: {
            "description": "Es gibt schon ein Übungsturnier",
            "model": PracticeExistsOut,
        }
    },
    response_model=TournamentOverview,
    **COMPETITION_RESPONSE,
)
async def create_practice(
    request: Request, session: SessionDep, events: EventHubDep, actor: Editor
) -> TournamentOverview | JSONResponse:
    try:
        tournament = await practice.create_practice(session, events, actor, _person_index(request))
    except practice.PracticeExistsError as exc:
        body = PracticeExistsOut(detail=str(exc), tournament_id=exc.tournament_id)
        return JSONResponse(status_code=status.HTTP_409_CONFLICT, content=jsonable_encoder(body))
    except tournament_templates.TemplateUnavailableError as exc:
        return _template_unavailable(exc)
    return await _overview_of(session, tournament.id)


@router.get(TOURNAMENT, summary="Turnier", responses=NOT_FOUND)
async def get_tournament(tournament_id: UUID, session: SessionDep, _: Reader) -> TournamentOut:
    return TournamentOut.model_validate(await service.get_tournament(session, tournament_id))


@router.patch(
    TOURNAMENT,
    summary="Turnier ändern",
    description="Name oder Anfangsdatum ändern prüft auf Doppel wie das Anlegen. " + DUPLICATE,
    responses=WRITE,
)
async def update_tournament(
    tournament_id: UUID,
    data: TournamentUpdate,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> TournamentOut:
    tournament = await service.update_tournament(session, events, tournament_id, data)
    return TournamentOut.model_validate(tournament)


@router.post(
    f"{TOURNAMENT}/status",
    summary="Status wechseln",
    description=(
        "Schrittweise: `draft` → `active` → `closed`. Zurück verlangt zusätzlich die "
        f"Berechtigung `{PERMISSION_REOPEN}`."
    ),
    responses=WRITE,
)
async def change_status(
    tournament_id: UUID,
    data: StatusChange,
    request: Request,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> TournamentOut:
    async def authorize_reopen() -> Actor:
        return await require(PERMISSION_REOPEN)(request)

    tournament = await service.change_status(
        session, events, tournament_id, data.status, authorize_reopen
    )
    return TournamentOut.model_validate(tournament)


@router.delete(
    TOURNAMENT,
    summary="Turnier löschen (nur im Entwurf) oder Übung entfernen",
    description=(
        "Ein echtes Turnier lässt sich nur im Entwurf und ohne Anmeldungen löschen. Das "
        "Übungsturnier (`is_practice`) wird in jedem Status entfernt, samt Anmeldungen, Starts, "
        "Durchgängen, Ergebnissen mit Ereignisprotokoll, seinen Audit-Einträgen und den "
        "Übungspersonen und -vereinen. Übungspersonen, die inzwischen in einem anderen Turnier "
        "gemeldet sind, und Vereine mit echten Personen bleiben."
    ),
    status_code=status.HTTP_204_NO_CONTENT,
    responses=WRITE,
)
async def delete_tournament(
    tournament_id: UUID, request: Request, session: SessionDep, events: EventHubDep, actor: Editor
) -> Response:
    tournament = await service.get_tournament(session, tournament_id)
    if tournament.is_practice:
        await practice.remove_practice(
            session, events, actor, _person_index(request), tournament_id
        )
    else:
        await service.delete_tournament(session, events, tournament_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    f"{TOURNAMENT}/copy",
    summary="Turnier kopieren („wie letztes Jahr“)",
    description=(
        "Neues Turnier im Entwurf mit neuem Namen und Termin. Kopiert: Einstellungen, "
        "Ausschreibung, Schießstände, Klassen samt Zusammenlegung, Wettbewerbe mit ihrer "
        "Definition "
        "(auch bewusste Abweichungen vom Katalog), Startgeld und Mehrfachstart. Nicht kopiert: "
        "Anmeldungen, Starts, Durchgänge, Ergebnisse, Revisionen (jeder Wettbewerb beginnt mit "
        "Revision 1). Der Meldeschluss der Ausschreibung verschiebt sich um denselben Abstand "
        "wie der Beginn; ohne `date_to` dauert die Kopie so lange wie das Original, ohne "
        "`organizer` gilt der des Originals (`organizer: null` lässt ihn leer, ein Text setzt "
        "einen neuen). Je Wettbewerb aus dem Katalog meldet `catalog_changed`, ob sich der "
        "Katalog seit der Übernahme im Original geändert hat; die Kopie behält trotzdem die "
        "Definition des Originals (übernehmen: `POST …/competitions/{id}/reset-definition`), und "
        "derselbe Vermerk steht danach an jedem Abruf des kopierten Wettbewerbs. Die Kopie eines "
        "Übungsturniers ist ein normales Turnier ohne Teilnehmer. " + DUPLICATE
    ),
    status_code=status.HTTP_201_CREATED,
    responses=WRITE,
    **COMPETITION_RESPONSE,
)
async def copy_tournament(
    tournament_id: UUID,
    data: TournamentCopy,
    session: SessionDep,
    events: EventHubDep,
    actor: Editor,
) -> TournamentCopyOut:
    tournament, copied = await copying.copy_tournament(session, events, actor, tournament_id, data)
    return TournamentCopyOut(
        tournament=await _overview_of(session, tournament.id),
        competitions=[
            CopiedCompetitionOut(
                id=item.competition.id,
                source_id=item.source_id,
                name=item.competition.name,
                catalog_federation=item.competition.catalog_federation,
                catalog_code=item.competition.catalog_code,
                catalog_changed=item.catalog_changed,
                catalog_stand_then=item.catalog_stand_then,
                catalog_stand_now=item.catalog_stand_now,
                catalog_diff=item.catalog_diff,
            )
            for item in copied
        ],
    )


@router.get(
    f"{TOURNAMENT}/overview",
    summary="Turnier mit Schießständen, Klassen und Wettbewerben",
    responses=NOT_FOUND,
    **COMPETITION_RESPONSE,
)
async def get_overview(tournament_id: UUID, session: SessionDep, _: Reader) -> TournamentOverview:
    return await _overview_of(session, tournament_id)


# --- Ausschreibung ------------------------------------------------------------


@router.get(
    f"{TOURNAMENT}/announcement",
    summary="Ausschreibung",
    description=(
        "Gespeicherte Gliederung und Texte. `missing_default_blocks` nennt Abschnitte der "
        "Standardgliederung, die darin fehlen (z. B. „Schießstände“ bei älteren Turnieren), "
        "fertig zum Einfügen; beim Speichern wird das Feld ignoriert."
    ),
    responses=NOT_FOUND,
)
async def get_announcement(tournament_id: UUID, session: SessionDep, _: Reader) -> Announcement:
    return await announcement.get_announcement(session, tournament_id)


@router.put(
    f"{TOURNAMENT}/announcement",
    summary="Ausschreibung speichern",
    description=(
        "Ersetzt die Ausschreibung als Ganzes. Auch im laufenden Turnier änderbar, nicht mehr "
        "nach dem Abschluss. Texte sind reiner Text (Absätze mit Leerzeilen), kein HTML."
    ),
    responses=WRITE,
)
async def put_announcement(
    tournament_id: UUID,
    data: Announcement,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> Announcement:
    return await announcement.put_announcement(session, events, tournament_id, data)


@router.get(
    f"{TOURNAMENT}/announcement/document",
    summary="Ausschreibung zum Drucken",
    description=(
        "Sichtbare Bausteine in ihrer Reihenfolge; automatische Bausteine bringen die aktuellen "
        "Turnierdaten mit. Enthält keine Teilnehmerdaten. Formelle Wörter (`terms`, siehe "
        "`GET /terms`): je Wettbewerb die seines Verbands, für turnierweite Teile die des "
        "gemeinsamen Verbands aller Katalog-Wettbewerbe, sonst der Standardsatz. Abweichungen "
        "vom Katalog nennt die Ausschreibung nicht (dafür `…/catalog-diff`)."
    ),
    responses=NOT_FOUND,
)
async def get_announcement_document(
    tournament_id: UUID, session: SessionDep, _: Reader
) -> AnnouncementDocument:
    return await announcement.build_document(session, tournament_id)


# --- Schießstand -------------------------------------------------------------


@router.get(RANGES, summary="Schießstände", responses=NOT_FOUND)
async def list_ranges(tournament_id: UUID, session: SessionDep, _: Reader) -> list[RangeOut]:
    return [RangeOut.model_validate(r) for r in await service.list_ranges(session, tournament_id)]


@router.post(
    RANGES,
    summary="Schießstand anlegen",
    status_code=status.HTTP_201_CREATED,
    responses=WRITE,
)
async def create_range(
    tournament_id: UUID,
    data: RangeCreate,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> RangeOut:
    return RangeOut.model_validate(await service.create_range(session, events, tournament_id, data))


@router.put(f"{RANGES}/order", summary="Schießstände sortieren", responses=WRITE)
async def reorder_ranges(
    tournament_id: UUID, data: Order, session: SessionDep, events: EventHubDep, _: Editor
) -> list[RangeOut]:
    items = await service.reorder_ranges(session, events, tournament_id, data.ids)
    return [RangeOut.model_validate(item) for item in items]


@router.get(f"{RANGES}/{{range_id}}", summary="Schießstand", responses=NOT_FOUND)
async def get_range(
    tournament_id: UUID, range_id: UUID, session: SessionDep, _: Reader
) -> RangeOut:
    return RangeOut.model_validate(await service.get_range(session, tournament_id, range_id))


@router.patch(f"{RANGES}/{{range_id}}", summary="Schießstand ändern", responses=WRITE)
async def update_range(
    tournament_id: UUID,
    range_id: UUID,
    data: RangeUpdate,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> RangeOut:
    return RangeOut.model_validate(
        await service.update_range(session, events, tournament_id, range_id, data)
    )


@router.delete(
    f"{RANGES}/{{range_id}}",
    summary="Schießstand löschen",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=WRITE,
)
async def delete_range(
    tournament_id: UUID, range_id: UUID, session: SessionDep, events: EventHubDep, _: Editor
) -> Response:
    await service.delete_range(session, events, tournament_id, range_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Klasse ------------------------------------------------------------------


@router.get(CLASSES, summary="Klassen", responses=NOT_FOUND)
async def list_classes(tournament_id: UUID, session: SessionDep, _: Reader) -> list[ClassOut]:
    return [ClassOut.model_validate(c) for c in await service.list_classes(session, tournament_id)]


@router.post(
    CLASSES, summary="Klasse anlegen", status_code=status.HTTP_201_CREATED, responses=WRITE
)
async def create_class(
    tournament_id: UUID,
    data: ClassCreate,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> ClassOut:
    return ClassOut.model_validate(await service.create_class(session, events, tournament_id, data))


@router.post(
    f"{CLASSES}/import",
    summary="Klassen aus dem Katalog übernehmen",
    description=(
        "Kopiert die Klassen des Verbands. Klassen mit einem Kürzel, das es im Turnier schon "
        "gibt, bleiben unverändert. Antwort: die neu angelegten Klassen."
    ),
    status_code=status.HTTP_201_CREATED,
    responses=WRITE,
)
async def import_classes(
    tournament_id: UUID,
    data: ClassImport,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> list[ClassOut]:
    items = await service.import_classes(session, events, tournament_id, data.federation)
    return [ClassOut.model_validate(item) for item in items]


@router.put(f"{CLASSES}/order", summary="Klassen sortieren", responses=WRITE)
async def reorder_classes(
    tournament_id: UUID, data: Order, session: SessionDep, events: EventHubDep, _: Editor
) -> list[ClassOut]:
    items = await service.reorder_classes(session, events, tournament_id, data.ids)
    return [ClassOut.model_validate(item) for item in items]


@router.get(f"{CLASSES}/{{class_id}}", summary="Klasse", responses=NOT_FOUND)
async def get_class(
    tournament_id: UUID, class_id: UUID, session: SessionDep, _: Reader
) -> ClassOut:
    return ClassOut.model_validate(await service.get_class(session, tournament_id, class_id))


@router.patch(f"{CLASSES}/{{class_id}}", summary="Klasse ändern", responses=WRITE)
async def update_class(
    tournament_id: UUID,
    class_id: UUID,
    data: ClassUpdate,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> ClassOut:
    return ClassOut.model_validate(
        await service.update_class(session, events, tournament_id, class_id, data)
    )


@router.delete(
    f"{CLASSES}/{{class_id}}",
    summary="Klasse löschen",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=WRITE,
)
async def delete_class(
    tournament_id: UUID, class_id: UUID, session: SessionDep, events: EventHubDep, _: Editor
) -> Response:
    await service.delete_class(session, events, tournament_id, class_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Wettbewerb --------------------------------------------------------------


@router.get(COMPETITIONS, summary="Wettbewerbe", responses=NOT_FOUND, **COMPETITION_RESPONSE)
async def list_competitions(
    tournament_id: UUID, session: SessionDep, _: Reader
) -> list[CompetitionOut]:
    return await _competitions(session, await service.list_competitions(session, tournament_id))


@router.post(
    COMPETITIONS,
    summary="Wettbewerb anlegen",
    description=(
        "Aus dem Katalog mit `catalog_federation` und `catalog_code` (optional `variant_id`) "
        "oder als eigener Wettbewerb mit vollständiger `definition`. Nicht angegebene Felder "
        "kommen aus den Turnier-Einstellungen; `planning` und `heat_minutes` leitet der Server "
        "aus dem Ablauf ab."
    ),
    status_code=status.HTTP_201_CREATED,
    responses=WRITE,
    **COMPETITION_RESPONSE,
)
async def create_competition(
    tournament_id: UUID,
    data: CompetitionCreate,
    session: SessionDep,
    events: EventHubDep,
    actor: Editor,
) -> CompetitionOut:
    item = await service.create_competition(session, events, tournament_id, data, actor)
    return await _competition(session, item)


@router.put(
    f"{COMPETITIONS}/order",
    summary="Wettbewerbe sortieren",
    responses=WRITE,
    **COMPETITION_RESPONSE,
)
async def reorder_competitions(
    tournament_id: UUID, data: Order, session: SessionDep, events: EventHubDep, _: Editor
) -> list[CompetitionOut]:
    items = await service.reorder_competitions(session, events, tournament_id, data.ids)
    return await _competitions(session, items)


@router.get(
    f"{COMPETITIONS}/{{competition_id}}",
    summary="Wettbewerb",
    responses=NOT_FOUND,
    **COMPETITION_RESPONSE,
)
async def get_competition(
    tournament_id: UUID, competition_id: UUID, session: SessionDep, _: Reader
) -> CompetitionOut:
    item = await service.get_competition(session, tournament_id, competition_id)
    return await _competition(session, item)


@router.patch(
    f"{COMPETITIONS}/{{competition_id}}",
    summary="Wettbewerb ändern",
    description=(
        "Änderungen an den wertungsrelevanten Feldern (`definition`, `capture_mode`, "
        "`multi_start`, `max_starts`, `multi_start_rule`, `combined_ranking`) legen eine neue "
        "Revision an und melden `competition.definition_changed`. Sie sind auch im laufenden "
        "Turnier erlaubt, verlangen dann aber `reason`. `definition` wird als Ganzes ersetzt; "
        "ein weggelassenes optionales Feld ist danach entfernt."
    ),
    responses=WRITE,
    **COMPETITION_RESPONSE,
)
async def update_competition(
    tournament_id: UUID,
    competition_id: UUID,
    data: CompetitionUpdate,
    session: SessionDep,
    events: EventHubDep,
    actor: Editor,
) -> CompetitionOut:
    item = await service.update_competition(
        session, events, tournament_id, competition_id, data, actor
    )
    return await _competition(session, item)


@router.post(
    f"{COMPETITIONS}/{{competition_id}}/reset-definition",
    summary="Definition auf den Katalogwert zurücksetzen",
    description=(
        "Holt Variante und Wertung neu aus dem aktuellen Katalog („übernehmen“). Danach ist "
        "`catalog_changed` false, bis sich der Katalog wieder ändert."
    ),
    responses=WRITE,
    **COMPETITION_RESPONSE,
)
async def reset_definition(
    tournament_id: UUID,
    competition_id: UUID,
    session: SessionDep,
    events: EventHubDep,
    actor: Editor,
    data: DefinitionReset | None = None,
) -> CompetitionOut:
    data = data or DefinitionReset()
    item = await service.reset_definition(
        session, events, tournament_id, competition_id, data.variant_id, actor, data.reason
    )
    return await _competition(session, item)


@router.get(
    f"{COMPETITION}/revisions",
    summary="Revisionen der Wertung",
    description="Alle Stände der wertungsrelevanten Felder, die älteste zuerst.",
    responses=NOT_FOUND,
    **COMPETITION_RESPONSE,
)
async def list_revisions(
    tournament_id: UUID, competition_id: UUID, session: SessionDep, _: Reader
) -> list[RevisionOut]:
    items = await service.list_revisions(session, tournament_id, competition_id)
    return [RevisionOut.model_validate(item) for item in items]


@router.get(
    f"{COMPETITION}/revisions/{{revision}}",
    summary="Eine Revision der Wertung",
    responses=NOT_FOUND,
    **COMPETITION_RESPONSE,
)
async def get_revision(
    tournament_id: UUID,
    competition_id: UUID,
    revision: Annotated[int, Path(ge=1)],
    session: SessionDep,
    _: Reader,
) -> RevisionOut:
    item = await service.get_revision(session, tournament_id, competition_id, revision)
    return RevisionOut.model_validate(item)


FORM_DESCRIPTION = (
    "Maskenbeschreibung der Wertung (wie in der Erfassung, ohne Start): Abschnitte und Felder, "
    "Hinweise mit Art (`note_items`), Gleichstandskette mit Wortlaut (`tie_breakers_items`, "
    "`tie_breakers_after_items`, `tie_breakers_until_place`), Stechen (`shootoff_until_place`, "
    "`shootoff_at_max_score`). Texte kommen fertig vom Server."
)


def _scoring_part(definition: Mapping[str, Any]) -> dict[str, Any]:
    """Nur Variante und Wertung; Herkunft und Beschreibung braucht die Wertung nicht."""
    return {"variant": definition["variant"], "scoring": definition["scoring"]}


@router.get(
    f"{COMPETITION}/form",
    summary="Maskenbeschreibung eines Wettbewerbs",
    description=(
        FORM_DESCRIPTION + " `capture_mode` wählt die Darstellung; ohne Angabe gilt die des "
        "Wettbewerbs. 409, wenn sich die gespeicherte Definition nicht werten lässt."
    ),
    responses=NOT_FOUND,
)
async def get_competition_form(
    tournament_id: UUID,
    competition_id: UUID,
    session: SessionDep,
    _: Reader,
    capture_mode: CaptureMode | None = None,
) -> FormDescription:
    item = await service.get_competition(session, tournament_id, competition_id)
    try:
        return describe_form(_scoring_part(item.definition), capture_mode or item.capture_mode)
    except DefinitionError as exc:
        raise ConflictError(
            f"Die Definition des Wettbewerbs lässt sich nicht werten: {exc}."
        ) from exc


@router.post(
    f"{COMPETITIONS}/form-preview",
    summary="Maskenbeschreibung für eine ungespeicherte Definition",
    description=(
        FORM_DESCRIPTION + " Speichert nichts. 422, wenn sich die Definition nicht werten lässt."
    ),
    responses=NOT_FOUND,
)
async def preview_competition_form(
    tournament_id: UUID, data: FormPreviewRequest, session: SessionDep, _: Editor
) -> FormDescription:
    await service.get_tournament(session, tournament_id)
    try:
        stored = data.definition.model_dump(mode="json", exclude_none=True)
        return describe_form(_scoring_part(stored), data.capture_mode)
    except DefinitionError as exc:
        raise service.InvalidError(f"Die Definition lässt sich nicht werten: {exc}.") from exc


@router.get(
    f"{COMPETITION}/catalog-diff",
    summary="Abweichungen vom Katalog",
    description=(
        "Vergleicht die aktuelle Definition mit der Katalog-Variante, aus der sie stammt "
        "(aktueller Katalogstand). `deviates` kennzeichnet „abweichend vom Katalog“. "
        "Ohne Katalogherkunft ist die Liste leer. Nur für den Turnier-Editor; die "
        "Ausschreibung nennt keine Abweichungen."
    ),
    responses=NOT_FOUND,
)
async def get_catalog_diff(
    tournament_id: UUID, competition_id: UUID, session: SessionDep, _: Reader
) -> CatalogDiffOut:
    return await service.get_catalog_diff(session, tournament_id, competition_id)


@router.delete(
    f"{COMPETITIONS}/{{competition_id}}",
    summary="Wettbewerb löschen",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=WRITE,
)
async def delete_competition(
    tournament_id: UUID,
    competition_id: UUID,
    session: SessionDep,
    events: EventHubDep,
    _: Editor,
) -> Response:
    await service.delete_competition(session, events, tournament_id, competition_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Vorlagen ----------------------------------------------------------------

templates_router = APIRouter(prefix="/tournament-templates", tags=["turnier"])


@templates_router.get(
    "",
    summary="Fertige Turnier-Vorlagen",
    description=(
        "Vorlagen aus dem Repository (`app/modules/turnier/templates/`) mit Name, einem Satz "
        "Beschreibung, Schießständen und den enthaltenen Wettbewerben (Kennziffer und Name aus dem "
        "aktuellen Katalog). `available: false`: Die Kennziffer fehlt im Katalog; dann lässt "
        "sich die Vorlage nicht anlegen. Anlegen mit `POST /tournaments/from-template`."
    ),
)
async def list_templates(session: SessionDep, _: Reader) -> list[TournamentTemplateOut]:
    return await tournament_templates.list_templates(session)


# Router des Moduls: Turniere und Vorlagen.
module_router = APIRouter()
module_router.include_router(router)
module_router.include_router(templates_router)
