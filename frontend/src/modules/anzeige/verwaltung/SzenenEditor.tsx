import { ActionIcon, Button, Menu, NumberInput, TextInput } from "@mantine/core";
import { Plus, Puzzle, Trash2 } from "lucide-react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import type { FeldFehler } from "../../../api/client";
import { type AppManifest, useAlleApps } from "../../../app/apps";
import { Chip } from "../../../components/Chip";
import { ReihenfolgeKnoepfe, verschiebe } from "../../../components/Reihenfolge";
import type { TurnierUebersicht } from "../../turnier/typen";
import {
  type BeliebigerAnbieter,
  hilfeSchluessel,
  SZENEN_ANBIETER,
  titelSchluessel,
} from "../szenen";
import { type SzenenLage, useSzenenLage } from "../szenen/verfuegbarkeit";
import type { Szene, SzenenArt } from "../typen";
import { fehlerZu, neueSzene } from "./entwurf";
import s from "./verwaltung.module.css";

/** App der Anzeige selbst: ihre eigenen Ansichten stehen im Menü immer zuletzt, ohne Herkunft. */
const EIGENE_APP = "anzeige";

interface SzenenEditorProps {
  szenen: Szene[];
  uebersicht: TurnierUebersicht | undefined;
  felder: readonly FeldFehler[];
  onAendern: (szenen: Szene[]) => void;
}

interface MenueGruppe {
  app: AppManifest | undefined;
  appId: string;
  anbieter: BeliebigerAnbieter[];
}

/** Ansichten je Herkunft: Module in ihrer Reihenfolge, die Anzeige selbst zuletzt. */
function menueGruppen(apps: readonly AppManifest[]): MenueGruppe[] {
  const ids = [...new Set(SZENEN_ANBIETER.map((eintrag) => eintrag.app))];
  const platz = (id: string) =>
    id === EIGENE_APP
      ? Number.POSITIVE_INFINITY
      : (apps.find((app) => app.id === id)?.reihenfolge ?? Number.MAX_SAFE_INTEGER);
  return ids
    .sort((a, b) => platz(a) - platz(b))
    .map((appId) => ({
      appId,
      app: apps.find((app) => app.id === appId),
      anbieter: SZENEN_ANBIETER.filter((eintrag) => eintrag.app === appId),
    }));
}

/** Geordnete Liste der Szenen: hinzufügen je Art, Dauer, Optionen, Reihenfolge, löschen. */
export function SzenenEditor({ szenen, uebersicht, felder, onAendern }: SzenenEditorProps) {
  const { t } = useTranslation("anzeige");
  const apps = useAlleApps();
  const lage = useSzenenLage();
  const hinzufuegen = (art: SzenenArt) =>
    onAendern([
      ...szenen,
      neueSzene(
        art,
        szenen.map((szene) => szene.id),
        uebersicht?.ranges[0]?.id ?? null,
        t("szene.hinweis_vorgabe"),
      ),
    ]);
  const gruppen = menueGruppen(apps);

  return (
    <section className="panel" aria-labelledby="szenen-titel">
      <div className="panel-kopf">
        <h3 className="h-section" id="szenen-titel">
          {t("szenen.titel")}
        </h3>
        <Menu position="bottom-end" withinPortal width={320}>
          <Menu.Target>
            <Button variant="default" leftSection={<Plus aria-hidden />}>
              {t("szenen.hinzufuegen")}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {gruppen.map((gruppe, nr) => {
              const AppIcon = gruppe.app?.icon;
              const appName = gruppe.app ? t(`${gruppe.app.namensraum}:app.titel`) : gruppe.appId;
              const aus = gruppe.anbieter.every((eintrag) => lage(eintrag.art).zustand === "aus");
              return (
                <Fragment key={gruppe.appId}>
                  {nr > 0 && <Menu.Divider />}
                  <Menu.Label className={s.menueGruppe}>
                    {AppIcon && <AppIcon aria-hidden />}
                    {appName}
                  </Menu.Label>
                  {aus ? (
                    <Menu.Item disabled className={s.menueAus}>
                      {t("szenen.gruppe_aus")}
                    </Menu.Item>
                  ) : (
                    gruppe.anbieter.map((eintrag) => {
                      const Icon = eintrag.icon;
                      return (
                        <Menu.Item
                          key={eintrag.art}
                          leftSection={<Icon aria-hidden />}
                          disabled={lage(eintrag.art).zustand === "aus"}
                          onClick={() => hinzufuegen(eintrag.art)}
                        >
                          <span className={s.menueText}>
                            <span>{t(titelSchluessel(eintrag.art))}</span>
                            <span className={s.menueHilfe}>{t(hilfeSchluessel(eintrag.art))}</span>
                          </span>
                        </Menu.Item>
                      );
                    })
                  )}
                </Fragment>
              );
            })}
          </Menu.Dropdown>
        </Menu>
      </div>
      <p className={s.hilfe}>{t("szenen.hilfe")}</p>
      {fehlerZu(felder, "scenes") && szenen.length === 0 && (
        <p className={s.fehlerListe}>{fehlerZu(felder, "scenes")}</p>
      )}
      {szenen.length === 0 ? (
        <p className="gedaempft">{t("szenen.leer")}</p>
      ) : (
        <ol className={s.szenen}>
          {szenen.map((szene, index) => (
            <SzeneKarte
              key={szene.id}
              szene={szene}
              lage={lage(szene.kind)}
              index={index}
              anzahl={szenen.length}
              uebersicht={uebersicht}
              felder={felder}
              onAendern={(neu) => onAendern(szenen.map((alt, nr) => (nr === index ? neu : alt)))}
              onVerschieben={(richtung) => onAendern(verschiebe(szenen, index, richtung))}
              onLoeschen={() => onAendern(szenen.filter((_, nr) => nr !== index))}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

interface SzeneKarteProps {
  szene: Szene;
  lage: SzenenLage;
  index: number;
  anzahl: number;
  uebersicht: TurnierUebersicht | undefined;
  felder: readonly FeldFehler[];
  onAendern: (szene: Szene) => void;
  onVerschieben: (richtung: -1 | 1) => void;
  onLoeschen: () => void;
}

function SzeneKarte({
  szene,
  lage,
  index,
  anzahl,
  uebersicht,
  felder,
  onAendern,
  onVerschieben,
  onLoeschen,
}: SzeneKarteProps) {
  const { t } = useTranslation("anzeige");
  const { anbieter, app, zustand } = lage;
  const Icon = anbieter?.icon ?? Puzzle;
  const pfad = `scenes.${index}`;
  const fehler = (feld: string) => fehlerZu(felder, `${pfad}.${feld}`);
  const art = anbieter
    ? t(titelSchluessel(szene.kind))
    : (lage.server?.title_default ?? t("szene.unbekannt_art"));
  const modul = app ? t(`${app.namensraum}:app.titel`) : (lage.server?.app_title ?? "");
  const fremd = Boolean(anbieter && anbieter.app !== EIGENE_APP && modul);
  const gesperrt = zustand === "aus" || zustand === "unbekannt";
  const Optionen = anbieter?.Optionen;

  return (
    <li className={`inset ${s.szene}`} data-zustand={zustand}>
      <div className={s.szeneKopf}>
        <span className={`num ${s.szeneNr}`}>{index + 1}</span>
        <span className={s.szeneArt}>
          <Icon aria-hidden />
          <span>{art}</span>
          {fremd && <span className={s.szeneHerkunft}>{t("szenen.herkunft", { modul })}</span>}
        </span>
        {gesperrt && <Chip ton="warn">{t("szene.nicht_verfuegbar")}</Chip>}
        <ReihenfolgeKnoepfe
          index={index}
          anzahl={anzahl}
          hoch={t("szene.hoch", { art, nr: index + 1 })}
          runter={t("szene.runter", { art, nr: index + 1 })}
          onVerschieben={onVerschieben}
        />
        <ActionIcon
          variant="subtle"
          color="red"
          size={40}
          aria-label={t("szene.loeschen", { art, nr: index + 1 })}
          title={t("szene.loeschen", { art, nr: index + 1 })}
          onClick={onLoeschen}
        >
          <Trash2 aria-hidden />
        </ActionIcon>
      </div>
      {zustand !== "verfuegbar" && (
        <p className={s.szeneHinweis}>
          {zustand === "aus"
            ? t("szene.modul_aus", { modul })
            : zustand === "ohne_recht"
              ? t("szene.ohne_recht", { modul })
              : t("szene.unbekannt_art_text")}
        </p>
      )}
      <div className={s.zweispaltig}>
        <TextInput
          label={t("szene.ueberschrift")}
          description={t("szene.ueberschrift_hilfe")}
          value={szene.title ?? ""}
          maxLength={120}
          disabled={gesperrt}
          onChange={(e) => onAendern({ ...szene, title: e.currentTarget.value || null })}
          error={fehler("title")}
        />
        <NumberInput
          label={t("szene.dauer")}
          description={t("szene.dauer_hilfe")}
          suffix=" s"
          min={5}
          max={600}
          step={5}
          clampBehavior="blur"
          allowDecimal={false}
          disabled={gesperrt}
          value={szene.seconds}
          onChange={(wert) => onAendern({ ...szene, seconds: Number(wert) || 5 })}
          error={fehler("seconds")}
        />
      </div>
      {/* Nicht verfügbar: Felder ausgeblendet, die Einstellungen bleiben gespeichert. */}
      {Optionen && zustand === "verfuegbar" && (
        <Optionen szene={szene} uebersicht={uebersicht} fehler={fehler} onAendern={onAendern} />
      )}
    </li>
  );
}

/**
 * Szenen, die so nicht gespeichert werden können (Pflichtfelder leer). Nicht verfügbare Arten
 * (`pruefen` liefert `false`) zählen nicht: Ein ausgeschaltetes Modul blockiert das Speichern nicht.
 */
export function szenenUnvollstaendig(
  szenen: readonly Szene[],
  pruefen: (art: string) => boolean = () => true,
): boolean {
  return szenen.some((szene) => {
    if (!pruefen(szene.kind)) return false;
    const eintrag = SZENEN_ANBIETER.find((a) => a.art === szene.kind);
    return eintrag?.unvollstaendig?.(szene) ?? false;
  });
}
