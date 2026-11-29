import {
  ActionIcon,
  Button,
  Loader,
  Menu,
  Popover,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Check,
  ChevronDown,
  CircleSlash,
  KeyRound,
  LogIn,
  LogOut,
  Maximize2,
  Minimize2,
  MonitorSmartphone,
  Moon,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sun,
  TriangleAlert,
  Usb,
  UserRound,
  UsersRound,
} from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { schluessel } from "../api/abfragen";
import { appsSchluessel } from "../api/apps";
import { EREIGNIS_VERBUNDEN, type EreignisZuordnung, useServerEreignisse } from "../api/ereignisse";
import { Chip } from "../components/Chip";
import { useFehlerText } from "../components/FehlerHinweis";
import { Meldungen, zeigeMeldung } from "../components/Meldungen";
import { Leerzustand } from "../components/Zustand";
import { formatUhrzeit } from "../lib/format";
import { anmeldeSeiteZuPfad, PflichtSeite } from "../modules/auth/routen";
import s from "./AppShell.module.css";
import { AnmeldungProvider, useAnmeldung } from "./anmeldung";
import { useAppAn } from "./appSchalter";
import {
  type AppManifest,
  useAktiveApp,
  useAlleApps,
  useModulMerken,
  useModulZiele,
  useSichtbareApps,
} from "./apps";
import { darfMit, useRechte } from "./berechtigungen";
import { INHALT_ID, springeZumInhalt, useFokusNachSeitenwechsel } from "./fokusNavigation";
import { type ModulManifest, useAlleModule, useStationen } from "./modul";
import { useSeitenbreite } from "./seitenbreite";
import { modulZuPfad, useSeitentitel } from "./seitentitel";
import { useServerStatus } from "./serverStatus";
import { bannerAktion, useSicherungsLage, WARNUNG_SCHLUESSEL } from "./sicherungsLage";
import { WartungsBanner } from "./WartungsBanner";
import { WARTUNG_SCHLUESSEL } from "./wartung";

/** Ereignisse, auf die die Shell selbst hört: Anmelde-Zustand und Sicherung. */
const SHELL_EREIGNISSE: EreignisZuordnung = {
  [EREIGNIS_VERBUNDEN]: [
    schluessel.auth.status,
    schluessel.sicherung.alle,
    WARTUNG_SCHLUESSEL,
    appsSchluessel.apps,
    appsSchluessel.szenenArten,
  ],
  "auth.setup": [schluessel.auth.status],
  // Koppeln und PIN wurden Pflicht: Rechte und Anmelde-Lage ändern sich auf jedem Gerät.
  "auth.enforcement_changed": [schluessel.auth.status],
  "device.updated": [schluessel.auth.status],
  "device.deleted": [schluessel.auth.status],
  "role.updated": [schluessel.auth.status],
  "role.deleted": [schluessel.auth.status],
  "user.updated": [schluessel.auth.status],
  "backup.status": [schluessel.sicherung.status, WARNUNG_SCHLUESSEL],
  "backup.completed": [schluessel.sicherung.alle],
  "backup.failed": [schluessel.sicherung.alle],
  // Wiederherstellung: Hinweis auf allen Geräten (WartungsBanner)
  "backup.maintenance": [WARTUNG_SCHLUESSEL],
};

/** Rahmen jeder Seite: Kopfzeile mit Wortmarke, Stationen, Status, Anmeldung, Farbschema und Uhr. */
export function AppShell() {
  return (
    <AnmeldungProvider>
      <Rahmen />
      <Meldungen />
    </AnmeldungProvider>
  );
}

function useShellEreignisse() {
  const module = useAlleModule();
  const ereignisse = useMemo<EreignisZuordnung>(() => {
    const gesamt: Record<string, EreignisZuordnung[string][number][]> = {};
    for (const quelle of [SHELL_EREIGNISSE, ...module.map((modul) => modul.ereignisse ?? {})]) {
      for (const [name, keys] of Object.entries(quelle)) {
        gesamt[name] = [...(gesamt[name] ?? []), ...keys];
      }
    }
    return gesamt;
  }, [module]);
  useServerEreignisse(ereignisse);
}

function Rahmen() {
  useShellEreignisse();
  const { lage } = useAnmeldung();
  const pfad = useRouterState({ select: (zustand) => zustand.location.pathname });
  const anmeldeArt = anmeldeSeiteZuPfad(pfad);
  const anmeldeSeite = anmeldeArt !== null;
  useSeitentitel(pfad, anmeldeArt ?? lage.pflicht);
  useFokusNachSeitenwechsel(pfad);
  useModulMerken(pfad);
  const modulWahl = useModulWahl();

  if (lage.pruefe) {
    return (
      <div className={s.rahmen}>
        <div className={s.laedt} aria-busy="true">
          <Loader color="gruen" />
        </div>
      </div>
    );
  }

  // Anmelde-Seiten und Sperre: schlanke Kopfzeile ohne Stationen.
  if (anmeldeSeite || lage.pflicht) {
    return (
      <div className={s.rahmen}>
        <Sprunglink />
        <header className={s.leiste}>
          <Marke />
          <div className={s.status}>
            <Statusanzeige />
            <FarbschemaUmschalter />
            <Uhr />
          </div>
        </header>
        <WartungsBanner />
        <main className={s.inhalt} id={INHALT_ID} tabIndex={-1}>
          {anmeldeSeite ? <Outlet /> : lage.pflicht && <PflichtSeite seite={lage.pflicht} />}
        </main>
      </div>
    );
  }

  return (
    <div className={s.rahmen}>
      <Sprunglink />
      <div className={s.oben}>
        <header className={s.leiste} data-module={modulWahl.knopf ? "mehrere" : "eins"}>
          <Marke />
          {modulWahl.knopf && <ModulKnopf wahl={modulWahl} />}
          <Stationsnavigation wahl={modulWahl} />
          <div className={s.status}>
            <Statusanzeige />
            <SicherungsChip />
            <AnmeldeAnzeige />
            <BreitenUmschalter />
            <FarbschemaUmschalter />
            <Uhr />
          </div>
        </header>
        {/* Nur der Bildschirm (`/anzeige/schirm…`) folgt „auf der Anzeige warnen“; die Verwaltung
            unter `/anzeige` ist eine Station wie jede andere. */}
        <WartungsBanner />
        <SicherungsBanner istAnzeige={pfad.startsWith("/anzeige/schirm")} />
      </div>
      <main className={s.inhalt} id={INHALT_ID} tabIndex={-1}>
        <Seitenschutz pfad={pfad} />
      </main>
    </div>
  );
}

/** Erstes Fokusziel jeder Seite: springt über Kopfzeile und Hinweise direkt zum Inhalt. */
function Sprunglink() {
  const { t } = useTranslation("shell");
  return (
    <a
      href={`#${INHALT_ID}`}
      className={s.sprunglink}
      onClick={(ereignis) => {
        ereignis.preventDefault();
        springeZumInhalt();
      }}
    >
      {t("sprunglink")}
    </a>
  );
}

function Marke() {
  const { t } = useTranslation("shell");
  return (
    <Link to="/" className={s.marke} aria-label={t("marke.startseite")}>
      <img src="/icons/app-icon.svg" alt="" width={34} height={34} />
      <b className={s.markeSchrift}>
        schiesshub<span>.app</span>
      </b>
    </Link>
  );
}

export { modulZuPfad } from "./seitentitel";

/** Ohne die Berechtigung des Moduls erscheint statt der Seite ein klarer Hinweis. */
function Seitenschutz({ pfad }: { pfad: string }) {
  const { t } = useTranslation();
  const rechte = useRechte();
  const an = useAppAn();
  const apps = useAlleApps();
  const modul = modulZuPfad(useAlleModule(), pfad);
  const app = modul?.app ? apps.find((eintrag) => eintrag.id === modul.app) : undefined;
  // Das Modul ist auf diesem Server ausgeschaltet: sagen, warum die Seite fehlt.
  if (modul && app && !an(modul.app)) {
    return (
      <div className="panel">
        <Leerzustand
          icon={CircleSlash}
          titel={t("shell:modul.aus_titel", { modul: t(`${app.namensraum}:app.titel`) })}
          text={t("shell:modul.aus_text")}
          ueberschrift="h1"
        >
          <Button component={Link} to="/" variant="default">
            {t("aktion.zur_startseite")}
          </Button>
        </Leerzustand>
      </div>
    );
  }
  if (modul && !darfMit(rechte, modul.berechtigung)) {
    return (
      <div className="panel">
        <Leerzustand
          icon={ShieldAlert}
          titel={t("shell:berechtigung.seite_titel", { titel: t(`${modul.namensraum}:titel`) })}
          text={t("shell:berechtigung.seite_text")}
          ueberschrift="h1"
        >
          <Button component={Link} to="/" variant="default">
            {t("aktion.zur_startseite")}
          </Button>
          <Button component={Link} to="/anmelden" variant="default">
            {t("shell:anmeldung.person_wechseln")}
          </Button>
        </Leerzustand>
      </div>
    );
  }
  return <Outlet />;
}

interface ModulWahl {
  /** Menüknopf zeigen: mindestens zwei Module, oder ein Modul und System */
  knopf: boolean;
  apps: AppManifest[];
  aktiv: AppManifest | undefined;
  /** Stationen ohne Modul (System), die die Rolle sieht */
  plattform: ModulManifest[];
}

/**
 * Welche Module die Kopfzeile anbietet. Sieht die Rolle nur ein Modul und kein System, gibt es
 * keinen Knopf: Die Kopfzeile bleibt wie gehabt, alle Stationen stehen in einer Leiste.
 */
function useModulWahl(): ModulWahl {
  const apps = useSichtbareApps();
  const { app: aktiv } = useAktiveApp();
  const plattform = useStationen(null);
  const knopf = apps.length >= 2 || (apps.length === 1 && plattform.length > 0);
  return { knopf, apps, aktiv, plattform };
}

const PFEILE: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: 2,
  ArrowUp: -2,
  Home: -9,
  End: 9,
};

/** Pfeiltasten bewegen den Fokus zur nächsten Kachel in dieser Richtung (Raster wie angezeigt). */
function kachelFokus(ereignis: KeyboardEvent<HTMLElement>) {
  const richtung = PFEILE[ereignis.key];
  if (richtung === undefined) return;
  const kacheln = [...ereignis.currentTarget.querySelectorAll<HTMLElement>("[data-kachel]")];
  if (kacheln.length === 0) return;
  ereignis.preventDefault();
  const jetzt = kacheln.indexOf(document.activeElement as HTMLElement);
  let ziel = 0;
  if (richtung === 9) ziel = kacheln.length - 1;
  else if (richtung === -9 || jetzt < 0) ziel = 0;
  else if (Math.abs(richtung) === 1) ziel = (jetzt + richtung + kacheln.length) % kacheln.length;
  else ziel = kachelInReihe(kacheln, jetzt, richtung > 0);
  kacheln[ziel]?.focus();
}

/**
 * Hoch/runter: in der nächsten Reihe die Kachel mit der nächsten Spalte. Ohne Maße (z. B. im
 * Test) einfach die nächste bzw. vorige Kachel.
 */
function kachelInReihe(kacheln: HTMLElement[], jetzt: number, runter: boolean): number {
  const von = kacheln[jetzt]?.getBoundingClientRect();
  const andere = kacheln
    .map((kachel, nr) => ({ nr, box: kachel.getBoundingClientRect() }))
    .filter(({ box }) => von && (runter ? box.top > von.top + 4 : box.top < von.top - 4));
  if (!von || von.height === 0 || andere.length === 0) {
    return Math.min(kacheln.length - 1, Math.max(0, jetzt + (runter ? 1 : -1)));
  }
  const reihe = runter
    ? Math.min(...andere.map(({ box }) => box.top))
    : Math.max(...andere.map(({ box }) => box.top));
  const kandidaten = andere
    .filter(({ box }) => Math.abs(box.top - reihe) < 4)
    .sort((a, b) => Math.abs(a.box.left - von.left) - Math.abs(b.box.left - von.left));
  return kandidaten[0]?.nr ?? jetzt;
}

interface KachelProps {
  ziel: string;
  icon: AppManifest["icon"];
  name: string;
  zweck: string;
  aktuell?: "true" | "page";
  autofokus?: boolean;
  onWahl: () => void;
}

function ModulKachel({ ziel, icon: Icon, name, zweck, aktuell, autofokus, onWahl }: KachelProps) {
  const { t } = useTranslation("shell");
  return (
    <li>
      <Link
        to={ziel}
        className={s.kachel}
        data-kachel=""
        data-autofocus={autofokus || undefined}
        aria-current={aktuell}
        onClick={onWahl}
      >
        <span className={s.kachelSymbol}>
          <Icon aria-hidden />
        </span>
        <span className={s.kachelText}>
          <span className={s.kachelName}>
            {name}
            {aktuell && (
              <span className={s.kachelAktiv}>
                <Check aria-hidden />
                {t("modul.aktiv")}
              </span>
            )}
          </span>
          <span className={s.kachelZweck}>{zweck}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Modulwechsel als Kachelmenü neben der Wortmarke: Icon und Name des aktiven Moduls, aufgeklappt
 * ein Raster mit einer Kachel je Modul (Icon, Name, Zweck) und darunter System „für alle Module“.
 * Jede Modul-Kachel führt zur zuletzt benutzten Station des Moduls.
 */
function ModulKnopf({ wahl }: { wahl: ModulWahl }) {
  const { t } = useTranslation();
  const [offen, setOffen] = useState(false);
  const ziel = useModulZiele();
  const pfad = useRouterState({ select: (zustand) => zustand.location.pathname });
  const name = (app: AppManifest) => t(`${app.namensraum}:app.titel`);
  const aktiv = wahl.aktiv;
  const Icon = aktiv?.icon ?? Settings;
  const aktivName = aktiv ? name(aktiv) : t("system:titel");
  const schliessen = () => setOffen(false);

  return (
    <Popover
      opened={offen}
      onChange={setOffen}
      position="bottom-start"
      offset={8}
      withinPortal
      trapFocus
      returnFocus
      // Ohne Einblenden: Das Menü steht sofort, Fokus und Pfeiltasten greifen ab dem ersten Tastendruck.
      transitionProps={{ duration: 0 }}
      classNames={{ dropdown: s.launcher }}
    >
      <Popover.Target>
        <button
          type="button"
          className={s.modulKnopf}
          aria-label={t("shell:modul.knopf", { modul: aktivName })}
          onClick={() => setOffen((alt) => !alt)}
        >
          <Icon aria-hidden className={s.modulKnopfSymbol} />
          <span className={s.modulKnopfText}>{aktivName}</span>
          <ChevronDown aria-hidden className={s.modulKnopfPfeil} />
        </button>
      </Popover.Target>
      <Popover.Dropdown aria-label={t("shell:modul.wechseln")}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: Pfeiltasten für die Kacheln darin */}
        <div className={s.launcherInhalt} onKeyDown={kachelFokus}>
          <h2 className={`h-label ${s.launcherTitel}`}>{t("shell:modul.wechseln")}</h2>
          <ul className={s.kacheln}>
            {wahl.apps.map((app) => (
              <ModulKachel
                key={app.id}
                ziel={ziel(app.id) ?? "/"}
                icon={app.icon}
                name={name(app)}
                zweck={t(`${app.namensraum}:app.zweck`)}
                aktuell={app.id === aktiv?.id ? "true" : undefined}
                autofokus={app.id === aktiv?.id}
                onWahl={schliessen}
              />
            ))}
          </ul>
          {wahl.plattform.length > 0 && (
            <>
              <h3 className={`h-label ${s.launcherTitel} ${s.launcherTrenner}`}>
                {t("shell:modul.fuer_alle")}
              </h3>
              <ul className={s.kacheln}>
                {wahl.plattform.map((modul) => {
                  const z = modul.navigation.pfad;
                  const ist = pfad === z || pfad.startsWith(`${z}/`);
                  return (
                    <ModulKachel
                      key={modul.id}
                      ziel={z}
                      icon={modul.navigation.icon}
                      name={t(`${modul.namensraum}:titel`)}
                      zweck={t(`${modul.namensraum}:zweck`)}
                      aktuell={ist ? "page" : undefined}
                      onWahl={schliessen}
                    />
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}

/** Stationen des aktiven Moduls; ohne Modulknopf alle Stationen (wie vor den Modulen). */
function Stationsnavigation({ wahl }: { wahl: ModulWahl }) {
  const { t } = useTranslation();
  const alle = useStationen();
  const pfad = useRouterState({ select: (zustand) => zustand.location.pathname });
  const stationen = wahl.knopf
    ? alle.filter((modul) => modul.app !== null && modul.app === wahl.aktiv?.id)
    : alle;
  const beschriftung =
    wahl.knopf && wahl.aktiv
      ? t("shell:navigation.stationen_in", { modul: t(`${wahl.aktiv.namensraum}:app.titel`) })
      : t("shell:navigation.stationen");

  return (
    <nav
      className={s.stationen}
      aria-label={beschriftung}
      style={{ "--anzahl": stationen.length } as CSSProperties}
    >
      {stationen.map((modul) => {
        const Icon = modul.navigation.icon;
        const ziel = modul.navigation.pfad;
        const aktiv = pfad === ziel || pfad.startsWith(`${ziel}/`);
        return (
          <Link
            key={modul.id}
            to={ziel}
            className={s.station}
            aria-current={aktiv ? "page" : undefined}
          >
            <Icon aria-hidden />
            <span>{t(`${modul.namensraum}:titel`)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Statusanzeige() {
  const { t } = useTranslation("shell");
  const { verbindung, health } = useServerStatus();
  const ton = (
    {
      pruefe: "neutral",
      verbunden: "neutral",
      eingeschraenkt: "warn",
      gestoert: "krit",
      getrennt: "krit",
      wartung: "info",
    } as const
  )[verbindung];
  const hinweis = t(`status.hinweis_${verbindung}`, { version: health?.version ?? "?" });

  return (
    <Tooltip label={hinweis} multiline maw={260}>
      <Chip
        ton={ton}
        punkt
        role="status"
        className={[s.statusChip, ton === "neutral" && s.ruhig].filter(Boolean).join(" ")}
        data-verbindung={verbindung}
      >
        <span className={s.lang}>{t(`status.${verbindung}`)}</span>
        <span className={s.kurz} aria-hidden>
          {t(`status.${verbindung}_kurz`)}
        </span>
      </Chip>
    </Tooltip>
  );
}

/** Sicherungszustand in der Kopfzeile; nur mit `backup.read`. */
function SicherungsChip() {
  const { t, i18n } = useTranslation("shell");
  const { status } = useSicherungsLage(false);
  if (!status) return null;

  const warnung = status.warning;
  const letzte = status.last_snapshot?.ok ? new Date(status.last_snapshot.finished_at) : null;
  const text = warnung
    ? t(`sicherung.chip_${warnung.code}`, { defaultValue: t("sicherung.chip_warnung") })
    : letzte
      ? t("sicherung.chip_ok", { zeit: formatUhrzeit(letzte, i18n.language) })
      : t("sicherung.chip_keine");
  // Im Normalfall ruhig (gedämpfter Text); Farbe erst bei einer Warnung. Grün gehört der
  // Hauptaktion der Ansicht.
  const ton = warnung ? "krit" : "neutral";

  return (
    <Tooltip label={warnung?.message_de ?? t("sicherung.chip_hinweis")} multiline maw={280}>
      <Link to="/system/sicherung" className={`${s.chipLink} ${s.sicherungChip}`}>
        <Chip ton={ton} icon={Usb} className={warnung ? undefined : s.ruhig}>
          <span className={s.chipText}>{text}</span>
        </Chip>
      </Link>
    </Tooltip>
  );
}

/**
 * Banner direkt unter der Kopfzeile, wenn die Sicherung eine Warnung meldet: was los ist, was zu tun
 * ist, und genau die Aktion, die hilft. „Erneut prüfen“ nur, wo Prüfen etwas ändern kann (Stick).
 */
function SicherungsBanner({ istAnzeige }: { istAnzeige: boolean }) {
  const { t, i18n } = useTranslation("shell");
  const fehlerText = useFehlerText();
  const { warnung, darfVerwalten, pruefen, ausblenden } = useSicherungsLage(istAnzeige);
  if (!warnung) return null;
  const seit = new Date(warnung.since);
  const aktion = bannerAktion(warnung.code);
  // Passwort und Einstellungen kann nur ändern, wer die Sicherung verwalten darf.
  const nurBescheid = aktion !== "pruefen" && !darfVerwalten;
  const wasTun = nurBescheid
    ? t("sicherung.was_tun_ohne_recht")
    : t(`sicherung.was_tun_${warnung.code}`, { defaultValue: t("sicherung.was_tun_unbekannt") });

  return (
    <div className={s.banner} role="alert">
      <TriangleAlert className={s.bannerSymbol} aria-hidden />
      <div className={s.bannerText}>
        <strong className={s.bannerTitel}>{warnung.message_de}</strong>
        <span className={s.bannerWasTun}>
          <b>{t("sicherung.was_tun")}</b> {wasTun}
        </span>
        <span className={s.bannerZeile}>
          {t("sicherung.banner_seit")}{" "}
          <span className="num">{formatUhrzeit(seit, i18n.language)}</span>
        </span>
        {pruefen.isError && <span className={s.bannerFehler}>{fehlerText(pruefen.error)}</span>}
      </div>
      <div className={s.bannerAktionen}>
        {aktion === "pruefen" && (
          <Button
            variant="default"
            leftSection={<RefreshCw aria-hidden />}
            loading={pruefen.isPending}
            onClick={() => pruefen.mutate()}
          >
            {t("sicherung.erneut_pruefen")}
          </Button>
        )}
        {!nurBescheid && aktion !== "pruefen" && (
          <Button
            component={Link}
            to="/system/sicherung"
            variant="default"
            leftSection={aktion === "passwort" ? <KeyRound aria-hidden /> : <Usb aria-hidden />}
          >
            {aktion === "passwort"
              ? t("sicherung.passwort_festlegen")
              : t("sicherung.zur_sicherung")}
          </Button>
        )}
        <Button
          variant="subtle"
          color="gray"
          onClick={ausblenden}
          aria-label={t("sicherung.ausblenden")}
        >
          <span className={s.lang}>{t("sicherung.ausblenden")}</span>
          <span className={s.kurz} aria-hidden>
            {t("sicherung.ausblenden_kurz")}
          </span>
        </Button>
      </div>
    </div>
  );
}

/** Wer angemeldet ist, mit Abmelden und „Person wechseln“; im offenen Betrieb ein Hinweis. */
function AnmeldeAnzeige() {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  const { status, lage, abmelden } = useAnmeldung();
  const fehlerText = useFehlerText();
  const [laeuft, setLaeuft] = useState(false);

  if (!status) return null;

  if (lage.ausstehend === "einrichtung") {
    return (
      <Tooltip label={t("anmeldung.einrichtung_hinweis")} multiline maw={260}>
        <Link to="/einrichtung" className={s.chipLink}>
          <Chip ton="warn" icon={KeyRound}>
            <span className={s.chipText}>{t("anmeldung.einrichtung_ausstehend")}</span>
          </Chip>
        </Link>
      </Tooltip>
    );
  }

  // Offener Betrieb: Koppeln und Einloggen sind freiwillig, deshalb nur ein leiser Textknopf.
  // Ist Einloggen Pflicht, übernimmt ohnehin die Pflichtseite.
  if (lage.ausstehend === "koppeln" || !status.role) {
    const koppeln = lage.ausstehend === "koppeln";
    const text = koppeln ? t("anmeldung.koppeln") : t("anmeldung.anmelden");
    return (
      <Tooltip
        label={koppeln ? t("anmeldung.koppeln_hinweis") : t("anmeldung.anmelden_hinweis")}
        multiline
        maw={280}
      >
        <Button
          component={Link}
          to={koppeln ? "/pair" : "/anmelden"}
          variant="subtle"
          color="gray"
          className={s.leise}
          aria-label={text}
          leftSection={koppeln ? <MonitorSmartphone aria-hidden /> : <LogIn aria-hidden />}
        >
          <span className={s.leiseText}>{text}</span>
        </Button>
      </Tooltip>
    );
  }

  const wer = status.user?.name ?? status.device?.name ?? "";
  const abmeldenKlick = async () => {
    setLaeuft(true);
    try {
      await abmelden();
      zeigeMeldung({ ton: "info", titel: t("anmeldung.abgemeldet") });
    } catch (fehler) {
      zeigeMeldung({
        ton: "krit",
        titel: t("anmeldung.abmelden_fehler"),
        text: fehlerText(fehler),
      });
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <button type="button" className={s.person} aria-label={t("anmeldung.menue", { wer })}>
          {status.user ? <UserRound aria-hidden /> : <MonitorSmartphone aria-hidden />}
          <span className={s.personText}>
            <span className={s.personName}>{wer}</span>
            <span className={s.personRolle}> · {status.role.name}</span>
          </span>
          <ChevronDown className={s.personPfeil} aria-hidden />
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          {status.user
            ? t("anmeldung.angemeldet_als", { name: status.user.name, rolle: status.role.name })
            : t("anmeldung.geraet_rolle", { name: wer, rolle: status.role.name })}
        </Menu.Label>
        <Menu.Item
          leftSection={<UsersRound aria-hidden />}
          onClick={() => void navigate({ to: "/anmelden" })}
        >
          {status.user ? t("anmeldung.person_wechseln") : t("anmeldung.anmelden")}
        </Menu.Item>
        {status.user && (
          <Menu.Item
            leftSection={<LogOut aria-hidden />}
            disabled={laeuft}
            onClick={() => void abmeldenKlick()}
          >
            {t("anmeldung.abmelden")}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

function BreitenUmschalter() {
  const { t } = useTranslation("shell");
  const [breite, setBreite] = useSeitenbreite();
  const beschriftung = breite === "voll" ? t("breite.zu_zentriert") : t("breite.zu_voll");

  return (
    <Tooltip label={beschriftung}>
      <ActionIcon
        variant="default"
        size={44}
        className={s.breitenUmschalter}
        aria-label={beschriftung}
        onClick={() => setBreite(breite === "voll" ? "zentriert" : "voll")}
      >
        {breite === "voll" ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
      </ActionIcon>
    </Tooltip>
  );
}

function FarbschemaUmschalter() {
  const { t } = useTranslation("shell");
  const { setColorScheme } = useMantineColorScheme();
  const aktuell = useComputedColorScheme("dark");
  const beschriftung = aktuell === "dark" ? t("farbschema.zu_hell") : t("farbschema.zu_dunkel");

  return (
    <Tooltip label={beschriftung}>
      <ActionIcon
        variant="default"
        size={44}
        aria-label={beschriftung}
        onClick={() => setColorScheme(aktuell === "dark" ? "light" : "dark")}
      >
        {aktuell === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
      </ActionIcon>
    </Tooltip>
  );
}

function Uhr() {
  const { i18n } = useTranslation();
  const [jetzt, setJetzt] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setJetzt(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <time className={`${s.uhr} num`} dateTime={jetzt.toISOString().slice(0, 16)}>
      {formatUhrzeit(jetzt, i18n.language)}
    </time>
  );
}
