import { ActionIcon, Button, Skeleton } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarPlus, Copy, type LucideIcon, Trash2, Trophy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDarf } from "../../app/berechtigungen";
import { useBereiche } from "../../app/modul";
import { Bestaetigung } from "../../components/Bestaetigung";
import { type Aktion, DatenListe, LISTE_SUCHE_AB, type Spalte } from "../../components/DatenListe";
import { Kachel, KachelRaster } from "../../components/Kachel";
import { Fehlerzustand, Leerzustand } from "../../components/Zustand";
import { turnierListeAbfrage, useTurnierLoeschen } from "./abfragen";
import { fehlerText } from "./fehlertext";
import { zeitraum } from "./klartext";
import { EINRICHTEN_PFAD } from "./pfade";
import { StatusAktionen, StatusChip } from "./Status";
import { TurnierAnlegen } from "./TurnierAnlegen";
import s from "./turnier.module.css";
import type { Turnier } from "./typen";
import { UebungChip, UebungLoeschen, UebungStarten } from "./Uebung";
import v from "./vorlagen.module.css";

interface TurnierSeiteProps {
  station: string;
  icon: LucideIcon;
}

/** Station Turnier: vorhandene Turniere, neues Turnier anlegen, Bereiche wie der Katalog. */
export function TurnierSeite({ station, icon: Icon }: TurnierSeiteProps) {
  const { t } = useTranslation();
  const bereiche = useBereiche(station);
  const turniere = useQuery(turnierListeAbfrage());
  const [anlegen, setAnlegen] = useState(false);
  const darfBearbeiten = useDarf("tournament.edit");

  return (
    <div className={s.listenSeite}>
      <section className={`panel ${s.kopf}`}>
        <div className={s.kopfZeile}>
          <div className={s.titel}>
            <span className={s.symbol}>
              <Icon aria-hidden />
            </span>
            <div>
              <h1 className="h-display">{t("turnier:titel")}</h1>
              <p className={s.zweck}>{t("turnier:zweck")}</p>
            </div>
          </div>
          {darfBearbeiten && (
            <Button
              size="md"
              leftSection={<CalendarPlus aria-hidden />}
              onClick={() => setAnlegen(true)}
            >
              {t("turnier:liste.anlegen")}
            </Button>
          )}
        </div>
      </section>

      <section className="panel" aria-labelledby="turnier-liste">
        <div className="panel-kopf">
          <h2 className="h-section" id="turnier-liste">
            {t("turnier:liste.titel")}
          </h2>
        </div>
        {turniere.isPending ? (
          <div className={s.skelett} aria-busy="true">
            {[0, 1, 2].map((nr) => (
              <Skeleton key={nr} height={64} radius="md" />
            ))}
          </div>
        ) : turniere.isError ? (
          <Fehlerzustand fehler={turniere.error} onErneut={() => void turniere.refetch()} />
        ) : turniere.data.length === 0 ? (
          <Leerzustand
            icon={Trophy}
            titel={t("turnier:liste.leer_titel")}
            text={t("turnier:liste.leer_text")}
          >
            <UebungStarten />
          </Leerzustand>
        ) : (
          <TurnierListe turniere={turniere.data} />
        )}
      </section>

      {bereiche.length > 0 && (
        <section className={s.bereiche} aria-labelledby="turnier-bereiche">
          <h2 className="h-label" id="turnier-bereiche">
            {t("turnier:bereiche")}
          </h2>
          <KachelRaster>
            {bereiche.map((modul) => (
              <Kachel
                key={modul.id}
                pfad={modul.navigation.pfad}
                icon={modul.navigation.icon}
                titel={t(`${modul.namensraum}:titel`)}
                text={t(`${modul.namensraum}:zweck`)}
              />
            ))}
          </KachelRaster>
        </section>
      )}

      {anlegen && <TurnierAnlegen offen onSchliessen={() => setAnlegen(false)} />}
    </div>
  );
}

const STATUS_FOLGE: Record<Turnier["status"], number> = { draft: 0, active: 1, closed: 2 };

/** Alle Turniere: sortierbar nach Name, Datum und Status, durchsuchbar ab einigen Einträgen. */
function TurnierListe({ turniere }: { turniere: Turnier[] }) {
  const { t, i18n } = useTranslation("turnier");
  const navigate = useNavigate();
  const darfBearbeiten = useDarf("tournament.edit");
  const vorlage = (turnier: Turnier) => t(`vorlage.${turnier.template}.name`);

  const spalten: Spalte<Turnier>[] = [
    {
      id: "name",
      titel: t("liste.spalte_name"),
      haupt: true,
      sortierWert: (turnier) => turnier.name,
      suchText: (turnier) => `${turnier.name} ${turnier.organizer ?? ""} ${vorlage(turnier)}`,
      inhalt: (turnier) => (
        <span className={s.turnierText}>
          <Link
            to={EINRICHTEN_PFAD}
            params={{ turnierId: turnier.id }}
            search={{}}
            className={s.turnierName}
          >
            {turnier.name}
          </Link>
          <span className="gedaempft">
            {[turnier.organizer, vorlage(turnier)].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
    },
    {
      id: "datum",
      titel: t("liste.spalte_datum"),
      sortierWert: (turnier) => turnier.date_from,
      suchText: (turnier) => zeitraum(turnier, i18n.language),
      inhalt: (turnier) => <span className="num">{zeitraum(turnier, i18n.language)}</span>,
    },
    {
      id: "status",
      titel: t("liste.spalte_status"),
      kartenTitel: false,
      sortierWert: (turnier) => STATUS_FOLGE[turnier.status],
      suchText: (turnier) =>
        `${t(`status.${turnier.status}`)} ${turnier.is_practice ? t("uebung.kennzeichen") : ""}`,
      inhalt: (turnier) => (
        <span className={v.chips}>
          <StatusChip status={turnier.status} />
          {turnier.is_practice && <UebungChip />}
        </span>
      ),
    },
  ];

  const aktionen: Aktion<Turnier>[] = [
    {
      id: "oeffnen",
      titel: t("liste.oeffnen"),
      inhalt: (turnier) => (
        <Button
          variant="default"
          onClick={() =>
            void navigate({ to: EINRICHTEN_PFAD, params: { turnierId: turnier.id }, search: {} })
          }
        >
          {t("liste.oeffnen")}
        </Button>
      ),
    },
    {
      id: "kopieren",
      titel: t("liste.kopieren"),
      inhalt: (turnier) => (darfBearbeiten ? <KopierenKnopf turnier={turnier} /> : null),
    },
    {
      id: "status",
      titel: t("status_wechsel.menue"),
      inhalt: (turnier) =>
        darfBearbeiten ? <StatusAktionen turnier={turnier} darstellung="menue" /> : null,
    },
    {
      id: "loeschen",
      titel: t("liste.loeschen_spalte"),
      inhalt: (turnier) =>
        darfBearbeiten && (turnier.status === "draft" || turnier.is_practice) ? (
          <LoeschenKnopf turnier={turnier} />
        ) : null,
    },
  ];

  return (
    <DatenListe
      beschriftung={t("liste.titel")}
      zeilen={turniere}
      schluessel={(turnier) => turnier.id}
      spalten={spalten}
      aktionen={aktionen}
      sortierung={{ spalte: "datum", richtung: "ab" }}
      suche={turniere.length >= LISTE_SUCHE_AB}
    />
  );
}

function KopierenKnopf({ turnier }: { turnier: Turnier }) {
  const { t } = useTranslation("turnier");
  const [offen, setOffen] = useState(false);
  return (
    <>
      <Button
        variant="default"
        leftSection={<Copy aria-hidden />}
        aria-label={t("liste.kopieren_lang", { name: turnier.name })}
        title={t("liste.kopieren_lang", { name: turnier.name })}
        onClick={() => setOffen(true)}
      >
        {t("liste.kopieren")}
      </Button>
      {offen && <TurnierAnlegen offen vorbild={turnier.id} onSchliessen={() => setOffen(false)} />}
    </>
  );
}

function LoeschenKnopf({ turnier }: { turnier: Turnier }) {
  const { t } = useTranslation("turnier");
  const loeschen = useTurnierLoeschen();
  const [frage, setFrage] = useState(false);
  return (
    <>
      <ActionIcon
        variant="subtle"
        color="gray"
        size={40}
        aria-label={t("liste.loeschen", { name: turnier.name })}
        title={t("liste.loeschen", { name: turnier.name })}
        onClick={() => {
          loeschen.reset();
          setFrage(true);
        }}
      >
        <Trash2 aria-hidden />
      </ActionIcon>
      {turnier.is_practice ? (
        <UebungLoeschen turnierId={turnier.id} offen={frage} onSchliessen={() => setFrage(false)} />
      ) : (
        <Bestaetigung
          offen={frage}
          titel={t("liste.loeschen_titel", { name: turnier.name })}
          text={<p>{t("liste.loeschen_text")}</p>}
          bestaetigen={t("liste.loeschen_knopf")}
          abbrechen={t("aktion.abbrechen")}
          ton="gefahr"
          laedt={loeschen.isPending}
          fehler={loeschen.isError ? fehlerText(loeschen.error) : undefined}
          onSchliessen={() => setFrage(false)}
          onBestaetigen={() => loeschen.mutate(turnier.id, { onSuccess: () => setFrage(false) })}
        />
      )}
    </>
  );
}
