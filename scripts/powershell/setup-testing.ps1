#!/usr/bin/env pwsh
# Check the Testing structure of a feature and create whatever is missing.
#
#   Testing/
#     qa-manifest.json                      automation root for the smoke automation skill
#     Manual_Test/<spec-name>/
#       Testing_plans.md                    smoke testing plan with its test data
#                                           (one file, from testing-plan-template)
#     Smoke_automation/                     Playwright automation, Page Object Model
#       pages/ tests/ helpers/ fixtures/
#     Blocked_Smoke_TCs/                    shared queue: smoke TCs that wait for another spec
#                                           (records kept by plan-state.mjs)
#
# Idempotent: an existing folder or file is never overwritten.
# Self-contained: needs no other Spec Kit script. Runs on Windows PowerShell 5.1 and PowerShell 7+.

[CmdletBinding()]
param(
    # Feature directory name or path (e.g. 001-close-child-profile). Default: the current feature.
    [string]$Feature,
    [switch]$Json,
    [switch]$Help,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$RemainingArgs
)

$ErrorActionPreference = 'Stop'

if ($Help) {
    Write-Output "Usage: ./setup-testing.ps1 [-Feature <name|path>] [-Json] [-Help]"
    Write-Output "  -Feature  Feature directory name or path; default is the current feature"
    Write-Output "  -Json     Output results in JSON format"
    Write-Output "  -Help     Show this help message"
    exit 0
}

if ($RemainingArgs.Count -gt 0) {
    [Console]::Error.WriteLine("ERROR: Unknown option '$($RemainingArgs[0])'")
    exit 1
}

function Find-ProjectRoot {
    param([string]$Start)
    $dir = $Start
    while ($dir) {
        if (Test-Path -LiteralPath (Join-Path $dir '.specify') -PathType Container) { return $dir }
        $parent = Split-Path -Parent $dir
        if (-not $parent -or $parent -eq $dir) { break }
        $dir = $parent
    }
    return $null
}

# The script lives in <root>/.specify/extensions/link-qc/scripts/powershell/, so its own location
# names the project; the current directory is the fallback.
$repoRoot = Find-ProjectRoot -Start $PSScriptRoot
if (-not $repoRoot) { $repoRoot = Find-ProjectRoot -Start (Get-Location).Path }
if (-not $repoRoot) {
    [Console]::Error.WriteLine("ERROR: No .specify folder found above $PSScriptRoot or the current directory. Run this inside a Spec Kit project.")
    exit 1
}
$repoRoot = $repoRoot.TrimEnd('/', '\')
$extensionRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

function Resolve-FeatureCandidate {
    # A feature may be given as a path, a path under the project, or a folder name under specs/.
    param([string]$Value)
    if (-not $Value) { return $null }
    $candidates = @($Value, (Join-Path $repoRoot $Value), (Join-Path (Join-Path $repoRoot 'specs') $Value))
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c -PathType Container) {
            return (Resolve-Path -LiteralPath $c).Path
        }
    }
    return $null
}

# Resolve the feature directory: -Feature, then the Spec Kit feature context
# (SPECIFY_FEATURE_DIRECTORY, .specify/feature.json, SPECIFY_FEATURE, the git branch),
# then the only specs/* folder.
$featureDir = $null
if ($Feature) {
    $featureDir = Resolve-FeatureCandidate $Feature
    if (-not $featureDir) {
        [Console]::Error.WriteLine("ERROR: Feature directory '$Feature' not found")
        exit 1
    }
} else {
    if ($env:SPECIFY_FEATURE_DIRECTORY) { $featureDir = Resolve-FeatureCandidate $env:SPECIFY_FEATURE_DIRECTORY }

    if (-not $featureDir) {
        $featureJson = Join-Path $repoRoot '.specify/feature.json'
        if (Test-Path -LiteralPath $featureJson -PathType Leaf) {
            try {
                $fj = [System.IO.File]::ReadAllText($featureJson, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
                if ($fj.feature_directory) { $featureDir = Resolve-FeatureCandidate ([string]$fj.feature_directory) }
            } catch { }
        }
    }

    if (-not $featureDir -and $env:SPECIFY_FEATURE) { $featureDir = Resolve-FeatureCandidate $env:SPECIFY_FEATURE }

    if (-not $featureDir) {
        $branch = $null
        try {
            $branch = (& git -C $repoRoot rev-parse --abbrev-ref HEAD 2>$null)
            if ($LASTEXITCODE -ne 0) { $branch = $null }
        } catch { $branch = $null }
        if ($branch) { $featureDir = Resolve-FeatureCandidate ([string]$branch).Trim() }
    }

    if (-not $featureDir) {
        $specsDir = Join-Path $repoRoot 'specs'
        $dirs = @()
        if (Test-Path -LiteralPath $specsDir -PathType Container) {
            $dirs = @(Get-ChildItem -LiteralPath $specsDir -Directory)
        }
        if ($dirs.Count -eq 1) {
            $featureDir = $dirs[0].FullName
        } else {
            [Console]::Error.WriteLine("ERROR: Cannot tell which feature to use ($($dirs.Count) folders under specs/). Pass -Feature <name>.")
            exit 1
        }
    }
}

$featureDir = $featureDir.TrimEnd('/', '\')
$specName = Split-Path -Leaf $featureDir
$featureSpec = Join-Path $featureDir 'spec.md'
if (-not (Test-Path -LiteralPath $featureSpec -PathType Leaf)) {
    [Console]::Error.WriteLine("ERROR: spec.md not found in $featureDir")
    exit 1
}

$testingRoot    = Join-Path $repoRoot 'Testing'
$manualRoot     = Join-Path $testingRoot 'Manual_Test'
$specTestingDir = Join-Path $manualRoot $specName
$automationRoot = Join-Path $testingRoot 'Smoke_automation'
$manifestPath   = Join-Path $testingRoot 'qa-manifest.json'
$planPath       = Join-Path $specTestingDir 'Testing_plans.md'
$checklistPath  = Join-Path $repoRoot '.claude/skills/form-validation-check/checklist.md'

$created = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-RelativeToRepo {
    param([string]$Path)
    return $Path.Substring($repoRoot.Length).TrimStart('/', '\').Replace('\', '/')
}

function Resolve-ExtensionTemplate {
    # A project override wins, then the template the extension ships, then a copy in the core templates.
    param([string]$Name)
    $candidates = @(
        (Join-Path $repoRoot ".specify/templates/overrides/$Name.md"),
        (Join-Path $extensionRoot "templates/$Name.md"),
        (Join-Path $repoRoot ".specify/templates/$Name.md")
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c -PathType Leaf) { return $c }
    }
    return $null
}

# 1. Folders
$blockedRoot = Join-Path $testingRoot 'Blocked_Smoke_TCs'
$folders = @($testingRoot, $manualRoot, $specTestingDir, $automationRoot, $blockedRoot)
foreach ($sub in @('pages', 'tests', 'helpers', 'fixtures')) {
    $folders += (Join-Path $automationRoot $sub)
}
foreach ($dir in $folders) {
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $created.Add((Get-RelativeToRepo $dir) + '/')
    }
}

# 2. QA manifest: tells the automation skill where the automation lives
if (Test-Path -LiteralPath $manifestPath -PathType Leaf) {
    try {
        $manifest = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        $declared = $null
        if ($manifest.paths) { $declared = $manifest.paths.automationRoot }
        if ($declared -ne 'Testing/Smoke_automation') {
            $warnings.Add("Testing/qa-manifest.json names automationRoot '$declared', expected 'Testing/Smoke_automation'; not changed")
        }
    } catch {
        $warnings.Add("Testing/qa-manifest.json could not be read as JSON; not changed")
    }
} else {
    $manifestObject = [ordered]@{
        paths = [ordered]@{
            automationRoot = 'Testing/Smoke_automation'
            tests          = 'Testing/Smoke_automation/tests'
            pages          = 'Testing/Smoke_automation/pages'
            learningFile   = 'Testing/project-learning.md'
        }
    }
    [System.IO.File]::WriteAllText($manifestPath, (($manifestObject | ConvertTo-Json -Depth 5) + "`n"), $utf8NoBom)
    $created.Add((Get-RelativeToRepo $manifestPath))
}

# 3. Testing plan (test cases and test data in one file), from its template
if (-not (Test-Path -LiteralPath $planPath -PathType Leaf)) {
    $templatePath = Resolve-ExtensionTemplate 'testing-plan-template'
    $content = $null
    if ($templatePath) { $content = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8) }
    if ([string]::IsNullOrEmpty($content)) {
        [Console]::Error.WriteLine("ERROR: Template 'testing-plan-template' not found or empty; $planPath was not created.")
        exit 1
    }
    $content = $content.Replace('[###-feature-name]', $specName).Replace('[DATE]', (Get-Date -Format 'yyyy-MM-dd'))
    [System.IO.File]::WriteAllText($planPath, $content, $utf8NoBom)
    $created.Add((Get-RelativeToRepo $planPath))
}

if (-not (Test-Path -LiteralPath $checklistPath -PathType Leaf)) {
    $warnings.Add("Form validation checklist not found at $(Get-RelativeToRepo $checklistPath)")
}

$result = [PSCustomObject]@{
    REPO_ROOT       = $repoRoot
    SPEC_NAME       = $specName
    FEATURE_DIR     = $featureDir
    FEATURE_SPEC    = $featureSpec
    TESTING_DIR     = $specTestingDir
    TESTING_PLAN    = $planPath
    FORM_CHECKLIST  = $checklistPath
    AUTOMATION_ROOT = $automationRoot
    BLOCKED_DIR     = $blockedRoot
    QA_MANIFEST     = $manifestPath
    CREATED         = @($created)
    WARNINGS        = @($warnings)
}

if ($Json) {
    $result | ConvertTo-Json -Compress
} else {
    Write-Output "SPEC_NAME: $specName"
    Write-Output "FEATURE_SPEC: $featureSpec"
    Write-Output "TESTING_PLAN: $planPath"
    Write-Output "FORM_CHECKLIST: $checklistPath"
    Write-Output "AUTOMATION_ROOT: $automationRoot"
    Write-Output "BLOCKED_DIR: $blockedRoot"
    Write-Output "QA_MANIFEST: $manifestPath"
    if ($created.Count -gt 0) { Write-Output ("CREATED: " + ($created -join ', ')) } else { Write-Output "CREATED: nothing (structure already complete)" }
    foreach ($w in $warnings) { Write-Output "WARNING: $w" }
}
