$ErrorActionPreference = "Stop"
$bridge = Join-Path (Split-Path $PSScriptRoot -Parent) "scripts/powerpoint-bridge.ps1"
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($bridge, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -gt 0) { throw ($parseErrors -join [Environment]::NewLine) }

# Load the functions, leaving the bridge's process entry point and live PowerPoint untouched.
foreach ($statement in $ast.EndBlock.Statements) {
    if ($statement -is [System.Management.Automation.Language.FunctionDefinitionAst]) {
        . ([scriptblock]::Create($statement.Extent.Text))
    }
}
function Get-PowerPointApplication { return $null }
function Get-ActivePresentation { return $null }
function Get-Slide { return $script:slide }
function Show-Slide {}

function New-Node([int]$id, [string]$name) {
    return [pscustomobject]@{ Id = $id; Name = $name; ConnectionSiteCount = 4; Connector = 0 }
}
$a = New-Node 1 "A"
$b = New-Node 2 "B"
$c = New-Node 3 "C"
$format = [pscustomobject]@{
    BeginConnectedShape = $a; EndConnectedShape = $b; BeginConnectionSite = 1; EndConnectionSite = 4;
    BeginConnected = -1; EndConnected = -1; FailNextEnd = $false
}
$format | Add-Member ScriptMethod BeginConnect { param($node, $site)
    $this.BeginConnectedShape = $node
    $this.BeginConnectionSite = $site
    $this.BeginConnected = -1
}
$format | Add-Member ScriptMethod EndConnect { param($node, $site)
    if ($this.FailNextEnd) { $this.FailNextEnd = $false; throw "COM refused the target" }
    $this.EndConnectedShape = $node
    $this.EndConnectionSite = $site
    $this.EndConnected = -1
}
$route = [pscustomobject]@{
    Id = 4; Type = 9; Name = "Route"; Connector = -1; ConnectorFormat = $format
    Line = [pscustomobject]@{ Weight = 2.25; DashStyle = 4; EndArrowheadStyle = 3; BeginArrowheadStyle = 1 }
}
$script:slide = [pscustomobject]@{ SlideIndex = 1; Shapes = @($a, $b, $c, $route) }
try {
    $null = Find-Shape $script:slide ([pscustomobject]@{shape_name = "A"; shape_id = 2})
    throw "Conflicting selectors matched a shape"
} catch {
    if ($_.Exception.Message -notmatch 'was not found') { throw }
}
$result = Invoke-UpdateShape ([pscustomobject]@{slide_index = 1; shape_name = "Route"; target_name = "C"})
if ($result.connections.target.shape_name -ne "C" -or $result.connections.target.native_site -ne 4 -or $result.connections.source.shape_id -ne 1) {
    throw "Readback did not reflect native COM connections"
}
if ($format.BeginConnectedShape.Id -ne 1 -or $format.EndConnectedShape.Id -ne 3 -or $format.EndConnectionSite -ne 4) {
    throw "Target-only rebinding changed the source or lost its target site"
}
$null = Invoke-UpdateShape ([pscustomobject]@{slide_index = 1; shape_name = "Route"; source_site = 2})
if ($format.BeginConnectionSite -ne 2 -or $format.EndConnectionSite -ne 4 -or $route.Line.Weight -ne 2.25 -or $route.Line.DashStyle -ne 4 -or $route.Line.EndArrowheadStyle -ne 3) {
    throw "Site editing changed an unrelated endpoint or line styling"
}
try {
    $null = Invoke-UpdateShape ([pscustomobject]@{slide_index = 1; shape_name = "Route"; source_name = "B"; target_site = 99})
    throw "Expected invalid site error"
} catch {
    if ($_.Exception.Message -notmatch '99 is invalid') { throw }
}
if ($format.BeginConnectedShape.Id -ne 1) { throw "The source was changed before validating the target" }
$format.FailNextEnd = $true
try {
    $null = Invoke-UpdateShape ([pscustomobject]@{slide_index = 1; shape_name = "Route"; source_name = "B"; target_site = 3; new_name = "Test"})
    throw "Expected target failure"
} catch {
    if ($_.Exception.Message -notmatch 'COM refused') { throw }
}
if ($format.BeginConnectedShape.Id -ne 1 -or $format.BeginConnectionSite -ne 2 -or $route.Name -ne "Route") { throw "Partial rebind was not restored" }
