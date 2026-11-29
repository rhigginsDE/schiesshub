import { MultiSelect, NumberInput, Select, Switch, Textarea, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { TurnierUebersicht } from "../../turnier/typen";
import type { HinweisSzene, LiveSzene, SiegerSzene, StandSzene, StartlistenSzene } from "../typen";
import s from "./verwaltung.module.css";

/** Was jede Optionen-Komponente einer Szenenart bekommt. */
export interface OptionenProps<S> {
  szene: S;
  uebersicht: TurnierUebersicht | undefined;
  fehler: (feld: string) => string | undefined;
  onAendern: (szene: S) => void;
}

interface Auswahl {
  value: string;
  label: string;
}

/** Auswahl aus dem Turnier; IDs, die es dort nicht (mehr) gibt, bleiben sichtbar und gekennzeichnet. */
function mitUnbekannten(daten: Auswahl[], werte: readonly string[], unbekannt: string): Auswahl[] {
  const fehlend = werte.filter((wert) => !daten.some((eintrag) => eintrag.value === wert));
  return [...daten, ...fehlend.map((value) => ({ value, label: unbekannt }))];
}

/** Auswahlfelder aus dem Turnier (Wettbewerbe, Klassen, Schießstände) für die Turnier-Ansichten. */
function useTurnierAuswahl(
  uebersicht: TurnierUebersicht | undefined,
  fehler: (feld: string) => string | undefined,
) {
  const { t } = useTranslation("anzeige");
  const unbekannt = t("szene.unbekannt");
  const wettbewerbe: Auswahl[] = (uebersicht?.competitions ?? []).map((w) => ({
    value: w.id,
    label: [w.catalog_code, w.name].filter(Boolean).join(" · "),
  }));
  const klassen: Auswahl[] = (uebersicht?.classes ?? []).map((k) => ({
    value: k.id,
    label: `${k.short} · ${k.name}`,
  }));
  const staende: Auswahl[] = (uebersicht?.ranges ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  const ohneTurnier = !uebersicht;

  const wettbewerbFeld = (werte: string[], aendern: (ids: string[]) => void) => (
    <MultiSelect
      label={t("szene.wettbewerbe")}
      placeholder={werte.length === 0 ? t("szene.alle_wettbewerbe") : undefined}
      data={mitUnbekannten(wettbewerbe, werte, unbekannt)}
      value={werte}
      onChange={aendern}
      disabled={ohneTurnier}
      searchable
      clearable
      error={fehler("competition_ids")}
    />
  );
  const klassenFeld = (werte: string[], aendern: (ids: string[]) => void) => (
    <MultiSelect
      label={t("szene.klassen")}
      placeholder={werte.length === 0 ? t("szene.alle_klassen") : undefined}
      data={mitUnbekannten(klassen, werte, unbekannt)}
      value={werte}
      onChange={aendern}
      disabled={ohneTurnier}
      searchable
      clearable
      error={fehler("class_ids")}
    />
  );
  return { t, unbekannt, staende, ohneTurnier, wettbewerbFeld, klassenFeld };
}

export function LiveOptionen({ szene, uebersicht, fehler, onAendern }: OptionenProps<LiveSzene>) {
  const { t, wettbewerbFeld, klassenFeld } = useTurnierAuswahl(uebersicht, fehler);
  return (
    <div className={s.zweispaltig}>
      {wettbewerbFeld(szene.competition_ids ?? [], (ids) =>
        onAendern({ ...szene, competition_ids: ids }),
      )}
      {klassenFeld(szene.class_ids ?? [], (ids) => onAendern({ ...szene, class_ids: ids }))}
      <NumberInput
        label={t("szene.zeilen")}
        description={t("szene.zeilen_hilfe")}
        min={1}
        max={50}
        clampBehavior="blur"
        allowDecimal={false}
        value={szene.rows}
        onChange={(wert) => onAendern({ ...szene, rows: Number(wert) || 1 })}
        error={fehler("rows")}
      />
      <Switch
        label={t("szene.laufende")}
        description={t("szene.laufende_hilfe")}
        checked={szene.show_running}
        onChange={(e) => onAendern({ ...szene, show_running: e.currentTarget.checked })}
      />
      <Switch
        label={t("szene.abgebrochene")}
        description={t("szene.abgebrochene_hilfe")}
        checked={szene.show_aborted}
        onChange={(e) => onAendern({ ...szene, show_aborted: e.currentTarget.checked })}
      />
    </div>
  );
}

export function StartlistenOptionen({
  szene,
  uebersicht,
  fehler,
  onAendern,
}: OptionenProps<StartlistenSzene>) {
  const { t, unbekannt, staende, ohneTurnier, wettbewerbFeld } = useTurnierAuswahl(
    uebersicht,
    fehler,
  );
  return (
    <div className={s.zweispaltig}>
      {wettbewerbFeld(szene.competition_ids ?? [], (ids) =>
        onAendern({ ...szene, competition_ids: ids }),
      )}
      <MultiSelect
        label={t("szene.staende")}
        placeholder={(szene.range_ids ?? []).length === 0 ? t("szene.alle_staende") : undefined}
        data={mitUnbekannten(staende, szene.range_ids ?? [], unbekannt)}
        value={szene.range_ids ?? []}
        onChange={(ids) => onAendern({ ...szene, range_ids: ids })}
        disabled={ohneTurnier}
        clearable
        error={fehler("range_ids")}
      />
      <NumberInput
        label={t("szene.starts")}
        description={t("szene.starts_hilfe")}
        min={1}
        max={50}
        clampBehavior="blur"
        allowDecimal={false}
        value={szene.rows}
        onChange={(wert) => onAendern({ ...szene, rows: Number(wert) || 1 })}
        error={fehler("rows")}
      />
      <Switch
        label={t("szene.abgeschlossene")}
        description={t("szene.abgeschlossene_hilfe")}
        checked={szene.include_finished}
        onChange={(e) => onAendern({ ...szene, include_finished: e.currentTarget.checked })}
      />
    </div>
  );
}

export function SiegerOptionen({
  szene,
  uebersicht,
  fehler,
  onAendern,
}: OptionenProps<SiegerSzene>) {
  const { t, wettbewerbFeld, klassenFeld } = useTurnierAuswahl(uebersicht, fehler);
  return (
    <div className={s.zweispaltig}>
      {wettbewerbFeld(szene.competition_ids ?? [], (ids) =>
        onAendern({ ...szene, competition_ids: ids }),
      )}
      {klassenFeld(szene.class_ids ?? [], (ids) => onAendern({ ...szene, class_ids: ids }))}
      <NumberInput
        label={t("szene.top")}
        description={t("szene.top_hilfe")}
        min={1}
        max={20}
        clampBehavior="blur"
        allowDecimal={false}
        value={szene.top}
        onChange={(wert) => onAendern({ ...szene, top: Number(wert) || 1 })}
        error={fehler("top")}
      />
      <Switch
        label={t("szene.vorlaeufige")}
        description={t("szene.vorlaeufige_hilfe")}
        checked={szene.include_provisional}
        onChange={(e) => onAendern({ ...szene, include_provisional: e.currentTarget.checked })}
      />
      <Switch
        label={t("szene.abgebrochene")}
        description={t("szene.abgebrochene_hilfe")}
        checked={szene.show_aborted}
        onChange={(e) => onAendern({ ...szene, show_aborted: e.currentTarget.checked })}
      />
    </div>
  );
}

export function StandOptionen({ szene, uebersicht, fehler, onAendern }: OptionenProps<StandSzene>) {
  const { t, unbekannt, staende, ohneTurnier } = useTurnierAuswahl(uebersicht, fehler);
  return (
    <div className={s.zweispaltig}>
      <Select
        label={t("szene.stand")}
        placeholder={t("szene.stand_waehlen")}
        data={mitUnbekannten(staende, szene.range_id ? [szene.range_id] : [], unbekannt)}
        value={szene.range_id || null}
        onChange={(wert) => onAendern({ ...szene, range_id: wert ?? "" })}
        disabled={ohneTurnier}
        required
        allowDeselect={false}
        error={fehler("range_id") ?? (!szene.range_id ? t("szene.stand_fehlt") : undefined)}
      />
      <NumberInput
        label={t("szene.naechste")}
        description={t("szene.naechste_hilfe")}
        min={0}
        max={30}
        clampBehavior="blur"
        allowDecimal={false}
        value={szene.next_count}
        onChange={(wert) => onAendern({ ...szene, next_count: Number(wert) || 0 })}
        error={fehler("next_count")}
      />
      <Switch
        label={t("szene.ablauf")}
        description={t("szene.ablauf_hilfe")}
        checked={szene.show_procedure}
        onChange={(e) => onAendern({ ...szene, show_procedure: e.currentTarget.checked })}
      />
    </div>
  );
}

export function HinweisOptionen({ szene, fehler, onAendern }: OptionenProps<HinweisSzene>) {
  const { t } = useTranslation("anzeige");
  return (
    <div className={s.feldgruppe}>
      <TextInput
        label={t("szene.hinweis_ueberschrift")}
        value={szene.heading}
        maxLength={120}
        required
        onChange={(e) => onAendern({ ...szene, heading: e.currentTarget.value })}
        error={
          fehler("heading") ??
          (!szene.heading.trim() ? t("szene.hinweis_ueberschrift_fehlt") : undefined)
        }
      />
      <Textarea
        label={t("szene.hinweis_text")}
        value={szene.text ?? ""}
        maxLength={2000}
        autosize
        minRows={2}
        maxRows={6}
        onChange={(e) => onAendern({ ...szene, text: e.currentTarget.value })}
        error={fehler("text")}
      />
    </div>
  );
}
