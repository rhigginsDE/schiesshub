import { useLocalStorage } from "@mantine/hooks";
import { useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useMemo } from "react";
import { useAppAn } from "./appSchalter";
import type { Anforderung } from "./berechtigungen";
import { type ModulManifest, stationenAus, useAlleModule, useModule } from "./modul";
import { modulZuPfad } from "./seitentitel";

/**
 * Eine App fasst Stationen und Bereiche (`ModulManifest`) zu einem Modul zusammen, z. B. Turniere
 * oder Anzeige. Für Nutzer heißt sie „Modul“; im Code „App“, damit sie nicht mit `ModulManifest`
 * (Station oder Bereich) verwechselt wird. Welche Station zu welcher App gehört, steht in deren
 * Manifest (`ModulManifest.app`); `null` dort heißt Plattform (System).
 *
 * Texte: In `src/locales/<sprache>/<namensraum>.json` stehen `app.titel` (Modulname) und
 * `app.zweck` (ein Satz, wofür das Modul da ist).
 */
export interface AppManifest {
  /** Kennung, gleich `id` in `GET /api/v1/apps` und `ModulManifest.app` */
  id: string;
  /** Namensraum der Sprachdatei mit `app.titel` und `app.zweck` */
  namensraum: string;
  /** Eigenes, unverwechselbares Icon (Menüknopf, Kacheln, Startseite) */
  icon: LucideIcon;
  /** Reihenfolge in Menü und Startseite (aufsteigend) */
  reihenfolge: number;
  /** Recht, um Inhalte der App zu sehen (z. B. Ansichten auf der Anzeige einzustellen) */
  berechtigung?: Anforderung;
}

const AppKontext = createContext<AppManifest[]>([]);

export const AppProvider = AppKontext.Provider;

const AKTIV_SPEICHER = "schiesshub.modul.aktiv";
const LETZTE_SPEICHER = "schiesshub.modul.letzte";

/** Alle angemeldeten Apps in ihrer Reihenfolge, auch ausgeschaltete. */
export function useAlleApps(): AppManifest[] {
  const apps = useContext(AppKontext);
  return useMemo(() => [...apps].sort((a, b) => a.reihenfolge - b.reihenfolge), [apps]);
}

/** Apps, die auf diesem Server eingeschaltet sind (ohne Antwort des Servers: alle). */
export function useApps(): AppManifest[] {
  const alle = useAlleApps();
  const an = useAppAn();
  return useMemo(() => alle.filter((app) => an(app.id)), [alle, an]);
}

/** App eines Moduls; `undefined` = Plattform oder unbekannt. */
export function appVonModul(
  apps: readonly AppManifest[],
  modul: ModulManifest | undefined,
): AppManifest | undefined {
  return modul?.app ? apps.find((app) => app.id === modul.app) : undefined;
}

/** Stationen je App (Reihenfolge der Apps); die Plattform (`null`) steht zuletzt. */
export function stationenJeApp(
  apps: readonly AppManifest[],
  stationen: readonly ModulManifest[],
): { app: AppManifest | null; stationen: ModulManifest[] }[] {
  const gruppen: { app: AppManifest | null; stationen: ModulManifest[] }[] = apps.map((app) => ({
    app,
    stationen: stationen.filter((modul) => modul.app === app.id),
  }));
  gruppen.push({ app: null, stationen: stationen.filter((modul) => modul.app === null) });
  return gruppen.filter((gruppe) => gruppe.stationen.length > 0);
}

/** Alle sichtbaren Stationen (auch System) für Kopfzeile und Startseite. */
function useAlleStationen(): ModulManifest[] {
  const alle = useAlleModule();
  const sichtbar = useModule();
  return useMemo(() => stationenAus(alle, sichtbar), [alle, sichtbar]);
}

/** Eingeschaltete Apps mit mindestens einer Station, die die Rolle sieht. */
export function useSichtbareApps(): AppManifest[] {
  const apps = useApps();
  const stationen = useAlleStationen();
  return useMemo(
    () => apps.filter((app) => stationen.some((modul) => modul.app === app.id)),
    [apps, stationen],
  );
}

/** Station zur Adresse: die mit dem längsten passenden Pfad. */
function stationZuPfad(stationen: readonly ModulManifest[], pfad: string) {
  return modulZuPfad([...stationen], pfad);
}

function useGespeichert() {
  const [aktiv, setAktiv] = useLocalStorage<string | null>({
    key: AKTIV_SPEICHER,
    defaultValue: null,
    getInitialValueInEffect: false,
  });
  const [letzte, setLetzte] = useLocalStorage<Record<string, string>>({
    key: LETZTE_SPEICHER,
    defaultValue: {},
    getInitialValueInEffect: false,
  });
  return { aktiv, setAktiv, letzte: letzte ?? {}, setLetzte };
}

export interface AktiveApp {
  app: AppManifest | undefined;
  /** Die Adresse gehört zu einer Station dieser App (sonst: Startseite, System, gespeichert) */
  ausAdresse: boolean;
}

/**
 * Das aktive Modul: das der Station zur Adresse; sonst (Startseite, System, 404) das zuletzt an
 * diesem Gerät benutzte, sofern sichtbar; sonst das erste sichtbare.
 */
export function useAktiveApp(): AktiveApp {
  const sichtbar = useSichtbareApps();
  const alle = useAlleModule();
  const pfad = useRouterState({ select: (zustand) => zustand.location.pathname });
  const { aktiv } = useGespeichert();
  return useMemo(() => {
    const ausPfad = modulZuPfad(alle, pfad)?.app;
    const treffer = ausPfad ? sichtbar.find((app) => app.id === ausPfad) : undefined;
    if (treffer) return { app: treffer, ausAdresse: true };
    return {
      app: sichtbar.find((app) => app.id === aktiv) ?? sichtbar[0],
      ausAdresse: false,
    };
  }, [alle, pfad, sichtbar, aktiv]);
}

/**
 * Ziel eines Modul-Eintrags: die zuletzt an diesem Gerät benutzte Station des Moduls, sonst
 * seine erste Station.
 */
export function useModulZiele(): (appId: string) => string | undefined {
  const stationen = useAlleStationen();
  const { letzte } = useGespeichert();
  return (appId: string) => {
    const eigene = stationen.filter((modul) => modul.app === appId);
    const gemerkt = eigene.find((modul) => modul.id === letzte[appId]);
    return (gemerkt ?? eigene[0])?.navigation.pfad;
  };
}

/** Merkt bei jedem Seitenwechsel das aktive Modul und dessen Station (je Gerät). */
export function useModulMerken(pfad: string): void {
  const stationen = useAlleStationen();
  const sichtbar = useSichtbareApps();
  const { setAktiv, setLetzte } = useGespeichert();
  const station = stationZuPfad(stationen, pfad);
  const appId = station?.app && sichtbar.some((app) => app.id === station.app) ? station.app : null;
  const stationId = station?.id;
  useEffect(() => {
    if (!appId || !stationId) return;
    setAktiv(appId);
    setLetzte((alt) => (alt?.[appId] === stationId ? alt : { ...alt, [appId]: stationId }));
  }, [appId, stationId, setAktiv, setLetzte]);
}
