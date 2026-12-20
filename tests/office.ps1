# Erzeugt Testdateien mit echtem Microsoft Office per COM (unsichtbar, keine Rueckfragen, Makros aus):
#   word-normal.docx        gewoehnliches Dokument mit Formatvorlagen (Ueberschriften, Text, Liste)
#   word-dejavu.docx        wie oben, Ankreuzkaestchen und ein Absatz in "DejaVu Sans", einer in "Liberation Serif"
#   word-normal.pdf         word-normal als PDF exportiert (Word "Speichern unter PDF")
#   skript-in-word.docx     eine per Skript erzeugte Datei (-Skriptdatei), in Word geoeffnet und neu gespeichert
#   powerpoint-normal.pptx  kleine Praesentation
#   excel-normal.xlsx       kleine Tabelle
# Meldet je Datei eine JSON-Zeile { datei, ok, fehler }.
# Word und Excel laufen in eigenen, von diesem Skript gestarteten Instanzen; nur diese werden beendet.
# PowerPoint (nur eine Instanz moeglich) wird nur beendet, wenn es vorher nicht lief.
# Bereits geoeffnete Office-Dokumente des Nutzers bleiben unberuehrt. Muster: tests/office.ps1 in ../metadaten.
#
# Aufruf: powershell -File tests/office.ps1 -Ziel <Ordner> [-Skriptdatei <docx>]
param([Parameter(Mandatory = $true)][string]$Ziel, [string]$Skriptdatei = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
$Ziel = (Resolve-Path -LiteralPath $Ziel).Path

function Zeile($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)) }

function Starte-Instanz([string]$progId, [string]$prozess) {
  $vorher = @(Get-Process $prozess -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $app = New-Object -ComObject $progId
  Start-Sleep -Milliseconds 300
  $neu = @(Get-Process $prozess -ErrorAction SilentlyContinue | Where-Object { $vorher -notcontains $_.Id } | ForEach-Object { $_.Id })
  return @{ app = $app; pids = $neu }
}

function Beende-Instanz($inst, [scriptblock]$quit) {
  if (-not $inst) { return }
  try { & $quit $inst.app } catch { }
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($inst.app) } catch { }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  foreach ($id in $inst.pids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p -and -not $p.WaitForExit(8000)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  }
}

# Ohne BOM liest Windows PowerShell 5.1 das Skript als ANSI - Umlaute daher als Zeichencodes
$ae = [char]0xE4; $oe = [char]0xF6; $ue = [char]0xFC; $sz = [char]0xDF   # Variablennamen sind nicht gross/klein-sensitiv
$KAESTCHEN = [string][char]0x2610

function Schritt([string]$name, [scriptblock]$tun) {
  $e = [ordered]@{ datei = $name; ok = $false; fehler = '' }
  try { & $tun (Join-Path $Ziel $name); $e.ok = $true }
  catch { $e.fehler = ($_.Exception.Message -replace '\s+', ' ').Trim() }
  Zeile $e
}

# ---------- Word ----------
$wordInst = Starte-Instanz 'Word.Application' 'WINWORD'
$word = $wordInst.app
try {
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3

  function Absatz($doc, [string]$text, [int]$stil, [string]$schrift = '') {
    $doc.Content.InsertParagraphAfter()
    $p = $doc.Paragraphs.Item($doc.Paragraphs.Count)
    $p.Range.Text = $text
    $p = $doc.Paragraphs.Item($doc.Paragraphs.Count)
    $p.Range.Style = $doc.Styles.Item([ref]$stil)
    if ($schrift) { $p.Range.Font.Name = $schrift }
  }

  function Protokoll([bool]$dejavu) {
    $doc = $word.Documents.Add()
    $doc.Paragraphs.Item(1).Range.Text = "Protokoll der Arbeitsgruppe Gartenpflege"
    $h1 = -2; $doc.Paragraphs.Item(1).Range.Style = $doc.Styles.Item([ref]$h1)
    Absatz $doc "Die Arbeitsgruppe hat sich am Dienstag getroffen und die n${ae}chsten Schritte f${ue}r das Fr${ue}hjahr besprochen. Die Beete am Eingang werden neu angelegt, die Hecke wird im M${ae}rz geschnitten." -1
    Absatz $doc "Teilnehmende" -3
    Absatz $doc "Anwesend waren f${ue}nf Mitglieder. Zwei weitere haben sich vorab entschuldigt und ihre Vorschl${ae}ge schriftlich eingereicht." -1
    Absatz $doc "Beschl${ue}sse" -3
    Absatz $doc "Neue Staudenmischung f${ue}r das Hauptbeet bestellen." -49
    Absatz $doc "Kompostplatz hinter dem Schuppen vergr${oe}${sz}ern." -49
    Absatz $doc "Wasserfass an der Regenrinne anschlie${sz}en." -49
    Absatz $doc "Die Kosten bleiben im Rahmen des Jahresbudgets. Das n${ae}chste Treffen findet nach Ostern statt; die Einladung folgt per E-Mail." -1
    Absatz $doc "R${ue}ckmeldung" -3
    if ($dejavu) {
      Absatz $doc "Teilnahme am n${ae}chsten Treffen:  $KAESTCHEN ja   $KAESTCHEN nein" -1 'DejaVu Sans'
      Absatz $doc "Ich ${ue}bernehme eine Aufgabe:  $KAESTCHEN ja   $KAESTCHEN nein" -1 'DejaVu Sans'
      Absatz $doc "Hinweise zur Anmeldung stehen im Aushang am Vereinsheim." -1 'Liberation Serif'
    } else {
      Absatz $doc "Bitte geben Sie bis Monatsende Bescheid, ob Sie am n${ae}chsten Treffen teilnehmen." -1
    }
    return $doc
  }

  Schritt 'word-normal.docx' {
    param($pfad)
    $doc = Protokoll $false
    $doc.SaveAs2([string]$pfad, 16)                            # wdFormatXMLDocument
    $doc.ExportAsFixedFormat([string](Join-Path $Ziel 'word-normal.pdf'), 17)   # wdExportFormatPDF
    $doc.Close(0)
  }
  Schritt 'word-dejavu.docx' {
    param($pfad)
    $doc = Protokoll $true
    $doc.SaveAs2([string]$pfad, 16)
    $doc.Close(0)
  }
  if ($Skriptdatei) {
    Schritt 'skript-in-word.docx' {
      param($pfad)
      $doc = $word.Documents.Open([string](Resolve-Path -LiteralPath $Skriptdatei).Path, $false, $false, $false)
      $doc.SaveAs2([string]$pfad, 16)
      $doc.Close(0)
    }
  }
}
finally { Beende-Instanz $wordInst { param($a) $a.Quit() } }

# ---------- PowerPoint ----------
$ppLiefVorher = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
$ppInst = $null
try {
  $ppInst = Starte-Instanz 'PowerPoint.Application' 'POWERPNT'
  $pp = $ppInst.app
  $pp.DisplayAlerts = 1
  Schritt 'powerpoint-normal.pptx' {
    param($pfad)
    $pres = $pp.Presentations.Add(0)                           # ohne Fenster
    $s = $pres.Slides.Add(1, 1)                                # ppLayoutTitle
    $s.Shapes.Item(1).TextFrame.TextRange.Text = "Jahresplanung Gartenpflege"
    $s.Shapes.Item(2).TextFrame.TextRange.Text = "Arbeitsgruppe, Fr${ue}hjahr"
    $s = $pres.Slides.Add(2, 2)                                # ppLayoutText
    $s.Shapes.Item(1).TextFrame.TextRange.Text = "Beschl${ue}sse"
    $s.Shapes.Item(2).TextFrame.TextRange.Text = "Neue Stauden f${ue}r das Hauptbeet`rKompostplatz vergr${oe}${sz}ern`rWasserfass anschlie${sz}en"
    $pres.SaveAs([string]$pfad, 24)                            # ppSaveAsOpenXMLPresentation
    $pres.Close()
  }
}
finally {
  if ($ppInst) {
    if (-not $ppLiefVorher -and $ppInst.pids.Count) { Beende-Instanz $ppInst { param($a) if ($a.Presentations.Count -eq 0) { $a.Quit() } } }
    else { try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ppInst.app) } catch { } }
  }
}

# ---------- Excel ----------
$excelInst = Starte-Instanz 'Excel.Application' 'EXCEL'
try {
  $excel = $excelInst.app
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  Schritt 'excel-normal.xlsx' {
    param($pfad)
    $wb = $excel.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $ws.Range('A1').Value2 = 'Aufgabe'
    $ws.Range('B1').Value2 = 'Kosten'
    $ws.Range('A2').Value2 = "Stauden f${ue}r das Hauptbeet"
    $ws.Range('B2').Value2 = 120
    $ws.Range('A3').Value2 = 'Wasserfass'
    $ws.Range('B3').Value2 = 45
    $ws.Range('B4').Formula = '=SUM(B2:B3)'
    $wb.SaveAs([string]$pfad, 51)                              # xlOpenXMLWorkbook
    $wb.Close($false)
  }
}
finally { Beende-Instanz $excelInst { param($a) $a.Quit() } }
[GC]::Collect(); [GC]::WaitForPendingFinalizers()
