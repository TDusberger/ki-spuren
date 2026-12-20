// Erzeugt eine PDF mit pdf-lib – typischer Weg in JavaScript-Skripten. pdf-lib trägt sich selbst
// als Erzeuger ein und bettet nur die 14 Standardschriften ein (hier Helvetica, nicht eingebettet).
// Als Modul: await pdfLib(pfad) · direkt: node pdf-lib.mjs <Zieldatei>
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { PDFDocument, StandardFonts } from "pdf-lib";

export async function pdfLib(ziel) {
  const pdf = await PDFDocument.create();
  const schrift = await pdf.embedFont(StandardFonts.Helvetica);
  for (let s = 1; s <= 3; s++) {
    const seite = pdf.addPage([595, 842]);
    for (let z = 0; z < 30; z++) seite.drawText(`Seite ${s}, Zeile ${z + 1}: Fragebogen zur Zufriedenheit (automatisch erzeugt).`, { x: 50, y: 780 - z * 24, size: 11, font: schrift });
  }
  writeFileSync(ziel, await pdf.save());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await pdfLib(process.argv[2]);
