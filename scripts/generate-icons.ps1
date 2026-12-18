Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Draw-Rounded($graphics, $brush, [float]$x, [float]$y, [float]$width, [float]$height, [float]$radius) {
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $d = 2 * $radius
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $width - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $width - $d, $y + $height - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $height - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  $graphics.FillPath($brush, $path)
  $path.Dispose()
}
function New-IconPng([int]$size) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.ScaleTransform($size / 192.0, $size / 192.0)
  $brushes = @('#F2F8F6', '#232B38', '#00B86B', '#38D456', '#FF9500') | ForEach-Object { [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($_)) }
  Draw-Rounded $graphics $brushes[0] 0 0 192 192 67
  Draw-Rounded $graphics $brushes[1] 30 125 78 17 8.5
  Draw-Rounded $graphics $brushes[2] 49 100 78 17 8.5
  Draw-Rounded $graphics $brushes[3] 68 75 78 17 8.5
  $graphics.FillEllipse($brushes[4], 95, 47, 24, 24)
  $stream = [System.IO.MemoryStream]::new()
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $stream.ToArray()
  $stream.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
  foreach ($brush in $brushes) { $brush.Dispose() }
  return ,$bytes
}
foreach ($item in @(@('pwa-192.png',192),@('pwa-512.png',512),@('apple-touch-icon.png',180))) {
  [System.IO.File]::WriteAllBytes((Join-Path $root $item[0]), (New-IconPng $item[1]))
}
# ICO may contain PNG-compressed images; include common 16 and 32 pixel sizes.
$images = @((New-IconPng 16), (New-IconPng 32))
$memory = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($memory)
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]2)
$offset = 6 + 16 * $images.Count
for ($i = 0; $i -lt $images.Count; $i++) {
  $size = if ($i -eq 0) { 16 } else { 32 }
  $writer.Write([byte]$size); $writer.Write([byte]$size); $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$images[$i].Length); $writer.Write([uint32]$offset)
  $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write([byte[]]$image) }
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $root 'favicon.ico'), $memory.ToArray())
$writer.Dispose(); $memory.Dispose()
