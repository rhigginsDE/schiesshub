"""Ein- und Ausgabeformate des Moduls `anzeige`. Feldnamen englisch.

`DisplayConfig` ist der Inhalt der Spalte `display.config`: geordnete Szenen und globale
Einstellungen. Eingaben sind streng: unbekannte Szenenarten und Optionen sind Fehler.

Welche Szenenarten es gibt, bestimmen die Anbieter im Register (`scenes`): Sie werden hier beim
Import angemeldet, danach entstehen die Unions über `kind` (`Scene`, `FeedScene`, `SceneKind`).

Der Feed (`FeedOut`) enthält alles, was ein Bildschirm zum Zeichnen braucht. Texte, die aus dem
Server kommen und auf dem Bildschirm erscheinen, sind deutsch.
"""

from datetime import date, datetime
from functools import reduce
from operator import or_
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.anzeige import notice, scenes
from app.modules.anzeige.scenes import FeedSceneBase, SceneId
from app.modules.turnier.schemas import Id, StrictModel
from app.modules.turniere.anzeige import providers as turniere_scenes

# --- Szenenarten -------------------------------------------------------------

# Anmeldung in fester Reihenfolge; sie ist die Reihenfolge der Unions in OpenAPI. Neue Apps
# hängen ihre Anbieter hinten an.
scenes.register(*turniere_scenes.PROVIDERS, *notice.PROVIDERS)
scenes.close()

DisplayName = Annotated[str, Field(min_length=1, max_length=80)]
Sort = Annotated[int, Field(ge=0)]

SceneKind = Literal[scenes.kinds()]  # type: ignore[valid-type]
NameMode = Literal["as_person", "short"]
Theme = Literal["dark", "light"]

Scene = Annotated[
    reduce(or_, [provider.config_model for provider in scenes.providers()]),
    Field(discriminator="kind"),
]


class DisplayConfig(StrictModel):
    """Alles, was eine Anzeige zeigt und wie. Standardwerte: `defaults.DEFAULT_CONFIG`."""

    # Nacheinander gezeigt; eine einzelne Szene steht still.
    scenes: Annotated[list[Scene], Field(max_length=30)] = Field(default_factory=list)
    # as_person: Einstellung der Person; short: alle abgekürzt. Nie voller als die Person will.
    name_mode: NameMode = "as_person"
    # false: nie; true/as_person: nur bei Personen, die `show_club` gewählt haben.
    show_club: bool | Literal["as_person"] = "as_person"
    # Laufzeile am unteren Rand; leer = keine.
    ticker: Annotated[str, Field(max_length=500)] | None = None
    # Warnung „Sicherungs-Stick fehlt“ auf dieser Anzeige; null = Einstellung der Sicherung
    # (`warn_on_display`, Standard aus).
    show_backup_warning: bool | None = None
    # Hinweis „Ergebnisse vorläufig“, solange gezeigte Ergebnisse in der Einspruchsfrist sind.
    show_provisional_note: bool = True
    theme: Theme = "dark"

    @model_validator(mode="after")
    def _check(self) -> Self:
        ids = [scene.id for scene in self.scenes]
        duplicates = sorted({scene_id for scene_id in ids if ids.count(scene_id) > 1})
        if duplicates:
            raise ValueError(f"Szenen-ID mehrfach vergeben: {', '.join(duplicates)}.")
        return self


# --- Verwaltung --------------------------------------------------------------


class DisplayCreate(StrictModel):
    name: DisplayName
    # Ohne Angabe: automatisch das aktive Turnier.
    tournament_id: Id | None = None
    # Ohne Angabe: die Standardszenen (Live-Wertung und Startliste).
    config: DisplayConfig | None = None
    # Ohne Angabe: ans Ende.
    sort: Sort | None = None


class DisplayUpdate(StrictModel):
    name: DisplayName | None = None
    # null: automatisch das aktive Turnier.
    tournament_id: Id | None = None
    sort: Sort | None = None
    # Szenen und Einstellungen (ersetzt sie vollständig, wie `PUT …/config`). Zusammen mit
    # `tournament_id` werden die Szenen gegen das neue Turnier geprüft.
    config: DisplayConfig | None = None


class FeedPreviewRequest(StrictModel):
    """Feed für eine nicht gespeicherte Konfiguration (Vorschau in der Verwaltung)."""

    config: DisplayConfig
    # Ohne Angabe das Turnier der Anzeige; null: automatisch das aktive Turnier.
    tournament_id: Id | None = None


class DeviceAssign(StrictModel):
    device_id: Id


class SceneOrder(StrictModel):
    # Alle Szenen-IDs in der neuen Reihenfolge.
    ids: list[SceneId]


class DisplayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    tournament_id: UUID | None
    device_id: UUID | None
    config: DisplayConfig
    sort: int
    created_at: datetime
    updated_at: datetime


# --- Feed: Bausteine ---------------------------------------------------------


class FeedHeader(BaseModel):
    tournament_id: UUID | None
    # Turniername; ohne Turnier der Name der Anzeige.
    title: str
    organizer: str | None
    date_from: date | None
    date_to: date | None
    tournament_status: Literal["draft", "active", "closed"] | None
    # fixed: an der Anzeige gewählt; auto: das einzige aktive Turnier.
    tournament_mode: Literal["fixed", "auto"]
    # Ortszeit des Turniers (IANA-Name); die `*_local`-Felder im Feed stehen in dieser Zone.
    timezone: str
    # Übungsturnier (Kennzeichen „Übung“); false ohne Turnier.
    is_practice: bool = False


class FeedWarning(BaseModel):
    # backup_<code der Sicherung> oder provisional.
    code: str
    message: str


# --- Feed: Szenen ------------------------------------------------------------


class FeedIdleScene(FeedSceneBase):
    """Ruhe-Szene, wenn keine Szene etwas zu zeigen hat."""

    kind: Literal["idle"]
    heading: str
    text: str


FeedScene = Annotated[
    reduce(or_, [provider.feed_model for provider in scenes.providers()] + [FeedIdleScene]),
    Field(discriminator="kind"),
]


class FeedSkipped(BaseModel):
    scene_id: str
    kind: SceneKind
    # Warum nichts gezeigt wird, z. B. „Noch keine Ergebnisse“.
    reason: str
    # Betroffener Wettbewerb, wenn nur ein Teil der Szene leer ist.
    competition_id: UUID | None = None


class FeedOut(BaseModel):
    display_id: UUID
    display_name: str
    # Ändert sich nur, wenn sich der Inhalt ändert (ohne `server_time`); auch als ETag.
    version: str
    server_time: datetime
    theme: Theme
    header: FeedHeader
    # In dieser Reihenfolge zeigen, jede Seite `seconds` lang; nie leer.
    scenes: list[FeedScene]
    skipped: list[FeedSkipped]
    ticker: str | None
    warnings: list[FeedWarning]
    # Bei diesen Server-Ereignissen neu laden: genaue Namen (aus den bekannten Ereignissen des
    # Servers, `GET /events/names`), direkt für `EventSource.addEventListener` geeignet.
    reload_on: list[str]
    # Zusätzlich spätestens nach so vielen Sekunden neu laden (z. B. Ablauf der Einspruchsfrist).
    poll_seconds: int


# --- Szenenarten (Editor) ----------------------------------------------------


class SceneKindOut(BaseModel):
    """Eine Szenenart, wie sie der Szenen-Editor anbietet, mit ihrer Herkunft."""

    kind: SceneKind
    # App, aus der die Szenenart kommt (`GET /apps`), z. B. `turniere` oder `anzeige`.
    app: str
    app_title: str
    # Die App ist eingeschaltet. Sonst überspringt der Feed Szenen dieser Art.
    available: bool
    # Name der Szenenart ohne eigenen Titel der Szene (der Feed nennt oft einen genaueren).
    title_default: str | None
