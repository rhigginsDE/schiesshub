import { Select, Skeleton } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { ListX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Chip, type ChipTon } from "../../components/Chip";
import { DatenListe, type Spalte } from "../../components/DatenListe";
import { ExportKnoepfe } from "../../components/ExportKnoepfe";
import { Fehlerzustand, Leerzustand } from "../../components/Zustand";
import { formatUhrzeit } from "../../lib/format";
import type { StationStart } from "../anmeldung/api";
import type { TurnierUebersicht } from "../turnier/typen";
import { standStartlisteAbfrage, useAnzeigename, useVolleNamen } from "./aktionen";
import type { StandSuche } from "./pfade";
import s from "./stand.module.css";
import { WettbewerbName } from "./Wettbewerb";

interface StartlisteProps {
  uebersicht: TurnierUebersicht;
  suche: StandSuche;
  onSuche: (suche: StandSuche) => void;
}

/** Status in der Reihenfolge des Ablaufs, zum Sortieren. */
const STATUS_FOLGE: Record<StationStart["status"], number> = {
  registered: 0,
  called: 1,
  captured: 2,
  final: 3,
  aborted: 4,
};

/**
 * Sortierwert der Einteilung: zuerst Durchgänge nach Beginn und Schützenstand, dann die
 * Reihenfolge, dann Starts mit Schützenstand ohne Durchgang; noch nicht Eingeteiltes am Ende.
 */
function platzFolge(start: StationStart): number | null {
  const STUFE = 1e15;
  if (start.heat_number != null && start.heat_starts_at)
    return new Date(start.heat_starts_at).getTime() + (start.lane ?? 0) / 100;
  if (start.status === "registered" && start.queue_position) return STUFE + start.queue_position;
  if (start.lane) return 2 * STUFE + start.lane;
  return null;
}

const STATUS_TON: Record<StationStart["status"], ChipTon> = {
  registered: "neutral",
  called: "gruen",
  captured: "info",
  final: "info",
  aborted: "krit",
};

/**
 * Startliste des Turniers, gefiltert nach Wettbewerb oder Stand. Namen wie in der Standansicht
 * (intern voll). Eine Liste mit einer Überschrift je Wettbewerb (Reihenfolge des Turniers); Suche
 * und Sortierung gelten für alles und wirken innerhalb jedes Wettbewerbs.
 */
export function Startliste({ uebersicht, suche, onSuche }: StartlisteProps) {
  const { t, i18n } = useTranslation("stand");
  const anzeigename = useAnzeigename();
  const filter = { wettbewerb: suche.wettbewerb, stand: suche.stand };
  const abfrage = useQuery(standStartlisteAbfrage(uebersicht.id, filter, useVolleNamen()));

  const platz = (start: StationStart): string => {
    if (start.heat_number != null && start.heat_starts_at) {
      const zeit = formatUhrzeit(new Date(start.heat_starts_at), i18n.language);
      return start.lane
        ? t("startliste.platz_durchgang", { nummer: start.heat_number, zeit, bahn: start.lane })
        : t("startliste.platz_durchgang_ohne_bahn", { nummer: start.heat_number, zeit });
    }
    if (start.status === "registered" && start.queue_position)
      return t("startliste.platz_reihenfolge", { nr: start.queue_position });
    if (start.lane) return t("startliste.platz_bahn", { bahn: start.lane });
    return t("startliste.platz_offen");
  };
  const status = (start: StationStart) =>
    start.status === "aborted" && start.abort_reason
      ? t(`abbruch.grund.${start.abort_reason}`)
      : t(`status.${start.status}`);

  const spalten = t("startliste.spalte", { returnObjects: true }) as Record<string, string>;
  // Gruppen je Wettbewerb in der Reihenfolge des Turniers: die Datenreihenfolge legt sie fest.
  const wettbewerbFolge = new Map(uebersicht.competitions.map((w, index) => [w.id, index]));
  const nachId = new Map(uebersicht.competitions.map((w) => [w.id, w]));
  const folge = (start: StationStart) =>
    wettbewerbFolge.get(start.competition_id) ?? Number.MAX_SAFE_INTEGER;
  const zeilen = [...(abfrage.data ?? [])].sort((a, b) => folge(a) - folge(b));
  const gruppe = (start: StationStart) => {
    const wettbewerb = nachId.get(start.competition_id);
    return {
      id: start.competition_id,
      titel: (
        <WettbewerbName
          code={wettbewerb?.catalog_code ?? start.competition_code}
          name={wettbewerb?.name ?? start.competition_name}
        />
      ),
    };
  };
  const name = (start: StationStart) => anzeigename(start);

  const liste: Spalte<StationStart>[] = [
    {
      id: "nr",
      titel: spalten.nr ?? "",
      zahl: true,
      sortierWert: (start) => start.start_number,
      suchText: (start) => String(start.start_number),
      inhalt: (start) => <span className={s.startNummer}>{start.start_number}</span>,
    },
    {
      id: "name",
      titel: spalten.name ?? "",
      haupt: true,
      sortierWert: (start) => (name(start).ohne ? null : name(start).text),
      suchText: (start) => `${name(start).ohne ? "" : name(start).text} ${start.club ?? ""}`,
      inhalt: (start) => (
        <span className={s.nameInhalt}>
          <strong data-ohne-name={name(start).ohne || undefined}>{name(start).text}</strong>
          {start.club && <span className="gedaempft">{start.club}</span>}
          <AbbruchBemerkung start={start} />
        </span>
      ),
    },
    {
      id: "klasse",
      titel: spalten.klasse ?? "",
      sortierWert: (start) => start.class_short,
      inhalt: (start) => start.class_short,
    },
    {
      id: "start",
      titel: spalten.start ?? "",
      zahl: true,
      sortierWert: (start) => start.attempt,
      inhalt: (start) => start.attempt,
    },
    {
      id: "platz",
      titel: spalten.platz ?? "",
      umbruch: true,
      sortierWert: platzFolge,
      inhalt: platz,
    },
    {
      id: "status",
      titel: spalten.status ?? "",
      kartenTitel: false,
      sortierWert: (start) => STATUS_FOLGE[start.status],
      inhalt: (start) => <Chip ton={STATUS_TON[start.status]}>{status(start)}</Chip>,
    },
  ];

  return (
    <section className={`panel ${s.startliste}`} aria-labelledby="startliste-titel">
      <div className="panel-kopf">
        <h2 className="h-section" id="startliste-titel">
          {t("startliste.titel")}
        </h2>
        {abfrage.data && (
          <Chip>
            <span className="num">{t("startliste.anzahl", { count: abfrage.data.length })}</span>
          </Chip>
        )}
        <ExportKnoepfe turnierId={uebersicht.id} uebersicht={uebersicht} vorbelegung={filter} />
      </div>
      <div className={s.filter}>
        <Select
          size="md"
          label={t("startliste.wettbewerb")}
          value={suche.wettbewerb ?? ""}
          allowDeselect={false}
          onChange={(wert) => onSuche({ ...suche, wettbewerb: wert || undefined })}
          data={[
            { value: "", label: t("startliste.alle_wettbewerbe") },
            ...uebersicht.competitions.map((w) => ({
              value: w.id,
              label: [w.catalog_code, w.name].filter(Boolean).join(" · "),
            })),
          ]}
        />
        <Select
          size="md"
          label={t("startliste.stand")}
          value={suche.stand ?? ""}
          allowDeselect={false}
          onChange={(wert) => onSuche({ ...suche, stand: wert || undefined })}
          data={[
            { value: "", label: t("startliste.alle_staende") },
            ...uebersicht.ranges.map((r) => ({ value: r.id, label: r.name })),
          ]}
        />
      </div>

      {abfrage.isPending ? (
        <Skeleton height={200} radius="md" />
      ) : abfrage.isError ? (
        <Fehlerzustand fehler={abfrage.error} onErneut={() => void abfrage.refetch()} />
      ) : abfrage.data.length === 0 ? (
        <Leerzustand
          icon={ListX}
          titel={t("startliste.leer_titel")}
          text={t("startliste.leer_text")}
        />
      ) : (
        <DatenListe
          beschriftung={t("startliste.titel")}
          zeilen={zeilen}
          schluessel={(start) => start.start_id}
          spalten={liste}
          gruppe={gruppe}
          suche={{ beschriftung: t("startliste.suche") }}
        />
      )}
    </section>
  );
}

/**
 * Bemerkung zum Abbruch eines abgebrochenen Starts, ruhig unter dem Namen. Der Server liefert sie
 * nur mit `names=full` (Bedienung) und nur für abgebrochene Starts; auf dem Schirm steht sie nie.
 */
export function AbbruchBemerkung({ start }: { start: StationStart }) {
  const { t } = useTranslation("stand");
  if (start.status !== "aborted" || !start.abort_note) return null;
  return (
    <span className={s.abbruchBemerkung}>
      {t("abbruch.bemerkung_ist", { text: start.abort_note })}
    </span>
  );
}
