import type { FeedKopf, SzeneVon } from "../typen";
import s from "./schirm.module.css";

/** Eigener Text der Anzeige, z. B. Mittagspause. */
export function HinweisSzene({ szene }: { szene: SzeneVon<"notice"> }) {
  return (
    <section className={s.szeneText} aria-label={szene.title}>
      <h2 className={s.hinweisTitel}>{szene.heading}</h2>
      {szene.text && <p className={s.hinweisText}>{szene.text}</p>}
    </section>
  );
}

/** Ruhe-Szene des Servers, wenn keine Ansicht etwas zu zeigen hat. */
export function RuheSzene({ szene, kopf }: { szene: SzeneVon<"idle">; kopf: FeedKopf }) {
  return (
    <section className={s.szeneText} data-ruhe="" aria-label={szene.title}>
      <img src="/icons/app-icon.svg" alt="" className={s.ruheLogo} />
      <h2 className={s.hinweisTitel}>{kopf.title}</h2>
      {szene.heading && szene.heading !== kopf.title && (
        <p className={s.ruheUeberschrift}>{szene.heading}</p>
      )}
      {szene.text && <p className={s.hinweisText}>{szene.text}</p>}
    </section>
  );
}
