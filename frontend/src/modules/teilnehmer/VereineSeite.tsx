import { Button, Select, Skeleton, TextInput } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, GitMerge, Pencil, Plus, Shield, Trash2 } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bestaetigung } from "../../components/Bestaetigung";
import { type Aktion, DatenListe, LISTE_SUCHE_AB, type Spalte } from "../../components/DatenListe";
import { Fehlerzustand, Leerzustand } from "../../components/Zustand";
import { formatZahl } from "../../lib/format";
import { bereinigen } from "./anzeigename";
import {
  fehlertext,
  teilnehmerSchluessel,
  type Verein,
  vereinAendern,
  vereinAnlegen,
  vereineAbfrage,
  vereineZusammenfuehren,
  vereinLoeschen,
} from "./api";
import { Kopf } from "./Kopf";
import s from "./teilnehmer.module.css";

/** Vereine: anlegen, umbenennen, Kürzel, löschen, zusammenführen. Seiten-Layout. */
export function VereineSeite() {
  const { t, i18n } = useTranslation("teilnehmer");
  const vereine = useQuery(vereineAbfrage());
  const [meldung, setMeldung] = useState<string | null>(null);
  const [zusammenfuehren, setZusammenfuehren] = useState<Verein | null>(null);
  const [loeschen, setLoeschen] = useState<Verein | null>(null);

  return (
    <div className={s.seiteFluss}>
      <Kopf aktiv="vereine" />
      <div className={s.vereineRaster}>
        <VereinAnlegen
          onAngelegt={(verein) => setMeldung(t("vereine.angelegt", { name: verein.name }))}
        />

        <section className={`panel ${s.vereineListe}`} aria-labelledby="vereine-liste">
          <div className="panel-kopf">
            <h2 className="h-section" id="vereine-liste">
              {t("vereine.titel")}
            </h2>
            {vereine.data && (
              <span className="gedaempft">
                {t("vereine.anzahl", {
                  count: vereine.data.length,
                  anzahl: formatZahl(vereine.data.length, {}, i18n.language),
                })}
              </span>
            )}
          </div>
          <p className={s.status} role="status">
            {meldung && (
              <>
                <Check aria-hidden />
                {meldung}
              </>
            )}
          </p>
          {vereine.isPending ? (
            <div className={s.skelett} aria-busy="true">
              {[0, 1, 2, 3].map((nr) => (
                <Skeleton key={nr} height={56} radius="sm" />
              ))}
            </div>
          ) : vereine.isError ? (
            <Fehlerzustand fehler={vereine.error} onErneut={() => void vereine.refetch()} />
          ) : vereine.data.length === 0 ? (
            <Leerzustand
              icon={Shield}
              titel={t("vereine.leer_titel")}
              text={t("vereine.leer_text")}
            />
          ) : (
            <VereinListe
              vereine={vereine.data}
              onMeldung={setMeldung}
              onZusammenfuehren={setZusammenfuehren}
              onLoeschen={setLoeschen}
            />
          )}
        </section>
      </div>

      <ZusammenfuehrenDialog
        verein={zusammenfuehren}
        alle={vereine.data ?? []}
        onSchliessen={() => setZusammenfuehren(null)}
        onFertig={(von, nach) => {
          setZusammenfuehren(null);
          setMeldung(t("vereine.zusammengefuehrt", { von: von.name, nach: nach.name }));
        }}
      />
      <LoeschenDialog
        verein={loeschen}
        onSchliessen={() => setLoeschen(null)}
        onZusammenfuehren={(verein) => {
          setLoeschen(null);
          setZusammenfuehren(verein);
        }}
        onFertig={(verein) => {
          setLoeschen(null);
          setMeldung(t("vereine.geloescht", { name: verein.name }));
        }}
      />
    </div>
  );
}

function VereinAnlegen({ onAngelegt }: { onAngelegt: (verein: Verein) => void }) {
  const { t } = useTranslation("teilnehmer");
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [kurz, setKurz] = useState("");
  const [nameFehlt, setNameFehlt] = useState(false);
  const anlegen = useMutation({
    mutationFn: () => vereinAnlegen({ name: bereinigen(name), short: kurz.trim() || null }),
    onSuccess: (verein) => {
      void queryClient.invalidateQueries({ queryKey: teilnehmerSchluessel.alle });
      setName("");
      setKurz("");
      onAngelegt(verein);
    },
  });
  const absenden = (ereignis: FormEvent) => {
    ereignis.preventDefault();
    if (!bereinigen(name)) {
      setNameFehlt(true);
      return;
    }
    anlegen.mutate();
  };

  return (
    <section className={`panel ${s.vereinNeuPanel}`} aria-labelledby="verein-anlegen">
      <h2 className="h-section" id="verein-anlegen">
        {t("vereine.anlegen_titel")}
      </h2>
      <form className={s.formular} onSubmit={absenden} noValidate>
        <TextInput
          size="md"
          label={t("vereine.name")}
          value={name}
          onChange={(ereignis) => {
            setName(ereignis.currentTarget.value);
            setNameFehlt(false);
            anlegen.reset();
          }}
          error={
            nameFehlt
              ? t("formular.name_fehlt")
              : anlegen.isError
                ? (fehlertext(anlegen.error) ?? t("fehler.titel"))
                : undefined
          }
          maxLength={200}
          required
          autoComplete="off"
        />
        <TextInput
          size="md"
          label={
            <>
              {t("vereine.kuerzel")} <span className={s.optional}>({t("formular.optional")})</span>
            </>
          }
          description={t("vereine.kuerzel_hilfe")}
          value={kurz}
          onChange={(ereignis) => setKurz(ereignis.currentTarget.value)}
          maxLength={40}
          autoComplete="off"
        />
        <div>
          <Button
            type="submit"
            size="md"
            leftSection={<Plus aria-hidden />}
            loading={anlegen.isPending}
          >
            {t("vereine.anlegen")}
          </Button>
        </div>
      </form>
    </section>
  );
}

interface VereinListeProps {
  vereine: Verein[];
  onMeldung: (text: string) => void;
  onZusammenfuehren: (verein: Verein) => void;
  onLoeschen: (verein: Verein) => void;
}

/** Vereine als Liste: sortierbar nach Name, Kürzel und Personen; Bearbeiten klappt darunter auf. */
function VereinListe({ vereine, onMeldung, onZusammenfuehren, onLoeschen }: VereinListeProps) {
  const { t, i18n } = useTranslation("teilnehmer");
  const praefix = useId();
  const [bearbeitet, setBearbeitet] = useState<string | null>(null);
  const textId = (verein: Verein) => `${praefix}-${verein.id}`;

  const spalten: Spalte<Verein>[] = [
    {
      id: "name",
      titel: t("vereine.name"),
      haupt: true,
      sortierWert: (verein) => verein.name,
      suchText: (verein) => verein.name,
      inhalt: (verein) => (
        <strong className={s.vereinName} id={textId(verein)}>
          {verein.name}
        </strong>
      ),
    },
    {
      id: "kuerzel",
      titel: t("vereine.kuerzel"),
      sortierWert: (verein) => verein.short,
      suchText: (verein) => verein.short,
      inhalt: (verein) => verein.short,
    },
    {
      id: "personen",
      titel: t("vereine.spalte_personen"),
      zahl: true,
      sortierWert: (verein) => verein.person_count,
      inhalt: (verein) => formatZahl(verein.person_count, {}, i18n.language),
    },
  ];

  const aktionen: Aktion<Verein>[] = [
    {
      id: "bearbeiten",
      titel: t("vereine.bearbeiten"),
      inhalt: (verein) => (
        <Button
          variant="default"
          leftSection={<Pencil aria-hidden />}
          onClick={() => setBearbeitet(verein.id)}
          aria-describedby={textId(verein)}
          aria-expanded={bearbeitet === verein.id}
        >
          {t("vereine.bearbeiten")}
        </Button>
      ),
    },
    {
      id: "zusammenfuehren",
      titel: t("vereine.zusammenfuehren"),
      inhalt: (verein) => (
        <Button
          variant="default"
          leftSection={<GitMerge aria-hidden />}
          onClick={() => onZusammenfuehren(verein)}
          aria-describedby={textId(verein)}
        >
          {t("vereine.zusammenfuehren")}
        </Button>
      ),
    },
    {
      id: "loeschen",
      titel: t("vereine.loeschen"),
      inhalt: (verein) => (
        <Button
          variant="default"
          className={s.gefahr}
          leftSection={<Trash2 aria-hidden />}
          onClick={() => onLoeschen(verein)}
          aria-describedby={textId(verein)}
        >
          {t("vereine.loeschen")}
        </Button>
      ),
    },
  ];

  return (
    <DatenListe
      beschriftung={t("vereine.titel")}
      zeilen={vereine}
      schluessel={(verein) => verein.id}
      spalten={spalten}
      aktionen={aktionen}
      sortierung={{ spalte: "name", richtung: "auf" }}
      suche={vereine.length >= LISTE_SUCHE_AB}
      aktivId={bearbeitet}
      unterZeile={(verein) =>
        bearbeitet === verein.id ? (
          <VereinBearbeiten
            verein={verein}
            onMeldung={onMeldung}
            onSchliessen={() => setBearbeitet(null)}
          />
        ) : null
      }
    />
  );
}

interface VereinBearbeitenProps {
  verein: Verein;
  onMeldung: (text: string) => void;
  onSchliessen: () => void;
}

/** Formular unter der Zeile: übernimmt beim Öffnen den aktuellen Stand, danach bleibt die Eingabe. */
function VereinBearbeiten({ verein, onMeldung, onSchliessen }: VereinBearbeitenProps) {
  const { t } = useTranslation("teilnehmer");
  const queryClient = useQueryClient();
  const [name, setName] = useState(verein.name);
  const [kurz, setKurz] = useState(verein.short ?? "");

  const speichern = useMutation({
    mutationFn: () =>
      vereinAendern(verein.id, { name: bereinigen(name), short: kurz.trim() || null }),
    onSuccess: (neu) => {
      void queryClient.invalidateQueries({ queryKey: teilnehmerSchluessel.alle });
      onSchliessen();
      onMeldung(t("vereine.gespeichert", { name: neu.name }));
    },
  });

  const absenden = (ereignis: FormEvent) => {
    ereignis.preventDefault();
    if (!bereinigen(name)) return;
    speichern.mutate();
  };

  const beiEscape = (ereignis: KeyboardEvent) => {
    if (ereignis.key === "Escape") onSchliessen();
  };

  return (
    <form className={s.vereinForm} onSubmit={absenden} noValidate>
      <TextInput
        label={t("vereine.name")}
        value={name}
        onChange={(ereignis) => setName(ereignis.currentTarget.value)}
        error={
          !bereinigen(name)
            ? t("formular.name_fehlt")
            : speichern.isError
              ? (fehlertext(speichern.error) ?? t("fehler.titel"))
              : undefined
        }
        maxLength={200}
        autoFocus
        autoComplete="off"
        onKeyDown={beiEscape}
      />
      <TextInput
        label={t("vereine.kuerzel")}
        value={kurz}
        onChange={(ereignis) => setKurz(ereignis.currentTarget.value)}
        maxLength={40}
        autoComplete="off"
        onKeyDown={beiEscape}
      />
      <div className={s.vereinFormAktionen}>
        <Button type="submit" variant="default" loading={speichern.isPending}>
          {t("vereine.speichern")}
        </Button>
        <Button variant="subtle" color="gray" onClick={onSchliessen}>
          {t("vereine.abbrechen")}
        </Button>
      </div>
    </form>
  );
}

interface ZusammenfuehrenDialogProps {
  verein: Verein | null;
  alle: Verein[];
  onSchliessen: () => void;
  onFertig: (von: Verein, nach: Verein) => void;
}

function ZusammenfuehrenDialog({
  verein,
  alle,
  onSchliessen,
  onFertig,
}: ZusammenfuehrenDialogProps) {
  const { t } = useTranslation("teilnehmer");
  const queryClient = useQueryClient();
  const [zielId, setZielId] = useState<string | null>(null);
  const [offenFuer, setOffenFuer] = useState<string | null>(null);
  if ((verein?.id ?? null) !== offenFuer) {
    setOffenFuer(verein?.id ?? null);
    setZielId(null);
  }
  const ziele = alle.filter((eintrag) => eintrag.id !== verein?.id);
  const ziel = ziele.find((eintrag) => eintrag.id === zielId);

  const ausfuehren = useMutation({
    mutationFn: () => vereineZusammenfuehren(verein?.id ?? "", zielId ?? ""),
    onSuccess: (nach) => {
      void queryClient.invalidateQueries({ queryKey: teilnehmerSchluessel.alle });
      if (verein) onFertig(verein, nach);
    },
  });

  const name = verein?.name ?? "";
  return (
    <Bestaetigung
      offen={verein !== null}
      titel={t("vereine.zf_titel")}
      text={t("vereine.zf_text", { name })}
      bestaetigen={
        ziel
          ? t("vereine.zf_bestaetigen", { von: name, nach: ziel.name })
          : t("vereine.zusammenfuehren")
      }
      abbrechen={t("vereine.abbrechen")}
      ton="gefahr"
      laedt={ausfuehren.isPending}
      gesperrt={!ziel}
      fehler={ausfuehren.isError ? (fehlertext(ausfuehren.error) ?? t("fehler.titel")) : undefined}
      onBestaetigen={() => ausfuehren.mutate()}
      onSchliessen={() => {
        ausfuehren.reset();
        onSchliessen();
      }}
    >
      {ziele.length === 0 ? (
        <p className={s.hinweisWarn}>{t("vereine.zf_kein_ziel", { name })}</p>
      ) : (
        <Select
          size="md"
          label={t("vereine.zf_ziel")}
          placeholder={t("vereine.zf_ziel_platzhalter")}
          data={ziele.map((eintrag) => ({
            value: eintrag.id,
            label: eintrag.short ? `${eintrag.name} (${eintrag.short})` : eintrag.name,
          }))}
          value={zielId}
          onChange={setZielId}
          searchable
          nothingFoundMessage={t("vereinfeld.leer")}
          // Kein Autofokus: Sonst klappt die Liste beim Öffnen sofort auf, verdeckt Erklärung und
          // Beschriftung, und Esc schließt erst beim zweiten Mal. Die Liste klappt immer nach unten.
          comboboxProps={{
            withinPortal: true,
            position: "bottom",
            middlewares: { flip: false, shift: true },
          }}
        />
      )}
      {ziel && verein && (
        <p className={s.hinweisWarn}>
          {t("vereine.zf_folge", { count: verein.person_count, von: name, nach: ziel.name })}
        </p>
      )}
    </Bestaetigung>
  );
}

interface LoeschenDialogProps {
  verein: Verein | null;
  onSchliessen: () => void;
  onZusammenfuehren: (verein: Verein) => void;
  onFertig: (verein: Verein) => void;
}

function LoeschenDialog({
  verein,
  onSchliessen,
  onZusammenfuehren,
  onFertig,
}: LoeschenDialogProps) {
  const { t } = useTranslation("teilnehmer");
  const queryClient = useQueryClient();
  const loeschen = useMutation({
    mutationFn: (id: string) => vereinLoeschen(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teilnehmerSchluessel.alle });
      if (verein) onFertig(verein);
    },
  });
  const belegt = (verein?.person_count ?? 0) > 0;

  const name = verein?.name ?? "";
  return (
    <Bestaetigung
      offen={verein !== null}
      titel={belegt ? t("vereine.loeschen_belegt_titel") : t("vereine.loeschen_titel")}
      text={
        belegt
          ? t("vereine.loeschen_belegt", { count: verein?.person_count ?? 0, name })
          : t("vereine.loeschen_text", { name })
      }
      bestaetigen={
        belegt ? t("vereine.loeschen_belegt_zusammenfuehren") : t("vereine.loeschen_bestaetigen")
      }
      abbrechen={belegt ? t("vereine.schliessen") : t("vereine.abbrechen")}
      ton={belegt ? "normal" : "gefahr"}
      laedt={loeschen.isPending}
      fehler={loeschen.isError ? (fehlertext(loeschen.error) ?? t("fehler.titel")) : undefined}
      onBestaetigen={() => {
        if (!verein) return;
        if (belegt) onZusammenfuehren(verein);
        else loeschen.mutate(verein.id);
      }}
      onSchliessen={() => {
        loeschen.reset();
        onSchliessen();
      }}
    />
  );
}
