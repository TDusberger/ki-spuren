// Symbole als Inline-SVG (24er-Raster, Strich 1,8, runde Enden – Stil wie auf www.dusberger.com).
// Keine style-Attribute (CSP), Farbe über currentColor.
import type { Art, Stufe } from "./modell.ts";

const PFADE = {
  hochladen: '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  schild: '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 9.5 4-1.2 7-5 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  dokument: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 16.5h7"/>',
  tabelle: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
  praesentation: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M7 12l3-3 2 2 4-4"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M8.5 17v-4h1.5a1.25 1.25 0 0 1 0 2.5H8.5"/><path d="M13 13v4h1a2 2 0 0 0 0-4h-1Z"/>',
  unbekannt: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M10 12.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2"/><path d="M12 18h.01"/>',
  pfeil: '<path d="m9 6 6 6-6 6"/>',
  warnung: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  ausrufe: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.2h.01"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  haken: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  schliessen: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  schloss: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2"/>',
} as const;

export type IconName = keyof typeof PFADE;

export function icon(name: IconName, klasse = "icon"): string {
  return `<svg class="${klasse}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PFADE[name]}</svg>`;
}

export const ART_ICON: Record<Art, IconName> = { dokument: "dokument", tabelle: "tabelle", praesentation: "praesentation", pdf: "pdf" };
export const STUFE_ICON: Record<Stufe, IconName> = { unauffaellig: "haken", auffaellig: "ausrufe", deutlich: "warnung" };

// Logo „Schlüsselloch“ und Hell/Dunkel-Symbole kommen aus der gemeinsamen Kopfleiste (src/gemeinsam/kopf).
