# Cuts a plain circle out of a Special Energy card picture and makes its round icon (no rim, no effects).
#   powershell -NoProfile -ExecutionPolicy Bypass -File cut-special-energy-icon.ps1 -Set TWM -Number 166 -Name "Boomerang Energy"
# The circle is in pixels on the 460x640 Limitless picture (LG size). The default is the rule:
# centred on the art window (x 18-440, y 88-409), 8 px below its middle, radius 154 (0.48 x art height).
# Pass -Cx -Cy -R to change it for one card. Matched to the game's own icons:
#   Legacy Energy    TWM 167: 227 252 r151
#   Boomerang Energy TWM 166: 236 260 r158
# Writes public/img/energy/<name-slug>.svg and adds the card to ENERGY_ICONS in public/energy-icons.js.
param(
  [Parameter(Mandatory)][string]$Set,
  [Parameter(Mandatory)][string]$Number,
  [Parameter(Mandatory)][string]$Name,
  [double]$Cx = 231,
  [double]$Cy = 257,
  [double]$R = 154,
  [string]$Url = ''
)
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$slug = ($Name.ToLower() -replace "['’]", '' -replace '[^a-z0-9]+', '-').Trim('-')
if (-not $Url) { $Url = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/$Set/${Set}_${Number}_R_EN_LG.png" }
$file = Join-Path $env:TEMP "tcg-se-$slug.png"
Invoke-WebRequest $Url -OutFile $file
$src = New-Object System.Drawing.Bitmap $file
$S = 192
$bmp = New-Object System.Drawing.Bitmap $S, $S
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$srcRect = New-Object System.Drawing.RectangleF ([float]($Cx - $R)), ([float]($Cy - $R)), ([float](2 * $R)), ([float](2 * $R))
$g.DrawImage($src, (New-Object System.Drawing.RectangleF 0, 0, $S, $S), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose(); $src.Dispose()
$ms = New-Object IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
$b64 = [Convert]::ToBase64String($ms.ToArray())
$svg = @"
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64">
  <!-- $Name, circle cut from $Set $Number by cut-special-energy-icon.ps1 (centre $Cx,$Cy r $R). -->
  <defs><clipPath id="c"><circle cx="32" cy="32" r="32"/></clipPath></defs>
  <image width="64" height="64" clip-path="url(#c)" href="data:image/png;base64,$b64"/>
</svg>
"@
$out = Join-Path $PSScriptRoot "public/img/energy/$slug.svg"
[IO.File]::WriteAllText($out, $svg.Replace("`r`n", "`n"))
$js = Join-Path $PSScriptRoot 'public/energy-icons.js'
$t = [IO.File]::ReadAllText($js)
$key = '"' + $Name + '"'
if (-not $t.Contains($key)) {
  $t = $t.Replace("export const ENERGY_ICONS = {`n", "export const ENERGY_ICONS = {`n  ${key}: 'img/energy/$slug.svg',`n")
  [IO.File]::WriteAllText($js, $t)
}
Write-Output "$Name -> public/img/energy/$slug.svg (centre $Cx,$Cy r $R)"
