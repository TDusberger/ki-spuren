# KI-Spuren-Check – Hinweise für Claude

Werkzeug für https://ki-spuren.dusberger.com. Vorlage für Technik, Aufbau, Design und Tests ist
`../metadaten` (dort nichts ändern). Details zu Merkmalen und Schwellen: README.md.

## Konventionen

- **Sprache:** Oberfläche, Code-Bezeichner, Kommentare, Commit-Nachrichten und Berichte auf Deutsch
  (Bezeichner ohne Umlaute, z. B. `pruefen`, `Merkmal`, `auffaellig`). Texte in Alltagssprache,
  Anrede „Sie“, deutsche Anführungszeichen „…“, Zahlen mit `toLocaleString("de-DE")`.
- **Alles lokal:** keine Netzwerkzugriffe, keine externen Ressourcen, kein Tracking, keine Cookies.
  CSP in `vercel.json` (connect-src 'none', kein unsafe-inline, kein data:/blob:) nicht lockern;
  `scripts/check-build.mjs` prüft das.
- **Keine Nutzerdaten über innerHTML** – DOM über `h()` in `src/main.ts`; Symbole nur aus `src/icons.ts`.
- **Prüfmodule** (`src/formate/`) ohne Browser-APIs außer TextEncoder/TextDecoder, damit sie in Node
  laufen. XML wird bewusst per Regex/Tag-Durchlauf gelesen, nicht mit DOMParser.
- **Ergebnisdarstellung:** drei Stufen (unauffällig / auffällig / deutlich auffällig), je Fund
  Fundstelle + genau ein Satz Erklärung. **Nie** Prozentzahlen oder „KI-Wahrscheinlichkeit“; der
  feste Hinweis (wie, nicht wer; Konverter; Offenlegung) bleibt. **Keine Funktion, die Werte
  fälscht** oder Dateien verändert – dafür verlinkt die Seite metadaten.dusberger.com.
- **Schwellen** immer relativ zum Umfang; ein neues Merkmal nur, wenn es belastbar ist (echtes Office
  schreibt es immer bzw. nie) und mit Testdatei aus echtem Office **und** aus einem Skript belegt.
- **Design** wie www.dusberger.com (Auftrag 10, Referenz `../dusberger-com/src/style.css`): Schieferblau #1F3A5F,
  Text #151A23/#394150, Nebentext #5D6574, Flächen #E8EDF3/#D5DEEA, Grund #F2F3F2, nur **helles Erscheinungsbild**
  (seit Auftrag 09 der Startseite kein Dunkelmodus mehr: kein `data-farbschema`, kein
  `farbschema.js`, kein `prefers-color-scheme`; prüft `scripts/check-build.mjs`). **Kopfleiste** (Logo
  „Schlüsselloch“, Marke „Dusberger · Tools“, „Werkzeuge ▾“, Quellcode → eigenes Repository, Über mich,
  Kontakt, helles Vollbild-Menü unter 1000 px, mitlaufend als schmale Glasleiste) kommt aus dem
  gemeinsamen Modul `src/gemeinsam/kopf/` – Kopie aus `../dusberger-com/gemeinsam/kopf`
  (`npm run kopf-verteilen` dort), hier **nie von Hand ändern** (Prüfsumme in Build und Test);
  Änderungswünsche dort umsetzen, lokale Ergänzungen nur im eigenen CSS. Fußzeile: © Jahr Thorsten
  Dusberger, Satz „Verarbeitung lokal …“, Lizenzen, Impressum, Datenschutz. Inhaltsbreite wächst bis
  1600 px. Schriften lokal (Überschriften und Marke in Outfit 300/500,
  alles andere Inter 400/500/600), Zielgrößen ≥ 44 px, Kontrast ≥ 4,5:1.

## Tests

- `npm test` muss grün sein (Build, Build-Prüfung, vercel.json, Kern, Oberfläche mit Edge headless).
- Testdateien nur frisch erzeugen (`tests/fixtures.mjs`, `tests/office.ps1`, `tests/erzeugen/`),
  **nie echte Dokumente** von Thorsten verwenden. Temporäres nur unter `tests/.tmp` (gitignored).
- `tests/office.ps1` beendet nur selbst gestartete Office-Instanzen; laufende Office-Programme und
  geöffnete Dokumente des Nutzers nie anfassen. In Windows PowerShell 5.1 sind Variablennamen nicht
  groß/klein-sensitiv (`$ue` = `$Ue`); Umlaute im Skript als `[char]`-Codes.
- Python-Testgeneratoren brauchen `pip install python-docx python-pptx openpyxl`.

## Git und Deployment

- Nicht auf `main` pushen, kein Force-Push, kein Produktions-Deployment (`vercel --prod`, `promote`).
  Arbeit auf Feature-Branches; Pushes erzeugen Vorschau-Deployments.
- Berichte nach `docs/berichte/`.
