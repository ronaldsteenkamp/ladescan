# Meet hoe goed een AI-aanbieder van de Worker een map met echte foto's leest, tegen verwacht.json in die map.
# Gebruik:  powershell -ExecutionPolicy Bypass -File scripts\test-set.ps1 [-Map testbeelden\echt\set-18-12] [-Aanbieder gemini|workers-ai]
# Het toegangstoken wordt één keer verborgen gevraagd en niet getoond of bewaard.
# De uitslag komt ook in <map>\uitslag-<aanbieder>-<tijd>.json (zonder token, zonder foto's).
param(
  [string]$Map = (Join-Path $PSScriptRoot '..\testbeelden\echt\set-18-12'),
  [string]$Aanbieder = 'gemini',
  [string]$Worker = 'https://ladescan.ladescan-worker.workers.dev',
  # optioneel: bestand met het token (bijv. een tijdelijk testtoken), anders wordt het verborgen gevraagd
  [string]$TokenBestand = '',
  # seconden tussen foto's: het gratis niveau van Gemini laat maar een paar verzoeken per minuut toe
  [int]$Pauze = 12
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$Map = (Resolve-Path $Map).Path
$verwacht = Get-Content (Join-Path $Map 'verwacht.json') -Raw -Encoding UTF8 | ConvertFrom-Json

function Lees-Beeld([string]$pad) {
  # max. 1600 px, zoals de app ongeveer doet
  $bron = [System.Drawing.Image]::FromFile($pad)
  $schaal = [Math]::Min(1.0, 1600.0 / [Math]::Max($bron.Width, $bron.Height))
  $klein = [System.Drawing.Bitmap]::new([int]($bron.Width * $schaal), [int]($bron.Height * $schaal))
  $g = [System.Drawing.Graphics]::FromImage($klein)
  $g.DrawImage($bron, 0, 0, $klein.Width, $klein.Height)
  $ms = New-Object System.IO.MemoryStream
  $klein.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $g.Dispose(); $klein.Dispose(); $bron.Dispose()
  [Convert]::ToBase64String($ms.ToArray())
}

function Normaal([string]$s) { ($s + '').ToLower().Replace(',', '.') }

function Past($doos, $zoek) {
  $tekst = Normaal ("{0} {1} {2}" -f $doos.naam, $doos.sterkte, $doos.verpakking)
  foreach ($w in $zoek) { if (-not $tekst.Contains((Normaal $w))) { return $false } }
  $true
}

if ($TokenBestand) {
  $token = (Get-Content $TokenBestand -Raw).Trim()
} else {
  $geheim = Read-Host 'Toegangstoken' -AsSecureString
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($geheim))
}
$kop = @{ Authorization = "Bearer $token"; 'X-Aanbieder' = $Aanbieder }

$uitslagen = @()
$punten = 0; $maxPunten = 0
$eerste = $true
foreach ($f in $verwacht.fotos) {
  if (-not $eerste) { Start-Sleep -Seconds $Pauze }
  $eerste = $false
  $pad = Join-Path $Map $f.bestand
  $context = if ($f.taak -eq 'vak') { @{ nummers = @() } } else { @{} }
  $body = @{ taak = $f.taak; beeld = (Lees-Beeld $pad); context = $context } | ConvertTo-Json -Depth 5
  $start = Get-Date
  $r = $null; $fout = $null
  try {
    $r = Invoke-RestMethod -Method Post -Uri "$Worker/analyse" -Headers $kop -ContentType 'application/json' -Body $body
  } catch {
    $fout = "$([int]$_.Exception.Response.StatusCode) $($_.ErrorDetails.Message)"
    if ($fout -match '"code":"token"') { Write-Host 'Toegangstoken klopt niet; gestopt.' -ForegroundColor Red; exit 1 }
  }
  $sec = [Math]::Round(((Get-Date) - $start).TotalSeconds, 1)
  $regel = [ordered]@{ bestand = $f.bestand; taak = $f.taak; seconden = $sec; fout = $fout; problemen = @(); antwoord = $null }
  Write-Host ''
  Write-Host "== $($f.bestand) ($($f.taak), $sec s)" -ForegroundColor Cyan
  if ($fout) {
    Write-Host "   MISLUKT: $fout" -ForegroundColor Red
    $maxPunten += 1
    $regel.problemen += "mislukt: $fout"
    $uitslagen += [pscustomobject]$regel
    continue
  }
  $regel.antwoord = $r.antwoord
  if ($f.taak -eq 'strips') {
    $maxPunten += 1
    $n = $r.antwoord.totaal_gevuld
    if ($n -eq $f.gevuld) { $punten += 1; Write-Host "   goed: $n gevuld" -ForegroundColor Green }
    else { $regel.problemen += "gevuld $n, verwacht $($f.gevuld)"; Write-Host "   FOUT: $n gevuld, verwacht $($f.gevuld)" -ForegroundColor Yellow }
    $uitslagen += [pscustomobject]$regel
    continue
  }
  $dozen = @($r.antwoord.doosjes_zonder_code)
  Write-Host "   $($dozen.Count) doosjes gezien"
  foreach ($d in $dozen) { Write-Host ("     - {0} | {1} | {2} | elastiek {3} | zeker {4}" -f $d.naam, $d.sterkte, $d.verpakking, $d.elastiek, $d.zekerheid) -ForegroundColor DarkGray }
  $gebruikt = @{}
  foreach ($p in $f.producten) {
    $label = ($p.zoek -join ' ')
    $treffers = @($dozen | Where-Object { Past $_ $p.zoek })
    foreach ($t in $treffers) { $gebruikt[[array]::IndexOf($dozen, $t)] = $true }
    if (-not $p.optioneel) { $maxPunten += 1 }
    if ($treffers.Count -eq 0) {
      if (-not $p.optioneel) { $regel.problemen += "niet gevonden: $label"; Write-Host "   FOUT: niet gevonden: $label" -ForegroundColor Yellow }
      continue
    }
    $met = @($treffers | Where-Object { $_.elastiek }).Count
    $zonder = $treffers.Count - $met
    $ok = switch ($p.elastiek) {
      'ja' { $met -gt 0 }
      'nee' { $met -eq 0 }
      'beide' { $met -gt 0 -and $zonder -gt 0 }
      default { $true }
    }
    if ($ok) {
      if (-not $p.optioneel) { $punten += 1 }
      Write-Host "   goed: $label ($($treffers.Count)x, $met met elastiek)" -ForegroundColor Green
    } else {
      $regel.problemen += "elastiek fout bij $label (verwacht $($p.elastiek), gezien $met van $($treffers.Count))"
      Write-Host "   FOUT: elastiek bij $label - verwacht $($p.elastiek), gezien $met van $($treffers.Count)" -ForegroundColor Yellow
    }
  }
  for ($i = 0; $i -lt $dozen.Count; $i++) {
    if (-not $gebruikt[$i]) { $regel.problemen += "onbekend/verkeerd gelezen: $($dozen[$i].naam) $($dozen[$i].sterkte)" }
  }
  $uitslagen += [pscustomobject]$regel
}
$token = $null

$pct = if ($maxPunten) { [Math]::Round(100 * $punten / $maxPunten) } else { 0 }
Write-Host ''
Write-Host "Score $Aanbieder : $punten van $maxPunten ($pct%)" -ForegroundColor Cyan
$naam = "uitslag-$Aanbieder-$(Get-Date -Format 'yyyyMMdd-HHmm').json"
[ordered]@{ aanbieder = $Aanbieder; score = $punten; max = $maxPunten; procent = $pct; fotos = $uitslagen } |
  ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 (Join-Path $Map $naam)
Write-Host "Uitslag bewaard in $naam"
