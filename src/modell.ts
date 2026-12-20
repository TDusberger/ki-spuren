// Gemeinsames Datenmodell: Ergebnis einer Prüfung = Liste von Merkmalen mit je einer Stufe und den
// Funden (Fundstelle + Erklärung in Alltagssprache). Keine Abhängigkeit vom Browser – die Prüfungen
// laufen auch in Node (Tests).
//
// Bewusst: keine Prozentzahl, keine „Wahrscheinlichkeit“. Die Merkmale beschreiben, WIE eine Datei
// technisch entstanden ist, nicht, WER den Text geschrieben hat.

export type Stufe = "unauffaellig" | "auffaellig" | "deutlich";

export const STUFE_TEXT: Record<Stufe, string> = {
  unauffaellig: "unauffällig",
  auffaellig: "auffällig",
  deutlich: "deutlich auffällig",
};

const RANG: Record<Stufe, number> = { unauffaellig: 0, auffaellig: 1, deutlich: 2 };

export function hoechste(stufen: readonly Stufe[]): Stufe {
  return stufen.reduce<Stufe>((a, b) => (RANG[b] > RANG[a] ? b : a), "unauffaellig");
}

/** Ein einzelner Fund innerhalb eines Merkmals. */
export interface Fund {
  stufe: Stufe;
  /** Was gefunden wurde, z. B. „Erstellt und zuletzt geändert am 19.12.2026 um 23:59“. */
  text: string;
  /** Wo es steht, z. B. „docProps/core.xml · dcterms:created, dcterms:modified“. */
  fundstelle: string;
  /** Ein Satz Erklärung in Alltagssprache. */
  erklaerung: string;
}

export interface Merkmal {
  /** Stabil, z. B. „zeitstempel“ (Tests, data-Attribute). */
  id: string;
  titel: string;
  /** Höchste Stufe der Funde; ohne Funde „unauffällig“. */
  stufe: Stufe;
  /** Kurzer Satz zum Ergebnis, auch wenn nichts auffällt (z. B. „Bearbeitungszeit 42 Minuten bei 380 Wörtern.“). */
  ergebnis: string;
  funde: Fund[];
}

export type Art = "dokument" | "tabelle" | "praesentation" | "pdf";

export interface Pruefung {
  /** Kurzname des Formats für die Anzeige, z. B. „Word-Dokument“. */
  formatName: string;
  art: Art;
  merkmale: Merkmal[];
  /** Kennzahlen für die Anzeige, z. B. „1.820 Wörter · 412 Absätze“. */
  umfang: string;
  /** Hinweise zum Format (z. B. eingeschränkte Aussagekraft). */
  hinweise: string[];
}

/** Baut ein Merkmal; die Stufe ergibt sich aus den Funden. */
export function merkmal(id: string, titel: string, ergebnis: string, funde: Fund[]): Merkmal {
  return { id, titel, ergebnis, funde, stufe: hoechste(funde.map((f) => f.stufe)) };
}

/** Hängt Funde an ein Merkmal an und passt die Stufe an. */
export function ergaenzen(m: Merkmal, ...funde: Fund[]): Merkmal {
  m.funde.push(...funde);
  m.stufe = hoechste(m.funde.map((f) => f.stufe));
  return m;
}

/** „3 von 8 Merkmalen auffällig, davon 2 deutlich“ – nie als Prozentzahl. */
export function zusammenfassung(p: Pruefung): string {
  const n = p.merkmale.length;
  const auff = p.merkmale.filter((m) => m.stufe !== "unauffaellig").length;
  const deutlich = p.merkmale.filter((m) => m.stufe === "deutlich").length;
  if (!auff) return `Keines der ${n} Merkmale ist auffällig.`;
  const basis = `${auff} von ${n} Merkmalen auffällig`;
  return deutlich ? `${basis}, davon ${deutlich} deutlich.` : `${basis}.`;
}

/** Fehler, die dem Nutzer als „nicht unterstützt“ gemeldet werden (statt eines Absturzes). */
export class NichtUnterstuetzt extends Error {}

export interface PruefModul {
  pruefen(bytes: Uint8Array): Promise<Pruefung>;
}

// ---------- kleine Textbausteine ----------

export const zahl = (n: number) => n.toLocaleString("de-DE");
export const plural = (n: number, ein: string, mehr: string) => `${zahl(n)} ${n === 1 ? ein : mehr}`;
