# Draws the installer artwork (24-bit BMPs) in the app's graphite/amber style.
# Run from anywhere: powershell -ExecutionPolicy Bypass -File make-installer-art.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot "..\installer"
New-Item -ItemType Directory -Force $out | Out-Null

$graphite = [Drawing.Color]::FromArgb(13, 15, 18)
$graphite2 = [Drawing.Color]::FromArgb(37, 42, 49)
$light = [Drawing.Color]::FromArgb(246, 244, 240)
$amber = [Drawing.Color]::FromArgb(242, 160, 61)
$amber2 = [Drawing.Color]::FromArgb(255, 138, 42)
$text = [Drawing.Color]::FromArgb(236, 238, 241)
$muted = [Drawing.Color]::FromArgb(140, 148, 160)

function New-Art($w, $h) {
  $bmp = New-Object Drawing.Bitmap $w, $h, ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"; $g.TextRenderingHint = "AntiAliasGridFit"
  @{ bmp = $bmp; g = $g }
}
function Fill-Graphite($g, $x, $y, $w, $h) {
  $brush = New-Object Drawing.Drawing2D.LinearGradientBrush ([Drawing.Rectangle]::new($x, $y, $w, $h)), $graphite2, $graphite, 90
  $g.FillRectangle($brush, $x, $y, $w, $h)
}
function Draw-Dots($g, $cx, $cy, $r) {
  $g.FillEllipse((New-Object Drawing.SolidBrush $amber), $cx - 2.2 * $r, $cy - $r, 2 * $r, 2 * $r)
  $g.FillEllipse((New-Object Drawing.SolidBrush $amber2), $cx + 0.2 * $r, $cy - $r, 2 * $r, 2 * $r)
}
function Save($art, $name) { $art.bmp.Save((Join-Path $out $name), [Drawing.Imaging.ImageFormat]::Bmp); $art.g.Dispose(); $art.bmp.Dispose() }

# NSIS header (top right of every page): 150x57
$a = New-Art 150 57; Fill-Graphite $a.g 0 0 150 57; Draw-Dots $a.g 75 28 11; Save $a "nsis-header.bmp"

# NSIS sidebar (welcome / finish pages): 164x314
$a = New-Art 164 314; Fill-Graphite $a.g 0 0 164 314; Draw-Dots $a.g 82 120 20
$fmt = New-Object Drawing.StringFormat; $fmt.Alignment = "Center"
$a.g.DrawString("Dots", (New-Object Drawing.Font "Segoe UI Semibold", 17), (New-Object Drawing.SolidBrush $text), [Drawing.RectangleF]::new(0, 160, 164, 32), $fmt)
$a.g.DrawString("CS2 Inventory", (New-Object Drawing.Font "Segoe UI", 9.5), (New-Object Drawing.SolidBrush $muted), [Drawing.RectangleF]::new(0, 192, 164, 22), $fmt)
Save $a "nsis-sidebar.bmp"

# WiX top banner: 493x58. WiX writes dark text on the left, so keep it light there.
$a = New-Art 493 58; $a.g.Clear($light); Fill-Graphite $a.g 413 0 80 58; Draw-Dots $a.g 453 29 10; Save $a "wix-banner.bmp"

# WiX welcome / finish background: 493x312. Text goes on the right part, so only the left 164 px is dark.
$a = New-Art 493 312; $a.g.Clear($light); Fill-Graphite $a.g 0 0 164 312; Draw-Dots $a.g 82 118 20
$a.g.DrawString("Dots", (New-Object Drawing.Font "Segoe UI Semibold", 17), (New-Object Drawing.SolidBrush $text), [Drawing.RectangleF]::new(0, 158, 164, 32), $fmt)
$a.g.DrawString("CS2 Inventory", (New-Object Drawing.Font "Segoe UI", 9.5), (New-Object Drawing.SolidBrush $muted), [Drawing.RectangleF]::new(0, 190, 164, 22), $fmt)
Save $a "wix-dialog.bmp"
Get-ChildItem $out | Select-Object Name, Length
