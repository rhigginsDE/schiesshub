import { Button, CloseButton, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp, ArrowUpDown, Search, SearchX } from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { passtZurSuche, type SortierWert, vergleiche } from "../lib/suche";
import s from "./DatenListe.module.css";

/**
 * Eine Spalte der Liste.
 * - `sortierWert`: macht die Spalte sortierbar (Rohwert: Zahl, Datum oder Text, nicht formatiert).
 * - `suchText`: was die Suche in dieser Spalte findet (nur sichtbarer Text, keine IDs).
 * - `haupt`: die Namensspalte; nimmt den freien Platz und ist am Handy die Überschrift der Karte.
 * - `zahl`: rechtsbündig mit fester Ziffernbreite (Startnummern, Beträge, Ergebnisse).
 */
export interface Spalte<T> {
  id: string;
  titel: string;
  inhalt: (zeile: T) => ReactNode;
  sortierWert?: (zeile: T) => SortierWert;
  suchText?: (zeile: T) => string | null | undefined;
  haupt?: boolean;
  zahl?: boolean;
  /** Am Handy den Spaltennamen vor dem Wert zeigen (Standard: ja; bei Chips meist überflüssig) */
  kartenTitel?: boolean;
  /** Langer Text darf umbrechen (z. B. Details); sonst bleibt eine Nebenspalte einzeilig */
  umbruch?: boolean;
}

/**
 * Ein fester Platz für einen Knopf je Zeile. Liefert `inhalt` für eine Zeile nichts, bleibt der
 * Platz leer; die Knöpfe der anderen Zeilen bleiben trotzdem genau untereinander.
 */
export interface Aktion<T> {
  id: string;
  /** Name der Spalte für Screenreader, z. B. „Öffnen“ */
  titel: string;
  inhalt: (zeile: T) => ReactNode;
}

export interface Sortierung {
  spalte: string;
  richtung: "auf" | "ab";
}

export interface DatenListeProps<T> {
  /** Name der Liste für Screenreader und Ansagen, z. B. „Turniere“ */
  beschriftung: string;
  zeilen: readonly T[];
  schluessel: (zeile: T) => string;
  spalten: Spalte<T>[];
  aktionen?: Aktion<T>[];
  /**
   * Ausgangssortierung; ohne Angabe die Reihenfolge der Daten. Mit `onSortierung` gesteuert:
   * dann gilt immer dieser Wert (z. B. zurücksetzen, wenn eine eigene Suche beginnt).
   */
  sortierung?: Sortierung;
  onSortierung?: (sortierung: Sortierung | undefined) => void;
  /** Meldet die sichtbare Reihenfolge (nach Suche und Sortierung), z. B. für „Enter öffnet die oberste Zeile“ */
  onSichtbar?: (zeilen: T[]) => void;
  /**
   * Gruppen mit Überschrift (z. B. je Wettbewerb). Die Gruppen stehen in der Reihenfolge ihres
   * ersten Auftretens in `zeilen`; sortiert wird innerhalb jeder Gruppe.
   */
  gruppe?: (zeile: T) => { id: string; titel: ReactNode };
  /** Daten werden neu geladen: Liste abgedunkelt, `aria-busy` */
  laedt?: boolean;
  /**
   * Die ganze Zeile ist ein Ziel: Das Element mit `data-zeilenziel` (Link oder Knopf, meist in der
   * Hauptspalte) wird über die Zeile gespannt. Knöpfe in den Aktionsplätzen und Elemente mit
   * `data-ueber-zeile` (z. B. ein Chip mit Tooltip) bleiben bedienbar.
   */
  ganzeZeile?: boolean;
  /**
   * `false`, wenn die Reihenfolge selbst eine Aussage ist (Rangliste, Durchgänge, selbst
   * festgelegte Reihenfolge). Dann gibt es keine Sortierknöpfe.
   */
  sortierbar?: boolean;
  /** Suchfeld über der Liste (ab etwa 8 Einträgen sinnvoll) */
  suche?: boolean | { beschriftung?: string; platzhalter?: string };
  /** Markiert eine Zeile, z. B. die gerade geöffnete */
  aktivId?: string | null;
  /** Inhalt neben dem Suchfeld, z. B. ein Filter */
  werkzeuge?: ReactNode;
  /** Kopfzeile der Spalten zeigen (Standard: ja) */
  kopfzeile?: boolean;
  /**
   * Inhalt über die ganze Breite unter einer Zeile, z. B. das Formular beim Bearbeiten oder
   * aufgeklappte Einzelheiten. `null` = keine Unterzeile.
   */
  unterZeile?: (zeile: T) => ReactNode;
}

const ANSAGE_VERZOEGERUNG_MS = 700;

/**
 * Tabellenrollen ausdrücklich: Am Handy werden die Zeilen per `display` zu Karten, und ohne
 * Rollen verlieren Screenreader dann die Tabelle (Roselli, „Tables, CSS Display Properties, and ARIA“).
 */
const ROLLE = {
  tabelle: "table",
  gruppe: "rowgroup",
  zeile: "row",
  kopf: "columnheader",
  zelle: "cell",
} as const;

/** Ab so vielen Einträgen bekommt eine Liste ein Suchfeld (DESIGN.md → „Listen“). */
export const LISTE_SUCHE_AB = 8;

/**
 * Die Liste von Schiesshub (DESIGN.md → „Listen“): echte Tabelle mit festen Spalten, sortierbaren
 * Spaltenköpfen, optionaler Suche und festen Knopfplätzen. Ab 640 px Listenbreite abwärts werden
 * die Zeilen zu Karten; die Tabellenrollen bleiben für Screenreader erhalten.
 */
export function DatenListe<T>({
  beschriftung,
  zeilen,
  schluessel,
  spalten,
  aktionen = [],
  sortierung: start,
  sortierbar = true,
  suche,
  aktivId,
  werkzeuge,
  kopfzeile = true,
  unterZeile,
  onSortierung,
  onSichtbar,
  gruppe,
  laedt,
  ganzeZeile,
}: DatenListeProps<T>) {
  const { t, i18n } = useTranslation();
  const [eigeneSortierung, setEigeneSortierung] = useState<Sortierung | undefined>(start);
  const sortierung = onSortierung ? start : eigeneSortierung;
  const setSortierung = (neu: Sortierung | undefined) => {
    setEigeneSortierung(neu);
    onSortierung?.(neu);
  };
  const [eingabe, setEingabe] = useState("");
  const suchtext = useDeferredValue(eingabe);
  const [ansage, setAnsage] = useState("");
  const feld = useRef<HTMLInputElement>(null);
  const sucheId = useId();
  const sucheEinstellung = typeof suche === "object" ? suche : {};

  const sichtbar = useMemo(() => {
    const suchSpalten = spalten.filter((spalte) => spalte.suchText);
    let liste = suchtext.trim()
      ? zeilen.filter((zeile) =>
          passtZurSuche(
            suchSpalten.map((spalte) => spalte.suchText?.(zeile) ?? "").join(" "),
            suchtext,
          ),
        )
      : [...zeilen];
    const spalte = sortierbar ? spalten.find((sp) => sp.id === sortierung?.spalte) : undefined;
    if (spalte?.sortierWert && sortierung) {
      const wert = spalte.sortierWert;
      const richtung = sortierung.richtung === "auf" ? 1 : -1;
      liste = liste.sort((a, b) => vergleiche(wert(a), wert(b), richtung));
    }
    if (gruppe) {
      // Stabil nach Gruppe ordnen; innerhalb der Gruppe bleibt die Sortierung.
      const rang = new Map<string, number>();
      for (const zeile of zeilen) {
        const id = gruppe(zeile).id;
        if (!rang.has(id)) rang.set(id, rang.size);
      }
      liste = liste.sort((a, b) => (rang.get(gruppe(a).id) ?? 0) - (rang.get(gruppe(b).id) ?? 0));
    }
    return liste;
  }, [zeilen, spalten, suchtext, sortierung, sortierbar, gruppe]);

  const meldeSichtbar = useRef(onSichtbar);
  meldeSichtbar.current = onSichtbar;
  useEffect(() => {
    meldeSichtbar.current?.(sichtbar);
  }, [sichtbar]);

  const anzahl = sichtbar.length;
  const gesamt = zeilen.length;
  const zahl = (n: number) => n.toLocaleString(i18n.language);

  // Trefferzahl ansagen, wenn das Tippen kurz ruht (nicht bei jedem Buchstaben).
  useEffect(() => {
    if (!suchtext.trim()) return;
    const zeit = window.setTimeout(
      () =>
        setAnsage(
          anzahl === 0
            ? t("liste.keine_treffer_ansage", { text: suchtext.trim() })
            : t("liste.treffer_ansage", {
                count: anzahl,
                anzahl: anzahl.toLocaleString(i18n.language),
              }),
        ),
      ANSAGE_VERZOEGERUNG_MS,
    );
    return () => window.clearTimeout(zeit);
  }, [suchtext, anzahl, t, i18n.language]);

  // Ansage nach einer Sekunde leeren, damit dieselbe Ansage beim nächsten Mal wieder kommt.
  useEffect(() => {
    if (!ansage) return;
    const zeit = window.setTimeout(() => setAnsage(""), 1000);
    return () => window.clearTimeout(zeit);
  }, [ansage]);

  const sortieren = (spalte: Spalte<T>) => {
    const richtung: Sortierung["richtung"] =
      sortierung?.spalte === spalte.id && sortierung.richtung === "auf" ? "ab" : "auf";
    setSortierung({ spalte: spalte.id, richtung });
    setAnsage(
      t(`liste.sortiert_${richtung}`, {
        spalte: spalte.titel,
        count: anzahl,
        anzahl: zahl(anzahl),
      }),
    );
  };

  const leeren = () => {
    setEingabe("");
    feld.current?.focus();
  };

  const tasteImFeld = (ereignis: KeyboardEvent<HTMLInputElement>) => {
    if (ereignis.key === "Escape" && eingabe) {
      ereignis.preventDefault();
      ereignis.stopPropagation();
      setEingabe("");
    }
  };

  const spaltenZahl = spalten.length + aktionen.length;

  return (
    <div className={s.liste}>
      {(suche || werkzeuge) && (
        <div className={s.werkzeuge}>
          {suche && (
            <TextInput
              ref={feld}
              id={sucheId}
              className={s.suche}
              type="search"
              label={sucheEinstellung.beschriftung ?? t("liste.suchen", { liste: beschriftung })}
              placeholder={sucheEinstellung.platzhalter}
              leftSection={<Search aria-hidden />}
              rightSection={
                eingabe ? (
                  <CloseButton aria-label={t("liste.suche_leeren")} onClick={leeren} />
                ) : null
              }
              value={eingabe}
              onChange={(ereignis) => setEingabe(ereignis.currentTarget.value)}
              onKeyDown={tasteImFeld}
              autoComplete="off"
              spellCheck={false}
            />
          )}
          {werkzeuge}
          {suche && (
            <span className={`${s.anzahl} gedaempft`}>
              {suchtext.trim()
                ? t("liste.anzahl_von", { anzahl: zahl(anzahl), gesamt: zahl(gesamt) })
                : t("liste.anzahl", { count: gesamt, anzahl: zahl(gesamt) })}
            </span>
          )}
        </div>
      )}

      <div className={s.rahmen}>
        <table
          className={laedt ? `${s.tabelle} ${s.laedt}` : s.tabelle}
          role={ROLLE.tabelle}
          aria-label={beschriftung}
          aria-busy={laedt || undefined}
        >
          <thead className={kopfzeile ? s.kopf : `${s.kopf} nur-screenreader`} role={ROLLE.gruppe}>
            <tr role={ROLLE.zeile}>
              {spalten.map((spalte) => {
                const aktiv = sortierbar && sortierung?.spalte === spalte.id;
                const kannSortieren = sortierbar && spalte.sortierWert && gesamt > 1;
                const Pfeil = !aktiv
                  ? ArrowUpDown
                  : sortierung?.richtung === "auf"
                    ? ArrowUp
                    : ArrowDown;
                return (
                  <th
                    key={spalte.id}
                    scope="col"
                    role={ROLLE.kopf}
                    className={[spalte.haupt && s.haupt, spalte.zahl && s.zahl]
                      .filter(Boolean)
                      .join(" ")}
                    aria-sort={
                      aktiv
                        ? sortierung?.richtung === "auf"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                  >
                    {kannSortieren ? (
                      <button
                        type="button"
                        className={aktiv ? `${s.sortKnopf} ${s.sortAktiv}` : s.sortKnopf}
                        onClick={() => sortieren(spalte)}
                      >
                        {spalte.titel}
                        <Pfeil className={s.pfeil} aria-hidden />
                      </button>
                    ) : (
                      <span className={s.kopfText}>{spalte.titel}</span>
                    )}
                  </th>
                );
              })}
              {aktionen.map((aktion) => (
                <th key={aktion.id} scope="col" role={ROLLE.kopf} className={s.aktionKopf}>
                  <span className="nur-screenreader">{aktion.titel}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody role={ROLLE.gruppe}>
            {sichtbar.map((zeile, index) => {
              const id = schluessel(zeile);
              const unten = unterZeile?.(zeile);
              const g = gruppe?.(zeile);
              const neueGruppe =
                g && (index === 0 || gruppe?.(sichtbar[index - 1] as T).id !== g.id);
              const inGruppe = neueGruppe
                ? sichtbar.filter((andere) => gruppe?.(andere).id === g.id).length
                : 0;
              return (
                <Fragment key={id}>
                  {neueGruppe && (
                    <tr role={ROLLE.zeile} className={s.gruppenKopf}>
                      <th role={ROLLE.kopf} scope="colgroup" colSpan={spaltenZahl}>
                        {g.titel}
                        <span className={`${s.gruppenAnzahl} gedaempft`}>
                          {t("liste.anzahl", { count: inGruppe, anzahl: zahl(inGruppe) })}
                        </span>
                      </th>
                    </tr>
                  )}
                  <tr
                    role={ROLLE.zeile}
                    className={[s.zeile, aktivId === id && s.aktiv, ganzeZeile && s.ganzeZeile]
                      .filter(Boolean)
                      .join(" ")}
                    aria-current={aktivId === id ? "true" : undefined}
                  >
                    {spalten.map((spalte) => (
                      <td
                        key={spalte.id}
                        role={ROLLE.zelle}
                        className={[
                          spalte.haupt && s.haupt,
                          spalte.zahl && `${s.zahl} num`,
                          spalte.umbruch && s.umbruch,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {!spalte.haupt && spalte.kartenTitel !== false && (
                          <span className={s.zellenTitel} aria-hidden>
                            {spalte.titel}
                          </span>
                        )}
                        <span className={s.zellenInhalt}>{spalte.inhalt(zeile)}</span>
                      </td>
                    ))}
                    {aktionen.map((aktion) => {
                      const inhalt = aktion.inhalt(zeile);
                      return (
                        <td
                          key={aktion.id}
                          role={ROLLE.zelle}
                          className={inhalt ? s.aktion : `${s.aktion} ${s.leer}`}
                        >
                          {inhalt}
                        </td>
                      );
                    })}
                  </tr>
                  {unten ? (
                    <tr role={ROLLE.zeile} className={s.unterZeile}>
                      <td role={ROLLE.zelle} colSpan={spaltenZahl}>
                        {unten}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {anzahl === 0 && gesamt > 0 && (
              <tr role={ROLLE.zeile} className={s.keineTreffer}>
                <td role={ROLLE.zelle} colSpan={spaltenZahl}>
                  <SearchX aria-hidden />
                  <span>{t("liste.keine_treffer", { text: suchtext.trim() })}</span>
                  <Button variant="default" size="sm" onClick={leeren}>
                    {t("liste.suche_leeren")}
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="nur-screenreader" role="status" aria-live="polite">
        {ansage}
      </div>
    </div>
  );
}
