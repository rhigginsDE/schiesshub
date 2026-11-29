"""Alle Module der Anwendung.

Ein Modul ist ein Paket mit `router`, `schemas`, `service`, bei Bedarf `models`, und einem
`manifest` in seiner `__init__.py`. Neue Module werden hier in die Liste eingetragen;
`app.main` registriert sie, und Alembic findet darüber ihre Tabellen.

Über den Modulen steht die App-Ebene (`app.apps`): Jedes Manifest nennt seine App (`app`).
Das Paket `turniere` ist kein Modul, sondern enthält Bausteine der App Turniere, die zu keinem
einzelnen Modul gehören (z. B. ihre Szenenarten für die Anzeige); es steht nicht in der Liste.
"""

from app.core.module import ModuleManifest
from app.modules import (
    anzeige,
    auth,
    backup,
    ergebnisse,
    export,
    katalog,
    starts,
    system,
    teilnehmer,
    turnier,
)

MODULES: list[ModuleManifest] = [
    system.manifest,
    katalog.manifest,
    turnier.manifest,
    teilnehmer.manifest,
    starts.manifest,
    ergebnisse.manifest,
    auth.manifest,
    backup.manifest,
    anzeige.manifest,
    export.manifest,
]
