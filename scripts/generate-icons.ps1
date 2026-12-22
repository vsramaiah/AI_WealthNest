Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $root 'wealthnest-logo.png'
if (-not (Test-Path -LiteralPath $sourcePath)) { throw "Master logo not found: $sourcePath" }
$source = [System.Drawing.Image]::FromFile($sourcePath)

function New-IconPng([int]$size) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.DrawImage($source, 0, 0, $size, $size)
  $stream = [System.IO.MemoryStream]::new()
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $stream.ToArray()
  $stream.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
  return ,$bytes
}

foreach ($item in @(@('pwa-192.png',192),@('pwa-512.png',512),@('apple-touch-icon.png',180))) {
  [System.IO.File]::WriteAllBytes((Join-Path $root $item[0]), (New-IconPng $item[1]))
}

$faviconPng = [Convert]::ToBase64String((New-IconPng 512))
$faviconSvg = "<svg xmlns=`"http://www.w3.org/2000/svg`" viewBox=`"0 0 512 512`"><image width=`"512`" height=`"512`" href=`"data:image/png;base64,$faviconPng`"/></svg>"
[System.IO.File]::WriteAllText((Join-Path $root 'favicon.svg'), $faviconSvg, [System.Text.UTF8Encoding]::new($false))

# ICO may contain PNG-compressed images; include common 16, 32, and 48 pixel sizes.
$sizes = @(16,32,48)
$images = @($sizes | ForEach-Object { New-IconPng $_ })
$memory = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($memory)
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$images.Count)
$offset = 6 + 16 * $images.Count
for ($i = 0; $i -lt $images.Count; $i++) {
  $size = $sizes[$i]
  $writer.Write([byte]$size); $writer.Write([byte]$size); $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$images[$i].Length); $writer.Write([uint32]$offset)
  $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write([byte[]]$image) }
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $root 'favicon.ico'), $memory.ToArray())
$writer.Dispose(); $memory.Dispose(); $source.Dispose()
