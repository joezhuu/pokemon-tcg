# Cuts the round Energy symbol from the middle of the Team Up (TEU) Basic Energy cards on Limitless
# and writes public/img/energy/<type>.svg: the cut picture clipped to a circle, with a white rim.
# Colorless and Dragon have no Basic Energy card; make-energy-icons.mjs draws those two.
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot 'public/img/energy'
$types = @{ G = 'grass'; R = 'fire'; W = 'water'; L = 'lightning'; P = 'psychic'; F = 'fighting'; D = 'darkness'; M = 'metal'; Y = 'fairy' }
# The orb sits at the middle of the 460x640 card picture.
$cx = 230; $cy = 320; $r = 107; $S = 192
$tmp = Join-Path ([IO.Path]::GetTempPath()) 'tcg-energy-cut'
New-Item -ItemType Directory -Force $tmp | Out-Null
foreach ($k in $types.Keys) {
  $name = $types[$k]
  $file = Join-Path $tmp "$k.png"
  Invoke-WebRequest "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/TEU/TEU_${k}_R_EN_LG.png" -OutFile $file
  $src = [System.Drawing.Image]::FromFile($file)
  $bmp = New-Object System.Drawing.Bitmap $S, $S
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $S, $S), (New-Object System.Drawing.Rectangle ($cx - $r), ($cy - $r), (2 * $r), (2 * $r)), [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose(); $src.Dispose()
  $ms = New-Object IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  $b64 = [Convert]::ToBase64String($ms.ToArray())
  $svg = @"
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64">
  <!-- $((Get-Culture).TextInfo.ToTitleCase($name)) Energy, cut from TEU Basic Energy by cut-energy-icons.ps1. -->
  <defs><clipPath id="c"><circle cx="32" cy="32" r="30"/></clipPath></defs>
  <image x="2" y="2" width="60" height="60" clip-path="url(#c)" href="data:image/png;base64,$b64"/>
  <circle cx="32" cy="32" r="30" fill="none" stroke="#fff" stroke-width="3.5"/>
</svg>
"@
  [IO.File]::WriteAllText((Join-Path $out "$name.svg"), $svg.Replace("`r`n", "`n"))
}
Write-Output "cut $($types.Count) icons"
