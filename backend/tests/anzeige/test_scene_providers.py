"""Szenen-Register: Anmeldung, Unions über `kind`, Herkunft je Szenenart, ausgeschaltete Apps."""

import subprocess
import sys
from pathlib import Path
from typing import Any, Literal

import pytest
from pydantic import ValidationError

from app.apps import APP_IDS, SETTING_KEY, AppSettings
from app.core.settings_store import put_setting
from app.modules.anzeige import scenes
from app.modules.anzeige.notice import FeedNoticeScene, NoticeScene, build_notice
from app.modules.anzeige.schemas import DisplayConfig, FeedOut
from tests.anzeige.conftest import Api, Setup

KINDS = ("live_ranking", "startlist", "winners", "range", "notice")
BACKEND = Path(__file__).resolve().parents[2]


async def disable(api: Api, *app_ids: str) -> None:
    async with api.app.state.session_factory() as session, session.begin():
        await put_setting(session, SETTING_KEY, AppSettings(disabled=list(app_ids)))


# --- Register ------------------------------------------------------------------


def test_registered_kinds_in_fixed_order() -> None:
    assert scenes.kinds() == KINDS
    assert {p.kind: p.app for p in scenes.providers()} == {
        "live_ranking": "turniere",
        "startlist": "turniere",
        "winners": "turniere",
        "range": "turniere",
        "notice": "anzeige",
    }
    assert all(p.app in APP_IDS for p in scenes.providers())


def test_unions_are_complete() -> None:
    """Die Unions in Konfiguration und Feed enthalten jede angemeldete Art (und `idle`)."""

    def kinds_of(schema: dict[str, Any]) -> tuple[str, ...]:
        items = schema["properties"]["scenes"]["items"]
        mapping = {ref: kind for kind, ref in items["discriminator"]["mapping"].items()}
        return tuple(mapping[item["$ref"]] for item in items["oneOf"])

    assert kinds_of(DisplayConfig.model_json_schema()) == KINDS
    feed = FeedOut.model_json_schema()
    assert kinds_of(feed) == (*KINDS, "idle")
    skipped = feed["$defs"]["FeedSkipped"]["properties"]["kind"]["enum"]
    assert tuple(skipped) == KINDS


def test_unknown_kind_is_still_an_error() -> None:
    with pytest.raises(ValidationError):
        DisplayConfig.model_validate({"scenes": [{"id": "x", "kind": "weather"}]})
    with pytest.raises(ValidationError):
        DisplayConfig.model_validate({"scenes": [{"id": "x", "kind": "idle"}]})


def test_register_is_closed_after_import() -> None:
    provider = scenes.get_provider("notice")
    with pytest.raises(RuntimeError):
        scenes.register(provider)


def test_register_checks_kind_and_duplicates(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(scenes, "_closed", False)
    monkeypatch.setattr(scenes, "_providers", dict(scenes._providers))
    with pytest.raises(ValueError, match="schon angemeldet"):
        scenes.register(scenes.get_provider("notice"))

    class OtherScene(NoticeScene):
        kind: Literal["other"]  # type: ignore[assignment]

    wrong = scenes.SceneProvider(
        kind="other",
        app="anzeige",
        config_model=OtherScene,
        feed_model=FeedNoticeScene,
        build=build_notice,
    )
    with pytest.raises(ValueError, match=r"FeedNoticeScene.kind"):
        scenes.register(wrong)


def test_import_from_turniere_first() -> None:
    """Die Anbieter lassen sich auch vor der Anzeige laden (keine Import-Schleife)."""
    for module in ("app.modules.turniere.anzeige.providers", "app.modules.anzeige.scenes"):
        result = subprocess.run(
            [sys.executable, "-c", f"import {module}"],
            cwd=BACKEND,
            capture_output=True,
            text=True,
            check=False,
        )
        assert result.returncode == 0, result.stderr


# --- GET /displays/scene-kinds -----------------------------------------------------


async def test_scene_kinds(api: Api) -> None:
    data = await api.ok("GET", "/displays/scene-kinds")
    assert data == [
        {
            "kind": "live_ranking",
            "app": "turniere",
            "app_title": "Turniere",
            "available": True,
            "title_default": "Live-Wertung",
        },
        {
            "kind": "startlist",
            "app": "turniere",
            "app_title": "Turniere",
            "available": True,
            "title_default": "Startliste",
        },
        {
            "kind": "winners",
            "app": "turniere",
            "app_title": "Turniere",
            "available": True,
            "title_default": "Ergebnisliste",
        },
        {
            "kind": "range",
            "app": "turniere",
            "app_title": "Turniere",
            "available": True,
            "title_default": "Standanzeige",
        },
        {
            "kind": "notice",
            "app": "anzeige",
            "app_title": "Anzeige",
            "available": True,
            "title_default": "Hinweis",
        },
    ]


async def test_scene_kinds_with_app_disabled(api: Api) -> None:
    await disable(api, "turniere")
    data = await api.ok("GET", "/displays/scene-kinds")
    assert {item["kind"]: item["available"] for item in data} == {
        "live_ranking": False,
        "startlist": False,
        "winners": False,
        "range": False,
        "notice": True,
    }


# --- Feed ------------------------------------------------------------------------


async def test_feed_skips_scenes_of_disabled_app(api: Api, setup: Setup) -> None:
    display_id = await api.show(
        {"id": "info", "kind": "notice", "heading": "Siegerehrung um 15:30 Uhr"},
        {"id": "stand", "kind": "range", "range_id": setup.range_id},
        {"id": "wertung", "kind": "live_ranking"},
        tid=setup.tid,
    )
    before = await api.feed(display_id)
    assert [item["scene_id"] for item in before["skipped"]] == ["stand", "wertung"]
    assert "Modul" not in " ".join(item["reason"] for item in before["skipped"])

    await disable(api, "turniere")
    feed = await api.feed(display_id)
    assert [scene["kind"] for scene in feed["scenes"]] == ["notice"]
    reason = "Das Modul „Turniere“ ist ausgeschaltet."
    assert [(item["scene_id"], item["kind"], item["reason"]) for item in feed["skipped"]] == [
        ("stand", "range", reason),
        ("wertung", "live_ranking", reason),
    ]
    # Die Konfiguration bleibt unverändert und gültig.
    display = await api.ok("GET", f"/displays/{display_id}")
    assert [scene["kind"] for scene in display["config"]["scenes"]] == [
        "notice",
        "range",
        "live_ranking",
    ]


async def test_feed_idle_when_only_disabled_scenes(api: Api, setup: Setup) -> None:
    display_id = await api.show({"id": "wertung", "kind": "live_ranking"}, tid=setup.tid)
    await disable(api, "turniere")
    feed = await api.feed(display_id)
    assert [scene["kind"] for scene in feed["scenes"]] == ["idle"]
    assert feed["skipped"][0]["reason"] == "Das Modul „Turniere“ ist ausgeschaltet."
