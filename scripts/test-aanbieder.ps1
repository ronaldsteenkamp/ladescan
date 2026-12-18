# Test of een AI-aanbieder van de Worker werkt, met een echte ladefoto.
# Gebruik:  powershell -ExecutionPolicy Bypass -File scripts\test-aanbieder.ps1 [-Aanbieder gemini|workers-ai] [-Foto pad.jpg]
# Het toegangstoken wordt verborgen gevraagd en niet getoond of bewaard.
param(
  [string]$Aanbieder = 'gemini',
  [string]$Foto = (Join-Path $PSScriptRoot '..\testbeelden\echt\lade1.jpg'),
  [string]$Worker = 'https://ladescan.ladescan-worker.workers.dev'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

# foto verkleinen tot max. 1600 px (zoals de app ongeveer doet) en als base64-JPEG
$bron = [System.Drawing.Image]::FromFile((Resolve-Path $Foto))
$schaal = [Math]::Min(1, 1600 / [Math]::Max($bron.Width, $bron.Height))
$klein = New-Object System.Drawing.Bitmap([int]($bron.Width * $schaal)), ([int]($bron.Height * $schaal))
$g = [System.Drawing.Graphics]::FromImage($klein)
$g.DrawImage($bron, 0, 0, $klein.Width, $klein.Height)
$ms = New-Object System.IO.MemoryStream
$klein.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$beeld = [Convert]::ToBase64String($ms.ToArray())
$g.Dispose(); $klein.Dispose(); $bron.Dispose()

$geheim = Read-Host 'Toegangstoken' -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($geheim))

$body = @{ taak = 'vak'; beeld = $beeld; context = @{ nummers = @() } } | ConvertTo-Json -Depth 5
$kop = @{ Authorization = "Bearer $token"; 'X-Aanbieder' = $Aanbieder }
$start = Get-Date
try {
  $r = Invoke-RestMethod -Method Post -Uri "$Worker/analyse" -Headers $kop -ContentType 'application/json' -Body $body
} catch {
  $tekst = $_.ErrorDetails.Message
  Write-Host "MISLUKT ($([int]$_.Exception.Response.StatusCode)): $tekst" -ForegroundColor Red
  exit 1
} finally {
  $token = $null
}
$sec = [Math]::Round(((Get-Date) - $start).TotalSeconds, 1)
Write-Host "OK in $sec s - model: $($r.model), pogingen: $($r.pogingen), tokens in/uit: $($r.gebruik.input_tokens)/$($r.gebruik.output_tokens)" -ForegroundColor Green
$dozen = $r.antwoord.doosjes_zonder_code
Write-Host "$($dozen.Count) doosjes gezien:"
$dozen | ForEach-Object { Write-Host ("  - {0} {1} {2}  elastiek: {3}  zekerheid: {4}" -f $_.naam, $_.sterkte, $_.verpakking, $_.elastiek, $_.zekerheid) }
if ($r.antwoord.opmerking) { Write-Host "Opmerking: $($r.antwoord.opmerking)" }
