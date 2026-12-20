# Erzeugt einen Fragebogen mit python-docx – so, wie ein Skript oder eine KI-Umgebung ihn baut:
# viele gleichförmige Absätze, Ankreuzkästchen in „DejaVu Sans“, direkte Formatierung an jedem Lauf.
# Aufruf: python python_docx.py <Zieldatei>
import sys

from docx import Document
from docx.shared import Pt

ziel = sys.argv[1]
doc = Document()
doc.add_heading("Fragebogen zur Zufriedenheit mit dem Vereinsangebot", level=1)
for abschnitt in range(1, 13):
    doc.add_heading(f"Abschnitt {abschnitt}: Themenblock {abschnitt}", level=2)
    for frage in range(1, 26):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(6)
        r = p.add_run(f"{abschnitt}.{frage} Wie zufrieden sind Sie mit dem Angebot Nummer {frage} in diesem Bereich? "
                      "Bitte kreuzen Sie die zutreffende Antwort an und ergänzen Sie bei Bedarf einen kurzen Kommentar.")
        r.font.name = "Calibri"
        r.font.size = Pt(11)
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(6)
        for antwort in ("sehr zufrieden", "zufrieden", "weniger zufrieden", "unzufrieden"):
            k = p.add_run("☐ ")
            k.font.name = "DejaVu Sans"
            k.font.size = Pt(11)
            t = p.add_run(antwort + "   ")
            t.font.name = "Calibri"
            t.font.size = Pt(11)
doc.add_paragraph("Vielen Dank für Ihre Teilnahme.")
doc.save(ziel)
