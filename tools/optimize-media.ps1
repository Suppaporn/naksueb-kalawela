param([string]$SourceRoot)

Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
if (-not $SourceRoot) { $SourceRoot = Join-Path (Split-Path -Parent $root) 'naksueb-source-media-backup' }
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$gifCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/gif'

function Save-Jpeg {
    param([string]$Name, [int]$MaxWidth, [long]$Quality = 84)
    $sourcePath = Join-Path $SourceRoot "$Name.png"
    $targetPath = Join-Path $root "$Name.jpg"
    $source = [System.Drawing.Image]::FromFile($sourcePath)
    $scale = [Math]::Min(1.0, [double]$MaxWidth / $source.Width)
    $width = [int][Math]::Round($source.Width * $scale)
    $height = [int][Math]::Round($source.Height * $scale)
    $bitmap = [System.Drawing.Bitmap]::new($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $params = [System.Drawing.Imaging.EncoderParameters]::new(1)
    try {
        $graphics.Clear([System.Drawing.Color]::FromArgb(255, 248, 233))
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $graphics.DrawImage($source, 0, 0, $width, $height)
        $params.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, $Quality)
        $bitmap.Save($targetPath, $jpegCodec, $params)
        Write-Output "$Name.png -> $Name.jpg : $([math]::Round((Get-Item $sourcePath).Length / 1MB, 2)) MB -> $([math]::Round((Get-Item $targetPath).Length / 1MB, 2)) MB"
    } finally {
        $params.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
        $source.Dispose()
    }
}

function Save-SmallGif {
    param([string]$Name, [int]$Width = 216)
    $sourcePath = Join-Path $SourceRoot "$Name.gif"
    $targetPath = Join-Path $root "$Name-small.gif"
    $source = [System.Drawing.Image]::FromFile($sourcePath)
    $dimension = [System.Drawing.Imaging.FrameDimension]::Time
    $count = $source.GetFrameCount($dimension)
    $height = [int][Math]::Round($source.Height * $Width / $source.Width)
    $frameDelays = $source.GetPropertyItem(0x5100).Value
    $selected = @(for ($i = 0; $i -lt $count; $i += 2) { $i })
    $combinedDelays = [byte[]]::new($selected.Count * 4)
    for ($n = 0; $n -lt $selected.Count; $n++) {
        $start = $selected[$n]
        $end = [Math]::Min($start + 2, $count)
        $delay = 0
        for ($i = $start; $i -lt $end; $i++) { $delay += [BitConverter]::ToInt32($frameDelays, $i * 4) }
        [BitConverter]::GetBytes([int]$delay).CopyTo($combinedDelays, $n * 4)
    }
    $multi = [System.Drawing.Imaging.EncoderParameters]::new(1)
    $append = [System.Drawing.Imaging.EncoderParameters]::new(1)
    $flush = [System.Drawing.Imaging.EncoderParameters]::new(1)
    $first = $null
    try {
        $multi.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::SaveFlag, [long][System.Drawing.Imaging.EncoderValue]::MultiFrame)
        $append.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::SaveFlag, [long][System.Drawing.Imaging.EncoderValue]::FrameDimensionTime)
        $flush.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::SaveFlag, [long][System.Drawing.Imaging.EncoderValue]::Flush)
        for ($n = 0; $n -lt $selected.Count; $n++) {
            $source.SelectActiveFrame($dimension, $selected[$n]) | Out-Null
            $frame = [System.Drawing.Bitmap]::new($Width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
            $graphics = [System.Drawing.Graphics]::FromImage($frame)
            try {
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.DrawImage($source, 0, 0, $Width, $height)
            } finally { $graphics.Dispose() }
            try {
                if ($n -eq 0) {
                    $delayProperty = $source.GetPropertyItem(0x5100)
                    $delayProperty.Value = $combinedDelays
                    $delayProperty.Len = $combinedDelays.Length
                    $frame.SetPropertyItem($delayProperty)
                    if ($source.PropertyIdList -contains 0x5101) { $frame.SetPropertyItem($source.GetPropertyItem(0x5101)) }
                    $frame.Save($targetPath, $gifCodec, $multi)
                    $first = $frame
                    $frame = $null
                } else {
                    $first.SaveAdd($frame, $append)
                }
            } finally { if ($frame) { $frame.Dispose() } }
        }
        $first.SaveAdd($flush)
        Write-Output "$Name.gif -> $Name-small.gif : $count -> $($selected.Count) frames; $([math]::Round((Get-Item $sourcePath).Length / 1MB, 2)) MB -> $([math]::Round((Get-Item $targetPath).Length / 1MB, 2)) MB"
    } finally {
        if ($first) { $first.Dispose() }
        $source.Dispose()
        $multi.Dispose()
        $append.Dispose()
        $flush.Dispose()
    }
}

foreach ($name in @('login-background','map-illustrations','old-stone-scene','middle-stone-scene','neolithic-scene','bronze-scene','iron-scene','prehistory-summary')) {
    Save-Jpeg -Name $name -MaxWidth 1672
}
Save-Jpeg -Name 'play-guide' -MaxWidth 1407 -Quality 87
foreach ($name in @('guide-explorer','guide-presenting','guide-thinking')) {
    Save-SmallGif -Name $name
}
