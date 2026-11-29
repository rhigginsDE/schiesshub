"""Maskenbeschreibung eines Wettbewerbs für den Turnier-Editor (ohne Start)."""

import copy
import uuid

from tests.turnier.conftest import API, Api


async def _auflage(api: Api) -> tuple[str, dict]:
    tid = (await api.create_tournament())["id"]
    competition = await api.create(
        tid, "competitions", catalog_federation="dsb", catalog_code="1.31"
    )
    return tid, competition


async def test_form_of_competition_names_the_tie_chain(api: Api) -> None:
    tid, competition = await _auflage(api)

    response = await api.client.get(
        f"{API}/tournaments/{tid}/competitions/{competition['id']}/form"
    )

    assert response.status_code == 200
    form = response.json()
    assert form["capture_mode"] == competition["capture_mode"]
    # Reihenfolge und Schlüssel wie `tie_breakers`, jeder Eintrag mit Wortlaut.
    assert [item["id"] for item in form["tie_breakers_items"]] == form["tie_breakers"]
    assert [item["id"] for item in form["tie_breakers_after_items"]] == form["tie_breakers_after"]
    assert all(item["text"] and item["text"] != item["id"] for item in form["tie_breakers_items"])
    assert form["tie_breakers_until_place"] == 6
    assert form["tie_breakers_after"] == ["letzte_serie_rueckwaerts", "zehner", "neuner_abwaerts"]
    # Stechen beim Höchstergebnis ist von „Stechen bis Platz N“ und „gleicher Platz“ unterscheidbar.
    assert form["shootoff_at_max_score"] is True
    kinds = [item["kind"] for item in form["note_items"]]
    assert "max_score_shootoff" in kinds
    assert "max_score" not in kinds
    assert "shootoff" not in kinds


async def test_form_of_competition_takes_capture_mode(api: Api) -> None:
    tid, competition = await _auflage(api)
    url = f"{API}/tournaments/{tid}/competitions/{competition['id']}/form"

    shot = (await api.client.get(url, params={"capture_mode": "shot"})).json()
    series = (await api.client.get(url, params={"capture_mode": "series"})).json()

    assert (shot["capture_mode"], series["capture_mode"]) == ("shot", "series")


async def test_form_of_unknown_competition(api: Api) -> None:
    tid = (await api.create_tournament())["id"]
    response = await api.client.get(f"{API}/tournaments/{tid}/competitions/{uuid.uuid4()}/form")
    assert response.status_code == 404


async def test_preview_describes_an_unsaved_definition(api: Api) -> None:
    tid, competition = await _auflage(api)
    definition = copy.deepcopy(competition["definition"])
    definition["scoring"].pop("stechen_bei_hoechstergebnis")
    definition["scoring"]["hoechstergebnis_gleicher_rang"] = True

    response = await api.client.post(
        f"{API}/tournaments/{tid}/competitions/form-preview",
        json={"definition": definition, "capture_mode": "shot"},
    )

    assert response.status_code == 200
    form = response.json()
    assert form["shootoff_at_max_score"] is False
    assert "max_score" in [item["kind"] for item in form["note_items"]]
    # Gespeichert wurde nichts.
    saved = await api.client.get(f"{API}/tournaments/{tid}/competitions/{competition['id']}")
    assert saved.json()["definition"] == competition["definition"]


async def test_preview_rejects_a_definition_that_cannot_be_scored(api: Api) -> None:
    tid, competition = await _auflage(api)
    definition = copy.deepcopy(competition["definition"])
    # Beides zugleich schließt sich aus (Stechen oder gleicher Platz beim Höchstergebnis).
    definition["scoring"]["hoechstergebnis_gleicher_rang"] = True

    response = await api.client.post(
        f"{API}/tournaments/{tid}/competitions/form-preview",
        json={"definition": definition, "capture_mode": "shot"},
    )

    assert response.status_code == 422


async def test_form_says_up_front_what_the_server_cannot_decide(api: Api) -> None:
    """1.31 schießt ganze Ringe auf eine Scheibe ohne Innenzehner: Zehntel für den Gleichstand
    erfasst die Wertung nicht, also entscheidet ab dort ein Mensch – und der Hinweis zu den
    freiwilligen Feldern nennt keine Innenzehner."""
    tid, competition = await _auflage(api)
    url = f"{API}/tournaments/{tid}/competitions/{competition['id']}/form"

    form = (await api.client.get(url, params={"capture_mode": "series"})).json()

    assert form["tie_breakers"][-1] == "zehntel_gesamt"
    assert form["tie_breakers_manual_from"] == "zehntel_gesamt"
    assert "zehntel_gesamt" not in form["tie_breakers_evaluated"]
    notes = {item["kind"]: item["text"] for item in form["note_items"]}
    assert notes["tie_break_manual"].startswith("Gleichstand (Plätze bis 6) ab „")
    assert "Innenzehner" not in notes["tens_optional"]


async def test_preview_names_shared_place_after_the_limit(api: Api) -> None:
    tid, competition = await _auflage(api)
    definition = copy.deepcopy(competition["definition"])
    definition["scoring"]["gleichstand_danach"] = []

    response = await api.client.post(
        f"{API}/tournaments/{tid}/competitions/form-preview",
        json={"definition": definition, "capture_mode": "shot"},
    )

    assert response.status_code == 200
    form = response.json()
    assert form["tie_breakers_after_items"] == []
    notes = {item["kind"]: item["text"] for item in form["note_items"]}
    assert notes["tie_shared_place"] == (
        "Gleichstand ab Platz 7: gleicher Platz (die Wertung nennt dafür kein Kriterium)."
    )
