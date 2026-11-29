"""App-Ebene: Liste der Apps, Zuordnung der Fachpakete im Manifest und `GET /apps`."""

from collections.abc import Callable
from pathlib import Path

import httpx

from app.apps import APP_IDS, APPS, SETTING_KEY, AppSettings
from app.core.config import Settings
from app.core.settings_store import put_setting
from app.main import create_app
from app.modules import MODULES
from tests.conftest import REAL_CATALOG_DIR, running

API = "/api/v1"


def test_every_manifest_app_exists() -> None:
    for module in MODULES:
        assert module.app is None or module.app in APP_IDS, module.name


def test_assignment_of_modules() -> None:
    by_name = {module.name: module.app for module in MODULES}
    assert by_name == {
        "system": None,
        "auth": None,
        "backup": None,
        "katalog": "turniere",
        "turnier": "turniere",
        "teilnehmer": "turniere",
        "starts": "turniere",
        "ergebnisse": "turniere",
        "export": "turniere",
        "anzeige": "anzeige",
    }


def test_apps_are_unique_and_described() -> None:
    assert [app.id for app in APPS] == ["turniere", "anzeige"]
    assert len({app.order for app in APPS}) == len(APPS)
    for app in APPS:
        assert app.title
        assert app.description.endswith(".")


async def test_get_apps(client: httpx.AsyncClient) -> None:
    response = await client.get(f"{API}/apps")
    assert response.status_code == 200
    assert response.json() == [
        {
            "id": "turniere",
            "title": "Turniere",
            "description": APPS[0].description,
            "order": 10,
            "enabled": True,
            "modules": ["katalog", "turnier", "teilnehmer", "starts", "ergebnisse", "export"],
        },
        {
            "id": "anzeige",
            "title": "Anzeige",
            "description": APPS[1].description,
            "order": 20,
            "enabled": True,
            "modules": ["anzeige"],
        },
    ]


async def test_get_apps_reads_setting(
    clean_db: None, settings_for: Callable[[Path], Settings]
) -> None:
    app = create_app(settings_for(REAL_CATALOG_DIR))
    async with running(app) as client:
        async with app.state.session_factory() as session, session.begin():
            await put_setting(session, SETTING_KEY, AppSettings(disabled=["turniere"]))
        data = (await client.get(f"{API}/apps")).json()
    assert {item["id"]: item["enabled"] for item in data} == {"turniere": False, "anzeige": True}


def test_operation_ids(settings_for: Callable[[Path], Settings]) -> None:
    spec = create_app(settings_for(REAL_CATALOG_DIR)).openapi()
    assert spec["paths"][f"{API}/apps"]["get"]["operationId"] == "system_list_apps"
    assert (
        spec["paths"][f"{API}/displays/scene-kinds"]["get"]["operationId"]
        == "anzeige_list_scene_kinds"
    )
