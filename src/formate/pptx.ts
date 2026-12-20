// PowerPoint (.pptx, .pptm, .potx, .potm, .ppsx, .ppsm): sechs Merkmale.
//  Zeitstempel · Bearbeitungszeit · Programm und Ersteller · Vorlage   (ooxml.ts)
//  Folien-IDs (p14:creationId) · Schriften
import { ergaenzen, merkmal, plural, zahl, type Fund, type Merkmal, type Pruefung } from "../modell.ts";
import { kurz } from "./bytes.ts";
import {
  appLesen, bearbeitungszeitMerkmal, KAESTCHEN, kernLesen, Paket, programmMerkmal, rels, schriftenMerkmal, vorlageMerkmal,
  woerterZaehlen, zeitstempelMerkmal, type SchriftStelle,
} from "./ooxml.ts";
import { attr, xmlUnesc } from "./xml.ts";

interface Folie { nr: number; teil: string; titel: string; text: string; creationId: boolean; laeufe: { text: string; schriften: string[] }[] }

const textVon = (xml: string) => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => xmlUnesc(m[1])).join(" ");

/** Schriftnamen an Läufen (a:latin/a:ea/a:cs/a:sym); Designschriften wie „+mn-lt“ zählen nicht. */
function schriftenIn(xml: string): string[] {
  return [...xml.matchAll(/<a:(?:latin|ea|cs|sym)\b[^>]*>/g)].map((m) => attr(m[0], "typeface") ?? "").filter((s) => s && !s.startsWith("+"));
}

function folienLesen(p: Paket, haupt: string): Folie[] {
  const praes = p.text(haupt) ?? "";
  const r = rels(p, haupt);
  const reihenfolge = [...praes.matchAll(/<p:sldId\b[^>]*>/g)].map((m) => attr(m[0], "r:id"));
  const folien: Folie[] = [];
  reihenfolge.forEach((rid, i) => {
    const teil = r.find((x) => x.id === rid)?.teil;
    const xml = teil ? p.text(teil) : undefined;
    if (!teil || !xml) return;
    const laeufe = [...xml.matchAll(/<a:r>([\s\S]*?)<\/a:r>/g)].map((m) => ({ text: textVon(m[1]), schriften: schriftenIn(m[1]) }));
    folien.push({ nr: i + 1, teil, titel: textVon(xml).trim(), text: textVon(xml), creationId: /creationId\b/.test(xml), laeufe });
  });
  return folien;
}

export async function pptxPruefen(p: Paket, haupt: string): Promise<Pruefung> {
  const folien = folienLesen(p, haupt);
  const kern = kernLesen(p), app = appLesen(p);
  const woerter = woerterZaehlen(folien.map((f) => f.text).join(" "));
  const umfang = { woerter, einheit: "Folien", anzahl: folien.length };

  // Folien-IDs: PowerPoint ab 2010 schreibt an jede Folie eine Erstellungs-ID
  const ohne = folien.filter((f) => !f.creationId).length;
  const idFunde: Fund[] = [];
  if (folien.length >= 3 && ohne === folien.length) {
    idFunde.push({
      stufe: "deutlich", text: `Keine der ${plural(folien.length, "Folie", "Folien")} hat eine Folien-ID`,
      fundstelle: "ppt/slides/slide*.xml · p14:creationId fehlt",
      erklaerung: "PowerPoint schreibt seit Version 2010 an jede Folie eine eigene ID; fehlen sie überall, hat ein anderes Programm die Folien angelegt.",
    });
  } else if (folien.length >= 3 && ohne > 0) {
    idFunde.push({
      stufe: "auffaellig", text: `${zahl(ohne)} von ${plural(folien.length, "Folie", "Folien")} ohne Folien-ID`,
      fundstelle: `${folien.filter((f) => !f.creationId).slice(0, 5).map((f) => f.teil).join(", ")} · p14:creationId fehlt`,
      erklaerung: "Diese Folien wurden nachträglich von einem anderen Programm als PowerPoint eingefügt.",
    });
  }
  const folienIds = merkmal("folien-ids", "Folien-IDs", folien.length ? `${zahl(folien.length - ohne)} von ${plural(folien.length, "Folie", "Folien")} mit Folien-ID.` : "Keine Folien.", idFunde);

  // Schriften: an Läufen der Folien; Designschriften im Folienmaster/Design als „hinterlegt“
  const stellen: SchriftStelle[] = [];
  for (const f of folien) for (const l of f.laeufe) for (const s of l.schriften) {
    stellen.push({ schrift: s, ort: `Folie ${f.nr}${f.titel ? ` („${kurz(f.titel, 40)}“)` : ""}`, kaestchen: KAESTCHEN.test(l.text) });
  }
  const eindeutig = [...new Map(stellen.map((s) => [`${s.schrift}|${s.ort}|${s.kaestchen}`, s])).values()];
  const deklariert = p.namen().filter((n) => /^ppt\/(theme|slideMasters|slideLayouts)\/[^/]+\.xml$/.test(n))
    .flatMap((n) => schriftenIn(p.text(n) ?? "").map((schrift) => ({ schrift, wo: `${n} · Design/Folienmaster` })));
  const alle = [...stellen.map((s) => s.schrift), ...deklariert.map((d) => d.schrift)];

  const programm = programmMerkmal(kern, app, umfang, /Microsoft (Office |Macintosh )?PowerPoint/i, "PowerPoint");
  if (app.slides === 0 && folien.length > 0) {
    ergaenzen(programm, {
      stufe: "auffaellig", text: `Die Datei gibt 0 Folien an, enthält aber ${plural(folien.length, "Folie", "Folien")}`, fundstelle: "docProps/app.xml · Slides",
      erklaerung: "PowerPoint aktualisiert diese Zählung beim Speichern; steht dort 0, hat ein anderes Programm die Folien geschrieben.",
    });
  }
  const merkmale: Merkmal[] = [
    zeitstempelMerkmal(kern, umfang),
    bearbeitungszeitMerkmal(app, umfang, "PowerPoint"),
    programm,
    vorlageMerkmal(app.template, /^(Office[- ]?(Theme|Design|design)|Larissa|Blank|Leere Präsentation)?$/i, "docProps/app.xml · Template"),
    folienIds,
    schriftenMerkmal(eindeutig, deklariert, "ppt/slides", alle),
  ];
  return {
    formatName: "PowerPoint-Präsentation", art: "praesentation", merkmale, hinweise: [],
    umfang: `${plural(folien.length, "Folie", "Folien")} · ${plural(woerter, "Wort", "Wörter")}`,
  };
}
