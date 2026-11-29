import { Button } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { ClipboardX, Settings, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Leerzustand } from "../components/Zustand";
import type { AppManifest } from "./apps";
import s from "./Startseite.module.css";

/** Nichts freigegeben: sagen, warum die Seite leer ist und wer hilft. */
export function KeineAufgabe() {
  const { t } = useTranslation();
  return (
    <div className="panel">
      <Leerzustand
        icon={ClipboardX}
        titel={t("shell:start.keine_aufgabe_titel")}
        text={t("shell:start.keine_aufgabe_text")}
      >
        <Button
          component={Link}
          to="/anmelden"
          variant="default"
          leftSection={<UsersRound aria-hidden />}
        >
          {t("shell:anmeldung.person_wechseln")}
        </Button>
      </Leerzustand>
    </div>
  );
}

/** Überschrift einer Gruppe: Icon und Name des Moduls, für System „Für alle Module“. */
export function ModulGruppe({
  app,
  stufe,
  children,
}: {
  app: AppManifest | null;
  stufe: "h2" | "h3";
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const Icon = app?.icon ?? Settings;
  const id = `gruppe-${app?.id ?? "plattform"}`;
  const Ueberschrift = stufe;
  return (
    <section className={s.gruppe} aria-labelledby={id}>
      <Ueberschrift
        id={id}
        className={`${stufe === "h2" ? "h-section" : "h-label"} ${s.gruppeKopf}`}
      >
        <Icon aria-hidden />
        {app ? t(`${app.namensraum}:app.titel`) : t("shell:start.gruppe_plattform")}
      </Ueberschrift>
      {children}
    </section>
  );
}
