"""Szenenarten der App `turniere` für die Anzeige: Live-Wertung, Startliste, Ergebnisliste und
Standanzeige (`providers.PROVIDERS`), angemeldet in `app.modules.anzeige.schemas`.
"""

# Die Anzeige zuerst laden: Sie baut beim Import ihre Szenen-Unions aus diesen Anbietern. So
# gelingt der Import auch, wenn jemand dieses Paket vor der Anzeige lädt.
import app.modules.anzeige  # noqa: F401
