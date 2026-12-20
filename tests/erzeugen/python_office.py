# Erzeugt Präsentation und Tabelle mit python-pptx bzw. openpyxl – so, wie Skripte und
# KI-Umgebungen sie bauen. Je eine Stelle in „DejaVu Sans“.
# Aufruf: python python_office.py <Ziel.pptx> <Ziel.xlsx>
import sys

from openpyxl import Workbook
from openpyxl.styles import Font
from pptx import Presentation
from pptx.util import Pt

pptx_ziel, xlsx_ziel = sys.argv[1], sys.argv[2]

prs = Presentation()
for nr in range(1, 13):
    folie = prs.slides.add_slide(prs.slide_layouts[1])
    folie.shapes.title.text = f"Themenblock {nr}"
    rahmen = folie.placeholders[1].text_frame
    rahmen.text = f"Erster Punkt zum Themenblock {nr} mit einer kurzen Erläuterung für das Publikum."
    for punkt in range(2, 6):
        absatz = rahmen.add_paragraph()
        absatz.text = f"Weiterer Punkt {punkt} zum Themenblock {nr}, ebenfalls mit einer kurzen Erläuterung."
    lauf = rahmen.add_paragraph().add_run()
    lauf.text = "☐ erledigt"
    lauf.font.name = "DejaVu Sans"
    lauf.font.size = Pt(14)
prs.save(pptx_ziel)

wb = Workbook()
ws = wb.active
ws.title = "Auswertung"
ws.append(["Frage", "Antwort", "Erledigt"])
for zeile in range(1, 201):
    ws.append([f"Frage {zeile}", f"Antwort {zeile} mit etwas Text", "☐"])
ws["C2"].font = Font(name="DejaVu Sans")
ws["E1"] = "=SUM(1,2)"  # openpyxl speichert Formeln ohne Ergebnis
wb.save(xlsx_ziel)
