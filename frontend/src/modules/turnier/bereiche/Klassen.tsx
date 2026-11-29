import { ActionIcon, Button, Select, TextInput } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Download, Merge, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { klassenAbfrage, verbaendeAbfrage } from "../../../api/abfragen";
import type { Klasse } from "../../../api/typen";
import { Bestaetigung } from "../../../components/Bestaetigung";
import {
  type Aktion,
  DatenListe,
  LISTE_SUCHE_AB,
  type Spalte,
} from "../../../components/DatenListe";
import { ReihenfolgeKnoepfe, verschiebe } from "../../../components/Reihenfolge";
import { Leerzustand } from "../../../components/Zustand";
import {
  useKlasseAendern,
  useKlasseAnlegen,
  useKlasseLoeschen,
  useKlassenSortieren,
  useKlassenUebernehmen,
} from "../abfragen";
import a from "../aufgaben.module.css";
import { fehlerText } from "../fehlertext";
import { feldFehlerFuer } from "../senden";
import s from "../turnier.module.css";
import type { KlasseAnlage, TurnierKlasse, TurnierUebersicht } from "../typen";
import { BereichKopf, Erweitert, HILFE_UNTEN } from "./Bausteine";

const FELDER = ["code", "name", "short", "merge_into_id"] as const;

export interface KlassenWerte {
  code: string;
  name: string;
  short: string;
  merge_into_id: string | null;
}

/** Kennung aus dem Kurznamen, wenn keine angegeben ist: „Sen 2“ → „sen-2“. */
export function kennungAus(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function klasseAusWerten(werte: KlassenWerte): KlasseAnlage {
  const anlage: KlasseAnlage = {
    code: werte.code.trim() || kennungAus(werte.short || werte.name),
    name: werte.name.trim(),
    short: werte.short.trim(),
  };
  if (werte.merge_into_id) anlage.merge_into_id = werte.merge_into_id;
  return anlage;
}

function pruefe(werte: KlassenWerte, t: (s: string) => string): Record<string, string> {
  const fehler: Record<string, string> = {};
  if (!werte.name.trim()) fehler.name = t("pruefung.pflicht");
  if (!werte.short.trim()) fehler.short = t("pruefung.pflicht");
  if (werte.code.trim() && /\s/.test(werte.code.trim())) fehler.code = t("pruefung.kennung");
  return fehler;
}

export function Klassen({ turnier, gesperrt }: { turnier: TurnierUebersicht; gesperrt: boolean }) {
  const { t } = useTranslation("turnier");
  const verbaende = useQuery(verbaendeAbfrage());
  const [verband, setVerband] = useState<string | null>(null);
  const gewaehlt = verband ?? verbaende.data?.[0]?.id ?? null;
  const katalogKlassen = useQuery({
    ...klassenAbfrage(gewaehlt ?? ""),
    enabled: Boolean(gewaehlt),
  });
  const sortieren = useKlassenSortieren(turnier.id);
  const klassen = turnier.classes;
  const hilfe = new Map((katalogKlassen.data ?? []).map((klasse) => [klasse.id, klasse]));
  const [eigene, setEigene] = useState(false);
  const leer = klassen.length === 0;

  const importProps = {
    turnierId: turnier.id,
    verbaende: (verbaende.data ?? []).map((v) => ({ value: v.id, label: v.kuerzel })),
    verband: gewaehlt,
    onVerband: setVerband,
    anzahlKatalog: katalogKlassen.data?.length,
  };

  return (
    <div className={s.bereich}>
      <BereichKopf titel={t("bereich.klassen.titel")} text={t("bereich.klassen.text")} />

      {leer ? (
        !gesperrt ? (
          <KlassenImport {...importProps} erster />
        ) : (
          <section className="panel">
            <Leerzustand
              icon={Users}
              titel={t("klassen.leer_titel")}
              text={t("klassen.leer_text")}
            />
          </section>
        )
      ) : (
        <section className="panel" aria-labelledby="klassen-liste">
          <div className="panel-kopf">
            <h3 className="h-section" id="klassen-liste">
              {t("klassen.im_turnier", { count: klassen.length })}
            </h3>
          </div>
          <KlassenListe
            turnier={turnier}
            katalog={hilfe}
            gesperrt={gesperrt || sortieren.isPending}
            onVerschieben={(index, richtung) =>
              sortieren.mutate(verschiebe(klassen, index, richtung).map((k) => k.id))
            }
          />
          {sortieren.isError && (
            <p className={s.fehlerText} role="alert">
              {fehlerText(sortieren.error)}
            </p>
          )}
        </section>
      )}

      {!gesperrt &&
        (eigene ? (
          <KlasseNeu turnier={turnier} onFertig={() => setEigene(false)} />
        ) : (
          <div className={a.knopfLinks}>
            {!leer && <KlassenImport {...importProps} />}
            <Button
              variant={leer ? "subtle" : "default"}
              color={leer ? "gray" : undefined}
              size="md"
              leftSection={<Plus aria-hidden />}
              onClick={() => setEigene(true)}
            >
              {t("klassen.eigene_knopf")}
            </Button>
          </div>
        ))}
    </div>
  );
}

interface KlassenImportProps {
  turnierId: string;
  verbaende: { value: string; label: string }[];
  verband: string | null;
  onVerband: (verband: string) => void;
  anzahlKatalog: number | undefined;
  /** Noch keine Klasse im Turnier: Übernehmen ist die Hauptaktion. */
  erster?: boolean;
}

/**
 * Klassen des Verbands übernehmen. Ohne Klassen ist das die eine Hauptaktion; danach nur noch ein
 * grauer Knopf, der fehlende Klassen nachlädt. Gibt es nur einen Verband, entfällt die Auswahl.
 */
function KlassenImport({
  turnierId,
  verbaende,
  verband,
  onVerband,
  anzahlKatalog,
  erster,
}: KlassenImportProps) {
  const { t } = useTranslation("turnier");
  const uebernehmen = useKlassenUebernehmen(turnierId);
  const kuerzel = verbaende.find((v) => v.value === verband)?.label ?? "";
  const auswahl = verbaende.length > 1 && (
    <Select
      label={t("klassen.verband")}
      size="md"
      allowDeselect={false}
      data={verbaende}
      value={verband}
      className={s.schmal}
      onChange={(wert) => {
        if (wert) onVerband(wert);
        uebernehmen.reset();
      }}
    />
  );
  const meldung = (
    <>
      {uebernehmen.isSuccess && (
        <p className={s.hilfe} aria-live="polite">
          {t("klassen.import_ergebnis", { count: uebernehmen.data.length })}
        </p>
      )}
      {uebernehmen.isError && (
        <p className={s.fehlerText} role="alert">
          {fehlerText(uebernehmen.error)}
        </p>
      )}
    </>
  );

  if (!erster) {
    return (
      <>
        {auswahl}
        <Button
          variant="default"
          size="md"
          leftSection={<Download aria-hidden />}
          disabled={!verband}
          loading={uebernehmen.isPending}
          title={t("klassen.nachladen_hilfe")}
          onClick={() => verband && uebernehmen.mutate(verband)}
        >
          {t("klassen.nachladen", { verband: kuerzel })}
        </Button>
        {meldung}
      </>
    );
  }

  return (
    <section className={`panel ${s.formular}`} aria-labelledby="klassen-import">
      <div>
        <h3 className="h-section" id="klassen-import">
          {t("klassen.import_titel")}
        </h3>
        <p className={s.hilfe}>
          {anzahlKatalog !== undefined
            ? t("klassen.import_hilfe", { count: anzahlKatalog, verband: kuerzel })
            : t("klassen.leer_text")}
        </p>
      </div>
      {auswahl}
      <div className={a.knopfLinks}>
        <Button
          size="md"
          leftSection={<Download aria-hidden />}
          disabled={!verband}
          loading={uebernehmen.isPending}
          onClick={() => verband && uebernehmen.mutate(verband)}
        >
          {kuerzel
            ? t("klassen.import_knopf_verband", { verband: kuerzel })
            : t("klassen.import_knopf")}
        </Button>
      </div>
      {meldung}
    </section>
  );
}

function KlassenFelder({
  werte,
  setWerte,
  fehler,
  ziele,
  neu,
  fokus,
}: {
  werte: KlassenWerte;
  setWerte: (werte: KlassenWerte) => void;
  fehler: Record<string, string>;
  ziele: { value: string; label: string }[];
  neu?: boolean;
  /** Beim Öffnen gleich ins erste Feld (Bearbeiten in der Unterzeile) */
  fokus?: boolean;
}) {
  const { t } = useTranslation("turnier");
  return (
    <>
      <div className={s.klassenFelder}>
        <TextInput
          label={t("klassen.name")}
          placeholder={neu ? t("klassen.name_platzhalter") : undefined}
          size="md"
          autoFocus={fokus}
          value={werte.name}
          error={fehler.name}
          onChange={(e) => setWerte({ ...werte, name: e.currentTarget.value })}
        />
        <TextInput
          label={t("klassen.kurz")}
          placeholder={neu ? t("klassen.kurz_platzhalter") : undefined}
          size="md"
          value={werte.short}
          error={fehler.short}
          onChange={(e) => setWerte({ ...werte, short: e.currentTarget.value })}
        />
        <Select
          label={t("klassen.zusammenlegen")}
          size="md"
          clearable
          placeholder={t("klassen.nicht_zusammenlegen")}
          data={ziele}
          value={werte.merge_into_id}
          error={fehler.merge_into_id}
          onChange={(wert) => setWerte({ ...werte, merge_into_id: wert })}
        />
      </div>
      <Erweitert
        titel={t("erweitert.titel")}
        text={t("klassen.erweitert_inhalt")}
        fehler={Boolean(fehler.code)}
      >
        <TextInput
          label={t("klassen.kennung")}
          description={t("klassen.kennung_hilfe")}
          inputWrapperOrder={HILFE_UNTEN}
          placeholder={neu ? kennungAus(werte.short || werte.name) : undefined}
          size="md"
          className={s.schmal}
          value={werte.code}
          error={fehler.code}
          classNames={{ input: "num" }}
          onChange={(e) => setWerte({ ...werte, code: e.currentTarget.value })}
        />
      </Erweitert>
    </>
  );
}

function KlasseNeu({ turnier, onFertig }: { turnier: TurnierUebersicht; onFertig: () => void }) {
  const { t } = useTranslation("turnier");
  const anlegen = useKlasseAnlegen(turnier.id);
  const leer: KlassenWerte = { code: "", name: "", short: "", merge_into_id: null };
  const [werte, setWerte] = useState<KlassenWerte>(leer);
  const [geprueft, setGeprueft] = useState(false);
  const fehler = {
    ...(anlegen.isError ? feldFehlerFuer(anlegen.error, FELDER) : {}),
    ...(geprueft ? pruefe(werte, t) : {}),
  };

  return (
    <form
      className={`panel ${s.formular}`}
      aria-labelledby="klasse-neu"
      noValidate
      onSubmit={(ereignis) => {
        ereignis.preventDefault();
        setGeprueft(true);
        if (Object.keys(pruefe(werte, t)).length > 0) return;
        anlegen.mutate(klasseAusWerten(werte), {
          onSuccess: () => {
            setWerte(leer);
            setGeprueft(false);
            onFertig();
          },
        });
      }}
    >
      <h3 className="h-section" id="klasse-neu">
        {t("klassen.neu")}
      </h3>
      <KlassenFelder
        neu
        werte={werte}
        setWerte={(neu) => {
          setWerte(neu);
          if (anlegen.isError) anlegen.reset();
        }}
        fehler={fehler}
        ziele={turnier.classes.map((k) => ({ value: k.id, label: `${k.name} (${k.short})` }))}
      />
      {fehler[""] && (
        <p className={s.fehlerText} role="alert">
          {fehler[""]}
        </p>
      )}
      <div className={s.knopfReihe}>
        <Button variant="default" size="md" onClick={onFertig}>
          {t("aktion.abbrechen")}
        </Button>
        <Button
          type="submit"
          variant="default"
          size="md"
          leftSection={<Plus aria-hidden />}
          loading={anlegen.isPending}
        >
          {t("klassen.anlegen")}
        </Button>
      </div>
    </form>
  );
}

interface KlassenListeProps {
  turnier: TurnierUebersicht;
  /** Katalogklassen nach Kennung, für die Altersangabe */
  katalog: ReadonlyMap<string, Klasse>;
  gesperrt: boolean;
  onVerschieben: (index: number, richtung: -1 | 1) => void;
}

/**
 * Klassen in selbst festgelegter Reihenfolge (DESIGN.md → „Listen“, Ausnahme Reihenfolge): feste
 * Spalten ohne Sortierknöpfe. Bearbeitet wird in einer Unterzeile über die ganze Breite.
 */
function KlassenListe({ turnier, katalog, gesperrt, onVerschieben }: KlassenListeProps) {
  const { t } = useTranslation("turnier");
  const klassen = turnier.classes;
  const [offen, setOffen] = useOffeneZeilen();
  const ziel = (klasse: TurnierKlasse) => klassen.find((k) => k.id === klasse.merge_into_id);
  const alter = (klasse: TurnierKlasse) => katalog.get(klasse.code)?.alter_hilfe;

  const spalten: Spalte<TurnierKlasse>[] = [
    {
      id: "kurz",
      titel: t("klassen.spalte_kurz"),
      kartenTitel: false,
      suchText: (klasse) => klasse.short,
      inhalt: (klasse) => <span className={`num ${s.kuerzel}`}>{klasse.short}</span>,
    },
    {
      id: "name",
      titel: t("klassen.spalte_name"),
      haupt: true,
      suchText: (klasse) => klasse.name,
      inhalt: (klasse) => <strong className={s.zeilenName}>{klasse.name}</strong>,
    },
    {
      id: "alter",
      titel: t("klassen.spalte_alter"),
      suchText: alter,
      inhalt: (klasse) => <span className="gedaempft">{alter(klasse)}</span>,
    },
    {
      id: "zusammen",
      titel: t("klassen.spalte_zusammen"),
      suchText: (klasse) => ziel(klasse)?.name,
      inhalt: (klasse) => {
        const mit = ziel(klasse);
        return mit ? (
          <span className={s.zusammen}>
            <Merge aria-hidden />
            {mit.name}
          </span>
        ) : null;
      },
    },
  ];

  const aktionen: Aktion<TurnierKlasse>[] = [
    {
      id: "reihenfolge",
      titel: t("aktion.spalte_reihenfolge"),
      inhalt: (klasse) => {
        const index = klassen.indexOf(klasse);
        return (
          <ReihenfolgeKnoepfe
            index={index}
            anzahl={klassen.length}
            hoch={t("aktion.nach_oben", { name: klasse.name })}
            runter={t("aktion.nach_unten", { name: klasse.name })}
            gesperrt={gesperrt}
            onVerschieben={(richtung) => onVerschieben(index, richtung)}
          />
        );
      },
    },
    {
      id: "bearbeiten",
      titel: t("aktion.spalte_bearbeiten"),
      inhalt: (klasse) => (
        <BearbeitenKnopf
          name={klasse.name}
          offen={offen.has(klasse.id)}
          gesperrt={gesperrt}
          onOeffnen={() => setOffen(klasse.id, true)}
        />
      ),
    },
    {
      id: "loeschen",
      titel: t("aktion.spalte_loeschen"),
      inhalt: (klasse) => <KlasseLoeschen turnier={turnier} klasse={klasse} gesperrt={gesperrt} />,
    },
  ];

  return (
    <DatenListe
      beschriftung={t("bereich.klassen.titel")}
      zeilen={klassen}
      schluessel={(klasse) => klasse.id}
      spalten={spalten}
      aktionen={aktionen}
      sortierbar={false}
      suche={klassen.length >= LISTE_SUCHE_AB}
      unterZeile={(klasse) =>
        offen.has(klasse.id) ? (
          <KlasseBearbeiten
            turnier={turnier}
            klasse={klasse}
            onFertig={() => setOffen(klasse.id, false)}
          />
        ) : null
      }
    />
  );
}

/** Welche Zeilen gerade ihr Bearbeiten-Formular zeigen (mehrere gleichzeitig möglich). */
export function useOffeneZeilen(): [ReadonlySet<string>, (id: string, an: boolean) => void] {
  const [offen, setOffen] = useState<ReadonlySet<string>>(() => new Set());
  const umschalten = useCallback(
    (id: string, an: boolean) =>
      setOffen((vorher) => {
        if (vorher.has(id) === an) return vorher;
        const neu = new Set(vorher);
        if (an) neu.add(id);
        else neu.delete(id);
        return neu;
      }),
    [],
  );
  return [offen, umschalten];
}

/**
 * Bleistift einer Listenzeile. Öffnet das Formular in der Unterzeile; schließt es sich wieder
 * (Abbrechen, Übernehmen), kommt der Fokus hierher zurück statt auf den Seitenanfang.
 */
export function BearbeitenKnopf({
  name,
  offen,
  gesperrt,
  onOeffnen,
}: {
  name: string;
  offen: boolean;
  gesperrt: boolean;
  onOeffnen: () => void;
}) {
  const { t } = useTranslation("turnier");
  const knopf = useRef<HTMLButtonElement>(null);
  const warOffen = useRef(offen);
  useEffect(() => {
    if (warOffen.current && !offen) knopf.current?.focus();
    warOffen.current = offen;
  }, [offen]);

  return (
    <ActionIcon
      ref={knopf}
      variant="subtle"
      color="gray"
      size={40}
      aria-label={t("aktion.bearbeiten", { name })}
      aria-expanded={offen}
      title={t("aktion.bearbeiten", { name })}
      disabled={gesperrt}
      onClick={onOeffnen}
    >
      <Pencil aria-hidden />
    </ActionIcon>
  );
}

function KlasseBearbeiten({
  turnier,
  klasse,
  onFertig,
}: {
  turnier: TurnierUebersicht;
  klasse: TurnierKlasse;
  onFertig: () => void;
}) {
  const { t } = useTranslation("turnier");
  const aendern = useKlasseAendern(turnier.id);
  const [werte, setWerte] = useState<KlassenWerte>(() => ({
    code: klasse.code,
    name: klasse.name,
    short: klasse.short,
    merge_into_id: klasse.merge_into_id,
  }));
  const fehler = {
    ...(aendern.isError ? feldFehlerFuer(aendern.error, FELDER) : {}),
    ...pruefe(werte, t),
  };

  return (
    <form
      className={s.formular}
      aria-label={t("aktion.bearbeiten", { name: klasse.name })}
      noValidate
      onSubmit={(ereignis) => {
        ereignis.preventDefault();
        if (Object.keys(pruefe(werte, t)).length > 0) return;
        aendern.mutate(
          {
            klasseId: klasse.id,
            daten: {
              code: werte.code.trim() || klasse.code,
              name: werte.name.trim(),
              short: werte.short.trim(),
              merge_into_id: werte.merge_into_id,
            },
          },
          { onSuccess: onFertig },
        );
      }}
    >
      <KlassenFelder
        fokus
        werte={werte}
        setWerte={setWerte}
        fehler={fehler}
        ziele={turnier.classes
          .filter((k) => k.id !== klasse.id)
          .map((k) => ({ value: k.id, label: `${k.name} (${k.short})` }))}
      />
      {fehler[""] && (
        <p className={s.fehlerText} role="alert">
          {fehler[""]}
        </p>
      )}
      <div className={s.knopfReihe}>
        <Button variant="default" size="md" onClick={onFertig}>
          {t("aktion.abbrechen")}
        </Button>
        <Button type="submit" variant="default" size="md" loading={aendern.isPending}>
          {t("aktion.uebernehmen")}
        </Button>
      </div>
    </form>
  );
}

function KlasseLoeschen({
  turnier,
  klasse,
  gesperrt,
}: {
  turnier: TurnierUebersicht;
  klasse: TurnierKlasse;
  gesperrt: boolean;
}) {
  const { t } = useTranslation("turnier");
  const loeschen = useKlasseLoeschen(turnier.id);
  const [frage, setFrage] = useState(false);
  const betroffen = turnier.competitions.filter((w) => w.class_ids.includes(klasse.id)).length;

  return (
    <>
      <ActionIcon
        variant="subtle"
        color="gray"
        size={40}
        aria-label={t("aktion.loeschen", { name: klasse.name })}
        title={t("aktion.loeschen", { name: klasse.name })}
        disabled={gesperrt}
        onClick={() => {
          loeschen.reset();
          setFrage(true);
        }}
      >
        <Trash2 aria-hidden />
      </ActionIcon>
      <Bestaetigung
        offen={frage}
        titel={t("klassen.loeschen_titel", { name: klasse.name })}
        text={
          <p>
            {betroffen > 0
              ? t("klassen.loeschen_text_wettbewerbe", { count: betroffen })
              : t("klassen.loeschen_text")}
          </p>
        }
        bestaetigen={t("aktion.loeschen_knopf")}
        abbrechen={t("aktion.abbrechen")}
        ton="gefahr"
        laedt={loeschen.isPending}
        fehler={loeschen.isError ? fehlerText(loeschen.error) : undefined}
        onSchliessen={() => setFrage(false)}
        onBestaetigen={() => loeschen.mutate(klasse.id, { onSuccess: () => setFrage(false) })}
      />
    </>
  );
}
