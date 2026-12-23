#requires -Version 5.0
<#
.SYNOPSIS
    planning-with-files plan-doctor —— 一次跑完的自检（Windows + Pi 本地版）。

.DESCRIPTION
    上游的 plan-doctor.sh 检查六项，其中两项（interpreter、hook injection）依赖
    Python 与 inject-plan.sh，在本机永远不可用也无意义。这个 PowerShell 版只保留
    在 Pi 下真正会静默失败的部分：

      1. 环境与安装面（本目录、settings.json 的本地包声明、残留的 npm 副本）
      2. 计划解析（resolve-plan-dir.ps1 / legacy 根目录计划）
      3. 计划格式（check-complete.ps1 -Validate）
      4. 存证状态（.attestation / .plan-attestation）
      5. Pi 扩展是否就位（hook 注入的真实来源）

    纯诊断。不写任何文件，永远 exit 0。在项目根目录运行：
        & "<skill-dir>\scripts\plan-doctor.ps1"
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Continue"

function Write-Ok   { param([string]$M) Write-Host ("PASS  " + $M) }
function Write-Warn { param([string]$M) Write-Host ("WARN  " + $M) }
function Write-Fail { param([string]$M) Write-Host ("FAIL  " + $M) }
function Write-Info { param([string]$M) Write-Host ("info  " + $M) }

$SkillRoot = Split-Path -Parent $PSScriptRoot
$Scripts   = $PSScriptRoot

Write-Host "=== planning-with-files plan-doctor (Windows + Pi) ==="
Write-Info ("cwd: " + (Get-Location).Path)
Write-Info ("powershell: " + $PSVersionTable.PSVersion.ToString())
Write-Info ("skill root: " + $SkillRoot)

if ($env:PLANNING_DISABLED -eq "1") {
    Write-Warn "PLANNING_DISABLED=1 is set - every helper exits immediately in this environment"
}

# --- [1] 安装面 -------------------------------------------------------------
$GlobalPath = Join-Path $env:USERPROFILE ".agents\skills\planning-with-files"
if ((Resolve-Path -LiteralPath $GlobalPath -ErrorAction SilentlyContinue).Path -eq (Resolve-Path -LiteralPath $SkillRoot -ErrorAction SilentlyContinue).Path) {
    Write-Ok "install: running from the global skill directory"
} elseif (Test-Path -LiteralPath $GlobalPath) {
    Write-Warn "install: another copy exists at $GlobalPath - two skill directories can shadow each other"
} else {
    Write-Info "install: no global skill copy at $GlobalPath (portable install)"
}

$SettingsPath = Join-Path $env:USERPROFILE ".pi\agent\settings.json"
if (Test-Path -LiteralPath $SettingsPath) {
    try {
        $Settings = Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json
        $Declared = @($Settings.packages | Where-Object {
            ($_ -is [string] -and $_ -like "*planning-with-files*" -and $_ -like "npm:*") -or
            ($_ -isnot [string] -and $_.source -like "*planning-with-files*")
        })
        if ($Declared.Count -eq 0) {
            Write-Warn "install: settings.json declares no planning-with-files package - the Pi extension will not load"
        } else {
            foreach ($Entry in $Declared) {
                if ($Entry -is [string]) {
                    Write-Warn ("install: settings.json still points at the npm source (" + $Entry + ") - pnpm updates will overwrite local edits")
                } else {
                    Write-Ok ("install: settings.json declares local package " + $Entry.source)
                    if ($null -ne $Entry.skills -and @($Entry.skills).Count -eq 0) {
                        Write-Warn "install: the package filters skills to an empty list, which also hides the globally scanned SKILL.md - remove the 'skills' property"
                    }
                }
            }
        }
    } catch {
        Write-Warn ("install: settings.json could not be parsed - " + $_.Exception.Message)
    }
} else {
    Write-Info "install: no settings.json at $SettingsPath (extension not registered)"
}

$NpmCopy = Join-Path $env:USERPROFILE ".pi\agent\npm\node_modules\planning-with-files"
if (Test-Path -LiteralPath $NpmCopy) {
    Write-Warn "install: a stale npm copy exists at $NpmCopy - it is not loaded, but deleting it avoids confusion"
}

# --- [2] 计划解析 -----------------------------------------------------------
$Resolved = ""
$Resolver = Join-Path $Scripts "resolve-plan-dir.ps1"
if (Test-Path -LiteralPath $Resolver) {
    $Resolved = (& $Resolver 2>$null | Select-Object -First 1)
    if (-not [string]::IsNullOrWhiteSpace($Resolved)) {
        Write-Ok ("resolver: active plan dir = " + $Resolved.Trim())
        $Resolved = $Resolved.Trim()
    } elseif (Test-Path -LiteralPath ".\task_plan.md") {
        Write-Ok "resolver: legacy root plan (.\task_plan.md)"
    } elseif (Test-Path -LiteralPath ".\.planning") {
        Write-Fail "resolver: .planning\ exists but nothing resolves - check .planning\.active_plan content and that each plan dir holds task_plan.md"
    } else {
        Write-Info "resolver: no plan in this directory (run init-session.ps1 to create one)"
    }
} else {
    Write-Warn "resolver: resolve-plan-dir.ps1 missing next to plan-doctor - unexpected install layout"
}

# --- [3] 计划格式 -----------------------------------------------------------
$FormatPlan = ""
if (-not [string]::IsNullOrWhiteSpace($Resolved) -and (Test-Path -LiteralPath (Join-Path $Resolved "task_plan.md"))) {
    $FormatPlan = Join-Path $Resolved "task_plan.md"
} elseif (-not $env:PLAN_ID -and -not $env:PWF_PLAN_ROOT -and (Test-Path -LiteralPath ".\task_plan.md")) {
    $FormatPlan = (Resolve-Path -LiteralPath ".\task_plan.md").Path
}
$Checker = Join-Path $Scripts "check-complete.ps1"
if ($FormatPlan -ne "" -and (Test-Path -LiteralPath $Checker)) {
    $FormatOut = (& $Checker -Validate -PlanFile $FormatPlan 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -eq 0) {
        Write-Ok ("plan format: " + $FormatOut)
    } else {
        Write-Fail ("plan format: " + $FormatOut + " Existing plan left unchanged; its owner must review the format.")
    }
}

# --- [4] 存证 ---------------------------------------------------------------
$Attestation = ""
if (-not [string]::IsNullOrWhiteSpace($Resolved) -and (Test-Path -LiteralPath (Join-Path $Resolved ".attestation"))) {
    $Attestation = Join-Path $Resolved ".attestation"
} elseif (Test-Path -LiteralPath ".\.plan-attestation") {
    $Attestation = ".\.plan-attestation"
}
if ($Attestation -ne "") {
    Write-Info ("attestation present: " + $Attestation)
    # 存证文件就是一行 SHA-256；实际比对，不复述 attest-plan -Show 的存储值，
    # 否则被改过的计划也会显示 PASS。
    $PlanForHash = ""
    if ($FormatPlan -ne "") { $PlanForHash = $FormatPlan }
    $StoredHash = (Get-Content -LiteralPath $Attestation -Raw -ErrorAction SilentlyContinue)
    if ($null -ne $StoredHash) { $StoredHash = $StoredHash.Trim().ToLower() }
    if ($PlanForHash -eq "" -or -not (Test-Path -LiteralPath $PlanForHash)) {
        Write-Info "attestation: no task_plan.md to compare against in this directory"
    } elseif ($StoredHash -notmatch '^[0-9a-f]{64}$') {
        Write-Warn "attestation: stored value is not a SHA-256 digest - re-run attest-plan.ps1 after approving the plan"
    } else {
        $ActualHash = (Get-FileHash -LiteralPath $PlanForHash -Algorithm SHA256).Hash.ToLower()
        if ($ActualHash -eq $StoredHash) {
            Write-Ok ("attestation: digest matches (" + $StoredHash.Substring(0, 16) + "...)")
        } else {
            Write-Warn ("attestation: plan changed since attesting (stored " + $StoredHash.Substring(0, 16) + "..., actual " + $ActualHash.Substring(0, 16) + "...) - Pi blocks injection until you re-run attest-plan.ps1")
        }
    }
} else {
    Write-Info "attestation: none (opt-in in legacy mode; default-on in -Autonomous / -Gated)"
}

# --- [5] Pi 扩展 ------------------------------------------------------------
$ExtensionEntry = Join-Path $SkillRoot "extensions\planning-with-files\index.ts"
if (Test-Path -LiteralPath $ExtensionEntry) {
    Write-Ok ("extension: " + $ExtensionEntry)
    $MissingScript = $false
    foreach ($Required in @("attest-plan.ps1", "check-complete.ps1", "resolve-plan-dir.ps1", "ledger-summary.ps1")) {
        if (-not (Test-Path -LiteralPath (Join-Path $Scripts $Required))) {
            Write-Warn ("extension: " + $Required + " missing - the extension calls it by relative path")
            $MissingScript = $true
        }
    }
    if (-not $MissingScript) {
        Write-Ok "extension: all helper scripts it calls are present"
    }
} else {
    Write-Fail "extension: index.ts missing - Pi gets no plan injection, /plan-* commands, or status bar"
}

Write-Info "hook injection comes from the Pi extension, not from shell scripts; nothing here needs Python or sh"
Write-Host "=== plan-doctor done ==="
exit 0
