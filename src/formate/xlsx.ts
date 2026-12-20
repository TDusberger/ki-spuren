// Excel (.xlsx, .xlsm, .xltx, .xltm): vier Merkmale.
//  Zeitstempel · Programm und Ersteller   (ooxml.ts)
//  Zellinhalte (wie Excel sie speichert) · Schriften
// Excel führt keine verwertbare Bearbeitungszeit, deshalb fehlt dieses Merkmal hier.
import { merkmal, plural, zahl, type Fund, type Merkmal, type Pruefung } from "../modell.ts";
import { appLesen, KAESTCHEN, kernLesen, Paket, programmMerkmal, rels, schriftenMerkmal, woerterZaehlen, zeitstempelMerkmal, type SchriftStelle } from "./ooxml.ts";
import { attr, xmlUnesc } from "./xml.ts";

interface Blatt { name: string; teil: string; xml: string }

const textVon = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((m) => xmlUnesc(m[1])).join("");

export async function xlsxPruefen(p: Paket, haupt: string): Promise<Pruefung> {
  const mappe = p.text(haupt) ?? "";
  const r = rels(p, haupt);
  const blaetter: Blatt[] = [...mappe.matchAll(/<sheet\b[^>]*>/g)].flatMap((m) => {
    const teil = r.find((x) => x.id === attr(m[0], "r:id"))?.teil;
    const xml = teil ? p.text(teil) : undefined;
    return teil && xml ? [{ name: attr(m[0], "name") ?? teil, teil, xml }] : [];
  });
  const sstTeil = r.find((x) => x.typ.endsWith("/sharedStrings"))?.teil;
  const sst = [...(p.text(sstTeil ?? "") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textVon(m[1]));
  const stylesTeil = r.find((x) => x.typ.endsWith("/styles"))?.teil ?? "xl/styles.xml";
  const styles = p.text(stylesTeil) ?? "";
  const schriftNamen = [...(/<fonts\b[\s\S]*?<\/fonts>/.exec(styles)?.[0] ?? "").matchAll(/<font\b[^>]*?(?:\/>|>([\s\S]*?)<\/font>)/g)]
    .map((m) => /<name\b[^>]*val="([^"]*)"/.exec(m[1] ?? "")?.[1] ?? "");
  const xfSchrift = [...(/<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] ?? "").matchAll(/<xf\b[^>]*>/g)].map((m) => Number(attr(m[0], "fontId") ?? 0));

  let zellen = 0, inline = 0, formeln = 0, ohneErgebnis = 0;
  const inlineOrte: string[] = [], formelOrte: string[] = [];
  const texte: string[] = [];
  const stellen: SchriftStelle[] = [];
  const proSchrift = new Map<string, number>();
  for (const b of blaetter) {
    for (const m of b.xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const kopf = `<c${m[1]}>`, inhalt = m[2] ?? "";
      const ref = attr(kopf, "r") ?? "?", t = attr(kopf, "t");
      const ort = `Tabelle „${b.name}“, Zelle ${ref}`;
      if (!inhalt.trim()) continue;
      zellen++;
      let text = "";
      if (t === "inlineStr") {
        inline++;
        if (inlineOrte.length < 3) inlineOrte.push(ort);
        text = textVon(inhalt);
      } else if (t === "s") {
        text = sst[Number(/<v>(\d+)<\/v>/.exec(inhalt)?.[1] ?? -1)] ?? "";
      }
      if (/<f\b/.test(inhalt)) {
        formeln++;
        // Excel speichert immer ein Ergebnis; leer ist es nur bei Textergebnis "" (t="str")
        const v = /<v>([^<]*)<\/v>/.exec(inhalt);
        if (!v || (!v[1] && t !== "str")) { ohneErgebnis++; if (formelOrte.length < 3) formelOrte.push(ort); }
      }
      texte.push(text);
      const schrift = schriftNamen[xfSchrift[Number(attr(kopf, "s") ?? 0)] ?? 0];
      if (schrift) {
        const n = (proSchrift.get(schrift) ?? 0) + 1;
        proSchrift.set(schrift, n);
        if (n <= 200) stellen.push({ schrift, ort, kaestchen: KAESTCHEN.test(text) });
      }
    }
  }
  const woerter = woerterZaehlen(texte.join(" "));
  const kern = kernLesen(p), app = appLesen(p);
  const umfang = { woerter, einheit: "Zellen", anzahl: zellen };

  const zellFunde: Fund[] = [];
  if (inline) {
    zellFunde.push({
      stufe: inline >= 5 ? "deutlich" : "auffaellig", text: `${plural(inline, "Zelle", "Zellen")} mit direkt eingebettetem Text`,
      fundstelle: `${inlineOrte.join("; ")}${inline > inlineOrte.length ? ` und ${zahl(inline - inlineOrte.length)} weitere` : ""} · t="inlineStr"`,
      erklaerung: "Excel legt Text beim Speichern immer in einer gemeinsamen Liste ab; eingebetteter Text stammt von einem Skript oder einer Programmbibliothek.",
    });
  }
  if (ohneErgebnis) {
    zellFunde.push({
      stufe: "deutlich", text: `${zahl(ohneErgebnis)} von ${plural(formeln, "Formel", "Formeln")} ohne gespeichertes Ergebnis`,
      fundstelle: `${formelOrte.join("; ")}${ohneErgebnis > formelOrte.length ? ` und ${zahl(ohneErgebnis - formelOrte.length)} weitere` : ""} · <f> ohne <v>`,
      erklaerung: "Excel speichert zu jeder Formel das berechnete Ergebnis; fehlt es, wurde die Datei nie in Excel berechnet und gespeichert.",
    });
  }
  const zellinhalte = merkmal("zellinhalte", "Zellinhalte", `${plural(zellen, "gefüllte Zelle", "gefüllte Zellen")} auf ${plural(blaetter.length, "Blatt", "Blättern")}, ${plural(formeln, "Formel", "Formeln")}.`, zellFunde);
  // Je Schrift werden höchstens 200 Zellen als Fundstellen gesammelt (Anzeige: die ersten drei).
  const deklariert = schriftNamen.filter(Boolean).map((schrift) => ({ schrift, wo: `${stylesTeil} · Zellformate` }));
  const merkmale: Merkmal[] = [
    zeitstempelMerkmal(kern, umfang),
    programmMerkmal(kern, app, umfang, /Microsoft (Office )?Excel$|^Microsoft Excel/i, "Excel"),
    zellinhalte,
    schriftenMerkmal(stellen, deklariert, "xl/worksheets", [...proSchrift.keys(), ...deklariert.map((d) => d.schrift)]),
  ];
  return {
    formatName: "Excel-Arbeitsmappe", art: "tabelle", merkmale, hinweise: [],
    umfang: `${plural(blaetter.length, "Blatt", "Blätter")} · ${plural(zellen, "gefüllte Zelle", "gefüllte Zellen")}`,
  };
}
