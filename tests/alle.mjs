// Führt alle automatisierten Tests aus: `npm test` (baut vorher über `pretest`).
// Edge läuft headless (Playwright, channel „msedge“); Office erzeugt Testdateien per COM (tests/office.ps1).
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { TMP } from "./hilfen.mjs";
import { DIST } from "./vercel-server.mjs";
import * as vercel from "./vercel.test.mjs";
import * as kern from "./kern.test.mjs";
import * as oberflaeche from "./oberflaeche.test.mjs";
import * as kopf from "./kopf.test.mjs";
import * as feinheiten from "./feinheiten.test.mjs";

if (!existsSync(join(DIST, "index.html"))) {
  console.error("✗ dist/index.html fehlt – bitte zuerst „npm run build“ ausführen.");
  process.exit(1);
}
rmSync(TMP, { recursive: true, force: true }); // frische Testdaten

const start = Date.now();
const ergebnisse = [];
for (const [name, modul] of [["vercel", vercel], ["kern", kern], ["kopf", kopf], ["oberflaeche", oberflaeche], ["feinheiten", feinheiten]]) {
  try {
    ergebnisse.push(await modul.ausfuehren());
  } catch (e) {
    console.error(e);
    ergebnisse.push({ titel: `Abbruch in ${name}`, ok: 0, nok: 1, fehlschlaege: [String(e?.message ?? e)] });
  }
}

console.log("\n================ Zusammenfassung ================");
let ok = 0, nok = 0;
for (const g of ergebnisse) {
  ok += g.ok; nok += g.nok;
  console.log(`${g.nok ? "✗" : "✓"} ${g.titel}: ${g.ok} bestanden, ${g.nok} fehlgeschlagen`);
  for (const f of g.fehlschlaege) console.log(`     – ${f}`);
}
console.log(`Gesamt: ${ok} bestanden, ${nok} fehlgeschlagen (${Math.round((Date.now() - start) / 1000)} s)`);
console.log("Screenshots: tests/.tmp/screenshots · Testdateien: tests/.tmp/fixtures");
process.exit(nok ? 1 : 0);
