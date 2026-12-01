param(
    [ValidateSet("capture","close")] [string]$Action,
    [string]$PreviewPath,
    [string]$ImagePath
)
$ErrorActionPreference = "Stop"
$hostApp = $null
foreach ($progId in @("KWPP.Application","WPP.Application")) {
    try {
        $hostApp = [Runtime.InteropServices.Marshal]::GetActiveObject($progId)
    } catch {
        if ($Action -eq "capture") {
            try { $hostApp = New-Object -ComObject $progId } catch {}
        }
    }
    if ($null -ne $hostApp) { break }
}
if ($null -eq $hostApp) {
    if ($Action -eq "capture") { Write-Output "not-opened" }
    throw "WPS Presentation COM automation is unavailable."
}
function Find-Preview {
    foreach ($doc in $hostApp.Presentations) {
        if ([string]::Equals([string]$doc.FullName, $PreviewPath, [StringComparison]::OrdinalIgnoreCase)) {
            return $doc
        }
    }
}
$deck = Find-Preview
if ($Action -eq "close") {
    if ($null -ne $deck) {
        if (-not [bool]$deck.Saved) { throw "The WPS preview has unsaved edits." }
        $deck.Close()
    }
    if ($null -ne (Find-Preview)) { throw "WPS still has the preview open." }
    Write-Output "closed"
} else {
    if ($null -ne $deck) { throw "The verification copy was already open." }
    $deck = $hostApp.Presentations.Open($PreviewPath, -1, 0, 0)
    try {
        $deck.Slides.Item(1).Export($ImagePath, "PNG")
    } finally {
        $deck.Close()
        if ($null -ne (Find-Preview)) { throw "WPS still has the verification copy open." }
        Write-Output "closed"
    }
}
