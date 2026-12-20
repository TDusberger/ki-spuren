// Testdateien – alle frisch erzeugt, keine echten Dokumente:
//  (a) echtes Microsoft Office per COM (tests/office.ps1): Word, PowerPoint, Excel, Word-PDF
//  (b) Skripte: python-docx, npm „docx“, python-pptx, openpyxl, pdf-lib
//  (c) Word-Datei mit DejaVu Sans/Liberation Serif (ebenfalls per COM)
//  (d) Skript-Datei, in Word geöffnet und neu gespeichert (Muster aus dem Anlass)
//  dazu abgeleitete Varianten (fremde Vorlage, LibreOffice, Angaben entfernt) und Gegenproben.
// Ohne Microsoft Office: KI_SPUREN_OHNE_OFFICE=1 überspringt (a), (c), (d) samt Varianten.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, unzipSync, zipSync } from "fflate";
import { PROJEKT, tmpOrdner } from "./hilfen.mjs";
import { npmDocx } from "./erzeugen/npm-docx.mjs";
import { pdfLib } from "./erzeugen/pdf-lib.mjs";

export const OHNE_OFFICE = process.env.KI_SPUREN_OHNE_OFFICE === "1";

let erzeugt = null;

function python(skript, ...args) {
  const r = spawnSync("python", [join(PROJEKT, "tests", "erzeugen", skript), ...args], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`python ${skript} fehlgeschlagen (python-docx, python-pptx und openpyxl installiert? „pip install python-docx python-pptx openpyxl“): ${(r.stderr || r.error?.message || "").slice(0, 400)}`);
}

/** Ändert Teile einer ZIP-Datei; inhalt null = Teil entfernen, Funktion = Text umschreiben. */
export function zipAendern(quelle, ziel, aenderungen) {
  const z = unzipSync(new Uint8Array(readFileSync(quelle)));
  for (const [teil, inhalt] of Object.entries(aenderungen)) {
    if (inhalt === null) delete z[teil];
    else z[teil] = strToU8(typeof inhalt === "function" ? inhalt(new TextDecoder().decode(z[teil])) : inhalt);
  }
  writeFileSync(ziel, zipSync(z));
}

export async function fixturesErzeugen() {
  if (erzeugt) return erzeugt;
  const d = tmpOrdner("fixtures");
  const p = (n) => join(d, n);
  const f = {
    pythonDocx: p("python-docx.docx"), npmDocx: p("npm-docx.docx"), pythonPptx: p("python-pptx.pptx"), openpyxl: p("openpyxl.xlsx"), pdfLib: p("pdf-lib.pdf"),
    gross: p("gross-npm-docx.docx"), kaputt: p("kaputt.docx"), altesDoc: p("Altes-Dokument.doc"), odt: p("Text.odt"), leer: p("leer.pdf"), bild: p("Foto.jpg"),
  };
  python("python_docx.py", f.pythonDocx);
  python("python_office.py", f.pythonPptx, f.openpyxl);
  await npmDocx(f.npmDocx);
  await npmDocx(f.gross, 270); // ≈ 13.500 Absätze – Laufzeit bei großen Dateien
  await pdfLib(f.pdfLib);
  writeFileSync(f.kaputt, Buffer.from("PK\x03\x04 kein echtes ZIP", "latin1"));
  writeFileSync(f.altesDoc, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(504).fill(0)]));
  writeFileSync(f.odt, zipSync({ mimetype: strToU8("application/vnd.oasis.opendocument.text"), "content.xml": strToU8("<office:document-content/>") }));
  writeFileSync(f.leer, Buffer.from("%PDF-1.4\n%%EOF\n", "latin1"));
  writeFileSync(f.bild, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]));

  if (!OHNE_OFFICE) {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(PROJEKT, "tests", "office.ps1"), "-Ziel", d, "-Skriptdatei", f.pythonDocx], { encoding: "utf8", timeout: 300000, windowsHide: true });
    const zeilen = (r.stdout ?? "").split(/\r?\n/).filter((z) => z.startsWith("{")).map((z) => JSON.parse(z));
    const fehler = zeilen.filter((z) => !z.ok);
    if (r.status !== 0 || zeilen.length !== 5 || fehler.length) throw new Error(`Office per COM (tests/office.ps1): ${JSON.stringify(fehler)} ${(r.stderr || r.error?.message || "").slice(0, 400)}`);
    Object.assign(f, {
      wordNormal: p("word-normal.docx"), wordDejavu: p("word-dejavu.docx"), wordPdf: p("word-normal.pdf"), skriptInWord: p("skript-in-word.docx"),
      pptxNormal: p("powerpoint-normal.pptx"), xlsxNormal: p("excel-normal.xlsx"),
      fremdeVorlage: p("fremde-vorlage.docx"), libreoffice: p("libreoffice.docx"), ohneAngaben: p("ohne-angaben.docx"),
    });
    for (const k of ["wordNormal", "wordDejavu", "wordPdf", "skriptInWord", "pptxNormal", "xlsxNormal"]) if (!existsSync(f[k])) throw new Error(`Office hat ${f[k]} nicht erzeugt`);
    // Abgeleitete Varianten einer echten Word-Datei
    zipAendern(f.wordNormal, f.fremdeVorlage, {
      "docProps/app.xml": (x) => x.replace(/<Template>[^<]*<\/Template>/, "<Template>Vorlage Abschlussarbeiten DE.dotx</Template>"),
      "word/settings.xml": (x) => x.replace(/(<w:zoom\b[^>]*\/>)/, '$1<w:attachedTemplate r:id="rIdVorlage"/>'),
      "word/_rels/settings.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdVorlage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="file:///C:\\Vorlagen\\Vorlage%20Abschlussarbeiten%20DE.dotx" TargetMode="External"/></Relationships>',
    });
    zipAendern(f.wordNormal, f.libreoffice, {
      "docProps/app.xml": (x) => x.replace(/<Application>[^<]*<\/Application>/, "<Application>LibreOffice/24.2.7.2$Linux_X86_64 LibreOffice_project/420$Build-2</Application>").replace(/<AppVersion>[^<]*<\/AppVersion>/, ""),
    });
    // wie nach dem Entfernen von Metadaten: keine app.xml, Ersteller leer
    zipAendern(f.wordNormal, f.ohneAngaben, {
      "docProps/app.xml": null,
      "docProps/core.xml": (x) => x.replace(/<dc:creator>[^<]*<\/dc:creator>/, "<dc:creator></dc:creator>").replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, "<cp:lastModifiedBy></cp:lastModifiedBy>"),
      "[Content_Types].xml": (x) => x.replace(/<Override PartName="\/docProps\/app.xml"[^>]*\/>/, ""),
      "_rels/.rels": (x) => x.replace(/<Relationship [^>]*extended-properties[^>]*\/>/, ""),
    });
  }
  erzeugt = f;
  return f;
}
