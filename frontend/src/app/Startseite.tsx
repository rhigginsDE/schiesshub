import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Kachel, KachelRaster } from "../components/Kachel";
import { AnzeigeGeraetStart, useIstAnzeigeGeraet } from "./anzeigeGeraet";
import { type AppManifest, useSichtbareApps } from "./apps";
import { type ModulManifest, useStationen } from "./modul";
import s from "./Startseite.module.css";
import { KeineAufgabe, ModulGruppe } from "./startBausteine";

/**
 * Startseite: die Module, die diese Rolle sieht, je als Karte (Icon, Name, Zweck, darunter ihre
 * Stationen), darunter System „für alle Module“. Die Karte führt zur ersten Station des Moduls,
 * bei Turniere zur Übersicht mit dem Ablauf. Ein reines Anzeige-Gerät geht direkt auf seinen
 * Bildschirm.
 */
export function Startseite() {
  const anzeigeGeraet = useIstAnzeigeGeraet();
  if (anzeigeGeraet) return <AnzeigeGeraetStart />;
  return <Moduluebersicht />;
}

function Moduluebersicht() {
  const { t } = useTranslation("shell");
  const apps = useSichtbareApps();
  const stationen = useStationen();
  const plattform = stationen.filter((modul) => modul.app === null);
  return (
    <div className={s.seite}>
      <div className={s.kopf}>
        <div className={s.kopfText}>
          <h1 className="h-display">{t("start.module_ueberschrift")}</h1>
          <p className="gedaempft">{t("start.module_einleitung")}</p>
        </div>
      </div>
      {stationen.length === 0 && <KeineAufgabe />}
      {apps.length > 0 && (
        <ul className={s.module} aria-label={t("start.module_liste")}>
          {apps.map((app) => (
            <ModulKarte
              key={app.id}
              app={app}
              stationen={stationen.filter((modul) => modul.app === app.id)}
            />
          ))}
        </ul>
      )}
      {plattform.length > 0 && (
        <ModulGruppe app={null} stufe="h2">
          <KachelRaster>
            {plattform.map((modul) => (
              <Kachel
                key={modul.id}
                pfad={modul.navigation.pfad}
                icon={modul.navigation.icon}
                titel={t(`${modul.namensraum}:titel`)}
                text={t(`${modul.namensraum}:zweck`)}
              />
            ))}
          </KachelRaster>
        </ModulGruppe>
      )}
    </div>
  );
}

/**
 * Ein Modul: Der Kopf (Icon, Name, Zweck) führt zur ersten Station, darunter jede Station als
 * eigener Link. Nichts ist verschachtelt; die Fläche des Kopfs ist ein Tippziel.
 */
function ModulKarte({ app, stationen }: { app: AppManifest; stationen: ModulManifest[] }) {
  const { t } = useTranslation("shell");
  const Icon = app.icon;
  const name = t(`${app.namensraum}:app.titel`);
  const ziel = stationen[0]?.navigation.pfad ?? "/";
  const id = `modul-${app.id}`;
  return (
    <li className={s.modul}>
      <section className={s.modulInhalt} aria-labelledby={id}>
        <div className={s.modulKopf}>
          <span className={s.modulSymbol}>
            <Icon aria-hidden />
          </span>
          <div className={s.modulText}>
            <h2 id={id} className={s.modulName}>
              <Link to={ziel} className={s.modulLink}>
                {name}
              </Link>
            </h2>
            <p>{t(`${app.namensraum}:app.zweck`)}</p>
          </div>
          <ArrowRight aria-hidden className={s.modulPfeil} />
        </div>
        <ul className={s.stationen} aria-label={t("navigation.stationen_in", { modul: name })}>
          {stationen.map((modul) => {
            const StationIcon = modul.navigation.icon;
            return (
              <li key={modul.id}>
                <Link to={modul.navigation.pfad} className={s.station}>
                  <StationIcon aria-hidden />
                  {t(`${modul.namensraum}:titel`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </li>
  );
}
