// Kern (Node): Die Prüfung wird auf frisch erzeugte Testdateien angewandt (tests/fixtures.mjs).
// Erwartung laut Auftrag: (a) echtes Office überwiegend unauffällig, (b) Skripte mehrere deutliche
// Funde, (c) DejaVu-Datei mit Schriftbefund, (d) Skript-Datei in Word gespeichert = Muster des Anlasses.
// Vorab wird mit eigenen Lesern (fflate, Regex) geprüft, dass die Testdateien die behaupteten
// Spuren wirklich tragen – sonst bewiese ein grüner Test nichts.
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { gruppe } from "./hilfen.mjs";
import { fixturesErzeugen, OHNE_OFFICE } from "./fixtures.mjs";

const { pruefen } = await import("../src/formate/index.ts");
const { NichtUnterstuetzt, zusammenfassung } = await import("../src/modell.ts");

const lesen = (pfad) => new Uint8Array(readFileSync(pfad));
const teil = (pfad, n) => new TextDecoder().decode(unzipSync(lesen(pfad))[n] ?? new Uint8Array());
const name = (pfad) => pfad.split(/[\\/]/).pop();

async function pruefung(pfad) {
  return pruefen(name(pfad), lesen(pfad));
}
const stufen = (p) => Object.fromEntries(p.merkmale.map((m) => [m.id, m.stufe]));
const deutliche = (p) => p.merkmale.filter((m) => m.stufe === "deutlich").map((m) => m.id);
const auffaellige = (p) => p.merkmale.filter((m) => m.stufe !== "unauffaellig").map((m) => m.id);
const alleTexte = (p) => [zusammenfassung(p), p.umfang, ...p.hinweise, ...p.merkmale.flatMap((m) => [m.titel, m.ergebnis, ...m.funde.flatMap((f) => [f.text, f.fundstelle, f.erklaerung])])].join("\n");

export async function ausfuehren() {
  const g = gruppe("Kern: Prüfung der Testdateien");
  const f = await fixturesErzeugen();

  g.abschnitt("Testdateien tragen die behaupteten Spuren (unabhängig gelesen)");
  g.pruefe("python-docx: Ersteller „python-docx“, keine w14:paraId, keine rsid an Absätzen",
    /<dc:creator>python-docx</.test(teil(f.pythonDocx, "docProps/core.xml")) && !/w14:paraId/.test(teil(f.pythonDocx, "word/document.xml")) && !/<w:p [^>]*w:rsidR=/.test(teil(f.pythonDocx, "word/document.xml")));
  g.pruefe("npm docx: Ersteller „Un-named“, leere app.xml, keine rsid-Liste", /<dc:creator>Un-named</.test(teil(f.npmDocx, "docProps/core.xml")) && !/<Application>/.test(teil(f.npmDocx, "docProps/app.xml")) && !/<w:rsids>/.test(teil(f.npmDocx, "word/settings.xml")));
  g.pruefe("openpyxl: Text als inlineStr, Formel ohne Ergebnis", /t="inlineStr"/.test(teil(f.openpyxl, "xl/worksheets/sheet1.xml")) && /<f>SUM\(1,2\)<\/f>(<v><\/v>)?<\/c>/.test(teil(f.openpyxl, "xl/worksheets/sheet1.xml")));
  if (!OHNE_OFFICE) {
    const doc = teil(f.wordNormal, "word/document.xml");
    g.pruefe("Word: Programm „Microsoft Office Word“, w14:paraId an jedem Absatz", /<Application>Microsoft Office Word</.test(teil(f.wordNormal, "docProps/app.xml")) && (doc.match(/<w:p\b/g) ?? []).length === (doc.match(/w14:paraId=/g) ?? []).length);
    g.pruefe("Word (DejaVu): „DejaVu Sans“ an Läufen mit ☐", /<w:rFonts [^>]*"DejaVu Sans"[\s\S]{0,400}☐/.test(teil(f.wordDejavu, "word/document.xml")));
    const sk = teil(f.skriptInWord, "word/document.xml");
    const rsids = new Set([...sk.matchAll(/<w:p [^>]*w:rsidR="([0-9A-F]+)"/g)].map((m) => m[1]));
    g.pruefe("Skript in Word gespeichert: Revision 2, TotalTime 0, alle Absätze eine rsid", /<cp:revision>2</.test(teil(f.skriptInWord, "docProps/core.xml")) && /<TotalTime>0</.test(teil(f.skriptInWord, "docProps/app.xml")) && rsids.size === 1, `${rsids.size} rsid`);
  }

  g.abschnitt("(b) Skripte: mehrere deutliche Funde");
  const py = await pruefung(f.pythonDocx);
  g.pruefe("python-docx: deutlich bei Zeitstempel (Vorlagenzeit), Bearbeitungszeit, Programm, rsid, Absatz-IDs, Schriften",
    ["zeitstempel", "bearbeitungszeit", "programm", "rsid", "absatz-ids", "schriften"].every((id) => stufen(py)[id] === "deutlich"), JSON.stringify(stufen(py)));
  g.pruefe("python-docx: Fund nennt „python-docx (Python)“ mit Fundstelle docProps/core.xml · dc:creator",
    py.merkmale.find((m) => m.id === "programm").funde.some((x) => x.text.includes("python-docx (Python)") && x.fundstelle === "docProps/core.xml · dc:creator"));
  g.pruefe("python-docx: Zusammenfassung „7 von 8 Merkmalen auffällig, davon 6 deutlich.“", zusammenfassung(py) === "7 von 8 Merkmalen auffällig, davon 6 deutlich.", zusammenfassung(py));
  const npm = await pruefung(f.npmDocx);
  g.pruefe("npm docx: deutlich bei Zeitstempel (gleiche Minute), Programm („Un-named“), rsid, Absatz-IDs, Schriften",
    ["zeitstempel", "programm", "rsid", "absatz-ids", "schriften"].every((id) => stufen(npm)[id] === "deutlich") && deutliche(npm).length >= 4, JSON.stringify(stufen(npm)));
  g.pruefe("npm docx: Bearbeitungszeit fehlt → auffällig", stufen(npm).bearbeitungszeit === "auffaellig");
  const ppt = await pruefung(f.pythonPptx);
  g.pruefe("python-pptx: deutlich bei Zeitstempel (Vorlagenzeit), Programm („Steve Canny“), Folien-IDs, Schriften",
    ["zeitstempel", "programm", "folien-ids", "schriften"].every((id) => stufen(ppt)[id] === "deutlich"), JSON.stringify(stufen(ppt)));
  const xl = await pruefung(f.openpyxl);
  g.pruefe("openpyxl: deutlich bei Programm, Zellinhalte (inlineStr und Formel ohne Ergebnis), Schriften",
    ["programm", "zellinhalte", "schriften"].every((id) => stufen(xl)[id] === "deutlich") && xl.merkmale.find((m) => m.id === "zellinhalte").funde.length === 2, JSON.stringify(stufen(xl)));
  const pl = await pruefung(f.pdfLib);
  g.pruefe("pdf-lib: Programm deutlich („pdf-lib (JavaScript)“), nur Standardschrift → auffällig",
    stufen(pl).programm === "deutlich" && stufen(pl).schriften === "auffaellig" && pl.merkmale[0].funde[0].text.includes("pdf-lib (JavaScript)"), JSON.stringify(stufen(pl)));

  if (!OHNE_OFFICE) {
    g.abschnitt("(a) Echtes Office: unauffällig");
    for (const [k, n] of [["wordNormal", 8], ["pptxNormal", 6], ["xlsxNormal", 4], ["wordPdf", 3]]) {
      const p = await pruefung(f[k]);
      g.pruefe(`${name(f[k])}: alle ${n} Merkmale unauffällig – „Keines der ${n} Merkmale ist auffällig.“`, p.merkmale.length === n && !auffaellige(p).length && zusammenfassung(p) === `Keines der ${n} Merkmale ist auffällig.`, JSON.stringify(stufen(p)));
    }

    g.abschnitt("(c) Word-Datei mit DejaVu Sans: Schriftbefund mit Fundstelle");
    const dv = await pruefung(f.wordDejavu);
    const sch = dv.merkmale.find((m) => m.id === "schriften");
    const dejavu = sch.funde.find((x) => x.text.includes("„DejaVu Sans“"));
    g.pruefe("Schriften deutlich, alle anderen 7 Merkmale unauffällig", sch.stufe === "deutlich" && auffaellige(dv).join() === "schriften", JSON.stringify(stufen(dv)));
    g.pruefe("Fundstelle: „Ankreuzkästchen in Absatz 11 („Teilnahme am nächsten …“), unter „Rückmeldung““",
      !!dejavu && /Ankreuzkästchen in Absatz 11 \(„Teilnahme am nächsten Treffen/.test(dejavu.fundstelle) && dejavu.fundstelle.includes("unter „Rückmeldung“") && dejavu.text.includes("davon 2 Ankreuzkästchen"), dejavu?.fundstelle);
    g.pruefe("Auch „Liberation Serif“ gefunden (Absatz 13)", sch.funde.some((x) => x.text.includes("„Liberation Serif“") && x.fundstelle.includes("Absatz 13")));

    g.abschnitt("(d) Skript-Datei in Word gespeichert (Muster des Anlasses)");
    const sw = await pruefung(f.skriptInWord);
    // Word ergänzt beim Öffnen und sofortigen Speichern die Absatz-IDs nur manchmal (beobachtet:
    // mal alle 614, mal keine). Erwartet wird daher die Stufe, die zum tatsächlichen Inhalt passt.
    const swIds = (teil(f.skriptInWord, "word/document.xml").match(/w14:paraId=/g) ?? []).length;
    const swIdStufe = swIds === 0 ? "deutlich" : "unauffaellig";
    g.pruefe(`Zeitstempel (gleiche Minute + Revision 2), Bearbeitungszeit 0, rsid (alle aus einer Sitzung) deutlich; Absatz-IDs ${swIds === 0 ? "deutlich (Word hat keine ergänzt)" : "unauffällig (Word hat sie ergänzt)"}`,
      ["zeitstempel", "bearbeitungszeit", "rsid", "programm", "schriften"].every((id) => stufen(sw)[id] === "deutlich") && stufen(sw)["absatz-ids"] === swIdStufe, `${swIds} Absatz-IDs · ${JSON.stringify(stufen(sw))}`);
    const zs = sw.merkmale.find((m) => m.id === "zeitstempel");
    g.pruefe("Zeitstempel-Funde: „derselben Minute“ und „Nur 2 Speichervorgänge (Revision 2)“", zs.funde.some((x) => x.text.includes("derselben Minute")) && zs.funde.some((x) => x.text.startsWith("Nur 2 Speichervorgänge (Revision 2)")));
    const rs = sw.merkmale.find((m) => m.id === "rsid").funde[0];
    g.pruefe("rsid-Fund: „614 von 614 Absätzen stammen aus derselben Sitzung“", /^614 von 614 Absätzen stammen aus derselben Sitzung \([0-9A-F]{8}\)$/.test(rs?.text ?? ""), rs?.text);

    g.abschnitt("Varianten");
    const fv = await pruefung(f.fremdeVorlage);
    g.pruefe("Fremde Vorlage: nur „Vorlage“ auffällig, mit Template und verknüpfter Vorlage",
      auffaellige(fv).join() === "vorlage" && stufen(fv).vorlage === "auffaellig" && fv.merkmale.find((m) => m.id === "vorlage").funde.some((x) => x.text.includes("Vorlage Abschlussarbeiten DE.dotx")), JSON.stringify(stufen(fv)));
    const lo = await pruefung(f.libreoffice);
    g.pruefe("LibreOffice als Programm: nur „Programm“ auffällig (nicht deutlich)", auffaellige(lo).join() === "programm" && stufen(lo).programm === "auffaellig" && lo.merkmale.find((m) => m.id === "programm").funde[0].text.includes("LibreOffice/OpenOffice"), JSON.stringify(stufen(lo)));
    const oa = await pruefung(f.ohneAngaben);
    g.pruefe("Angaben entfernt (keine app.xml, leere Namen): auffällig, aber nirgends deutlich", !deutliche(oa).length && ["bearbeitungszeit", "programm"].every((id) => stufen(oa)[id] === "auffaellig"), JSON.stringify(stufen(oa)));
  } else {
    console.log("  – Office-Testdateien übersprungen (KI_SPUREN_OHNE_OFFICE=1)");
  }

  g.abschnitt("Darstellung der Ergebnisse");
  const alle = [py, npm, ppt, xl, pl];
  if (!OHNE_OFFICE) for (const k of ["wordNormal", "wordDejavu", "skriptInWord", "pptxNormal", "xlsxNormal", "wordPdf"]) alle.push(await pruefung(f[k]));
  const texte = alle.map(alleTexte).join("\n");
  g.pruefe("Keine Prozentzahl, keine „Wahrscheinlichkeit“, keine „KI-generiert“-Aussage", !/%|Prozent|[Ww]ahrscheinlich|KI-generiert|von einer KI geschrieben/.test(texte));
  const funde = alle.flatMap((p) => p.merkmale.flatMap((m) => m.funde));
  g.pruefe(`Jeder Fund (${funde.length}) hat Fundstelle und genau einen Satz Erklärung`,
    funde.length > 30 && funde.every((x) => x.fundstelle.trim() && x.erklaerung.trim().endsWith(".") && !/[.!?] [A-ZÄÖÜ]/.test(x.erklaerung.replace(/z\. B\./g, ""))),
    funde.filter((x) => !x.fundstelle.trim() || /[.!?] [A-ZÄÖÜ]/.test(x.erklaerung)).map((x) => x.erklaerung).slice(0, 2).join(" | "));
  g.pruefe("Merkmal-Stufe = höchste Stufe der Funde; ohne Funde unauffällig", alle.every((p) => p.merkmale.every((m) => m.stufe === (m.funde.some((x) => x.stufe === "deutlich") ? "deutlich" : m.funde.length ? "auffaellig" : "unauffaellig"))));

  g.abschnitt("Große Datei und Gegenproben");
  const t0 = performance.now();
  const gr = await pruefung(f.gross);
  const ms = Math.round(performance.now() - t0);
  g.pruefe(`Große Datei (${gr.umfang}) in ${ms} ms geprüft (< 5000 ms), rsid deutlich`, ms < 5000 && Number(/([\d.]+) Absätze/.exec(gr.umfang)?.[1].replace(/\./g, "")) > 13000 && stufen(gr).rsid === "deutlich", gr.umfang);
  const fehler = async (pfad) => { try { await pruefung(pfad); return "kein Fehler"; } catch (e) { return e instanceof NichtUnterstuetzt ? e.message : `anderer Fehler: ${e.message}`; } };
  g.pruefe("Beschädigte .docx → „beschädigt oder kein Office-Dokument“", (await fehler(f.kaputt)).includes("beschädigt"));
  g.pruefe(".doc → Hinweis auf .docx", (await fehler(f.altesDoc)).includes(".doc, .xls, .ppt"));
  g.pruefe(".odt, JPEG → „Format nicht unterstützt.“", (await fehler(f.odt)).startsWith("Format nicht unterstützt.") && (await fehler(f.bild)).startsWith("Format nicht unterstützt."));
  const leer = await pruefung(f.leer);
  g.pruefe("Leere PDF ohne Angaben: Programm und Dokumentangaben auffällig, kein Absturz", stufen(leer).programm === "auffaellig" && stufen(leer).dokumentangaben === "auffaellig", JSON.stringify(stufen(leer)));
  return g;
}
