// Erzeugt einen Fragebogen mit der npm-Bibliothek „docx“ – typischer Weg in Node-Skripten und
// KI-Umgebungen. Viele gleichförmige Absätze, Ankreuzkästchen in „DejaVu Sans“.
// Als Modul: await npmDocx(pfad, abschnitte) · direkt: node npm-docx.mjs <Zieldatei>
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

export async function npmDocx(ziel, abschnitte = 12) {
  const kinder = [new Paragraph({ text: "Fragebogen zur Zufriedenheit mit dem Vereinsangebot", heading: HeadingLevel.HEADING_1 })];
  for (let a = 1; a <= abschnitte; a++) {
    kinder.push(new Paragraph({ text: `Abschnitt ${a}: Themenblock ${a}`, heading: HeadingLevel.HEADING_2 }));
    for (let f = 1; f <= 25; f++) {
      kinder.push(new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({ text: `${a}.${f} Wie zufrieden sind Sie mit dem Angebot Nummer ${f} in diesem Bereich? Bitte kreuzen Sie die zutreffende Antwort an und ergänzen Sie bei Bedarf einen kurzen Kommentar.`, font: "Calibri", size: 22 })],
      }));
      kinder.push(new Paragraph({
        spacing: { after: 120 },
        children: ["sehr zufrieden", "zufrieden", "weniger zufrieden", "unzufrieden"].flatMap((t) => [
          new TextRun({ text: "☐ ", font: "DejaVu Sans", size: 22 }),
          new TextRun({ text: `${t}   `, font: "Calibri", size: 22 }),
        ]),
      }));
    }
  }
  kinder.push(new Paragraph({ text: "Vielen Dank für Ihre Teilnahme." }));
  const doc = new Document({ sections: [{ children: kinder }] });
  writeFileSync(ziel, await Packer.toBuffer(doc));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await npmDocx(process.argv[2]);
