// Oberfläche in Edge (headless) über den Vercel-nahen Testserver (Header aus vercel.json).
// Ablauf leer → Ergebnis mit echten Klicks und Ziehen/Ablegen; Zusammenfassung, Stufen, Fundstellen,
// fester Hinweis, Link „Metadaten neutralisieren“. Außerdem: CSP-Verstöße, externe Anfragen,
// Konsolenfehler, Kontrast in beiden Farbschemata (Standard dunkel unabhängig vom System, hell über den Schalter),
// Schalter Hell/Dunkel der gemeinsamen Kopfleiste, kein Aufblitzen, Fußzeile,
// Logo, Fokusring, Zielgrößen ≥ 44 px, kein waagerechter Überlauf (375–3840 px),
// Screenshots 375/1280 px hell und dunkel nach tests/.tmp/screenshots.
// Messfunktionen übernommen aus ../metadaten/tests/oberflaeche.test.mjs.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { browserStarten, gruppe, TMP } from "./hilfen.mjs";
import { fixturesErzeugen, OHNE_OFFICE } from "./fixtures.mjs";
import { serverStarten } from "./vercel-server.mjs";
import { CSP } from "./vercel.test.mjs";

const BILDER = join(TMP, "screenshots");

// ---------- Messungen im Browser ----------

/** Kontrast (WCAG 2.x) aller sichtbaren Texte (≥ 4,5:1) und Symbole (≥ 3:1). */
function farbenMessen() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const ueber = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])).concat(1);
  const hintergrund = (el) => {
    const s = [];
    for (let e = el; e; e = e.parentElement) {
      const f = parse(getComputedStyle(e).backgroundColor);
      if (f[3] > 0) s.push(f);
      if (f[3] === 1) break;
    }
    let farbe = [255, 255, 255, 1];
    for (const x of s.reverse()) farbe = ueber(x, farbe);
    return farbe;
  };
  const sichtbar = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return el.getClientRects().length > 0 && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && r.width > 1 && r.height > 1; };
  const hex = (f) => "#" + f.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const name = (el) => (typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : el.tagName.toLowerCase());
  const out = [];
  const els = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && n.parentElement && !n.parentElement.closest(".sr-only, .springen, pre")) els.add(n.parentElement);
  for (const el of els) {
    if (!sichtbar(el)) continue;
    const bg = hintergrund(el);
    const groesse = parseFloat(getComputedStyle(el).fontSize);
    // Große Schrift (WCAG): ab 24 px bzw. ab 18,66 px fett – dort genügt 3:1
    out.push({ art: "text", gross: groesse >= 24 || (groesse >= 18.66 && Number(getComputedStyle(el).fontWeight) >= 700), wo: name(el), text: el.textContent.trim().slice(0, 40), fg: hex(ueber(parse(getComputedStyle(el).color), bg)), bg: hex(bg) });
  }
  for (const svg of document.querySelectorAll("body svg")) {
    if (!sichtbar(svg)) continue;
    const bg = hintergrund(svg);
    // Symbole mit currentColor: Textfarbe; feste Farben (Logo „Schlüsselloch“): Farbe der ersten Kontur/Füllung
    const fest = svg.outerHTML.includes("currentColor") ? null : [...svg.querySelectorAll("[stroke], [fill]")].map((e) => e.getAttribute("stroke") ?? e.getAttribute("fill")).find((f) => f && f !== "none");
    const farbe = fest && /^#[0-9a-f]{6}$/i.test(fest) ? `rgb(${[1, 3, 5].map((i) => parseInt(fest.slice(i, i + 2), 16)).join(", ")})` : getComputedStyle(svg).color;
    out.push({ art: "symbol", wo: name(svg.parentElement), text: "", fg: hex(ueber(parse(farbe), bg)), bg: hex(bg) });
  }
  return out;
}
function leuchtdichte(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function kontrast(a, b) { const [h, d] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x); return (h + 0.05) / (d + 0.05); }

/** Alle sichtbaren Bedienelemente kleiner als 44 × 44 px. */
function kleineZiele() {
  const zuKlein = [];
  for (const z of document.querySelectorAll("button, a[href], summary, input[type=text]")) {
    if (z.closest("[hidden]") || z.classList.contains("springen")) continue;
    const r = z.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.height < 44 - 0.5 || r.width < 44 - 0.5) zuKlein.push(`${z.tagName.toLowerCase()}${z.className ? "." + String(z.className).split(" ")[0] : ""} „${z.textContent.trim().slice(0, 30)}“ ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return zuKlein;
}

// ---------- Hilfen ----------

const karte = (page, name) => page.locator(`li.karte[data-datei="${name}"]`);
const merkmal = (page, name, id) => karte(page, name).locator(`li.merkmal[data-merkmal="${id}"]`);
async function geprueft(page, anzahl) {
  await page.waitForFunction((n) => document.querySelectorAll("li.karte").length === n && ![...document.querySelectorAll(".status")].some((s) => s.textContent.includes("geprüft")), anzahl, { timeout: 30000 });
}
const norm = (t) => (t ?? "").replace(/\s+/g, " ").trim();

async function ueberwachen(ctx, page, basis) {
  await ctx.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const u = { extern: [], konsole: [], fehler: [] };
  ctx.on("request", (r) => { const url = r.url(); if (/^https?:/.test(url) && !url.startsWith(basis)) u.extern.push(url); });
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) u.konsole.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => u.fehler.push(e.message));
  u.csp = async () => [...(await page.evaluate(() => window.__csp ?? []).catch(() => [])), ...u.konsole.filter((t) => /content.security.policy|refused to/i.test(t))];
  return u;
}

export const HINWEIS_1 = "Die Merkmale zeigen, wie eine Datei erzeugt wurde, nicht, wer den Text geschrieben hat. Auch Konverter (LibreOffice, Google Docs, Pages, Exporte aus Fachsoftware) hinterlassen solche Spuren.";
export const HINWEIS_2 = "Wo die Nutzung von KI offengelegt werden muss, ersetzt das Entfernen von Spuren die Offenlegung nicht.";

/** Speichert die Wahl „hell“ vor jedem Laden (wie ein früherer Klick auf den Schalter). Auf about:blank
 *  wirft localStorage – deshalb try/catch. */
async function hellWaehlen(ctx) {
  await ctx.addInitScript(() => { try { localStorage.setItem("farbschema", "hell"); } catch { /* about:blank */ } });
}

/** Wartet, bis laufende Übergänge (CSS-Transitions) beendet sind – sonst misst der Test Zwischenfarben. */
async function ruhig(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
}
/** Läuft im Browser: wirksames Farbschema – Seite, erste sichtbare Karte/Fläche, Text, color-scheme – und
 *  sichtbare Elemente, die noch Flächen- oder Textfarben des hellen Schemas tragen (Schalter ausgenommen). */
function schemaFarben() {
  const sichtbar = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const karte = [...document.querySelectorAll(".ablage, .uebersicht, .karte")].find(sichtbar);
  const HELL_FLAECHEN = ["rgb(255, 255, 255)", "rgb(244, 246, 245)", "rgb(248, 250, 249)", "rgb(227, 236, 234)", "rgb(232, 244, 234)", "rgb(255, 246, 214)", "rgb(253, 236, 234)", "rgb(233, 239, 237)"];
  const HELL_TEXTE = ["rgb(27, 36, 35)", "rgb(85, 98, 95)"];
  const name = (e) => (typeof e.className === "string" && e.className ? "." + e.className.split(" ")[0] : e.tagName.toLowerCase());
  const hellReste = [];
  for (const e of document.querySelectorAll("body, body *")) {
    if (!sichtbar(e) || e.closest(".dk-schalter, .sr-only, .springen")) continue;
    const cs = getComputedStyle(e);
    if (HELL_FLAECHEN.includes(cs.backgroundColor)) hellReste.push(`${name(e)} Fläche ${cs.backgroundColor}`);
    if (HELL_TEXTE.includes(cs.color) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) hellReste.push(`${name(e)} Text ${cs.color}`);
  }
  return {
    attr: document.documentElement.getAttribute("data-farbschema"),
    farbschema: getComputedStyle(document.documentElement).colorScheme,
    hg: getComputedStyle(document.body).backgroundColor,
    text: getComputedStyle(document.body).color,
    karte: karte ? getComputedStyle(karte).backgroundColor : "",
    hellReste,
  };
}
/** Läuft im Browser: Fokusring des Elements (Stil, Breite, Farbe) und die Fläche, auf der der Ring liegt. */
function fokusMessen(sel) {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const ueber = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])).concat(1);
  const hex = (f) => "#" + f.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const el = document.querySelector(sel);
  const s = [];
  for (let e = el.parentElement; e; e = e.parentElement) { const f = parse(getComputedStyle(e).backgroundColor); if (f[3] > 0) s.push(f); if (f[3] === 1) break; }
  let bg = [255, 255, 255, 1];
  for (const x of s.reverse()) bg = ueber(x, bg);
  const cs = getComputedStyle(el);
  return { sel, aktiv: document.activeElement === el && el.matches(":focus-visible"), stil: cs.outlineStyle, breite: parseFloat(cs.outlineWidth), farbe: hex(parse(cs.outlineColor)), bg: hex(bg) };
}

/** Logo, Hell/Dunkel (Standard dunkel, Schalter, kein Aufblitzen, ohne JS), Fokusring in beiden Schemata, breite Bildschirme. */
async function farbschemaUndBreite(g, browser, basis, ergebnisLaden) {
  const DUNKEL_HG = "rgb(7, 26, 27)", HELL_HG = "rgb(244, 246, 245)";
  const zustand = (pg) => pg.evaluate(() => ({
    attr: document.documentElement.getAttribute("data-farbschema"),
    hg: getComputedStyle(document.body).backgroundColor,
    cs: getComputedStyle(document.documentElement).colorScheme,
    dunkel: document.querySelector('.dk-kopf [data-farbschema-wahl="dunkel"]').getAttribute("aria-pressed"),
    hell: document.querySelector('.dk-kopf [data-farbschema-wahl="hell"]').getAttribute("aria-pressed"),
    gespeichert: localStorage.getItem("farbschema"),
    thema: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content).join(),
    cookies: document.cookie,
  }));

  g.abschnitt("Logo und Schalter Hell/Dunkel (gemeinsame Kopfleiste)");
  {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
    const pg = await c.newPage();
    await pg.goto(basis);
    const logo = await pg.evaluate(() => {
      const z = document.querySelector(".dk-marke__zeichen"), svg = z.querySelector("svg");
      return { text: z.textContent.trim(), svg: !!svg, schluesselloch: !!svg?.querySelector("circle") && !!svg?.querySelector("path"), hg: getComputedStyle(z).backgroundColor,
        versteckt: svg?.getAttribute("aria-hidden"), favicon: document.querySelector('link[rel=icon][type="image/svg+xml"]')?.getAttribute("href") };
    });
    g.pruefe("Logo „Schlüsselloch“ als SVG auf Petrol, für Screenreader verborgen; Favicon SVG",
      logo.svg && logo.schluesselloch && logo.text === "" && logo.hg === "rgb(15, 59, 61)" && logo.versteckt === "true" && logo.favicon === "/favicon.svg", JSON.stringify(logo));
    const gr = await pg.evaluate(() => {
      const e = document.querySelector(".dk-kopf .dk-schalter");
      return { sichtbar: e.getClientRects().length > 0, rolle: e.getAttribute("role"), label: e.getAttribute("aria-label"),
        knoepfe: [...e.querySelectorAll("button")].map((b) => `${b.type}:${b.getAttribute("aria-label")}:${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`).join() };
    });
    g.pruefe("Schalter in der Kopfleiste: Gruppe „Darstellung“ mit Knöpfen „Dunkel“ und „Hell“ (je 44 × 44 px)",
      gr.sichtbar && gr.rolle === "group" && gr.label === "Darstellung" && gr.knoepfe === "button:Dunkel:44x44,button:Hell:44x44", JSON.stringify(gr));
    await c.close();
  }
  for (const system of ["light", "dark"]) {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: system });
    const pg = await c.newPage();
    const uu = await ueberwachen(c, pg, basis);
    await pg.goto(basis);
    let z = await zustand(pg);
    g.pruefe(`System „${system}“ ohne gespeicherte Wahl: Seite dunkel, „Dunkel“ gedrückt, Browserleiste #030c0d, nichts gespeichert`,
      z.attr === null && z.hg === DUNKEL_HG && z.cs === "dark" && z.dunkel === "true" && z.hell === "false" && z.gespeichert === null && z.thema === "#030c0d", JSON.stringify(z));
    await pg.click('.dk-kopf [data-farbschema-wahl="hell"]');
    await ruhig(pg);
    z = await zustand(pg);
    g.pruefe(`System „${system}“: Klick auf „Hell“ – Seite hell, aria-pressed folgt, Wahl „hell“ im localStorage, Browserleiste #dfe9e6`,
      z.attr === "hell" && z.hg === HELL_HG && z.cs === "light" && z.hell === "true" && z.dunkel === "false" && z.gespeichert === "hell" && z.thema === "#dfe9e6", JSON.stringify(z));
    await pg.reload();
    await ruhig(pg);
    z = await zustand(pg);
    g.pruefe(`System „${system}“: nach dem Neuladen bleibt „hell“; keine Cookies`,
      z.attr === "hell" && z.hg === HELL_HG && z.cs === "light" && z.hell === "true" && z.gespeichert === "hell" && z.cookies === "" && (await c.cookies()).length === 0, JSON.stringify(z));
    await pg.click('.dk-kopf [data-farbschema-wahl="dunkel"]');
    await ruhig(pg);
    z = await zustand(pg);
    g.pruefe(`System „${system}“: zurück auf „Dunkel“ (gespeichert)`, z.attr === "dunkel" && z.hg === DUNKEL_HG && z.cs === "dark" && z.dunkel === "true" && z.gespeichert === "dunkel", JSON.stringify(z));
    const v = await uu.csp();
    g.pruefe(`System „${system}“: keine CSP-Verstöße, keine Konsolenfehler, keine externen Anfragen`, !v.length && !uu.konsole.length && !uu.fehler.length && !uu.extern.length, [...v, ...uu.konsole, ...uu.fehler, ...uu.extern].join(" | "));
    await c.close();
  }
  {
    // Kein Aufblitzen: gespeicherte Wahl „hell“ (gegen den dunklen Standard) ist gesetzt, bevor das Stylesheet greift
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
    await c.addInitScript(() => {
      try { localStorage.setItem("farbschema", "hell"); } catch { /* about:blank */ }
      window.__frueh = [];
      new MutationObserver(() => {
        if (!window.__frueh.length && document.querySelector('link[rel="stylesheet"]')) window.__frueh.push(document.documentElement.getAttribute("data-farbschema"));
      }).observe(document, { childList: true, subtree: true });
      document.addEventListener("DOMContentLoaded", () => { window.__beimLaden = getComputedStyle(document.body).backgroundColor; });
    });
    const pg = await c.newPage();
    await pg.goto(basis);
    const frueh = await pg.evaluate(() => [window.__frueh[0], window.__beimLaden]);
    g.pruefe("Kein Aufblitzen: gespeicherte Wahl „hell“ ist gesetzt, bevor das Stylesheet eingelesen wird; schon beim DOMContentLoaded hell",
      frueh[0] === "hell" && frueh[1] === HELL_HG, JSON.stringify(frueh));
    await c.close();
  }
  {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light", javaScriptEnabled: false });
    const pg = await c.newPage();
    await pg.goto(basis);
    const ohneJs = await pg.evaluate(() => ({
      knoepfe: [...document.querySelectorAll("#werkzeuge-knopf, #menue-knopf, [data-farbschema-wahl]")].filter((e) => e.getClientRects().length).length,
      links: [...document.querySelectorAll(".dk-kopf__nav > a")].filter((e) => e.getClientRects().length).map((a) => a.getAttribute("href")),
      hg: getComputedStyle(document.body).backgroundColor }));
    g.pruefe("Ohne JavaScript: dunkles Standardschema (auch bei hellem System), Navigation als Links, keine wirkungslosen Knöpfe",
      ohneJs.knoepfe === 0 && ohneJs.hg === DUNKEL_HG && JSON.stringify(ohneJs.links) === JSON.stringify(["https://www.dusberger.com/#werkzeuge", "https://www.dusberger.com/#ueber", "https://www.dusberger.com/#kontakt"]), JSON.stringify(ohneJs));
    await c.close();
  }

  g.abschnitt("Fokusring in beiden Schemata (Tastatur)");
  for (const schema of ["hell", "dunkel"]) {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    if (schema === "hell") await hellWaehlen(c);
    const pg = await c.newPage();
    await pg.goto(basis);
    const ringe = [];
    for (const sel of ["#auswaehlen", '.dk-kopf [data-farbschema-wahl="hell"]', "#werkzeuge-knopf", ".fuss__nav a"]) {
      await pg.keyboard.press("Tab"); // Tastaturbedienung – danach zeigt auch focus() den Ring (:focus-visible)
      await pg.focus(sel);
      ringe.push(await pg.evaluate(fokusMessen, sel));
    }
    const schlecht = ringe.filter((r) => !r.aktiv || r.stil === "none" || r.breite < 2 || kontrast(r.farbe, r.bg) < 3);
    g.pruefe(`${schema === "hell" ? "Hell" : "Dunkel"}: Fokusring sichtbar (≥ 2 px, Kontrast ≥ 3:1) an Hauptknopf, Schalter, „Werkzeuge“ und Fußzeilen-Link (${ringe.map((r) => `${r.farbe}/${r.bg} ${kontrast(r.farbe, r.bg).toFixed(2)}:1`).join(", ")})`,
      !schlecht.length, JSON.stringify(schlecht));
    await c.close();
  }

  g.abschnitt("Breite Bildschirme: 375, 1280, 2560, 3840 px");
  const breiten = {};
  for (const breite of [375, 1280, 2560, 3840]) {
    for (const schema of ["hell", "dunkel"]) {
      const c = await browser.newContext({ viewport: { width: breite, height: 900 } });
      if (schema === "hell") await hellWaehlen(c);
      const pg = await c.newPage();
      await pg.goto(basis);
      const leer = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await ergebnisLaden(pg);
      await ruhig(pg);
      const m = await pg.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        return { ueberlauf: document.documentElement.scrollWidth - document.documentElement.clientWidth, haupt: Math.round(r(".haupt").width), h1: parseFloat(getComputedStyle(document.querySelector("h1")).fontSize),
          // Kopfleiste bündig mit dem Inhalt: Logo links auf Höhe der Überschrift
          buendig: Math.abs(r(".dk-marke").left - r("h1").left) < 1.5 };
      });
      if (schema === "hell") breiten[breite] = m;
      g.pruefe(`${breite} px ${schema}: kein waagerechtes Scrollen (leer und mit Dateien), Kopfleiste bündig mit dem Inhalt, Inhaltsbreite ${m.haupt} px`, leer <= 0 && m.ueberlauf <= 0 && m.buendig, JSON.stringify({ leer, ...m }));
      await c.close();
    }
  }
  g.pruefe("Inhaltsbreite wächst bei 2560 px über die bisherigen 960 px hinaus (höchstens 1600 px), 1280 px unverändert, Überschrift höchstens 3,5 rem",
    breiten[1280].haupt === 960 && breiten[2560].haupt > 960 && breiten[3840].haupt <= 1600 && breiten[3840].h1 <= 56 && breiten[2560].h1 > breiten[1280].h1, JSON.stringify(breiten));
}

export async function ausfuehren() {
  const g = gruppe("Oberfläche in Edge (Header aus vercel.json)");
  const f = await fixturesErzeugen();
  mkdirSync(BILDER, { recursive: true });
  const server = await serverStarten();
  const basis = server.url + "/";
  const browser = await browserStarten();
  // Ohne Office stehen Skript-Dateien an Stelle der Word-Dateien
  const echt = OHNE_OFFICE ? f.npmDocx : f.wordNormal;
  const dejavu = OHNE_OFFICE ? f.npmDocx : f.wordDejavu;
  const echtName = echt.split(/[\\/]/).pop(), dejavuName = dejavu.split(/[\\/]/).pop();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
    await hellWaehlen(ctx); // Hauptablauf im hellen Schema (Standard ist dunkel)
    const page = await ctx.newPage();
    const u = await ueberwachen(ctx, page, basis);
    const antwort = await page.goto(basis);
    const h = antwort.headers();

    g.abschnitt("Laden und Zustand „leer“");
    g.pruefe("Seite lädt mit CSP, HSTS, X-Frame-Options, nosniff, no-referrer, COOP, no-cache",
      antwort.status() === 200 && h["content-security-policy"] === CSP && h["strict-transport-security"] === "max-age=31536000" && h["x-frame-options"] === "DENY" &&
        h["x-content-type-options"] === "nosniff" && h["referrer-policy"] === "no-referrer" && h["cross-origin-opener-policy"] === "same-origin" && h["cache-control"] === "no-cache");
    g.pruefe("Titel, Beschreibung und canonical für die Suche (indexierbar, kein noindex)",
      (await page.title()) === "KI-Spuren-Check – Dusberger · Werkzeuge" && (await page.getAttribute("link[rel=canonical]", "href")) === "https://ki-spuren.dusberger.com/" &&
        ((await page.getAttribute("meta[name=description]", "content")) ?? "").length > 80 && (await page.locator("meta[name=robots]").count()) === 0);
    g.pruefe("Kopfleiste (gemeinsames Modul): Logo (SVG) und „Dusberger · Werkzeuge“ mit Link auf https://www.dusberger.com/",
      (await page.textContent(".dk-marke")).replace(/\s+/g, " ").trim() === "Dusberger · Werkzeuge" && (await page.locator(".dk-marke .dk-marke__zeichen svg").count()) === 1 && (await page.getAttribute(".dk-marke", "href")) === "https://www.dusberger.com/");
    g.pruefe("Überschrift „KI-Spuren-Check“, Ablagefläche, Etiketten Word/PowerPoint/Excel/PDF, „Ihre Dateien verlassen den Rechner nicht.“",
      (await page.textContent("h1")) === "KI-Spuren-Check" && (await page.textContent(".ablage__titel")) === "Dateien hierher ziehen oder auswählen" &&
        (await page.locator(".formate .etikett").allTextContents()).join() === "Word,PowerPoint,Excel,PDF" && norm(await page.textContent(".lokal")) === "Ihre Dateien verlassen den Rechner nicht.");
    const einordnung = norm(await page.textContent("#einordnung"));
    g.pruefe("Fester Hinweis im leeren Zustand: wie, nicht wer; Konverter; Offenlegung", einordnung.includes(HINWEIS_1) && einordnung.includes(HINWEIS_2), einordnung);
    const meta = await page.$eval("#link-metadaten", (a) => ({ href: a.getAttribute("href"), text: a.textContent.trim() }));
    g.pruefe("Link „Metadaten neutralisieren“ auf https://metadaten.dusberger.com", meta.href === "https://metadaten.dusberger.com" && meta.text === "Metadaten neutralisieren", JSON.stringify(meta));
    const fussText = norm(await page.textContent(".fuss"));
    g.pruefe("Fußzeile wie auf der Startseite: „© <Jahr> Thorsten Dusberger“, Lizenzen, kein „Fragen, Fehler …“-Satz",
      norm(await page.textContent(".fuss__copy")) === `© ${new Date().getFullYear()} Thorsten Dusberger` && norm(await page.textContent("#lizenzen > summary")) === "Lizenzen" && !/Fragen, Fehler/.test(fussText), fussText.slice(0, 200));
    const links = await page.$$eval(".fuss__nav a", (l) => l.map((a) => ({ href: a.getAttribute("href"), text: a.textContent.trim(), target: a.target, rel: a.rel })));
    g.pruefe("Fußzeile: „Verarbeitung lokal im Browser – keine Übertragung, kein Tracking.“, Impressum und Datenschutz auf www.dusberger.com (neuer Tab, noopener)",
      norm(await page.textContent(".fuss__text")) === "Verarbeitung lokal im Browser – keine Übertragung, kein Tracking." &&
        links.map((l) => `${l.text}=${l.href}`).join() === "Impressum=https://www.dusberger.com/impressum/,Datenschutz=https://www.dusberger.com/datenschutz/" && links.every((l) => l.target === "_blank" && l.rel.includes("noopener")), JSON.stringify(links));
    {
      // Auftrag 09: Link „Quellcode (MIT)“ neben „Lizenzen“, Adresse aus apps.ts, selber Tab, Kontrast in beiden Schemata
      const { APPS } = await import("../src/gemeinsam/kopf/apps.ts");
      const soll = APPS.find((a) => a.id === "ki-spuren").quellcode;
      const q = await page.$$eval(".fuss a.fuss__quellcode", (l) => l.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.rel,
        nachLizenzen: a.previousElementSibling?.id === "lizenzen", hoehe: a.getBoundingClientRect().height })));
      g.pruefe(`Fußzeile: „Quellcode (MIT)“ direkt nach „Lizenzen“, Link auf ${soll} (aus apps.ts), selber Tab, rel="noopener", Ziel ≥ 44 px`,
        soll === "https://github.com/TDusberger/ki-spuren" && q.length === 1 && q[0].text === "Quellcode (MIT)" && q[0].href === soll && q[0].target === null && q[0].rel === "noopener" && q[0].nachLizenzen && q[0].hoehe >= 44, JSON.stringify(q));
      const vorher = await page.evaluate(() => document.documentElement.getAttribute("data-farbschema"));
      for (const schema of ["dunkel", "hell"]) {
        const f = await page.evaluate((s) => {
          document.documentElement.setAttribute("data-farbschema", s);
          const hex = (c) => "#" + c.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("");
          let e = document.querySelector(".fuss__quellcode"), hg = "rgba(0, 0, 0, 0)";
          const fg = getComputedStyle(e).color;
          while (e && /rgba\(0, 0, 0, 0\)|transparent/.test(hg)) { hg = getComputedStyle(e).backgroundColor; e = e.parentElement; }
          return { fg: hex(fg), hg: hex(hg) };
        }, schema);
        g.pruefe(`${schema === "hell" ? "Hell" : "Dunkel"}: „Quellcode (MIT)“ Kontrast ≥ 4,5:1 (${f.fg} auf ${f.hg}: ${kontrast(f.fg, f.hg).toFixed(2)}:1)`, kontrast(f.fg, f.hg) >= 4.5);
      }
      await page.evaluate((v) => v === null ? document.documentElement.removeAttribute("data-farbschema") : document.documentElement.setAttribute("data-farbschema", v), vorher);
    }
    const schriften = await page.evaluate(async () => {
      await document.fonts.ready;
      const stil = (e) => getComputedStyle(e);
      const familie = (e) => stil(e).fontFamily.split(",")[0].replaceAll('"', "").trim();
      const titel = [...document.querySelectorAll("h1, h2, h3, h4, .dk-marke__name")];
      return {
        titel: [...new Set(titel.map((e) => `${familie(e)} ${stil(e).fontWeight}`))],
        text: familie(document.body),
        geladen: [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family.replaceAll('"', "")} ${f.weight}`),
      };
    });
    g.pruefe("Schriften wie www.dusberger.com: Überschriften und Marke in Source Serif 4 (nur 400/600), Text in Inter, kein Space Grotesk",
      schriften.titel.length > 0 && schriften.titel.every((s) => /^Source Serif 4 (400|600)$/.test(s)) && schriften.text === "Inter" &&
        schriften.geladen.includes("Source Serif 4 600") && !schriften.geladen.some((s) => /Space Grotesk/.test(s)), JSON.stringify(schriften));
    await page.click("#lizenzen > summary");
    const liz = await page.textContent("#lizenzen");
    g.pruefe("Lizenzen: fflate, Inter, Source Serif 4 mit Lizenztext", ["fflate", "Inter", "Source Serif 4"].every((n) => liz.includes(n)) && /Permission is hereby granted/.test(liz) && /SIL OPEN FONT LICENSE/i.test(liz));
    await page.click("#lizenzen > summary");

    g.abschnitt("Ergebnis für wenige Dateien (aufgeklappt)");
    await page.setInputFiles("#dateiwahl", [f.pythonDocx, dejavu, echt]);
    await geprueft(page, 3);
    g.pruefe("Übersicht „3 Dateien geprüft“", (await page.textContent("#arbeit-titel")) === "3 Dateien geprüft", await page.textContent("#arbeit-titel"));
    const chips = await page.locator("#chips .chip").allTextContents();
    g.pruefe("Chips: Dateien mit deutlichen Spuren / unauffällig", chips.includes(OHNE_OFFICE ? "3 Dateien mit deutlichen Spuren" : "2 Dateien mit deutlichen Spuren") && (OHNE_OFFICE || chips.includes("1 Datei unauffällig")), chips.join(" | "));
    g.pruefe("Hinweis „Prüfen Sie die Ergebnisse, bevor Sie sie weitergeben …“", norm(await page.textContent("#hinweis-inhalt")).includes("Prüfen Sie die Ergebnisse, bevor Sie sie weitergeben oder Schlüsse daraus ziehen."));
    const offen = await page.$$eval(".karte__kopf[aria-expanded]", (k) => k.map((x) => x.getAttribute("aria-expanded")));
    g.pruefe("Wenige Dateien: Karten aufgeklappt", offen.length === 3 && offen.every((x) => x === "true"), offen.join());
    const py = karte(page, "python-docx.docx");
    g.pruefe("python-docx: Status „7 von 8 auffällig“ (deutlich hervorgehoben), Zusammenfassung „7 von 8 Merkmalen auffällig, davon 6 deutlich.“",
      norm(await py.locator(".status").textContent()) === "7 von 8 auffällig" && (await py.locator(".status--deutlich").count()) === 1 &&
        (await py.locator(".zusammenfassung").textContent()) === "7 von 8 Merkmalen auffällig, davon 6 deutlich.");
    const titel = await py.locator(".merkmal__titel").allTextContents();
    g.pruefe("Acht Merkmale in fester Reihenfolge", titel.join("|") === "Zeitstempel|Bearbeitungszeit|Programm und Ersteller|Vorlage|Sitzungskennungen (rsid)|Absatz-IDs|Schriften|Programmatische Formatierung", titel.join("|"));
    const stufen = await py.locator(".merkmal .stufe").allTextContents();
    g.pruefe("Drei Stufen als Text: „deutlich auffällig“, „auffällig“, „unauffällig“", ["deutlich auffällig", "auffällig", "unauffällig"].every((s) => stufen.map(norm).includes(s)), stufen.join("|"));
    const prog = merkmal(page, "python-docx.docx", "programm");
    g.pruefe("Fund mit Fundstelle und Erklärung: „Erstellt von: „python-docx““ · „Fundstelle: docProps/core.xml · dc:creator“",
      norm(await prog.locator(".fund").first().locator(".fund__text").textContent()).includes("Erstellt von: „python-docx“ – python-docx (Python)") &&
        norm(await prog.locator(".fund").first().locator(".fund__stelle").textContent()) === "Fundstelle: docProps/core.xml · dc:creator" &&
        (await prog.locator(".fund").first().locator(".fund__erklaerung").textContent()).length > 40);
    if (!OHNE_OFFICE) {
      const sch = merkmal(page, dejavuName, "schriften");
      g.pruefe("DejaVu-Datei: Schriften „deutlich auffällig“, Fundstelle mit Ankreuzkästchen und Überschrift „Rückmeldung“",
        (await sch.getAttribute("data-stufe")) === "deutlich" && norm(await sch.locator(".fund__stelle").first().textContent()).includes("Ankreuzkästchen in Absatz 11") && norm(await sch.textContent()).includes("unter „Rückmeldung“"));
      const ek = karte(page, echtName);
      g.pruefe("Echte Word-Datei: Status „Unauffällig“, „Keines der 8 Merkmale ist auffällig.“, keine Funde",
        norm(await ek.locator(".status").textContent()) === "Unauffällig" && (await ek.locator(".zusammenfassung").textContent()) === "Keines der 8 Merkmale ist auffällig." && (await ek.locator(".fund").count()) === 0);
    }
    await py.locator(".karte__kopf").click();
    g.pruefe("Kartenkopf klappt zu (aria-expanded=false, Inhalt weg)", (await py.locator(".karte__kopf").getAttribute("aria-expanded")) === "false" && (await py.locator(".karte__inhalt").count()) === 0);
    await py.locator(".karte__kopf").click();
    const seite = norm(await page.textContent("main"));
    g.pruefe("Keine Prozentzahl, keine „Wahrscheinlichkeit“ auf der Seite; kein Download, keine Funktion zum Ändern von Werten",
      !/%|Prozent|[Ww]ahrscheinlich/.test(seite) && (await page.locator("a[download], input[type=text]").count()) === 0);
    g.pruefe("Fester Hinweis auch im Ergebnis sichtbar", await page.locator("#einordnung").isVisible() && norm(await page.textContent("#einordnung")).includes(HINWEIS_2));

    g.abschnitt("Weitere Dateien, nicht unterstützt, entfernen, neu beginnen");
    await page.setInputFiles("#dateiwahl", [f.altesDoc, f.openpyxl, f.pdfLib]);
    await geprueft(page, 6);
    const zu = await page.$$eval(".karte__kopf[aria-expanded]", (k) => k.map((x) => x.getAttribute("aria-expanded")));
    g.pruefe("Ab 4 Dateien: Karten zugeklappt", zu.length === 5 && zu.every((x) => x === "false"), zu.join());
    const alt = karte(page, "Altes-Dokument.doc");
    g.pruefe("Altes .doc: grau „Format nicht unterstützt“ mit Hinweis auf .docx; Chip „1 Datei nicht geprüft“",
      norm(await alt.locator(".status").textContent()) === "Format nicht unterstützt" && norm(await alt.textContent()).includes("(.docx, .xlsx, .pptx)") && (await page.locator("#chips .chip").allTextContents()).includes("1 Datei nicht geprüft"));
    await karte(page, "openpyxl.xlsx").locator(".karte__kopf").click();
    g.pruefe("Excel (openpyxl): „Zellinhalte“ deutlich, Fundstelle „Tabelle „Auswertung“, Zelle …“",
      (await merkmal(page, "openpyxl.xlsx", "zellinhalte").getAttribute("data-stufe")) === "deutlich" && norm(await merkmal(page, "openpyxl.xlsx", "zellinhalte").textContent()).includes("Tabelle „Auswertung“, Zelle A1"));
    await karte(page, "pdf-lib.pdf").locator(".karte__kopf").click();
    g.pruefe("PDF (pdf-lib): drei Merkmale, Programm deutlich, PDF-Hinweis", (await karte(page, "pdf-lib.pdf").locator("li.merkmal").count()) === 3 &&
      (await merkmal(page, "pdf-lib.pdf", "programm").getAttribute("data-stufe")) === "deutlich" && norm(await karte(page, "pdf-lib.pdf").textContent()).includes("nicht, wie das ursprüngliche Dokument entstand"));
    await alt.locator(".karte__weg").click();
    g.pruefe("„Aus der Liste nehmen“ entfernt die Karte", (await page.locator("li.karte").count()) === 5 && (await page.textContent("#arbeit-titel")) === "5 Dateien geprüft");
    await page.click("#neu");
    g.pruefe("„Neu beginnen“: zurück im leeren Zustand", await page.locator("#leer").isVisible() && await page.locator("#arbeit").isHidden() && (await page.locator("li.karte").count()) === 0);

    g.abschnitt("Ziehen und Ablegen");
    const dt = await page.evaluateHandle((dateien) => {
      const d = new DataTransfer();
      for (const [n, bytes] of dateien) d.items.add(new File([new Uint8Array(bytes)], n));
      return d;
    }, [[echtName, [...readFileSync(echt)]], ["python-pptx.pptx", [...readFileSync(f.pythonPptx)]]]);
    await page.dispatchEvent("#ablage", "dragenter", { dataTransfer: dt });
    await page.dispatchEvent("#ablage", "drop", { dataTransfer: dt });
    await geprueft(page, 2);
    g.pruefe("Abgelegte Dateien werden geprüft (PowerPoint: „Folien-IDs“ deutlich)", (await merkmal(page, "python-pptx.pptx", "folien-ids").getAttribute("data-stufe")) === "deutlich");

    g.abschnitt("Sicherheit: CSP, Netzwerk, Konsole");
    const verstoesse = await u.csp();
    g.pruefe("Keine CSP-Verstöße", !verstoesse.length, verstoesse.join(" | "));
    g.pruefe("Keine externen Anfragen (nur der eigene Server)", !u.extern.length, u.extern.join(", "));
    g.pruefe("Keine Konsolenfehler oder -warnungen, keine Skriptfehler", !u.konsole.length && !u.fehler.length, [...u.konsole, ...u.fehler].join(" | "));
    g.pruefe("Server sah nur GET auf /, /farbschema.js, /assets/… und /favicon.svg – kein Upload, keine 404",
      server.protokoll.every((a) => a.methode === "GET" && a.status === 200 && (a.pfad === "/" || a.pfad === "/farbschema.js" || a.pfad.startsWith("/assets/") || a.pfad === "/favicon.svg")), JSON.stringify(server.protokoll.filter((a) => !(a.methode === "GET" && a.status === 200))));
    await ctx.close();

    g.abschnitt("Darstellung, Kontrast, Zielgrößen (375 und 1280 px) im hellen und im dunklen Schema (Kopfleiste eingeschlossen)");
    for (const breite of [375, 1280]) {
      for (const schema of ["light", "dark"]) {
        // Gegenprobe zur Systemeinstellung: hell nur über die gespeicherte Wahl (bei dunklem System),
        // dunkel als Standard ohne Wahl (bei hellem System)
        const c = await browser.newContext({ viewport: { width: breite, height: 860 }, colorScheme: schema === "light" ? "dark" : "light" });
        if (schema === "light") await hellWaehlen(c);
        const pg = await c.newPage();
        const uu = await ueberwachen(c, pg, basis);
        await pg.goto(basis);
        const tag = `${breite}-${schema === "light" ? "hell" : "dunkel"}`;
        const pruefeZustand = async (zustand) => {
          await ruhig(pg); // keine Zwischenfarben laufender Übergänge messen
          const sf = await pg.evaluate(schemaFarben);
          if (schema === "light") {
            g.pruefe(`${tag} ${zustand}: Wahl „hell“ (dunkles System) – helles Schema (Seite #f4f6f5, Karten #ffffff, Text #1b2423, color-scheme „light“)`,
              sf.attr === "hell" && sf.farbschema === "light" && sf.hg === "rgb(244, 246, 245)" && sf.karte === "rgb(255, 255, 255)" && sf.text === "rgb(27, 36, 35)", JSON.stringify({ ...sf, hellReste: sf.hellReste.length }));
          } else {
            g.pruefe(`${tag} ${zustand}: ohne Wahl (helles System) – dunkles Standardschema greift vollständig (Seite #071a1b, Karten #0c2b2d, Text #e9efed, color-scheme „dark“, keine hellen Flächen oder Texte übrig)`,
              sf.attr === null && sf.farbschema === "dark" && sf.hg === "rgb(7, 26, 27)" && sf.karte === "rgb(12, 43, 45)" && sf.text === "rgb(233, 239, 237)" && !sf.hellReste.length, JSON.stringify({ ...sf, hellReste: sf.hellReste.slice(0, 8) }));
          }
          const ueberlauf = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          const klein = await pg.evaluate(kleineZiele);
          const farben = await pg.evaluate(farbenMessen);
          const schlecht = farben.filter((x) => kontrast(x.fg, x.bg) < (x.art === "text" && !x.gross ? 4.5 : 3)).map((x) => `${x.wo} „${x.text}“ ${x.fg}/${x.bg} ${kontrast(x.fg, x.bg).toFixed(2)}`);
          const min = Math.min(...farben.filter((x) => x.art === "text").map((x) => kontrast(x.fg, x.bg)));
          g.pruefe(`${tag} ${zustand}: kein waagerechter Überlauf, Ziele ≥ 44 px, Kontrast Text ≥ 4,5:1 (große Schrift 3:1) / Symbole ≥ 3:1 (schwächster Text ${min.toFixed(2)}:1, ${farben.length} Elemente)`,
            ueberlauf <= 0 && !klein.length && !schlecht.length, [ueberlauf > 0 ? `Überlauf ${ueberlauf}px` : "", ...klein, ...schlecht.slice(0, 6)].filter(Boolean).join(" | "));
          await pg.screenshot({ path: join(BILDER, `${zustand}-${tag}.png`), fullPage: true });
        };
        await pruefeZustand("leer");
        {
          // Menüs der gemeinsamen Kopfleiste geöffnet: Kontrast und Zielgrößen auch dort
          const knopf = breite >= 1000 ? "#werkzeuge-knopf" : "#menue-knopf";
          await pg.click(knopf);
          await ruhig(pg);
          const klein = await pg.evaluate(kleineZiele);
          const farben = await pg.evaluate(farbenMessen);
          const schlecht = farben.filter((x) => kontrast(x.fg, x.bg) < (x.art === "text" && !x.gross ? 4.5 : 3)).map((x) => `${x.wo} „${x.text}“ ${x.fg}/${x.bg} ${kontrast(x.fg, x.bg).toFixed(2)}`);
          const offen = await pg.evaluate((k) => document.querySelector(k).getAttribute("aria-expanded"), knopf);
          g.pruefe(`${tag}: ${breite >= 1000 ? "Aufklappmenü „Werkzeuge“" : "Vollbild-Menü"} offen – Ziele ≥ 44 px, Kontrast Text ≥ 4,5:1 / Symbole ≥ 3:1 (${farben.length} Elemente)`,
            offen === "true" && !klein.length && !schlecht.length, [...klein, ...schlecht.slice(0, 6)].join(" | "));
          await pg.screenshot({ path: join(BILDER, `menue-${tag}.png`), fullPage: false });
          await pg.keyboard.press("Escape");
        }
        await pg.setInputFiles("#dateiwahl", [f.pythonDocx, dejavu, f.openpyxl]);
        await geprueft(pg, 3);
        await pruefeZustand("ergebnis");
        const v = await uu.csp();
        g.pruefe(`${tag}: keine CSP-Verstöße, keine Konsolenfehler, keine externen Anfragen`, !v.length && !uu.konsole.length && !uu.fehler.length && !uu.extern.length, [...v, ...uu.konsole, ...uu.fehler, ...uu.extern].join(" | "));
        await c.close();
      }
    }
    await farbschemaUndBreite(g, browser, basis, async (pg) => { await pg.setInputFiles("#dateiwahl", [f.pythonDocx, dejavu, f.openpyxl]); await geprueft(pg, 3); });
  } finally {
    await browser.close();
    await server.schliessen();
  }
  return g;
}
