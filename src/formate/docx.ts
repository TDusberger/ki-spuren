// Word (.docx, .docm, .dotx, .dotm): acht Merkmale.
//  1 Zeitstempel · 2 Bearbeitungszeit · 3 Programm und Ersteller · 4 Vorlage   (ooxml.ts)
//  5 Sitzungskennungen (rsid) · 6 Absatz-IDs (w14:paraId) · 7 Schriften · 8 Programmatische Formatierung
//
// Der Text wird nur gezählt und für Fundstellen kurz zitiert, nicht inhaltlich bewertet.
import { merkmal, plural, zahl, type Fund, type Merkmal, type Pruefung } from "../modell.ts";
import { kurz } from "./bytes.ts";
import {
  appLesen, bearbeitungszeitMerkmal, hauptteil, KAESTCHEN, kernLesen, Paket, programmMerkmal, rels, schriftenMerkmal,
  vorlageMerkmal, woerterZaehlen, zeitstempelMerkmal, type SchriftStelle, type Umfang,
} from "./ooxml.ts";
import { attr, attribute, xmlUnesc } from "./xml.ts";

// ---------- Absätze lesen ----------

interface Lauf {
  text: string;
  schriften: string[];
  /** Schrift oder Größe direkt am Lauf gesetzt (nicht über eine Formatvorlage). */
  direkt: boolean;
}

export interface Absatz {
  nr: number;
  rsid?: string;
  paraId?: string;
  stil?: string;
  /** Direkt gesetzter Absatzabstand (Rohattribute von w:spacing), sonst undefined. */
  abstand?: string;
  ueberschrift: boolean;
  text: string;
  laeufe: Lauf[];
}

const SCHRIFT_ATTRE = ["w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"];

/**
 * Liest die Absätze eines WordprocessingML-Teils der Reihe nach (auch verschachtelte Absätze in
 * Textfeldern und Tabellen). Bewusst als einfacher Durchlauf über die Tags statt mit DOMParser:
 * läuft auch in Node und bleibt bei sehr großen Dateien schnell.
 */
export function absaetzeLesen(xml: string, ueberschriftStile: Set<string>): Absatz[] {
  const fertig: Absatz[] = [];
  const stapel: Absatz[] = [];
  let lauf: Lauf | null = null;
  let inPPr = 0, inRPr = 0;
  const re = /<(\/?)(w:p|w:r|w:t|w:pPr|w:rPr|w:rFonts|w:sz|w:szCs|w:pStyle|w:spacing|w:outlineLvl|w:tab|w:br|w:sym)\b([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  let nr = 0;
  while ((m = re.exec(xml))) {
    const [roh, zu, name, , selbst] = m;
    const p = stapel[stapel.length - 1];
    if (name === "w:p") {
      if (zu) {
        const a = stapel.pop();
        if (a) fertig.push(a);
      } else {
        const neu: Absatz = { nr: ++nr, rsid: attr(roh, "w:rsidR") ?? attr(roh, "w:rsidRDefault"), paraId: attr(roh, "w14:paraId"), ueberschrift: false, text: "", laeufe: [] };
        if (selbst) fertig.push(neu);
        else stapel.push(neu);
      }
      continue;
    }
    if (!p) continue;
    switch (name) {
      case "w:pPr": if (!selbst) inPPr += zu ? -1 : 1; break;
      case "w:rPr": if (!selbst) inRPr += zu ? -1 : 1; break;
      case "w:r":
        if (zu) { lauf = null; break; }
        if (selbst) break;
        lauf = { text: "", schriften: [], direkt: false };
        p.laeufe.push(lauf);
        break;
      case "w:pStyle":
        if (inPPr && !inRPr) {
          p.stil = attr(roh, "w:val");
          if (p.stil && ueberschriftStile.has(p.stil)) p.ueberschrift = true;
        }
        break;
      case "w:outlineLvl": if (inPPr && !inRPr) p.ueberschrift = true; break;
      case "w:spacing": if (inPPr && !inRPr) p.abstand = attribute(roh).map((x) => `${x.name}=${x.wert}`).sort().join(" "); break;
      case "w:rFonts":
        if (lauf && inRPr && !inPPr) {
          for (const a of SCHRIFT_ATTRE) { const v = attr(roh, a); if (v) lauf.schriften.push(v); }
          lauf.direkt = true;
        }
        break;
      case "w:sz": case "w:szCs": if (lauf && inRPr && !inPPr) lauf.direkt = true; break;
      case "w:sym":
        if (lauf) {
          const f = attr(roh, "w:font");
          if (f) lauf.schriften.push(f);
          lauf.text += "☐";
          p.text += "☐";
        }
        break;
      case "w:tab": if (lauf && !inPPr) { lauf.text += " "; p.text += " "; } break;
      case "w:br": if (lauf) { lauf.text += " "; p.text += " "; } break;
      case "w:t":
        if (!zu && !selbst && lauf) {
          const ende = xml.indexOf("<", re.lastIndex);
          const t = xmlUnesc(xml.slice(re.lastIndex, ende < 0 ? xml.length : ende));
          lauf.text += t;
          p.text += t;
        }
        break;
    }
  }
  // Absätze in Dokumentreihenfolge (verschachtelte enden vor dem äußeren)
  return fertig.sort((a, b) => a.nr - b.nr);
}

/** Formatvorlagen, die Überschriften sind (Name „heading N“/„Title“ – auch in deutschem Word). */
function ueberschriftStile(stylesXml: string | undefined): Set<string> {
  const out = new Set<string>();
  for (const m of (stylesXml ?? "").matchAll(/<w:style\b[^>]*w:type="paragraph"[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = attr(m[0].slice(0, m[0].indexOf(">") + 1), "w:styleId");
    const name = /<w:name\b[^>]*w:val="([^"]*)"/.exec(m[0])?.[1] ?? "";
    if (id && (/^(heading \d|title|subtitle)$/i.test(name) || /<w:outlineLvl\b/.test(m[0]))) out.add(id);
  }
  return out;
}

/** „Absatz 12 („Teilnahme am nächsten …“), unter „Rückmeldung““ */
function ortText(a: Absatz, ueberschrift: string | undefined, bereich: string): string {
  const t = kurz(a.text, 40);
  return `${bereich}Absatz ${zahl(a.nr)}${t ? ` („${t}“)` : ""}${ueberschrift ? `, unter „${kurz(ueberschrift, 40)}“` : ""}`;
}

// ---------- Merkmale 5, 6, 8 ----------

/** Ab so vielen Absätzen mit Text lässt sich über die Verteilung der rsid etwas sagen. */
const ABSAETZE_RSID = 50;
const ABSAETZE_RSID_DEUTLICH = 500;
const ANTEIL_GLEICH = 0.95;

function rsidMerkmal(absaetze: Absatz[], settingsRsids: number): Merkmal {
  const mitText = absaetze.filter((a) => a.text.trim());
  const n = mitText.length;
  const funde: Fund[] = [];
  const mitRsid = mitText.filter((a) => a.rsid);
  const zaehler = new Map<string, number>();
  for (const a of mitRsid) zaehler.set(a.rsid!, (zaehler.get(a.rsid!) ?? 0) + 1);
  const [haeufigste, anzahl] = [...zaehler.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  let ergebnis = `${plural(zaehler.size, "Sitzungskennung", "Sitzungskennungen")} an ${plural(n, "Absatz", "Absätzen")} mit Text; ${plural(settingsRsids, "Sitzung", "Sitzungen")} in den Einstellungen.`;
  if (n >= 10 && mitRsid.length <= n * 0.1) {
    funde.push({
      stufe: "deutlich", text: mitRsid.length ? `Nur ${zahl(mitRsid.length)} von ${plural(n, "Absatz", "Absätzen")} tragen eine Sitzungskennung` : `Keiner der ${plural(n, "Absatz", "Absätze")} trägt eine Sitzungskennung`,
      fundstelle: `word/document.xml · w:rsidR fehlt; word/settings.xml · ${plural(settingsRsids, "w:rsid", "w:rsid")}`,
      erklaerung: "Word versieht jeden Absatz mit der Kennung der Sitzung, in der er entstand; fehlen sie, wurde der Text nicht in Word geschrieben.",
    });
  } else if (n >= ABSAETZE_RSID && anzahl >= mitRsid.length * ANTEIL_GLEICH) {
    funde.push({
      stufe: n >= ABSAETZE_RSID_DEUTLICH ? "deutlich" : "auffaellig",
      text: `${zahl(anzahl)} von ${plural(mitRsid.length, "Absatz", "Absätzen")} stammen aus derselben Sitzung (${haeufigste})`,
      fundstelle: `word/document.xml · w:rsidR="${haeufigste}"; word/settings.xml · ${plural(settingsRsids, "Sitzung", "Sitzungen")}`,
      erklaerung: "Wer einen langen Text schreibt, tut das meist über mehrere Sitzungen; kommt fast alles aus einer einzigen, wurde der Text in einem Zug eingefügt oder die Datei einmal in Word geöffnet und neu gespeichert.",
    });
  } else if (n < ABSAETZE_RSID) {
    ergebnis += " Zu wenige Absätze für eine Aussage über die Verteilung.";
  }
  return merkmal("rsid", "Sitzungskennungen (rsid)", ergebnis, funde);
}

function paraIdMerkmal(absaetze: Absatz[], word2010: boolean, docId: boolean): Merkmal {
  const n = absaetze.length;
  const ohne = absaetze.filter((a) => !a.paraId).length;
  const funde: Fund[] = [];
  if (n >= 5 && ohne >= n * 0.9) {
    funde.push({
      stufe: word2010 ? "deutlich" : "auffaellig", text: ohne === n ? `Keiner der ${plural(n, "Absatz", "Absätze")} hat eine Absatz-ID` : `${zahl(ohne)} von ${plural(n, "Absatz", "Absätzen")} ohne Absatz-ID`,
      fundstelle: "word/document.xml · w14:paraId fehlt",
      erklaerung: word2010
        ? "Word schreibt seit Version 2010 an jeden Absatz eine eigene ID; fehlen sie, hat ein anderes Programm die Datei erzeugt."
        : "Neuere Word-Versionen schreiben an jeden Absatz eine eigene ID; die Datei ist im Kompatibilitätsmodus oder stammt aus einem anderen Programm.",
    });
  } else if (n >= 20 && ohne >= n * 0.1) {
    funde.push({
      stufe: "auffaellig", text: `${zahl(ohne)} von ${plural(n, "Absatz", "Absätzen")} ohne Absatz-ID`,
      fundstelle: "word/document.xml · w14:paraId fehlt teilweise",
      erklaerung: "Ein Teil der Absätze wurde nachträglich von einem anderen Programm als Word eingefügt.",
    });
  }
  if (!docId && word2010 && n >= 5 && !funde.length) {
    funde.push({
      stufe: "auffaellig", text: "Keine Dokumentkennung in den Einstellungen", fundstelle: "word/settings.xml · w14:docId, w15:docId fehlen",
      erklaerung: "Word legt beim Speichern eine Dokumentkennung an; sie fehlt bei Dateien aus anderen Programmen.",
    });
  }
  const ergebnis = n ? `${zahl(n - ohne)} von ${plural(n, "Absatz", "Absätzen")} mit Absatz-ID${docId ? ", Dokumentkennung vorhanden" : ""}.` : "Keine Absätze.";
  return merkmal("absatz-ids", "Absatz-IDs", ergebnis, funde);
}

const LAEUFE_MIN = 50;
const ANTEIL_DIREKT = 0.9;

function formatierungMerkmal(absaetze: Absatz[], stileGenutzt: number): Merkmal {
  const laeufe = absaetze.flatMap((a) => a.laeufe).filter((l) => l.text.trim());
  const direkt = laeufe.filter((l) => l.direkt).length;
  const mitText = absaetze.filter((a) => a.text.trim() && !a.ueberschrift);
  const abstaende = new Map<string, number>();
  for (const a of mitText) if (a.abstand) abstaende.set(a.abstand, (abstaende.get(a.abstand) ?? 0) + 1);
  const [abstand, gleich] = [...abstaende.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const funde: Fund[] = [];
  if (laeufe.length >= LAEUFE_MIN && direkt >= laeufe.length * ANTEIL_DIREKT) {
    funde.push({
      stufe: "auffaellig", text: `${zahl(direkt)} von ${plural(laeufe.length, "Textstück", "Textstücken")} tragen Schrift oder Größe direkt statt über eine Formatvorlage`,
      fundstelle: "word/document.xml · w:rPr mit w:rFonts/w:sz",
      erklaerung: "Skripte setzen Schrift und Größe meist an jedes Textstück einzeln; von Hand entsteht das, wenn alles markiert und umformatiert wird.",
    });
  }
  if (mitText.length >= ABSAETZE_RSID && gleich >= mitText.length * ANTEIL_DIREKT) {
    funde.push({
      stufe: "auffaellig", text: `${zahl(gleich)} von ${plural(mitText.length, "Absatz", "Absätzen")} haben exakt denselben, direkt gesetzten Abstand`,
      fundstelle: `word/document.xml · w:spacing ${kurz(abstand, 60)}`,
      erklaerung: "Völlig gleichförmige Abstände an jedem einzelnen Absatz sind typisch für Text, den ein Programm Absatz für Absatz erzeugt hat.",
    });
  }
  const ergebnis = laeufe.length
    ? `${zahl(direkt)} von ${plural(laeufe.length, "Textstück", "Textstücken")} direkt formatiert, ${plural(stileGenutzt, "Absatz-Formatvorlage", "Absatz-Formatvorlagen")} genutzt.`
    : "Kein Text.";
  return merkmal("formatierung", "Programmatische Formatierung", ergebnis, funde);
}

// ---------- Prüfung ----------

export async function docxPruefen(p: Paket, haupt = hauptteil(p) ?? "word/document.xml"): Promise<Pruefung> {
  const xml = p.text(haupt) ?? "";
  const ordner = haupt.slice(0, haupt.lastIndexOf("/") + 1);
  const r = rels(p, haupt);
  const teil = (typ: string) => r.find((x) => x.typ.endsWith("/" + typ) && !x.extern)?.teil;
  const stylesXml = p.text(teil("styles") ?? `${ordner}styles.xml`);
  const settingsTeil = teil("settings") ?? `${ordner}settings.xml`;
  const settings = p.text(settingsTeil) ?? "";
  const fontTable = p.text(teil("fontTable") ?? `${ordner}fontTable.xml`) ?? "";
  const stile = ueberschriftStile(stylesXml);
  const absaetze = absaetzeLesen(xml, stile);

  const kern = kernLesen(p), app = appLesen(p);
  const woerter = woerterZaehlen(absaetze.map((a) => a.text).join(" "));
  const umfang: Umfang = { woerter, einheit: "Absätze", anzahl: absaetze.length };

  // Schriften: Läufe im Haupttext, in Kopf-/Fußzeilen, Fuß-/Endnoten
  const stellen: SchriftStelle[] = [];
  const alleSchriften: string[] = [];
  const sammeln = (liste: Absatz[], bereich: string, t: string) => {
    let ueberschrift: string | undefined;
    for (const a of liste) {
      if (a.ueberschrift && a.text.trim()) ueberschrift = a.text.trim();
      for (const l of a.laeufe) for (const s of l.schriften) {
        alleSchriften.push(s);
        stellen.push({ schrift: s, ort: `${t === haupt ? "" : t + " · "}${ortText(a, ueberschrift, bereich)}`, kaestchen: KAESTCHEN.test(l.text) });
      }
    }
  };
  sammeln(absaetze, "", haupt);
  for (const x of r.filter((x) => /\/(header|footer|footnotes|endnotes)$/.test(x.typ) && !x.extern)) {
    const bereich = x.typ.endsWith("header") ? "Kopfzeile, " : x.typ.endsWith("footer") ? "Fußzeile, " : x.typ.endsWith("footnotes") ? "Fußnote, " : "Endnote, ";
    sammeln(absaetzeLesen(p.text(x.teil) ?? "", stile), bereich, x.teil);
  }
  // Ein Lauf mit mehreren Schriftattributen (ascii, hAnsi …) zählt je Schrift nur einmal
  const eindeutig = [...new Map(stellen.map((s) => [`${s.schrift}|${s.ort}|${s.kaestchen}`, s])).values()];
  const deklariert = [
    ...[...fontTable.matchAll(/<w:font\b[^>]*w:name="([^"]*)"/g)].map((m) => ({ schrift: xmlUnesc(m[1]), wo: `${teil("fontTable") ?? "word/fontTable.xml"} · Schrifttabelle` })),
    ...[...(stylesXml ?? "").matchAll(/<w:rFonts\b[^>]*>/g)].flatMap((m) => SCHRIFT_ATTRE.map((a) => attr(m[0], a)).filter((v): v is string => !!v).map((schrift) => ({ schrift, wo: "word/styles.xml · Formatvorlagen" }))),
  ];
  if (!alleSchriften.length) alleSchriften.push(...deklariert.map((d) => d.schrift));

  // Vorlage: app.xml und verknüpfte Vorlage in settings.xml
  const vorlageRel = (() => {
    const id = /<w:attachedTemplate\b[^>]*>/.exec(settings)?.[0];
    const rid = id ? attr(id, "r:id") : undefined;
    const z = rid ? rels(p, settingsTeil).find((x) => x.id === rid)?.ziel : undefined;
    if (!z) return undefined;
    let name = z;
    try { name = decodeURIComponent(z); } catch { /* unverändert */ }
    return { name: name.split(/[\\/]/).pop() ?? name, wo: `${settingsTeil} · w:attachedTemplate` };
  })();

  const appVersion = Number((app.appVersion ?? "").split(".")[0]);
  // Word ab 2010 schreibt w14:paraId (geprüft: auch im Kompatibilitätsmodus 2007)
  const word2010 = !(/Word/i.test(app.application ?? "") && appVersion > 0 && appVersion < 14);
  const docId = /<w1[45]:docId\b/.test(settings);
  const settingsRsids = (settings.match(/<w:rsid\b/g) ?? []).length + (settings.match(/<w:rsidRoot\b/g) ?? []).length;
  const stileGenutzt = new Set(absaetze.filter((a) => a.text.trim()).map((a) => a.stil ?? "Standard")).size;

  const merkmale: Merkmal[] = [
    zeitstempelMerkmal(kern, umfang),
    bearbeitungszeitMerkmal(app, umfang, "Word"),
    programmMerkmal(kern, app, umfang, /Microsoft (Office |Macintosh )?Word/i, "Word"),
    vorlageMerkmal(app.template, /^Normal(\.dot[mx]?)?$/i, "docProps/app.xml · Template", vorlageRel),
    rsidMerkmal(absaetze, settingsRsids),
    paraIdMerkmal(absaetze, word2010, docId),
    schriftenMerkmal(eindeutig, deklariert, haupt, alleSchriften),
    formatierungMerkmal(absaetze, stileGenutzt),
  ];
  const hinweise: string[] = [];
  return {
    formatName: "Word-Dokument",
    art: "dokument", merkmale, hinweise,
    umfang: `${plural(woerter, "Wort", "Wörter")} · ${plural(absaetze.length, "Absatz", "Absätze")}`,
  };
}
