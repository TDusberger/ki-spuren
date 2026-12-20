// Gemeinsames für Word, PowerPoint und Excel (OOXML): Paket lesen, docProps/core.xml und app.xml
// auswerten und die Merkmale bauen, die in allen drei Formaten gleich funktionieren
// (Zeitstempel, Bearbeitungszeit, Programm und Ersteller, Vorlage, Schriften).
//
// Grundsatz für alle Schwellen: Eine Angabe ist nur im Verhältnis zum Umfang auffällig. Wer eine
// kurze Notiz in einer Minute schreibt und speichert, macht nichts Ungewöhnliches; wer 2.000 Wörter
// in derselben Minute anlegt und fertigstellt, hat sie nicht in dieser Datei geschrieben.
import { unzipSync } from "fflate";
import { NichtUnterstuetzt, merkmal, plural, zahl, type Fund, type Merkmal } from "../modell.ts";
import { kurz, text } from "./bytes.ts";
import { attr, wurzelZerlegen, xmlUnesc } from "./xml.ts";

// ---------- Paket ----------

export class Paket {
  private teile = new Map<string, Uint8Array>();
  constructor(b: Uint8Array) {
    let z: Record<string, Uint8Array>;
    try {
      z = unzipSync(b);
    } catch {
      throw new NichtUnterstuetzt("Die Datei ist beschädigt oder kein Office-Dokument.");
    }
    for (const [n, d] of Object.entries(z)) if (!n.endsWith("/")) this.teile.set(n, d);
  }
  hat(n: string) { return this.teile.has(n); }
  text(n: string): string | undefined {
    const d = this.teile.get(n);
    return d ? text(d) : undefined;
  }
  namen() { return [...this.teile.keys()]; }
}

function verzeichnis(teil: string) {
  const i = teil.lastIndexOf("/");
  return i < 0 ? "" : teil.slice(0, i);
}

export function relsPfad(teil: string) {
  if (!teil) return "_rels/.rels";
  const d = verzeichnis(teil);
  return `${d ? d + "/" : ""}_rels/${teil.slice(d ? d.length + 1 : 0)}.rels`;
}

export function aufloesen(von: string, ziel: string): string {
  let z = ziel.split("#")[0];
  try { z = decodeURIComponent(z); } catch { /* unverändert */ }
  if (z.startsWith("/")) return z.slice(1);
  const teile = verzeichnis(von).split("/").filter(Boolean);
  for (const s of z.split("/")) {
    if (s === "..") teile.pop();
    else if (s && s !== ".") teile.push(s);
  }
  return teile.join("/");
}

export interface Rel { id: string; typ: string; ziel: string; extern: boolean; teil: string }

export function rels(p: Paket, teil: string): Rel[] {
  const xml = p.text(relsPfad(teil));
  if (!xml) return [];
  return [...xml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const extern = attr(m[0], "TargetMode") === "External";
    const ziel = attr(m[0], "Target") ?? "";
    return { id: attr(m[0], "Id") ?? "", typ: attr(m[0], "Type") ?? "", ziel, extern, teil: extern ? "" : aufloesen(teil, ziel) };
  });
}

/** Hauptteil des Pakets (Beziehung officeDocument), z. B. „word/document.xml“. */
export function hauptteil(p: Paket): string | undefined {
  return rels(p, "").find((r) => r.typ.endsWith("/officeDocument") && !r.extern)?.teil;
}

// ---------- core.xml und app.xml ----------

export interface Kern {
  vorhanden: boolean;
  creator?: string;
  lastModifiedBy?: string;
  description?: string;
  revision?: number;
  created?: string;
  modified?: string;
}

export interface App {
  vorhanden: boolean;
  application?: string;
  appVersion?: string;
  template?: string;
  totalTime?: number;
  words?: number;
  pages?: number;
  slides?: number;
}

function felder(xml: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const w = xml ? wurzelZerlegen(xml) : null;
  for (const k of w?.kinder ?? []) if (!/<\w/.test(k.inhalt)) out.set(k.lokal, xmlUnesc(k.inhalt).trim());
  return out;
}

export function kernLesen(p: Paket): Kern {
  const teil = rels(p, "").find((r) => r.typ.endsWith("/core-properties"))?.teil ?? "docProps/core.xml";
  const xml = p.text(teil);
  const f = felder(xml);
  const rev = f.get("revision");
  return {
    vorhanden: !!xml, creator: f.get("creator"), lastModifiedBy: f.get("lastModifiedBy"), description: f.get("description"),
    revision: rev && /^\d+$/.test(rev) ? Number(rev) : undefined, created: f.get("created") || undefined, modified: f.get("modified") || undefined,
  };
}

export function appLesen(p: Paket): App {
  const teil = rels(p, "").find((r) => r.typ.endsWith("/extended-properties"))?.teil ?? "docProps/app.xml";
  const xml = p.text(teil);
  const f = felder(xml);
  const n = (k: string) => { const v = f.get(k); return v && /^\d+$/.test(v) ? Number(v) : undefined; };
  return {
    vorhanden: !!xml, application: f.get("Application") || undefined, appVersion: f.get("AppVersion") || undefined, template: f.get("Template") || undefined,
    totalTime: n("TotalTime"), words: n("Words"), pages: n("Pages"), slides: n("Slides"),
  };
}

// ---------- Zeit ----------

export function zeitpunkt(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const t = Date.parse(s.trim());
  return Number.isFinite(t) ? t : undefined;
}

/** „19.12.2026, 23:59“ (Ortszeit). */
export function zeitLesbar(ms: number): string {
  const d = new Date(ms);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())}`;
}

function dauer(min: number): string {
  if (min < 60) return plural(min, "Minute", "Minuten");
  const h = Math.floor(min / 60), m = min % 60;
  return `${plural(h, "Stunde", "Stunden")}${m ? ` ${plural(m, "Minute", "Minuten")}` : ""}`;
}

// ---------- Umfang (Schwellen) ----------

/** Ab so vielen Wörtern ist „in derselben Minute erstellt und fertig“ bzw. „Bearbeitungszeit 0“ auffällig … */
export const WOERTER_AUFFAELLIG = 300;
/** … und ab so vielen deutlich. */
export const WOERTER_DEUTLICH = 1000;
/** Sehr niedrige Revisionszahl fällt erst bei großem Umfang auf. */
export const WOERTER_REVISION = 2000;
/** Rechnerische Schreibgeschwindigkeit, ab der die Bearbeitungszeit nicht zum Umfang passt. */
export const WORTE_PRO_MINUTE = 500;

export function woerterZaehlen(t: string): number {
  let n = 0;
  for (const w of t.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(w)) n++;
  return n;
}

// ---------- Bekannte Programme ----------

interface Signatur { re: RegExp; name: string }

/** Programmbibliotheken und Dienste, die Office-Dateien per Skript erzeugen (Standardwerte). */
const BIBLIOTHEKEN: Signatur[] = [
  { re: /python-docx/i, name: "python-docx (Python)" },
  { re: /python-pptx|^Steve Canny$/i, name: "python-pptx (Python)" },
  { re: /openpyxl/i, name: "openpyxl (Python)" },
  { re: /xlsxwriter/i, name: "XlsxWriter (Python)" },
  { re: /^Un-named$/i, name: "docx (npm, JavaScript)" },
  { re: /PptxGenJS/i, name: "PptxGenJS (JavaScript)" },
  { re: /SheetJS|xlsx\.js/i, name: "SheetJS (JavaScript)" },
  { re: /ExcelJS/i, name: "ExcelJS (JavaScript)" },
  { re: /officegen/i, name: "officegen (JavaScript)" },
  { re: /docxtemplater/i, name: "docxtemplater (JavaScript)" },
  { re: /Apache POI/i, name: "Apache POI (Java)" },
  { re: /docx4j|pptx4j|xlsx4j/i, name: "docx4j (Java)" },
  { re: /Aspose/i, name: "Aspose (Programmbibliothek)" },
  { re: /PHPWord|PhpSpreadsheet|PHPExcel|PhpPresentation|Unknown Creator/i, name: "PHPOffice (PHP)" },
  { re: /ClosedXML/i, name: "ClosedXML (.NET)" },
  { re: /EPPlus/i, name: "EPPlus (.NET)" },
  { re: /\bNPOI\b/i, name: "NPOI (.NET)" },
  { re: /Syncfusion|Essential (DocIO|XlsIO|Presentation)/i, name: "Syncfusion (Programmbibliothek)" },
  { re: /GemBox/i, name: "GemBox (Programmbibliothek)" },
  { re: /Spire\.(Doc|XLS|Presentation)/i, name: "Spire (Programmbibliothek)" },
  { re: /DocumentFormat\.OpenXml|Open XML SDK/i, name: "Open XML SDK (.NET)" },
  { re: /pandoc/i, name: "Pandoc (Konverter per Befehl)" },
  { re: /\b(ChatGPT|OpenAI|Anthropic|Claude|Gemini|Mistral|Perplexity)\b/i, name: "Name eines KI-Dienstes" },
];

/** Andere Programme und Konverter: keine Skriptspur, aber nicht das zum Format gehörende Office-Programm. */
const ANDERE: Signatur[] = [
  { re: /LibreOffice|OpenOffice|NeoOffice|StarOffice/i, name: "LibreOffice/OpenOffice" },
  { re: /ONLYOFFICE/i, name: "ONLYOFFICE" },
  { re: /WPS Office|Kingsoft/i, name: "WPS Office" },
  { re: /Google/i, name: "Google Docs/Sheets/Slides" },
  { re: /^(Pages|Numbers|Keynote)\b|iWork/i, name: "Apple iWork" },
  { re: /SoftMaker|TextMaker|PlanMaker|FreeOffice/i, name: "SoftMaker" },
  { re: /Zoho/i, name: "Zoho" },
  { re: /Calligra|KOffice|AbiWord|Gnumeric/i, name: "Linux-Office-Programm" },
];

export function bibliothek(wert: string | undefined): string | undefined {
  if (!wert) return undefined;
  return BIBLIOTHEKEN.find((s) => s.re.test(wert))?.name;
}

export function anderesProgramm(wert: string | undefined): string | undefined {
  if (!wert) return undefined;
  return ANDERE.find((s) => s.re.test(wert))?.name;
}

// ---------- Schriften ----------

/** Schriften, die zu Linux bzw. freien Office-Paketen gehören und unter Windows/macOS kaum jemand wählt. */
const FREIE_SCHRIFTEN: RegExp[] = [
  /^DejaVu\b/i, /^Liberation\b/i, /^Noto\b/i, /^Ubuntu\b/i, /^Free(Sans|Serif|Mono)\b/i, /^Carlito$/i, /^Caladea$/i,
  /^Bitstream Vera\b/i, /^Nimbus\b/i, /^URW\b/i, /^Linux (Libertine|Biolinum)\b/i, /^Cantarell\b/i, /^Droid\b/i,
  /^TeX Gyre\b/i, /^Latin Modern\b/i, /^Gentium\b/i, /^Lohit\b/i, /^WenQuanYi\b/i, /^(Arimo|Tinos|Cousine)$/i,
  /^OpenSymbol$/i, /^Symbola$/i, /^Linux Libertine\b/i,
];

export function freieSchrift(name: string): boolean {
  const n = name.trim().replace(/^\+/, "");
  return FREIE_SCHRIFTEN.some((re) => re.test(n));
}

/** Enthält Ankreuzkästchen oder Häkchen – typische Stelle für fremde Symbolschriften. */
export const KAESTCHEN = /[☐☑☒□▢▣◻✓✔✗✘⬜]/u;

/** Eine Stelle, an der eine Schrift verwendet wird. */
export interface SchriftStelle {
  schrift: string;
  /** Lesbare Fundstelle, z. B. „Absatz 12 („Teilnahme …“), unter „Rückmeldung““. */
  ort: string;
  /** Der Lauf besteht nur aus Ankreuzkästchen. */
  kaestchen: boolean;
}

/**
 * Merkmal „Schriften“: freie/Linux-Schriften, die im Text verwendet werden (deutlich) oder nur in
 * der Schrifttabelle bzw. den Formatvorlagen stehen (auffällig). Je Schrift höchstens drei Fundstellen.
 */
export function schriftenMerkmal(stellen: SchriftStelle[], deklariert: { schrift: string; wo: string }[], teil: string, verwendetAlle: string[]): Merkmal {
  const funde: Fund[] = [];
  const nachSchrift = new Map<string, SchriftStelle[]>();
  for (const s of stellen) if (freieSchrift(s.schrift)) nachSchrift.set(s.schrift, [...(nachSchrift.get(s.schrift) ?? []), s]);
  for (const [schrift, liste] of nachSchrift) {
    const k = liste.filter((s) => s.kaestchen);
    const beispiele = (k.length ? k : liste).slice(0, 3).map((s) => (s.kaestchen ? `Ankreuzkästchen in ${s.ort}` : s.ort));
    const rest = liste.length - beispiele.length;
    funde.push({
      stufe: "deutlich",
      text: `„${schrift}“ im Text verwendet (${plural(liste.length, "Stelle", "Stellen")}${k.length ? `, davon ${zahl(k.length)} Ankreuzkästchen` : ""})`,
      fundstelle: `${teil} · ${beispiele.join("; ")}${rest > 0 ? ` und ${zahl(rest)} weitere` : ""}`,
      erklaerung: k.length
        ? "Diese Schrift gehört zu Linux bzw. freien Office-Paketen; dass gerade Ankreuzkästchen darin stehen, ist typisch für Dateien, die ein Skript auf einem Server zusammengesetzt hat."
        : "Diese Schrift gehört zu Linux bzw. freien Office-Paketen und ist unter Windows und macOS nicht vorinstalliert; sie kommt meist über ein Skript oder einen Konverter in die Datei.",
    });
  }
  const nurDeklariert = [...new Map(deklariert.filter((d) => freieSchrift(d.schrift) && !nachSchrift.has(d.schrift)).map((d) => [d.schrift, d])).values()];
  for (const d of nurDeklariert) {
    funde.push({
      stufe: "auffaellig",
      text: `„${d.schrift}“ ist hinterlegt, wird im Text aber nicht verwendet`,
      fundstelle: d.wo,
      erklaerung: "Die Schrift stammt vermutlich aus einer Vorlage oder einem früheren Bearbeitungsschritt mit einem Programm außerhalb von Microsoft Office.",
    });
  }
  const liste = [...new Set(verwendetAlle.map((s) => s.trim()).filter(Boolean))];
  const ergebnis = funde.length
    ? `${plural(nachSchrift.size + nurDeklariert.length, "freie Schrift", "freie Schriften")} gefunden.`
    : liste.length ? `Verwendete Schriften: ${kurz(liste.slice(0, 8).join(", "), 160)}${liste.length > 8 ? " …" : ""}.` : "Keine Schriftangaben gefunden – es gelten die Standardschriften.";
  return merkmal("schriften", "Schriften", ergebnis, funde);
}

// ---------- Gemeinsame Merkmale ----------

export interface Umfang {
  woerter: number;
  /** z. B. „Absätze“, „Folien“, „Zellen“ – nur für Texte. */
  einheit: string;
  anzahl: number;
}

/** Feste Erstellungszeiten aus den eingebauten Vorlagen von Programmbibliotheken. */
const VORLAGEN_ZEITEN: Record<string, string> = {
  "2013-12-23T23:15:00Z": "python-docx",
  "2013-01-27T09:14:16Z": "python-pptx",
};

/** Merkmal 1: Zeitstempel und Anzahl der Speichervorgänge. */
export function zeitstempelMerkmal(k: Kern, u: Umfang, kernTeil = "docProps/core.xml"): Merkmal {
  const funde: Fund[] = [];
  const c = zeitpunkt(k.created), m = zeitpunkt(k.modified);
  const umfang = `${plural(u.woerter, "Wort", "Wörtern")}`;
  const vorlage = VORLAGEN_ZEITEN[k.created ?? ""];
  if (vorlage) {
    funde.push({
      stufe: "deutlich", text: `Erstellt am ${zeitLesbar(c!)} – das ist der feste Zeitstempel der eingebauten Vorlage von ${vorlage}`,
      fundstelle: `${kernTeil} · dcterms:created`,
      erklaerung: `Die Programmbibliothek ${vorlage} übernimmt diese Zeit aus ihrer Vorlage, wenn das Skript sie nicht selbst setzt.`,
    });
  } else if (c !== undefined && m !== undefined) {
    if (Math.floor(c / 60000) === Math.floor(m / 60000) && u.woerter >= WOERTER_AUFFAELLIG) {
      funde.push({
        stufe: u.woerter >= WOERTER_DEUTLICH ? "deutlich" : "auffaellig",
        text: `Erstellt und zuletzt geändert in derselben Minute (${zeitLesbar(c)}) bei ${umfang}`,
        fundstelle: `${kernTeil} · dcterms:created, dcterms:modified`,
        erklaerung: "So viel Text entsteht nicht in einer Minute; die Datei wurde in einem Zug angelegt und gespeichert, etwa durch ein Skript, einen Export oder vollständiges Einfügen.",
      });
    } else if (m < c - 60000) {
      funde.push({
        stufe: "auffaellig", text: `Zuletzt geändert (${zeitLesbar(m)}) liegt vor der Erstellung (${zeitLesbar(c)})`,
        fundstelle: `${kernTeil} · dcterms:created, dcterms:modified`,
        erklaerung: "Das kommt vor, wenn ein Programm die Zeitangaben nicht selbst pflegt, sondern aus einer Vorlage oder einer anderen Datei übernimmt.",
      });
    }
  } else {
    funde.push({
      stufe: "auffaellig", text: !k.vorhanden ? "Keine Dokumenteigenschaften (core.xml) vorhanden" : "Erstellungs- oder Änderungszeit fehlt",
      fundstelle: k.vorhanden ? `${kernTeil} · dcterms:created, dcterms:modified` : "Dateipaket · docProps/core.xml fehlt",
      erklaerung: "Office-Programme tragen diese Zeiten beim Speichern immer ein; sie fehlen bei manchen Skripten und nach dem Entfernen von Metadaten.",
    });
  }
  if (k.revision !== undefined && k.revision <= 2 && u.woerter >= WOERTER_REVISION) {
    funde.push({
      stufe: "auffaellig", text: `Nur ${plural(k.revision, "Speichervorgang", "Speichervorgänge")} (Revision ${k.revision}) bei ${umfang}`,
      fundstelle: `${kernTeil} · cp:revision`,
      erklaerung: "Ein Text dieser Länge wird beim Schreiben normalerweise oft gespeichert; eine so niedrige Zahl spricht dafür, dass er fertig in die Datei kam.",
    });
  }
  const ergebnis = c !== undefined && m !== undefined
    ? `Erstellt ${zeitLesbar(c)}, zuletzt geändert ${zeitLesbar(m)}${k.revision !== undefined ? `, Revision ${k.revision}` : ""}.`
    : "Zeitangaben fehlen.";
  return merkmal("zeitstempel", "Zeitstempel", ergebnis, funde);
}

/** Merkmal 2: Bearbeitungszeit (TotalTime) im Verhältnis zum Umfang. */
export function bearbeitungszeitMerkmal(a: App, u: Umfang, programm: string, appTeil = "docProps/app.xml"): Merkmal {
  const funde: Fund[] = [];
  const umfang = plural(u.woerter, "Wort", "Wörtern");
  let ergebnis: string;
  if (!a.vorhanden || a.totalTime === undefined) {
    ergebnis = "Keine Bearbeitungszeit eingetragen.";
    funde.push({
      stufe: "auffaellig", text: !a.vorhanden ? "Keine Programmangaben (app.xml) vorhanden" : "Keine Bearbeitungszeit eingetragen",
      fundstelle: a.vorhanden ? `${appTeil} · TotalTime fehlt` : "Dateipaket · docProps/app.xml fehlt",
      erklaerung: `${programm} trägt die Bearbeitungszeit beim Speichern immer ein; sie fehlt bei vielen Skripten und nach dem Entfernen von Metadaten.`,
    });
  } else {
    const t = a.totalTime;
    ergebnis = `Bearbeitungszeit ${dauer(t)} bei ${umfang}.`;
    if (t === 0 && u.woerter >= WOERTER_AUFFAELLIG) {
      funde.push({
        stufe: u.woerter >= WOERTER_DEUTLICH ? "deutlich" : "auffaellig", text: `Bearbeitungszeit 0 Minuten bei ${umfang}`,
        fundstelle: `${appTeil} · TotalTime`,
        erklaerung: `Die Datei war nie nennenswert lange in ${programm} geöffnet; der Text wurde fertig eingefügt oder von einem Programm geschrieben.`,
      });
    } else if (t > 0 && u.woerter >= WOERTER_DEUTLICH && u.woerter / t > WORTE_PRO_MINUTE) {
      funde.push({
        stufe: "auffaellig", text: `Bearbeitungszeit ${dauer(t)} bei ${umfang} – rechnerisch ${zahl(Math.round(u.woerter / t))} Wörter pro Minute`,
        fundstelle: `${appTeil} · TotalTime`,
        erklaerung: "So schnell schreibt niemand; der größte Teil des Textes kam fertig in die Datei (Einfügen, Import oder Skript).",
      });
    }
  }
  return merkmal("bearbeitungszeit", "Bearbeitungszeit", ergebnis, funde);
}

/** Merkmal 3: Programm und Ersteller. */
export function programmMerkmal(k: Kern, a: App, u: Umfang, programm: RegExp, programmName: string, kernTeil = "docProps/core.xml", appTeil = "docProps/app.xml"): Merkmal {
  const funde: Fund[] = [];
  const felderListe: [string, string | undefined, string][] = [
    ["Programm", a.application, `${appTeil} · Application`],
    ["Programmversion", a.appVersion, `${appTeil} · AppVersion`],
    ["Erstellt von", k.creator, `${kernTeil} · dc:creator`],
    ["Zuletzt bearbeitet von", k.lastModifiedBy, `${kernTeil} · cp:lastModifiedBy`],
    ["Kommentar", k.description, `${kernTeil} · dc:description`],
  ];
  const gemeldet = new Set<string>();
  for (const [name, wert, wo] of felderListe) {
    const b = bibliothek(wert);
    if (!b || gemeldet.has(b)) continue;
    gemeldet.add(b);
    funde.push({
      stufe: "deutlich", text: `${name}: „${kurz(wert!, 80)}“ – ${b}`, fundstelle: wo,
      erklaerung: b === "Name eines KI-Dienstes"
        ? "Hier steht der Name eines KI-Dienstes; die Datei wurde von ihm oder für ihn erzeugt."
        : "Das ist der Standardeintrag einer Programmbibliothek, mit der Skripte Office-Dateien erzeugen, ohne dass ein Office-Programm beteiligt ist.",
    });
  }
  if (a.application && !programm.test(a.application) && !bibliothek(a.application)) {
    const anders = anderesProgramm(a.application);
    funde.push({
      stufe: "auffaellig", text: `Gespeichert mit „${kurz(a.application, 80)}“${anders ? ` (${anders})` : ""}`, fundstelle: `${appTeil} · Application`,
      erklaerung: `Die Datei stammt nicht aus ${programmName}, sondern aus einem anderen Programm oder Konverter – das allein sagt nichts über den Text, ist aber eine technische Spur.`,
    });
  } else if (!a.application && !funde.length) {
    funde.push({
      stufe: "auffaellig", text: "Kein Programm eingetragen", fundstelle: a.vorhanden ? `${appTeil} · Application fehlt` : "Dateipaket · docProps/app.xml fehlt",
      erklaerung: `${programmName} trägt seinen Namen beim Speichern immer ein; er fehlt bei vielen Skripten und nach dem Entfernen von Metadaten.`,
    });
  }
  if (!k.creator && !k.lastModifiedBy && !funde.some((f) => f.fundstelle.startsWith(kernTeil))) {
    funde.push({
      stufe: "auffaellig", text: "Weder Ersteller noch „zuletzt bearbeitet von“ eingetragen", fundstelle: `${kernTeil} · dc:creator, cp:lastModifiedBy`,
      erklaerung: "Office trägt hier den Benutzernamen ein; leere Felder entstehen durch Skripte oder durch bewusstes Entfernen der Angaben.",
    });
  }
  if (a.words === 0 && u.woerter >= 100) {
    funde.push({
      stufe: "auffaellig", text: `Die Datei gibt 0 Wörter an, enthält aber ${plural(u.woerter, "Wort", "Wörter")}`, fundstelle: `${appTeil} · Words`,
      erklaerung: `${programmName} aktualisiert diese Zählung beim Speichern; steht dort 0, wurde der Text von einem anderen Programm hineingeschrieben.`,
    });
  }
  const wer = [k.creator && `erstellt von „${kurz(k.creator, 40)}“`, k.lastModifiedBy && k.lastModifiedBy !== k.creator && `zuletzt von „${kurz(k.lastModifiedBy, 40)}“`].filter(Boolean).join(", ");
  const ergebnis = `${a.application ? `Programm: ${kurz(a.application, 60)}${a.appVersion ? ` ${a.appVersion}` : ""}` : "Kein Programm eingetragen"}${wer ? `, ${wer}` : ""}.`;
  return merkmal("programm", "Programm und Ersteller", ergebnis, funde);
}

/** Merkmal 4: Vorlage. standard = übliche leere Vorlagen des Programms. */
export function vorlageMerkmal(vorlage: string | undefined, standard: RegExp, fundstelle: string, verknuepft?: { name: string; wo: string }): Merkmal {
  const funde: Fund[] = [];
  if (vorlage && !standard.test(vorlage)) {
    funde.push({
      stufe: "auffaellig", text: `Vorlage „${kurz(vorlage, 80)}“`, fundstelle,
      erklaerung: "Die Datei beruht auf einer eigenen Vorlage statt auf der Standardvorlage; prüfen Sie, ob diese Vorlage zum Absender passt – fremde Vorlagen deuten auf eine übernommene oder umgewandelte Datei hin.",
    });
  }
  if (verknuepft && (!vorlage || !verknuepft.name.toLowerCase().includes(vorlage.toLowerCase().replace(/\.\w+$/, "")))) {
    funde.push({
      stufe: "auffaellig", text: `Verknüpfte Dokumentvorlage „${kurz(verknuepft.name, 80)}“`, fundstelle: verknuepft.wo,
      erklaerung: "Die Datei verweist auf eine Vorlage, die beim Ersteller lag; ein fremder Name deutet auf eine übernommene oder umgewandelte Datei hin.",
    });
  }
  const ergebnis = vorlage ? `Vorlage: ${kurz(vorlage, 80)}.` : "Keine Vorlage eingetragen.";
  return merkmal("vorlage", "Vorlage", ergebnis, funde);
}
