// PDF: drei Merkmale – erzeugendes Programm (Creator/Producer), Schriften, Dokumentangaben.
// Gelesen wird ohne PDF-Bibliothek: Dokumentinfo, XMP und Schriftbeschreibungen stehen im Klartext
// oder in komprimierten Objekt-Streams (/ObjStm) bzw. Metadaten-Streams, die hier entpackt werden.
// Seiteninhalte werden nicht entpackt (der Text wird nicht geprüft).
import { unzlibSync } from "fflate";
import { merkmal, NichtUnterstuetzt, plural, zahl, type Fund, type Merkmal, type Pruefung } from "../modell.ts";
import { kurz, latin1 } from "./bytes.ts";
import { freieSchrift } from "./ooxml.ts";
import { xmlUnesc } from "./xml.ts";

// ---------- Rohdaten ----------

/** Klartext der Datei plus entpackte Objekt- und Metadaten-Streams. */
function schichten(b: Uint8Array): string[] {
  const roh = latin1(b);
  const out = [roh];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(roh))) {
    if (roh.slice(m.index - 3, m.index) === "end") continue;
    const dict = roh.slice(Math.max(0, m.index - 400), m.index);
    const kopf = dict.slice(dict.lastIndexOf("<<"));
    if (!/\/Type\s*\/(ObjStm|Metadata)/.test(kopf) && !/\/Type\s*\/ObjStm/.test(dict)) continue;
    const start = m.index + m[0].length;
    const ende = roh.indexOf("endstream", start);
    if (ende < 0) break;
    re.lastIndex = ende;
    const daten = b.subarray(start, ende);
    if (/\/FlateDecode/.test(kopf)) {
      try { out.push(latin1(unzlibSync(daten))); } catch { /* nicht entpackbar */ }
    } else out.push(latin1(daten));
  }
  return out;
}

/** PDF-String ab Position i („(“ oder „<“) lesen und dekodieren (PDFDocEncoding/UTF-16BE). */
function pdfString(s: string, i: number): string | undefined {
  let bytes: number[] = [];
  if (s[i] === "(") {
    let tiefe = 0;
    for (let j = i; j < s.length; j++) {
      const z = s[j];
      if (z === "\\") {
        const n = s[++j];
        const esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
        if (n in esc) bytes.push(esc[n]);
        else if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[j + 1])) o += s[++j]; bytes.push(parseInt(o, 8) & 255); }
        else if (n === "\r" || n === "\n") { if (n === "\r" && s[j + 1] === "\n") j++; }
        else bytes.push(n.charCodeAt(0));
        continue;
      }
      if (z === "(") { tiefe++; if (tiefe === 1) continue; }
      if (z === ")") { tiefe--; if (tiefe === 0) break; }
      bytes.push(z.charCodeAt(0) & 255);
    }
  } else if (s[i] === "<") {
    const e = s.indexOf(">", i);
    const hex = s.slice(i + 1, e).replace(/[^0-9a-f]/gi, "");
    bytes = (hex.length % 2 ? hex + "0" : hex).match(/../g)?.map((h) => parseInt(h, 16)) ?? [];
  } else return undefined;
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let t = "";
    for (let k = 2; k + 1 < bytes.length; k += 2) t += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]);
    return t.trim();
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(new Uint8Array(bytes.slice(3))).trim();
  return String.fromCharCode(...bytes).trim();
}

/** Alle Werte eines Info-Schlüssels (letzter Speichervorgang zuletzt). */
function infoWerte(schicht: string[], schluessel: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`/${schluessel}\\s*([(<])`, "g");
  for (const s of schicht) for (const m of s.matchAll(re)) {
    if (s[m.index + m[0].length - 1] === "<" && s[m.index + m[0].length] === "<") continue; // Wörterbuch, kein String
    const v = pdfString(s, m.index + m[0].length - 1);
    if (v) out.push(v);
  }
  return out;
}

function xmpWerte(schicht: string[], tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}>([^<]*)</${tag}>|${tag}="([^"]*)"`, "g");
  for (const s of schicht) for (const m of s.matchAll(re)) {
    let v = xmlUnesc(m[1] ?? m[2] ?? "");
    try { v = new TextDecoder().decode(Uint8Array.from(v, (c) => c.charCodeAt(0) & 255)); } catch { /* bleibt */ }
    if (v.trim()) out.push(v.trim());
  }
  return out;
}

function nameDekodieren(n: string): string {
  return n.replace(/#([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

// ---------- Programme ----------

const SKRIPT: { re: RegExp; name: string }[] = [
  { re: /pdf-lib/i, name: "pdf-lib (JavaScript)" }, { re: /jsPDF/i, name: "jsPDF (JavaScript)" }, { re: /PDFKit/i, name: "PDFKit (JavaScript)" },
  { re: /pdfmake/i, name: "pdfmake (JavaScript)" }, { re: /ReportLab/i, name: "ReportLab (Python)" }, { re: /\bFPDF\b|PyFPDF|fpdf2/i, name: "FPDF (PHP/Python)" },
  { re: /TCPDF/i, name: "TCPDF (PHP)" }, { re: /\bmPDF\b/i, name: "mPDF (PHP)" }, { re: /dompdf/i, name: "Dompdf (PHP)" },
  { re: /WeasyPrint/i, name: "WeasyPrint (Python)" }, { re: /wkhtmltopdf/i, name: "wkhtmltopdf (HTML-Umwandlung)" }, { re: /Prince\b/i, name: "Prince (HTML-Umwandlung)" },
  { re: /iText/i, name: "iText (Java/.NET)" }, { re: /PDFsharp|MigraDoc/i, name: "PDFsharp (.NET)" }, { re: /Apache FOP/i, name: "Apache FOP (Java)" },
  { re: /PyPDF|pypdf/i, name: "pypdf (Python)" }, { re: /PyMuPDF|\bfitz\b|MuPDF/i, name: "MuPDF/PyMuPDF" }, { re: /\bborb\b/i, name: "borb (Python)" },
  { re: /QuestPDF/i, name: "QuestPDF (.NET)" }, { re: /HeadlessChrome|Puppeteer|Playwright/i, name: "Browser ohne Fenster (Puppeteer/Playwright)" },
  { re: /Aspose/i, name: "Aspose (Programmbibliothek)" }, { re: /Syncfusion/i, name: "Syncfusion (Programmbibliothek)" }, { re: /python-docx|docx4j|Apache POI/i, name: "Office-Bibliothek" },
  { re: /\b(ChatGPT|OpenAI|Anthropic|Claude|Gemini)\b/i, name: "Name eines KI-Dienstes" },
];
const KONVERTER: { re: RegExp; name: string }[] = [
  { re: /LibreOffice|OpenOffice/i, name: "LibreOffice/OpenOffice" }, { re: /Skia\/PDF/i, name: "Chrome/Google Docs (Skia)" },
  { re: /Ghostscript|GPL Ghostscript/i, name: "Ghostscript" }, { re: /ONLYOFFICE/i, name: "ONLYOFFICE" }, { re: /WPS/i, name: "WPS Office" },
  { re: /cairo/i, name: "cairo (Linux-Grafikbibliothek)" }, { re: /Qt\b|QPdf/i, name: "Qt (Druckausgabe)" }, { re: /pandoc/i, name: "Pandoc" },
];

const STANDARD14 = /^(Helvetica|Times-Roman|Times-Bold|Times-Italic|Times-BoldItalic|Courier|Symbol|ZapfDingbats)(-(Bold|Oblique|BoldOblique))?$/;

// ---------- Prüfung ----------

export async function pdfPruefen(b: Uint8Array): Promise<Pruefung> {
  const roh = latin1(b);
  if (/\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(roh)) {
    throw new NichtUnterstuetzt("Verschlüsselte PDFs werden nicht geprüft.");
  }
  const s = schichten(b);
  const letzte = (xs: string[]) => xs[xs.length - 1];
  const creator = letzte(infoWerte(s, "Creator")), producer = letzte(infoWerte(s, "Producer"));
  const creatorTool = letzte(xmpWerte(s, "xmp:CreatorTool")), xmpProducer = letzte(xmpWerte(s, "pdf:Producer"));
  const erstellt = letzte(infoWerte(s, "CreationDate")) ?? letzte(xmpWerte(s, "xmp:CreateDate"));
  const seiten = (roh.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length || s.slice(1).reduce((n, x) => n + (x.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length, 0);

  // 1 Programm
  const progFunde: Fund[] = [];
  const angaben: [string, string | undefined, string][] = [
    ["Erstellt mit", creator, "Dokumentinfo · /Creator"], ["Erzeugt von", producer, "Dokumentinfo · /Producer"],
    ["Erstellt mit", creatorTool, "XMP · xmp:CreatorTool"], ["Erzeugt von", xmpProducer, "XMP · pdf:Producer"],
  ];
  const gemeldet = new Set<string>();
  for (const [name, wert, wo] of angaben) {
    if (!wert) continue;
    const skript = SKRIPT.find((x) => x.re.test(wert))?.name;
    const konv = !skript ? KONVERTER.find((x) => x.re.test(wert))?.name : undefined;
    const art = skript ?? konv;
    if (!art || gemeldet.has(art)) continue;
    gemeldet.add(art);
    progFunde.push(skript
      ? { stufe: "deutlich", text: `${name}: „${kurz(wert, 80)}“ – ${skript}`, fundstelle: wo, erklaerung: "Das ist eine Programmbibliothek, mit der Skripte PDFs erzeugen; ein Textprogramm war daran nicht beteiligt." }
      : { stufe: "auffaellig", text: `${name}: „${kurz(wert, 80)}“ – ${konv}`, fundstelle: wo, erklaerung: "Die PDF stammt aus einem Konverter oder einer Druckausgabe, nicht direkt aus dem Programm, in dem der Text geschrieben wurde – das allein sagt nichts über den Text." });
  }
  if (!creator && !producer && !creatorTool && !xmpProducer) {
    progFunde.push({ stufe: "auffaellig", text: "Kein erzeugendes Programm eingetragen", fundstelle: "Dokumentinfo · /Creator, /Producer fehlen; kein XMP", erklaerung: "Fast alle Programme tragen sich beim Erzeugen einer PDF ein; die Angaben fehlen bei manchen Skripten und nach dem Entfernen von Metadaten." });
  }
  const programm = merkmal("programm", "Programm und Erzeuger",
    [creator ?? creatorTool, producer ?? xmpProducer].some(Boolean) ? `Erstellt mit: ${kurz(creator ?? creatorTool ?? "–", 60)} · Erzeugt von: ${kurz(producer ?? xmpProducer ?? "–", 60)}.` : "Keine Angaben.",
    progFunde);

  // 2 Schriften
  const namen = new Set<string>(), eingebettet = new Set<string>();
  for (const x of s) {
    for (const m of x.matchAll(/\/BaseFont\s*\/([^\s/<>[\]()]+)/g)) namen.add(nameDekodieren(m[1]));
    for (const m of x.matchAll(/\/FontName\s*\/([^\s/<>[\]()]+)([^]*?)>>/g)) if (/\/FontFile[23]?\s/.test(m[2])) eingebettet.add(nameDekodieren(m[1]));
  }
  const ohneTeil = (n: string) => n.replace(/^[A-Z]{6}\+/, "").replace(/,(Bold|Italic|BoldItalic)$/, "");
  const sauber = [...new Set([...namen].map(ohneTeil))];
  const schriftFunde: Fund[] = [];
  for (const n of sauber.filter((x) => freieSchrift(x.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/-/g, " ")) || freieSchrift(x))) {
    schriftFunde.push({ stufe: "deutlich", text: `Schrift „${n}“`, fundstelle: "Schriftbeschreibung · /BaseFont", erklaerung: "Diese Schrift gehört zu Linux bzw. freien Office-Paketen; sie kommt meist über ein Skript, einen Server oder einen Konverter in die PDF." });
  }
  const standard = sauber.filter((n) => STANDARD14.test(n));
  if (sauber.length && standard.length === sauber.length && !eingebettet.size) {
    schriftFunde.push({ stufe: "auffaellig", text: `Nur Standardschriften, nicht eingebettet: ${standard.join(", ")}`, fundstelle: "Schriftbeschreibung · /BaseFont ohne /FontFile", erklaerung: "Textprogramme betten ihre Schriften ein; nur die eingebauten PDF-Standardschriften zu nutzen ist typisch für einfache PDF-Bibliotheken in Skripten." });
  }
  const schriften = merkmal("schriften", "Schriften", sauber.length ? `${plural(sauber.length, "Schrift", "Schriften")}, ${zahl(sauber.filter((n) => [...eingebettet].some((e) => ohneTeil(e) === n)).length)} eingebettet: ${kurz(sauber.join(", "), 140)}.` : "Keine Schriften (z. B. nur Bilder).", schriftFunde);

  // 3 Dokumentangaben
  const angabenFunde: Fund[] = [];
  if (!erstellt) angabenFunde.push({ stufe: "auffaellig", text: "Kein Erstellungsdatum eingetragen", fundstelle: "Dokumentinfo · /CreationDate fehlt; XMP · xmp:CreateDate fehlt", erklaerung: "Textprogramme tragen beim Erzeugen einer PDF das Datum ein; es fehlt bei manchen Skripten und nach dem Entfernen von Metadaten." });
  const datum = erstellt ? /D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(erstellt) : null;
  const datumText = datum ? `${datum[3] ?? "01"}.${datum[2] ?? "01"}.${datum[1]}${datum[4] ? `, ${datum[4]}:${datum[5] ?? "00"}` : ""}` : "";
  const dokumentangaben = merkmal("dokumentangaben", "Dokumentangaben", erstellt ? `Erstellt ${datumText || kurz(erstellt, 30)}.` : "Keine Zeitangaben.", angabenFunde);

  const merkmale: Merkmal[] = [programm, schriften, dokumentangaben];
  return {
    formatName: "PDF", art: "pdf", merkmale,
    hinweise: ["Bei PDFs zeigen die Angaben nur, wie die PDF erzeugt wurde – nicht, wie das ursprüngliche Dokument entstand."],
    umfang: seiten ? plural(seiten, "Seite", "Seiten") : "",
  };
}
