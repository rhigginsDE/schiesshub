import { MessageSquareText } from "lucide-react";
import { HinweisSzene, RuheSzene } from "../schirm/Hinweis";
import { HinweisOptionen } from "../verwaltung/SzenenOptionen";
import { anbieter } from "./register";

/** Eigene Ansichten der Anzeige: nur der Hinweis. Die Ruhe-Szene ist nicht wählbar. */
export const ANZEIGE_SZENEN = [
  anbieter({
    art: "notice",
    app: "anzeige",
    icon: MessageSquareText,
    idStamm: "hinweis",
    neu: (basis, { ueberschrift }) => ({
      ...basis,
      kind: "notice",
      heading: ueberschrift,
      text: "",
    }),
    vollstaendig: (szene) => ({ ...szene, title: szene.title ?? null, text: szene.text ?? "" }),
    unvollstaendig: (szene) => !szene.heading.trim(),
    Optionen: HinweisOptionen,
    Darstellung: HinweisSzene,
  }),
];

/** Darstellung der Ruhe-Szene (`idle`), die der Server schickt, wenn nichts zu zeigen ist. */
export const RuheDarstellung = RuheSzene;
