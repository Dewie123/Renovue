# Builds the installer wizard artwork from brand/renovue_logo.jpeg (white background):
#   build/installerSidebar.bmp    164x314  Welcome / Finish pages (also used by the uninstaller)
#   build/installerHeader.bmp     150x57   top-right of the inner pages (folder, progress)
# NSIS needs 24-bit BMPs at exactly these sizes. Run: powershell -File scripts/make-installer-art.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$logo = [System.Drawing.Image]::FromFile((Join-Path $root 'brand\renovue_logo.jpeg'))
$navy = [System.Drawing.Color]::FromArgb(0x1F, 0x2A, 0x44)
$orange = [System.Drawing.Color]::FromArgb(0xE0, 0x7A, 0x4F)

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::White)
  return @($bmp, $g)
}

# ---- Sidebar: the full logo (mark + wordmark) on white, an orange rule, a tagline ----
$bmp, $g = New-Canvas 164 314
# Source crop around the mark and the word "RENOVUE" (logo is 1024x1024).
$src = New-Object System.Drawing.Rectangle(240, 220, 544, 580)
$dw = 136; $dh = [int]($dw * $src.Height / $src.Width)
$g.DrawImage($logo, (New-Object System.Drawing.Rectangle([int]((164 - $dw) / 2), 46, $dw, $dh)), $src, [System.Drawing.GraphicsUnit]::Pixel)
$y = 46 + $dh + 18
$pen = New-Object System.Drawing.Pen($orange, 2)
$g.DrawLine($pen, 52, $y, 112, $y)
$font = New-Object System.Drawing.Font('Segoe UI', 8.5)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$brush = New-Object System.Drawing.SolidBrush($navy)
$g.DrawString("See your renovation`nbefore it's built", $font, $brush, (New-Object System.Drawing.RectangleF(0, ($y + 12), 164, 40)), $fmt)
$g.Dispose()
$bmp.Save((Join-Path $root 'build\installerSidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

# ---- Header: the mark and the name ----
$bmp, $g = New-Canvas 150 57
$src = New-Object System.Drawing.Rectangle(330, 230, 370, 400)
$g.DrawImage($logo, (New-Object System.Drawing.Rectangle(8, 7, 40, 43)), $src, [System.Drawing.GraphicsUnit]::Pixel)
$font = New-Object System.Drawing.Font('Segoe UI Semibold', 13)
$g.DrawString('Renovue', $font, $brush, 54, 15)
$g.Dispose()
$bmp.Save((Join-Path $root 'build\installerHeader.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

# ---- Test channel: header with a TEST tag, and the app icon with an orange TEST band ----
$bmp, $g = New-Canvas 150 57
$src = New-Object System.Drawing.Rectangle(330, 230, 370, 400)
$g.DrawImage($logo, (New-Object System.Drawing.Rectangle(8, 7, 40, 43)), $src, [System.Drawing.GraphicsUnit]::Pixel)
$g.DrawString('Renovue', (New-Object System.Drawing.Font('Segoe UI Semibold', 12)), (New-Object System.Drawing.SolidBrush($navy)), 52, 8)
$g.FillRectangle((New-Object System.Drawing.SolidBrush($orange)), 55, 33, 38, 15)
$g.DrawString('TEST', (New-Object System.Drawing.Font('Segoe UI', 7.5, [System.Drawing.FontStyle]::Bold)), [System.Drawing.Brushes]::White, 59, 33)
$g.Dispose()
$bmp.Save((Join-Path $root 'build\installerHeader-test.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()

$icon = [System.Drawing.Image]::FromFile((Join-Path $root 'build\icon.png'))
$w = $icon.Width; $h = $icon.Height
$out = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($out)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.DrawImage($icon, 0, 0, $w, $h)
$band = [int]($h * 0.26)
$g.FillRectangle((New-Object System.Drawing.SolidBrush($orange)), 0, ($h - $band), $w, $band)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center; $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString('TEST', (New-Object System.Drawing.Font('Segoe UI', [float]($band * 0.5), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)), [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF(0, ($h - $band), $w, $band)), $fmt)
$g.Dispose(); $icon.Dispose(); $logo.Dispose()
$out.Save((Join-Path $root 'build\icon-test.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$out.Dispose()
Write-Output 'ok'
