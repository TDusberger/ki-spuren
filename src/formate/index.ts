// Formaterkennung am Dateiinhalt (nicht nur an der Endung) und Zuordnung zur Prüfung.
import { NichtUnterstuetzt, type Pruefung } from "../modell.ts";
import { beginntMit } from "./bytes.ts";
import { docxPruefen } from "./docx.ts";
import { hauptteil, Paket } from "./ooxml.ts";
import { pdfPruefen } from "./pdf.ts";
import { pptxPruefen } from "./pptx.ts";
import { xlsxPruefen } from "./xlsx.ts";

export const NICHT_UNTERSTUETZT = "Format nicht unterstützt.";

/** Prüft eine Datei; wirft NichtUnterstuetzt mit einer verständlichen Meldung. */
export async function pruefen(name: string, b: Uint8Array): Promise<Pruefung> {
  const endung = name.toLowerCase().split(".").pop() ?? "";
  if (beginntMit(b, "PK\x03\x04")) {
    if (["odt", "ods", "odp", "odg", "epub", "zip", "jar", "apk"].includes(endung)) throw new NichtUnterstuetzt(`${NICHT_UNTERSTUETZT} Geprüft werden Word-, PowerPoint- und Excel-Dateien (.docx, .pptx, .xlsx) und PDFs.`);
    const p = new Paket(b);
    const haupt = hauptteil(p) ?? "";
    if (/^word\//.test(haupt) || p.hat("word/document.xml")) return docxPruefen(p, haupt || "word/document.xml");
    if (/^ppt\//.test(haupt) || p.hat("ppt/presentation.xml")) return pptxPruefen(p, haupt || "ppt/presentation.xml");
    if (/^xl\//.test(haupt) || p.hat("xl/workbook.xml")) return xlsxPruefen(p, haupt || "xl/workbook.xml");
    throw new NichtUnterstuetzt(`${NICHT_UNTERSTUETZT} Die ZIP-Datei ist kein Word-, PowerPoint- oder Excel-Dokument.`);
  }
  const kopf = new TextDecoder("latin1").decode(b.subarray(0, 1024));
  if (kopf.includes("%PDF-")) return pdfPruefen(b);
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    throw new NichtUnterstuetzt(`${NICHT_UNTERSTUETZT} Ältere Office-Dateien (.doc, .xls, .ppt) bitte zuerst in Word, Excel bzw. PowerPoint im neuen Format (.docx, .xlsx, .pptx) speichern – das verändert allerdings selbst die Spuren.`);
  }
  if (b[0] === 0x7b && b[1] === 0x5c && b[2] === 0x72 && b[3] === 0x74) throw new NichtUnterstuetzt(`${NICHT_UNTERSTUETZT} RTF-Dateien werden nicht geprüft.`);
  throw new NichtUnterstuetzt(`${NICHT_UNTERSTUETZT} Geprüft werden Word-, PowerPoint- und Excel-Dateien und PDFs.`);
}
