# Cuts the round Energy orb out of a Special Energy card picture and makes its icon.
#   .\cut-special-energy-icon.ps1 -Set TWM -Number 167 -Name "Legacy Energy" -Cx 184 -Cy 244 -R 111
# Cx, Cy, R: a rough guess of the orb's centre and radius on the 460x640 Limitless picture (LG size).
# The script fits the guess to the orb's edge (it searches +-Search px), then cuts just inside that edge.
# It writes public/img/energy/<name-slug>.svg (64x64, circle clip, white rim, like the Basic icons),
# adds the card to ENERGY_ICONS in public/energy-icons.js, and saves <slug>-check.png in $env:TEMP
# (the card with the fitted circle drawn on it) so you can check the fit.
param(
  [Parameter(Mandatory)][string]$Set,
  [Parameter(Mandatory)][string]$Number,
  [Parameter(Mandatory)][string]$Name,
  [Parameter(Mandatory)][int]$Cx,
  [Parameter(Mandatory)][int]$Cy,
  [Parameter(Mandatory)][int]$R,
  [int]$Search = 12,
  [double]$Inset = 0.96,
  [string]$Url = ''
)
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
if (-not ('OrbFit' -as [type])) {
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class OrbFit {
  // Finds the circle whose edge has the biggest light change between just inside and just outside.
  public static int[] Fit(Bitmap b, int cx0, int cy0, int r0, int s) {
    int w = b.Width, h = b.Height;
    var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var px = new byte[d.Stride * h]; Marshal.Copy(d.Scan0, px, 0, px.Length); b.UnlockBits(d);
    Func<double, double, double> lum = (x, y) => {
      int ix = (int)Math.Round(x), iy = (int)Math.Round(y);
      if (ix < 0 || iy < 0 || ix >= w || iy >= h) return 0;
      int o = iy * d.Stride + ix * 4; return 0.299 * px[o + 2] + 0.587 * px[o + 1] + 0.114 * px[o];
    };
    double best = -1; int[] res = { cx0, cy0, r0 };
    for (int cx = cx0 - s; cx <= cx0 + s; cx++)
      for (int cy = cy0 - s; cy <= cy0 + s; cy++)
        for (int r = r0 - s; r <= r0 + s; r++) {
          double sc = 0;
          for (int k = 0; k < 120; k++) {
            double a = k * Math.PI / 60, c = Math.Cos(a), n = Math.Sin(a);
            sc += Math.Abs(lum(cx + (r - 3) * c, cy + (r - 3) * n) - lum(cx + (r + 3) * c, cy + (r + 3) * n));
          }
          if (sc > best) { best = sc; res = new[] { cx, cy, r }; }
        }
    return res;
  }
}
'@
}
$slug = ($Name.ToLower() -replace "['’]", '' -replace '[^a-z0-9]+', '-').Trim('-')
if (-not $Url) { $Url = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/$Set/${Set}_${Number}_R_EN_LG.png" }
$file = Join-Path $env:TEMP "tcg-se-$slug.png"
Invoke-WebRequest $Url -OutFile $file
$src = New-Object System.Drawing.Bitmap $file
$fit = [OrbFit]::Fit($src, $Cx, $Cy, $R, $Search)
$fx = $fit[0]; $fy = $fit[1]; $fr = $fit[2]
$cr = [int][Math]::Round($fr * $Inset)
# Check picture: the card with the fitted edge (red) and the cut line (white).
$chk = New-Object System.Drawing.Bitmap $src
$g = [System.Drawing.Graphics]::FromImage($chk)
$g.DrawEllipse((New-Object System.Drawing.Pen ([System.Drawing.Color]::Red), 2), $fx - $fr, $fy - $fr, 2 * $fr, 2 * $fr)
$g.DrawEllipse((New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 1), $fx - $cr, $fy - $cr, 2 * $cr, 2 * $cr)
$g.Dispose(); $check = Join-Path $env:TEMP "$slug-check.png"; $chk.Save($check); $chk.Dispose()
# Cut the orb at 192x192.
$S = 192
$bmp = New-Object System.Drawing.Bitmap $S, $S
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $S, $S), (New-Object System.Drawing.Rectangle ($fx - $cr), ($fy - $cr), (2 * $cr), (2 * $cr)), [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose(); $src.Dispose()
$ms = New-Object IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
$b64 = [Convert]::ToBase64String($ms.ToArray())
$svg = @"
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64">
  <!-- $Name, orb cut from $Set $Number by cut-special-energy-icon.ps1 (centre $fx,$fy r $cr). -->
  <defs><clipPath id="c"><circle cx="32" cy="32" r="30"/></clipPath></defs>
  <image x="2" y="2" width="60" height="60" clip-path="url(#c)" href="data:image/png;base64,$b64"/>
  <circle cx="32" cy="32" r="30" fill="none" stroke="#fff" stroke-width="3.5"/>
</svg>
"@
$out = Join-Path $PSScriptRoot "public/img/energy/$slug.svg"
[IO.File]::WriteAllText($out, $svg.Replace("`r`n", "`n"))
# Add the card to ENERGY_ICONS once.
$js = Join-Path $PSScriptRoot 'public/energy-icons.js'
$t = [IO.File]::ReadAllText($js)
$key = '"' + $Name + '"'
if (-not $t.Contains($key)) {
  $t = $t.Replace("export const ENERGY_ICONS = {`n", "export const ENERGY_ICONS = {`n  ${key}: 'img/energy/$slug.svg',`n")
  [IO.File]::WriteAllText($js, $t)
}
Write-Output "$Name -> public/img/energy/$slug.svg  fit $fx,$fy r $fr (cut r $cr)  check $check"
