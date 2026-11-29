import { ActionIcon, Button, Menu } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronsUp, MoreVertical, PlayCircle, UserPlus, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Chip } from "../../components/Chip";
import { type Aktion, DatenListe, type Spalte } from "../../components/DatenListe";
import { ReihenfolgeKnoepfe } from "../../components/Reihenfolge";
import { Leerzustand } from "../../components/Zustand";
import { ABBRUCHGRUENDE, type Abbruchgrund, type Bahn, type StationStart } from "../anmeldung/api";
import { type StandRechte, useAnzeigename } from "./aktionen";
import { besetzteAnmeldungen, freieBahnen } from "./logik";
import s from "./stand.module.css";
import { WettbewerbName, wettbewerbText } from "./Wettbewerb";

interface WartelisteProps {
  wartende: readonly StationStart[];
  bahnen: readonly Bahn[];
  beschaeftigt: boolean;
  onVerschieben: (
    start: StationStart,
    wohin: { direction: "up" | "down" } | { position: number },
  ) => void;
  onAufrufen: (start: StationStart, bahn: number) => void;
  onAbbrechen: (start: StationStart, grund: Abbruchgrund) => void;
  rechte: StandRechte;
}

/**
 * „Als Nächstes“: die wartenden Starts der Reihenfolge, umsortierbar und einzeln aufrufbar.
 * Die Reihenfolge legt der Server fest und ist selbst die Aussage: keine Sortierknöpfe
 * (DESIGN.md → „Listen“, Ausnahme Reihenfolge). Die Suche steht immer da, weil die Liste am
 * Wettkampftag laufend wächst; so springt nichts, wenn der achte Start dazukommt.
 */
export function Warteliste({
  wartende,
  bahnen,
  beschaeftigt,
  onVerschieben,
  onAufrufen,
  onAbbrechen,
  rechte,
}: WartelisteProps) {
  const { t } = useTranslation("stand");
  const anzeigename = useAnzeigename();
  const frei = freieBahnen(bahnen);
  const besetzt = besetzteAnmeldungen(bahnen);
  const bahnVon = (entryId: string) => bahnen.find((b) => b.start?.entry_id === entryId)?.lane;
  const stehtAn = (start: StationStart) =>
    besetzt.has(start.entry_id) ? bahnVon(start.entry_id) : undefined;
  // Platz in der Reihenfolge, nicht in der (vielleicht durchsuchten) Anzeige.
  const platzVon = (start: StationStart) => wartende.indexOf(start);
  // Wer mehrere Starts hat, steht mehrfach in der Liste: Wettbewerb und Start gehören ins Label.
  const werVon = (start: StationStart) =>
    t("warten.wer", {
      nr: start.start_number,
      wettbewerb: wettbewerbText(start.competition_code, start.competition_name),
      versuch: start.attempt,
    });

  if (wartende.length === 0) {
    return (
      <Leerzustand icon={Users} titel={t("warten.leer_titel")} text={t("warten.leer_text")}>
        <Button
          component={Link}
          to="/anmeldung"
          variant="default"
          leftSection={<UserPlus aria-hidden />}
        >
          {t("warten.leer_link")}
        </Button>
      </Leerzustand>
    );
  }

  const spalten: Spalte<StationStart>[] = [
    {
      id: "position",
      titel: t("warten.spalte.position"),
      zahl: true,
      inhalt: (start) => <span className={s.wartePlatz}>{platzVon(start) + 1}</span>,
    },
    {
      id: "nr",
      titel: t("warten.spalte.nr"),
      zahl: true,
      suchText: (start) => String(start.start_number),
      inhalt: (start) => <span className={s.warteNummer}>{start.start_number}</span>,
    },
    {
      id: "name",
      titel: t("warten.spalte.name"),
      haupt: true,
      suchText: (start) => {
        const name = anzeigename(start);
        return [
          name.ohne ? "" : name.text,
          wettbewerbText(start.competition_code, start.competition_name),
          start.class_short,
        ].join(" ");
      },
      inhalt: (start) => {
        const name = anzeigename(start);
        const steht = stehtAn(start);
        return (
          <span className={s.warteWer}>
            <strong data-ohne-name={name.ohne || undefined}>{name.text}</strong>
            <span className="gedaempft">
              <WettbewerbName code={start.competition_code} name={start.competition_name} /> ·{" "}
              {start.class_short} · {t("bahn.start_nr", { nr: start.attempt })}
            </span>
            {steht !== undefined && (
              <Chip ton="info">{t("warten.schon_am_stand", { bahn: steht })}</Chip>
            )}
          </span>
        );
      },
    },
  ];

  const aktionen: Aktion<StationStart>[] = [
    {
      id: "verschieben",
      titel: t("warten.spalte.verschieben"),
      inhalt: (start) =>
        rechte.aufrufen ? (
          <ReihenfolgeKnoepfe
            index={platzVon(start)}
            anzahl={wartende.length}
            hoch={t("warten.hoch", { wer: werVon(start) })}
            runter={t("warten.runter", { wer: werVon(start) })}
            gesperrt={beschaeftigt}
            onVerschieben={(richtung) =>
              onVerschieben(start, { direction: richtung < 0 ? "up" : "down" })
            }
          />
        ) : null,
    },
    {
      id: "anfang",
      titel: t("warten.spalte.anfang"),
      inhalt: (start) =>
        rechte.aufrufen ? (
          <ActionIcon
            variant="subtle"
            color="gray"
            size={44}
            aria-label={t("warten.anfang", { wer: werVon(start) })}
            title={t("warten.anfang", { wer: werVon(start) })}
            disabled={beschaeftigt || platzVon(start) === 0}
            onClick={() => onVerschieben(start, { position: 1 })}
          >
            <ChevronsUp aria-hidden />
          </ActionIcon>
        ) : null,
    },
    {
      id: "aufrufen",
      titel: t("warten.aufrufen"),
      inhalt: (start) => {
        if (!rechte.aufrufen) return null;
        const steht = stehtAn(start);
        return (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button
                variant="default"
                size="sm"
                h={44}
                leftSection={<PlayCircle aria-hidden />}
                rightSection={<ChevronDown aria-hidden />}
                disabled={beschaeftigt || frei.length === 0 || steht !== undefined}
                aria-label={t("warten.aufrufen_lang", { wer: werVon(start) })}
                title={
                  steht !== undefined
                    ? t("warten.schon_am_stand", { bahn: steht })
                    : frei.length === 0
                      ? t("warten.keine_bahn_frei")
                      : undefined
                }
              >
                {t("warten.aufrufen")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {frei.map((bahn) => (
                <Menu.Item key={bahn} onClick={() => onAufrufen(start, bahn)}>
                  {t("warten.auf_bahn", { bahn })}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        );
      },
    },
    {
      id: "mehr",
      titel: t("warten.spalte.mehr"),
      inhalt: (start) =>
        rechte.abbrechen ? (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon
                variant="subtle"
                color="gray"
                size={44}
                aria-label={t("warten.mehr", { wer: werVon(start) })}
                title={t("warten.mehr", { wer: werVon(start) })}
                disabled={beschaeftigt}
              >
                <MoreVertical aria-hidden />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{t("bahn.abbrechen")}</Menu.Label>
              {ABBRUCHGRUENDE.map((grund) => (
                <Menu.Item key={grund} onClick={() => onAbbrechen(start, grund)}>
                  {t(`abbruch.grund.${grund}`)}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        ) : null,
    },
  ];

  return (
    <DatenListe
      beschriftung={t("warten.titel")}
      zeilen={wartende}
      schluessel={(start) => start.start_id}
      spalten={spalten}
      aktionen={aktionen}
      sortierbar={false}
      suche={{ beschriftung: t("warten.suche") }}
    />
  );
}
