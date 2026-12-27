// Oberfläche: zwei Zustände – leer und Ergebnis. Alles läuft lokal; Dateien werden nur gelesen.
// Es gibt keine Funktion, die Werte in Dateien ändert (dafür: metadaten.dusberger.com).
import "./style.css";
import { kopfStarten } from "./gemeinsam/kopf/kopf-verhalten.ts";
import { pruefen } from "./formate/index.ts";
import { ART_ICON, icon, STUFE_ICON } from "./icons.ts";
import { NichtUnterstuetzt, plural, STUFE_TEXT, zusammenfassung } from "./modell.ts";
import type { Merkmal, Pruefung, Stufe } from "./modell.ts";

type Status = "pruefe" | "bereit" | "nicht" | "fehler";

interface Eintrag {
  id: number;
  datei: File;
  status: Status;
  meldung: string;
  pruefung?: Pruefung;
  offen: boolean;
}

/** Ab dieser Anzahl Dateien sind die Karten zunächst zugeklappt. */
const VIELE = 4;
const MAX_GROESSE = 500 * 1024 * 1024;

let eintraege: Eintrag[] = [];
let naechsteId = 1;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  leer: $("leer"), arbeit: $("arbeit"), ablage: $("ablage"), dateiwahl: $<HTMLInputElement>("dateiwahl"),
  auswaehlen: $("auswaehlen"), titel: $("arbeit-titel"), chips: $("chips"), karten: $("karten"),
  weitere: $("weitere"), neu: $("neu"), ansage: $("ansage"),
};

// ---------- kleine DOM-Hilfe (ohne innerHTML für Nutzerdaten) ----------

type Kinder = (Node | string | null | undefined | false)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...kinder: Kinder): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "class") e.className = String(v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kinder) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
/** Symbol (fest einkodiertes SVG aus icons.ts, keine Nutzerdaten). */
function sym(name: Parameters<typeof icon>[0], klasse = "icon"): Node {
  const t = document.createElement("template");
  t.innerHTML = icon(name, klasse);
  return t.content.firstChild!;
}

function ansagen(text: string) {
  el.ansage.textContent = "";
  window.setTimeout(() => (el.ansage.textContent = text), 50);
}

function groesse(n: number): string {
  if (n < 1024) return `${n} Byte`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024).toLocaleString("de-DE")} KB`;
  return `${(n / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

// ---------- Dateien aufnehmen und prüfen ----------

async function hinzufuegen(dateien: File[]) {
  if (!dateien.length) return;
  const neu: Eintrag[] = dateien.map((datei) => ({ id: naechsteId++, datei, status: "pruefe", meldung: "", offen: false }));
  eintraege.push(...neu);
  zeigen();
  for (const e of neu) await pruefeEintrag(e);
  if (eintraege.length >= VIELE) for (const e of eintraege) e.offen = false;
  else for (const e of neu) e.offen = e.status === "bereit";
  zeigen();
  const auff = eintraege.filter((e) => e.pruefung?.merkmale.some((m) => m.stufe !== "unauffaellig")).length;
  ansagen(`${plural(eintraege.length, "Datei", "Dateien")} geprüft, ${auff} mit auffälligen Merkmalen.`);
}

async function pruefeEintrag(e: Eintrag) {
  try {
    if (e.datei.size > MAX_GROESSE) throw new NichtUnterstuetzt(`Datei zu groß (mehr als ${groesse(MAX_GROESSE)}).`);
    const bytes = new Uint8Array(await e.datei.arrayBuffer());
    e.pruefung = await pruefen(e.datei.name, bytes);
    e.status = "bereit";
  } catch (err) {
    e.status = err instanceof NichtUnterstuetzt ? "nicht" : "fehler";
    e.meldung = err instanceof NichtUnterstuetzt ? err.message : "Die Datei konnte nicht gelesen werden. Sie ist möglicherweise beschädigt.";
    if (!(err instanceof NichtUnterstuetzt)) console.warn(err);
  } finally {
    karteAktualisieren(e);
  }
}

// ---------- Darstellung ----------

function zeigen() {
  const leer = !eintraege.length;
  el.leer.hidden = !leer;
  el.arbeit.hidden = leer;
  uebersichtZeigen();
  el.karten.replaceChildren(...eintraege.map(karte));
}

/** Höchste Stufe einer Prüfung (für Status und Übersicht). */
function stufeVon(p: Pruefung): Stufe {
  return p.merkmale.some((m) => m.stufe === "deutlich") ? "deutlich" : p.merkmale.some((m) => m.stufe === "auffaellig") ? "auffaellig" : "unauffaellig";
}

function uebersichtZeigen() {
  const n = eintraege.length;
  const pruefe = eintraege.some((e) => e.status === "pruefe");
  const bereit = eintraege.filter((e) => e.status === "bereit");
  el.titel.textContent = pruefe ? `${plural(n, "Datei", "Dateien")} – wird geprüft …` : `${plural(n, "Datei", "Dateien")} geprüft`;
  const chips: HTMLElement[] = [];
  const chip = (text: string, klasse: string, ic?: Parameters<typeof icon>[0]) => chips.push(h("li", { class: `chip ${klasse}`.trim() }, ic ? sym(ic) : null, text));
  const deutlich = bereit.filter((e) => stufeVon(e.pruefung!) === "deutlich").length;
  const auff = bereit.filter((e) => stufeVon(e.pruefung!) === "auffaellig").length;
  const ok = bereit.filter((e) => stufeVon(e.pruefung!) === "unauffaellig").length;
  const nicht = eintraege.filter((e) => e.status === "nicht" || e.status === "fehler").length;
  if (deutlich) chip(`${plural(deutlich, "Datei", "Dateien")} mit deutlichen Spuren`, "chip--deutlich", "warnung");
  if (auff) chip(`${plural(auff, "Datei", "Dateien")} mit auffälligen Merkmalen`, "chip--warn", "ausrufe");
  if (ok) chip(`${plural(ok, "Datei", "Dateien")} unauffällig`, "chip--ok", "haken");
  if (nicht) chip(`${plural(nicht, "Datei", "Dateien")} nicht geprüft`, "");
  el.chips.replaceChildren(...chips);
  el.chips.hidden = !chips.length;
}

function statusChip(e: Eintrag): HTMLElement {
  switch (e.status) {
    case "pruefe": return h("span", { class: "status status--grau" }, "Wird geprüft …");
    case "nicht": return h("span", { class: "status status--grau" }, "Format nicht unterstützt");
    case "fehler": return h("span", { class: "status status--grau" }, "Nicht lesbar");
    default: {
      const p = e.pruefung!;
      const s = stufeVon(p);
      const auff = p.merkmale.filter((m) => m.stufe !== "unauffaellig").length;
      const text = s === "unauffaellig" ? "Unauffällig" : `${auff} von ${p.merkmale.length} auffällig`;
      return h("span", { class: `status status--${s}` }, sym(STUFE_ICON[s]), text);
    }
  }
}

function karte(e: Eintrag): HTMLElement {
  const p = e.pruefung;
  const meta = [p?.formatName, groesse(e.datei.size), p?.umfang].filter(Boolean).join(" · ");
  const klappbar = e.status === "bereit" && !!p;
  const inhaltId = `inhalt-${e.id}`;
  const kopf = h("button", { type: "button", class: "karte__kopf", "aria-expanded": klappbar ? String(e.offen) : undefined, "aria-controls": klappbar ? inhaltId : undefined, disabled: !klappbar, id: `kopf-${e.id}` },
    h("span", { class: "karte__typ" }, sym(p ? ART_ICON[p.art] : "unbekannt")),
    h("span", { class: "karte__titel" }, h("span", { class: "karte__name" }, e.datei.name), h("span", { class: "karte__meta" }, meta)),
    h("span", { class: "karte__status" }, statusChip(e), klappbar ? sym("pfeil", "icon pfeil") : null),
  );
  kopf.addEventListener("click", () => {
    e.offen = !e.offen;
    karteAktualisieren(e, `kopf-${e.id}`);
  });
  const kopfzeile = h("div", { class: "karte__kopfzeile" }, kopf);
  if (e.status !== "pruefe") {
    const weg = h("button", { type: "button", class: "karte__weg", "aria-label": `${e.datei.name} aus der Liste nehmen`, title: "Aus der Liste nehmen" }, sym("schliessen"));
    weg.addEventListener("click", () => {
      eintraege = eintraege.filter((x) => x !== e);
      zeigen();
      if (!eintraege.length) el.auswaehlen.focus();
      ansagen(`${e.datei.name} aus der Liste genommen.`);
    });
    kopfzeile.append(weg);
  }
  const s = p ? stufeVon(p) : undefined;
  const li = h("li", { class: `karte${s ? ` karte--${s}` : ""}${e.status === "nicht" || e.status === "fehler" ? " karte--grau" : ""}`, id: `karte-${e.id}`, "data-datei": e.datei.name, "data-stufe": s }, kopfzeile);
  let inhalt: HTMLElement | null = null;
  if (e.status === "nicht" || e.status === "fehler") inhalt = h("div", { class: "karte__inhalt" }, h("p", { class: "meldung" }, e.meldung));
  else if (p && e.offen) inhalt = pruefungInhalt(p);
  if (inhalt) {
    inhalt.id = inhaltId;
    li.append(inhalt);
  }
  return li;
}

/** Ersetzt eine Karte im DOM und stellt den Fokus wieder her. */
function karteAktualisieren(e: Eintrag, fokusId?: string) {
  const alt = document.getElementById(`karte-${e.id}`);
  const aktiv = fokusId ?? (document.activeElement && alt?.contains(document.activeElement) ? document.activeElement.id : "");
  if (alt) alt.replaceWith(karte(e));
  if (aktiv) document.getElementById(aktiv)?.focus();
  uebersichtZeigen();
}

function pruefungInhalt(p: Pruefung): HTMLElement {
  return h("div", { class: "karte__inhalt" },
    h("p", { class: "zusammenfassung" }, zusammenfassung(p)),
    ...p.hinweise.map((t) => h("p", { class: "meldung" }, t)),
    h("ol", { class: "merkmale" }, ...p.merkmale.map(merkmalZeile)),
  );
}

function merkmalZeile(m: Merkmal): HTMLElement {
  return h("li", { class: `merkmal merkmal--${m.stufe}`, "data-merkmal": m.id, "data-stufe": m.stufe },
    h("div", { class: "merkmal__kopf" },
      h("h3", { class: "merkmal__titel" }, m.titel),
      h("span", { class: `stufe stufe--${m.stufe}` }, sym(STUFE_ICON[m.stufe]), STUFE_TEXT[m.stufe]),
    ),
    h("p", { class: "merkmal__ergebnis" }, m.ergebnis),
    m.funde.length ? h("ul", { class: "funde" }, ...m.funde.map((f) => h("li", { class: `fund fund--${f.stufe}`, "data-stufe": f.stufe },
      h("p", { class: "fund__text" }, h("span", { class: "sr-only" }, `${STUFE_TEXT[f.stufe]}: `), f.text),
      h("p", { class: "fund__stelle" }, h("span", { class: "fund__etikett" }, "Fundstelle: "), f.fundstelle),
      h("p", { class: "fund__erklaerung" }, f.erklaerung),
    ))) : null,
  );
}

// ---------- Ereignisse ----------

function neuBeginnen() {
  eintraege = [];
  el.dateiwahl.value = "";
  zeigen();
}

el.auswaehlen.addEventListener("click", (ev) => { ev.stopPropagation(); el.dateiwahl.click(); });
el.ablage.addEventListener("click", () => el.dateiwahl.click());
el.weitere.addEventListener("click", () => el.dateiwahl.click());
el.dateiwahl.addEventListener("change", () => {
  const f = el.dateiwahl.files;
  if (f?.length) void hinzufuegen([...f]);
  el.dateiwahl.value = "";
});
el.neu.addEventListener("click", () => { neuBeginnen(); el.auswaehlen.focus(); ansagen("Neu begonnen. Bitte Dateien auswählen."); });

// Ziehen und Ablegen – im ganzen Fenster, damit eine verfehlte Ablage den Browser nicht die Datei öffnen lässt
let ziehTiefe = 0;
window.addEventListener("dragenter", (ev) => { if (ev.dataTransfer?.types.includes("Files")) { ziehTiefe++; el.ablage.classList.add("ablage--aktiv"); } });
window.addEventListener("dragleave", () => { ziehTiefe = Math.max(0, ziehTiefe - 1); if (!ziehTiefe) el.ablage.classList.remove("ablage--aktiv"); });
window.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types.includes("Files")) { ev.preventDefault(); ev.dataTransfer.dropEffect = "copy"; } });
window.addEventListener("drop", (ev) => {
  if (!ev.dataTransfer?.files.length) return;
  ev.preventDefault();
  ziehTiefe = 0;
  el.ablage.classList.remove("ablage--aktiv");
  void hinzufuegen([...ev.dataTransfer.files]);
});

zeigen();

// Gemeinsame Kopfleiste: Menüs, mitlaufende Leiste und Knopf „Nach oben“ (nur helles Erscheinungsbild)
kopfStarten();
