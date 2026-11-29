import { Collapse, Skeleton } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  CircleX,
  History,
  Keyboard,
  LockOpen,
  type LucideIcon,
  PencilLine,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FehlerHinweis } from "../../components/FehlerHinweis";
import { formatDatum, formatUhrzeit } from "../../lib/format";
import { type Formular, type VerlaufEintrag, verlaufAbfrage } from "./api";
import { wertText } from "./eingabe";
import s from "./erfassung.module.css";
import { aenderungsOrt } from "./rohwerte";

interface VerlaufProps {
  turnierId: string;
  startId: string;
  form: Formular;
  /** Aufgeklappt beginnen (abgeschlossene Ergebnisse) */
  offen?: boolean;
}

function wertKurz(wert: unknown, feld: Parameters<typeof wertText>[0] | null): string {
  if (wert === null || wert === undefined) return "–";
  // Schüsse als Reihe („10 9 X“), auch wenn die Maske gerade kein Schussfeld hat (Seriensumme).
  if (Array.isArray(wert)) {
    return wert.length > 0 ? wert.map((einzeln) => wertKurz(einzeln, feld)).join(" ") : "–";
  }
  if (typeof wert === "object") return JSON.stringify(wert);
  if (feld?.kind === "choice")
    return feld.options?.find((o) => o.key === wert)?.label ?? String(wert);
  return feld ? wertText(feld, wert) : String(wert);
}

/** Verlauf eines Ergebnisses: wer, wann, was, Grund und geänderte Rohwerte. */
export function Verlauf({ turnierId, startId, form, offen: anfangsOffen = false }: VerlaufProps) {
  const { t } = useTranslation("erfassung");
  const [offen, setOffen] = useState(anfangsOffen);
  const verlauf = useQuery({ ...verlaufAbfrage(turnierId, startId), enabled: offen });
  const anzahl = verlauf.data?.length;

  return (
    <section className={s.verlauf} aria-labelledby="erf-verlauf">
      <button
        type="button"
        className={s.aufklappen}
        onClick={() => setOffen((o) => !o)}
        aria-expanded={offen}
        id="erf-verlauf"
      >
        <History aria-hidden />
        {anzahl !== undefined ? t("verlauf.titel_anzahl", { count: anzahl }) : t("verlauf.titel")}
        {offen ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </button>
      <Collapse expanded={offen}>
        {verlauf.isPending ? (
          <Skeleton height={80} radius="md" />
        ) : verlauf.isError ? (
          <FehlerHinweis fehler={verlauf.error} />
        ) : verlauf.data.length === 0 ? (
          <p className="gedaempft">{t("verlauf.leer")}</p>
        ) : (
          <ol className={s.verlaufListe}>
            {[...verlauf.data].reverse().map((eintrag) => (
              <VerlaufZeile key={eintrag.seq} eintrag={eintrag} form={form} />
            ))}
          </ol>
        )}
      </Collapse>
    </section>
  );
}

/** Symbol je Art des Eintrags; die Art steht immer auch als Wort daneben, nie nur als Farbe. */
const ART_SYMBOL: Record<VerlaufEintrag["type"], LucideIcon> = {
  raw_set: Keyboard,
  finalized: CircleCheck,
  corrected: PencilLine,
  reopened: LockOpen,
  aborted: CircleX,
  abort_undone: Undo2,
};

/** Art des Eintrags als kleines Wort mit Symbol („Korrektur“, „Abbruch“). */
function VerlaufArt({ eintrag }: { eintrag: VerlaufEintrag }) {
  const { t } = useTranslation("erfassung");
  const Zeichen = ART_SYMBOL[eintrag.type] ?? History;
  const wort = eintrag.type in ART_SYMBOL ? t(`verlauf.art.${eintrag.type}`) : eintrag.type_label;
  return (
    <span className={s.verlaufArt} data-art={eintrag.type}>
      <Zeichen aria-hidden className={s.verlaufSymbol} />
      {wort}
    </span>
  );
}

function VerlaufZeile({ eintrag, form }: { eintrag: VerlaufEintrag; form: Formular }) {
  const { t } = useTranslation("erfassung");
  const zeit = new Date(eintrag.created_at);
  const wer =
    [eintrag.user_name, eintrag.device_name].filter(Boolean).join(" · ") || t("verlauf.unbekannt");
  return (
    <li className={s.verlaufEintrag} data-art={eintrag.type}>
      <div className={s.verlaufKopf}>
        <VerlaufArt eintrag={eintrag} />
        <span className="num gedaempft">
          {formatDatum(zeit)} {formatUhrzeit(zeit)}
        </span>
      </div>
      <p className="gedaempft">{wer}</p>
      {eintrag.abort_reason && <p>{t(`abbruch.lang.${eintrag.abort_reason}`)}</p>}
      {eintrag.reason && (
        <p className={s.verlaufGrund}>{t("verlauf.grund", { grund: eintrag.reason })}</p>
      )}
      {eintrag.changes.length > 0 && (
        <ul className={s.aenderungen}>
          {eintrag.changes.slice(0, 8).map((aenderung) => {
            // Ort in Worten vom Server („Serie 1 · Treffer je Ziel“), gleich in jeder Erfassungsart;
            // die Maske liefert nur noch das Feld, um den Wert lesbar zu schreiben.
            const ort = aenderungsOrt(form, aenderung.path, (nr) => t("tasten.schuss", { nr }));
            return (
              <li key={aenderung.path}>
                <span className="gedaempft">{aenderung.label || ort.text}</span>{" "}
                <span className="num">
                  {wertKurz(aenderung.before, ort.feld)} → {wertKurz(aenderung.after, ort.feld)}
                </span>
              </li>
            );
          })}
          {eintrag.changes.length > 8 && (
            <li className="gedaempft">
              {t("verlauf.weitere", { count: eintrag.changes.length - 8 })}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
