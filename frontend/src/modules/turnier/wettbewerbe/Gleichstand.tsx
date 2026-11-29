import { Skeleton } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Info, TriangleAlert } from "lucide-react";
import { type ReactNode, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ApiFehler, serverMeldung } from "../../../api/client";
import { fehlerText } from "../fehlertext";
import type { Definition, Erfassungsart, Maskenbeschreibung, Wettbewerb } from "../typen";
import { ablaufGeaendert, neueDefinition, type WettbewerbFormular } from "../wettbewerbFormular";
import {
  type GleichstandTeil,
  gleichstandNotizen,
  gleichstandTeile,
  maskeVorschauAbfrage,
  wettbewerbMaskeAbfrage,
} from "./gleichstandDaten";
import w from "./wettbewerbe.module.css";

/** Wartezeit nach der letzten Änderung, bevor der Server die Vorschau rechnet. */
export const GLEICHSTAND_ENTPRELLEN_MS = 400;

interface GleichstandProps {
  turnierId: string;
  wettbewerb: Wettbewerb;
  /** Aktueller Stand des Formulars (auch ungespeichert) */
  werte: WettbewerbFormular;
}

/**
 * „Bei Gleichstand“: die Gleichstandskette und die Hinweise des Servers dazu, für den gespeicherten
 * Wettbewerb oder – bei ungespeicherten Änderungen an Ablauf oder Erfassungsart – über die
 * Vorschau des Servers. Lädt neben dem Formular her und blockiert es nie.
 */
export function Gleichstand({ turnierId, wettbewerb, werte }: GleichstandProps) {
  const { t } = useTranslation("turnier");
  const art = werte.capture_mode;
  const geaendert = ablaufGeaendert(werte, wettbewerb);
  const schluessel = geaendert ? JSON.stringify([art, neueDefinition(werte, wettbewerb)]) : "";
  const [entprellt] = useDebouncedValue(schluessel, GLEICHSTAND_ENTPRELLEN_MS);
  const anfrage = useMemo(
    () =>
      entprellt
        ? (JSON.parse(entprellt) as [Erfassungsart, Definition])
        : (["series", null] as const),
    [entprellt],
  );

  const gespeichert = useQuery({
    ...wettbewerbMaskeAbfrage(turnierId, wettbewerb.id, art),
    enabled: !geaendert,
  });
  const vorschau = useQuery({
    ...maskeVorschauAbfrage(turnierId, anfrage[1] as Definition, anfrage[0], entprellt),
    enabled: geaendert && entprellt !== "",
    placeholderData: keepPreviousData,
  });

  const titelId = `gleichstand-${wettbewerb.id}`;
  const rahmen = (inhalt: ReactNode, veraltet = false) => (
    <section
      className={w.gleichstand}
      aria-labelledby={titelId}
      aria-busy={veraltet || undefined}
      data-veraltet={veraltet || undefined}
    >
      <span className="h-label" id={titelId}>
        {t("wettbewerb.gleichstand.titel")}
      </span>
      {inhalt}
    </section>
  );

  if (geaendert) {
    // Ungespeicherte Änderung: Vorschau; bis sie da ist, bleibt der letzte Stand blass stehen.
    const wartet = schluessel !== entprellt || vorschau.isFetching;
    if (vorschau.isError && !wartet) {
      return rahmen(<Meldung text={vorschauFehlerText(vorschau.error, t)} />);
    }
    const form = vorschau.data ?? gespeichert.data;
    if (!form) return rahmen(<Laedt />);
    return rahmen(<Inhalt form={form} />, wartet);
  }

  if (gespeichert.isError) {
    const fehler = gespeichert.error;
    // Ohne Antwort zu diesem Wettbewerb (Route fehlt, Wettbewerb gelöscht): nichts zeigen.
    if (fehler instanceof ApiFehler && fehler.status === 404) return null;
    if (fehler instanceof ApiFehler && fehler.status === 409) {
      return rahmen(
        <Meldung
          text={t("wettbewerb.gleichstand.nicht_berechenbar")}
          detail={serverMeldung(fehler)}
        />,
      );
    }
    return rahmen(<Meldung text={fehlerText(fehler)} />);
  }
  if (!gespeichert.data) return rahmen(<Laedt />);
  return rahmen(<Inhalt form={gespeichert.data} />, gespeichert.isFetching);
}

function vorschauFehlerText(fehler: unknown, t: (schluessel: string) => string): string {
  if (fehler instanceof ApiFehler && fehler.status === 422) {
    return t("wettbewerb.gleichstand.vorschau_ungueltig");
  }
  return fehlerText(fehler);
}

function Laedt() {
  const { t } = useTranslation("turnier");
  return (
    <div
      className={w.gleichstandLaedt}
      role="status"
      aria-label={t("wettbewerb.gleichstand.laedt")}
    >
      <Skeleton height={14} width="60%" radius="sm" />
      <Skeleton height={14} width="45%" radius="sm" />
    </div>
  );
}

function Meldung({ text, detail }: { text: string; detail?: string }) {
  return (
    <p className={w.gleichstandMeldung} role="status">
      <TriangleAlert aria-hidden />
      <span>
        {text}
        {detail && detail !== text && <span className={w.gleichstandDetail}>{detail}</span>}
      </span>
    </p>
  );
}

function Inhalt({ form }: { form: Maskenbeschreibung }) {
  const { t } = useTranslation("turnier");
  const teile = gleichstandTeile(form);
  const notizen = gleichstandNotizen(form);
  return (
    <>
      {teile.map((teil) => (
        <Teil key={teil.art} teil={teil} geteilt={teile.length > 1} />
      ))}
      {notizen.length > 0 && (
        <ul className={w.gleichstandNotizen} aria-label={t("wettbewerb.gleichstand.notizen")}>
          {notizen.map((notiz) => (
            <li
              key={`${notiz.kind}-${notiz.text}`}
              className={w.gleichstandNotiz}
              data-offen={notiz.offen || undefined}
            >
              {notiz.offen && <Info aria-label={t("wettbewerb.gleichstand.hinweis")} role="img" />}
              <span>{notiz.text}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Teil({ teil, geteilt }: { teil: GleichstandTeil; geteilt: boolean }) {
  const { t } = useTranslation("turnier");
  const ueberschrift =
    teil.art === "bis"
      ? t("wettbewerb.gleichstand.bis_platz", { bis: teil.platz })
      : teil.art === "ab"
        ? t("wettbewerb.gleichstand.ab_platz", { ab: teil.platz })
        : t("wettbewerb.gleichstand.reihenfolge");
  const id = useId();
  return (
    <div className={w.gleichstandTeil} data-geteilt={geteilt || undefined}>
      <span className={w.gleichstandTeilTitel} id={id}>
        {ueberschrift}
      </span>
      {teil.kriterien.length > 0 ? (
        <ol className={w.gleichstandKette} aria-labelledby={id}>
          {teil.kriterien.map((kriterium) => (
            <li key={kriterium.id}>{kriterium.text}</li>
          ))}
        </ol>
      ) : (
        <p className={w.gleichstandLeer}>{t("wettbewerb.gleichstand.keine_kriterien")}</p>
      )}
    </div>
  );
}
