# KI-Spuren-Check

Zum Ausprobieren: [ki-spuren.dusberger.com](https://ki-spuren.dusberger.com) – weitere Werkzeuge finden Sie auf [www.dusberger.com](https://www.dusberger.com).

Freies Web-Werkzeug für **https://ki-spuren.dusberger.com**, Teil der Werkzeugsammlung auf www.dusberger.com.
Es prüft Word-, PowerPoint-, Excel-Dateien und PDFs auf technische Spuren einer automatischen
Erzeugung – durch Skripte, KI-Umgebungen, Programmbibliotheken oder Konverter.

**Alles läuft lokal im Browser.** Dateien werden nur gelesen, nichts wird übertragen, kein Tracking,
keine Cookies. Es gibt keine KI und keine Prüfung des Textinhalts – geprüft wird, wie die Datei
technisch aufgebaut ist. Das Werkzeug ändert keine Datei; zum Entfernen von Metadaten verweist es auf
https://metadaten.dusberger.com. Werte zu fälschen (Bearbeitungszeit, Autor …) ist bewusst nicht vorgesehen.

Anlass: Ein Word-Fragebogen wurde allein über die Datei als skripterzeugt erkannt (erstellt und
geändert in derselben Minute, Bearbeitungszeit 0, 2 Revisionen, Tausende Absätze mit derselben rsid,
Ankreuzkästchen in „DejaVu Sans“, fremde Vorlage).

## Ergebnis

Je Datei eine Karte mit einer Zusammenfassung in Worten („7 von 8 Merkmalen auffällig, davon 6
deutlich.“) und der Liste der Merkmale. Jedes Merkmal hat eine von drei Stufen – **unauffällig /
auffällig / deutlich auffällig** – und je Fund die Fundstelle (Teil der Datei, Feld, bei Schriften
Absatz mit Textanfang und Überschrift) und einen Satz Erklärung. **Keine Prozentzahl, keine
„KI-Wahrscheinlichkeit“.** Fester Hinweis: Die Merkmale zeigen, wie eine Datei erzeugt wurde, nicht,
wer den Text geschrieben hat; auch Konverter hinterlassen Spuren; Entfernen von Spuren ersetzt keine
Offenlegungspflicht.

## Merkmale

Grundsatz: Zeit- und Mengenangaben sind nur **im Verhältnis zum Umfang** auffällig. Eine kurze
Notiz, in einer Minute geschrieben und gespeichert, ist normal; 2.000 Wörter in derselben Minute nicht.
Schwellen stehen als Konstanten in `src/formate/ooxml.ts` und `src/formate/docx.ts`.

| Merkmal (Word) | auffällig | deutlich |
|---|---|---|
| 1 Zeitstempel (`core.xml`) | erstellt = geändert in derselben Minute ab 300 Wörtern; geändert vor erstellt; Zeiten fehlen; Revision ≤ 2 ab 2.000 Wörtern | dasselbe ab 1.000 Wörtern; feste Vorlagenzeit von python-docx/python-pptx |
| 2 Bearbeitungszeit (`app.xml` TotalTime) | 0 Minuten ab 300 Wörtern; > 500 Wörter/Minute ab 1.000 Wörtern; fehlt | 0 Minuten ab 1.000 Wörtern |
| 3 Programm und Ersteller | anderes Programm (LibreOffice, Google, WPS …); kein Programm; Ersteller und „zuletzt von“ leer; Wortzahl 0 bei Text | Standardeintrag einer Bibliothek (python-docx, docx/npm „Un-named“, openpyxl, Apache POI, Aspose, PHPWord …) oder Name eines KI-Dienstes |
| 4 Vorlage (`Template`, `w:attachedTemplate`) | andere als Normal.dotm | – |
| 5 Sitzungskennungen (rsid) | ab 50 Absätzen: ≥ 95 % aus einer Sitzung | ab 500 Absätzen dasselbe; ab 10 Absätzen: ≤ 10 % mit rsid |
| 6 Absatz-IDs (`w14:paraId`) | 10–90 % fehlen; keine Dokumentkennung | ≥ 90 % fehlen (Word ≥ 2010 schreibt sie in selbst erstellten Dokumenten immer, auch im Kompatibilitätsmodus 2007 – geprüft) |
| 7 Schriften (Läufe, Kopf-/Fußzeilen, Fußnoten, Schrifttabelle, Formatvorlagen) | Linux-/freie Schrift nur hinterlegt | im Text verwendet (DejaVu, Liberation, Noto, Ubuntu, FreeSans, Carlito, Caladea …), Ankreuzkästchen eigens genannt |
| 8 Programmatische Formatierung | ab 50 Textstücken ≥ 90 % direkt formatiert; ab 50 Absätzen ≥ 90 % mit identischem, direkt gesetztem Abstand | – (auch Menschen formatieren so) |

**PowerPoint:** Zeitstempel, Bearbeitungszeit, Programm (dazu „0 Folien“ bei vorhandenen Folien),
Vorlage, **Folien-IDs** (`p14:creationId`, schreibt PowerPoint ab 2010 an jede Folie), Schriften.
**Excel:** Zeitstempel, Programm, **Zellinhalte** (Excel speichert Text nie als `inlineStr` und zu
jeder Formel ein Ergebnis), Schriften (über Zellformate, Fundstelle „Tabelle „…“, Zelle C2“).
Excel führt keine verwertbare Bearbeitungszeit. **PDF:** Programm und Erzeuger (Creator/Producer aus
Dokumentinfo und XMP; Skriptbibliotheken wie pdf-lib, jsPDF, ReportLab, wkhtmltopdf … deutlich,
Konverter wie LibreOffice, Skia, Ghostscript auffällig), Schriften (freie Schriften deutlich, nur
nicht eingebettete Standardschriften auffällig), Dokumentangaben (Erstellungsdatum fehlt). Objekt-
und Metadaten-Streams werden entpackt, Seiteninhalte nicht. Verschlüsselte PDFs werden abgelehnt.

## Grenzen

- Wer Metadaten entfernt (auch mit metadaten.dusberger.com), erzeugt selbst „auffällige“ Merkmale
  (fehlende Bearbeitungszeit, leere Namen) – aber keine deutlichen.
- Wird eine Skriptdatei in Word geöffnet und gespeichert, ergänzt Word die Absatz-IDs nur manchmal
  (beim sofortigen Speichern beobachtet: mal alle, mal keine). Fehlen sie, bleibt „Absatz-IDs“
  deutlich; in jedem Fall bleiben Zeitstempel, Bearbeitungszeit, rsid-Verteilung und Schriften als
  Spuren (genau das Muster des Anlasses).
- Ältere Formate (.doc, .xls, .ppt), RTF, OpenDocument: nicht unterstützt, mit Meldung.
- Dateien über 500 MB werden abgewiesen; alles wird im Arbeitsspeicher verarbeitet.

## Aufbau

```
index.html                Seitengerüst (Platzhalter Kopfleiste, leer/Ergebnis, fester Hinweis, Fußzeile)
src/main.ts               Oberfläche und Ablauf (ohne innerHTML für Nutzerdaten)
src/modell.ts             Stufe, Fund, Merkmal, Prüfung, Zusammenfassung in Worten
src/formate/index.ts      Erkennung am Inhalt, Zuordnung zur Prüfung
src/formate/ooxml.ts      Paket, core/app, Programmsignaturen, freie Schriften, gemeinsame Merkmale
src/formate/docx.ts       Word: Absatz-Scanner (rsid, paraId, Schriften je Lauf, Überschriften), Merkmale 5, 6, 8
src/formate/pptx.ts, xlsx.ts, pdf.ts
src/formate/xml.ts, bytes.ts   Helfer (aus ../metadaten übernommen)
src/gemeinsam/kopf/       Gemeinsame Kopfleiste aller Seiten (Logo, „Werkzeuge ▾“, Über mich, Kontakt, Hell/Dunkel,
                          Vollbild-Menü; mitlaufend: beim Herunterscrollen aus-, beim Hochscrollen eingeblendet;
                          Knopf „Nach oben“ nach mehr als einer Fensterhöhe). Kopie aus ../dusberger-com („npm run kopf-verteilen“) – hier NICHT
                          ändern; PRUEFSUMME.txt wird in Build und Test geprüft
public/farbschema.js      = src/gemeinsam/kopf/farbschema.js: gespeicherte Wahl Hell/Dunkel vor dem CSS setzen
src/icons.ts, src/style.css    wie ../metadaten (Petrol & Kupfer, Standard dunkel, hell über den Schalter, Schriften lokal)
vite.config.ts            Build; Kopfleiste, Jahr, Symbole und Lizenztexte in index.html
scripts/check-build.mjs   dist/: keine externen Ressourcen, CSP-tauglich, genau ein Skript, keine Download-Funktion
vercel.json               Header, CSP (connect-src 'none'), Cache-Regeln – identisch zu ../metadaten
tests/                    siehe unten
```

Einzige ausgelieferte Bibliothek: **fflate** (ZIP und komprimierte PDF-Daten lesen). Die
Prüfmodule nutzen keine Browser-APIs außer TextEncoder/TextDecoder und laufen auch in Node.

## Entwickeln und testen

```
npm install
pip install python-docx python-pptx openpyxl   # nur für die Testdateien
npm run dev        # Entwicklungsserver (ohne die Header aus vercel.json)
npm run build      # tsc + vite build + Build-Prüfung → dist/
npm run preview    # dist/ mit den Headern aus vercel.json: http://127.0.0.1:4173/
npm test           # baut und führt alle Tests aus (Windows, Edge, Microsoft Office)
```

`npm test` hat fünf Gruppen:

- **vercel.json:** Build-Einstellungen, CSP, Sicherheits-Header, Cache-Regeln für jede Datei in `dist/`.
- **Kern (Node):** Testdateien entstehen frisch in `tests/fixtures.mjs`: (a) echtes Word, PowerPoint,
  Excel und Word-PDF per COM (`tests/office.ps1`), (b) python-docx, npm `docx`, python-pptx,
  openpyxl, pdf-lib (`tests/erzeugen/`), (c) Word-Datei mit DejaVu Sans/Liberation Serif, (d)
  python-docx-Datei in Word geöffnet und neu gespeichert, dazu Varianten (fremde Vorlage,
  LibreOffice, Angaben entfernt), eine Datei mit 13.000 Absätzen und Gegenproben. Vorab prüfen
  eigene Leser, dass die Testdateien die behaupteten Spuren wirklich tragen.
- **Gemeinsame Kopfleiste:** Prüfsumme der Kopie `src/gemeinsam/kopf` (mit Gegenprobe), Logo,
  Aufklappmenü „Werkzeuge“ mit allen Kategorien und diesem Werkzeug als aktuell (`aria-current="page"`),
  „Über mich“/„Kontakt“ auf www.dusberger.com, keine Sprachwahl, Escape/Klick außerhalb, unter 1000 px nur
  Logo und „Menü“ mit Vollbild-Menü (Hell/Dunkel, Fokusfalle), keine CSP-Verstöße und externen Anfragen.
- **Oberfläche (Edge headless):** über `tests/vercel-server.mjs` mit den Headern aus `vercel.json`.
  Ganzer Ablauf mit Klicks und Ziehen/Ablegen, Texte, Stufen, Fundstellen, Hinweis und Links; keine
  CSP-Verstöße, keine externen Anfragen, keine Konsolenfehler; Kontrast, Zielgrößen ≥ 44 px, kein
  Überlauf bei 375–3840 px; Standard dunkel unabhängig vom System (vollständig, Kontrast in beiden
  Schemata, auch mit geöffneten Menüs), Schalter Hell/Dunkel mit gespeicherter Wahl, kein Aufblitzen,
  ohne JavaScript dunkel, Logo, Fokusring, Fußzeile.
  Screenshots unter `tests/.tmp/screenshots`.
- **Feinheiten (Auftrag 08, `tests/feinheiten.test.mjs`):** Fußzeile bei kurzem Inhalt am unteren
  Fensterrand, bei langem am Seitenende; mitlaufende Kopfleiste mit Ergebnis aus Testdateien (aus- und
  eingeblendet, deckend mit Trennlinie, bleibt bei offenem Menü und bei Fokus, kein Layout-Sprung,
  nichts liegt darüber); Knopf „Nach oben“ (Schwellwert, Fokus auf den Logo-Link, Abstand zum Rand,
  Kontrast, nicht über dem Vollbild-Menü, verdeckt am Seitenende nichts), reduced motion, ohne JavaScript
  nicht fixiert; Aufklappmenü deckend; Name unter 430 px ohne Abschneiden; geplante Werkzeuge neutral grau.

Ohne Microsoft Office: `KI_SPUREN_OHNE_OFFICE=1` überspringt die Office-Testdateien.
`tests/office.ps1` startet eigene, unsichtbare Instanzen und beendet nur diese; geöffnete Dokumente
des Nutzers bleiben unberührt.

## Veröffentlichen auf Vercel (ki-spuren.dusberger.com)

Eigenes Vercel-Projekt `ki-spuren` wie bei metadaten.dusberger.com: Framework „Other“, Region
`fra1`, Build `npm run build`, Ausgabe `dist`, Node 24, Produktionsbranch `main`. Domain
`ki-spuren.dusberger.com` per CNAME. Prüfen nach dem Deployment:

```
curl.exe -sI https://ki-spuren.dusberger.com/
```

Erwartet: `content-security-policy` wie in `vercel.json`, `strict-transport-security`,
`x-frame-options: DENY`, `cache-control: no-cache` für `/`.

## Lizenz und Haftung

Der eigene Quellcode dieses Werkzeugs steht unter der **MIT-Lizenz** (siehe [LICENSE](LICENSE)),
Copyright 2026 Thorsten Dusberger.

- Das Werkzeug wird **kostenlos** und **ohne Gewähr** bereitgestellt – ohne Zusicherung, dass es
  fehlerfrei ist oder für einen bestimmten Zweck taugt (siehe LICENSE).
- Es wird **nicht kommerziell** und außerhalb einer Geschäftstätigkeit bereitgestellt: keine
  Bezahlung, keine Werbung, kein Tracking, keine Gegenleistung in Form von Daten.
- Fremdbestandteile behalten ihre eigenen Lizenzen; die Texte stehen im Repository und in der
  ausgelieferten Seite unter „Lizenzen“:
  - fflate (MIT) – Lizenztext wird beim Build aus `node_modules` in die Seite übernommen.
  - Schriften Inter und Source Serif 4 – SIL Open Font License 1.1 (`src/fonts/OFL-*.txt`).
