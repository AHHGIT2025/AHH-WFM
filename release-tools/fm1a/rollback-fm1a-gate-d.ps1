param(
    [switch]$AllowPartialRecovery,
    [string]$ExpectedServerHostname = "AHH-WFM-SERV",
    [string]$RepoRoot = "D:\Apps\AHH-WFM\dev",
    [string]$AllowedBackupParent = "D:\Apps\AHH-WFM\backups",
    [string]$BackupRoot = "D:\Apps\AHH-WFM\backups\fm1a-5bac68d9",
    [string]$Pm2ParserScript = ""
)

$ErrorActionPreference = "Stop"

# ==============================================================================
# AHH WFM — FM-1A Gate D Rollback Script (SERVER — Code, Build & Web Service ONLY)
# Restores Authoritative Shana UAT Run 3 Baseline: 75b68b56bc87df00195a40090362f4b332a87f61
# IMPORTANT: Database schema recovery (db-pre-fm1a.sql) is a SEPARATE CIO-approved decision.
#            Because FM-1A migration 20261129131500 is strictly additive, restoring code/Web
#            to 75b68b56 is immediately safe without dropping tables or mutating live data.
# ==============================================================================

$AllowedPreBranches = @("fix/shana-uat-run3-blockers", "")
$BaselineSha = "75b68b56bc87df00195a40090362f4b332a87f61"
$TargetSha = "5bac68d9b50732a4b0b4e24686862935947bcacb"

$WebProcess = "ahh-wfm-web-dev"
$ProtectedServices = @(
    "ahh-wfm-mobile-dev",
    "ahh-wfm-manpower-reconciliation-worker-dev",
    "ahh-wfm-secfac-evaluation-worker-dev",
    "ahh-wfm-secfac-monitoring-worker-dev",
    "ahh-wfm-secfac-notification-worker-dev"
)
$ForbiddenWorker = "ahh-wfm-commercial-reminder-worker-dev"

if (-not $Pm2ParserScript) {
    $Pm2ParserScript = Join-Path $PSScriptRoot "parse-pm2-jlist.js"
}

function Get-CanonicalPath {
    param([string]$PathValue)
    if ([string]::IsNullOrWhiteSpace($PathValue)) { throw "Empty path provided for canonicalization" }
    return [System.IO.Path]::GetFullPath($PathValue).TrimEnd('\')
}

function Test-IsStrictChildPath {
    param([string]$ChildPath, [string]$ParentPath)
    $c = (Get-CanonicalPath -PathValue $ChildPath).ToLowerInvariant()
    $p = (Get-CanonicalPath -PathValue $ParentPath).ToLowerInvariant()
    return ($c -ne $p) -and $c.StartsWith($p + "\")
}

function Get-Pm2ProcessMap {
    $rawLines = & pm2 jlist
    if ($LASTEXITCODE -ne 0) { throw "pm2 jlist failed with exit code $LASTEXITCODE" }
    $rawJson = ($rawLines -join "`n")
    $normalized = $rawJson | & node $Pm2ParserScript
    if ($LASTEXITCODE -ne 0) { throw "PM2 JSON parser ($Pm2ParserScript) failed with exit code $LASTEXITCODE" }
    $list = ($normalized -join "`n") | ConvertFrom-Json
    $map = @{}
    foreach ($item in $list) {
        $map[$item.name] = [PSCustomObject]@{
            name     = $item.name
            pid      = $item.pid
            status   = $item.status
            restarts = $item.restarts
            pm2User  = $item.pm2User
        }
    }
    return $map
}

function Verify-BackupManifest {
    param([string]$BackupDir, [object[]]$ExpectedFiles)
    foreach ($entry in $ExpectedFiles) {
        $full = Join-Path $BackupDir $entry.path
        if (-not (Test-Path $full)) { throw "Backup integrity check failed: missing file $full" }
        $actual = (Get-FileHash -Path $full -Algorithm SHA256).Hash
        if ($actual -ne $entry.sha256) { throw "Backup integrity check failed: SHA-256 mismatch on $full" }
    }
}

function Copy-GeneratedClientSafe {
    param([string]$SourceDir, [string]$DestDir)
    if (-not (Test-Path $SourceDir)) { return }
    New-Item -ItemType Directory -Force -Path $DestDir | Out-Null
    foreach ($sf in (Get-ChildItem -Path $SourceDir -Recurse -File)) {
        $rel = $sf.FullName.Substring($SourceDir.Length).TrimStart('\')
        $dst = Join-Path $DestDir $rel
        $dstParent = Split-Path $dst -Parent
        if (-not (Test-Path $dstParent)) { New-Item -ItemType Directory -Force -Path $dstParent | Out-Null }
        if (Test-Path $dst) {
            if ((Get-FileHash -Path $sf.FullName -Algorithm SHA256).Hash -eq (Get-FileHash -Path $dst -Algorithm SHA256).Hash) {
                continue
            }
        }
        Copy-Item -Path $sf.FullName -Destination $dst -Force
    }
}

function Get-HttpStatusCode {
    param([string]$Uri)
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -Uri $Uri -MaximumRedirection 0 -TimeoutSec 15
        return [int]$resp.StatusCode
    } catch [System.Net.WebException] {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        throw
    }
}

function Wait-HttpStatusCode {
    param([string]$Uri, [int]$ExpectedCode, [int]$MaxAttempts = 8, [int]$DelaySeconds = 2)
    $lastError = $null; $lastCode = $null
    for ($i = 1; $i -le $MaxAttempts; $i++) {
        try {
            $lastCode = Get-HttpStatusCode -Uri $Uri
            if ($lastCode -eq $ExpectedCode) { return $lastCode }
        } catch {
            $lastError = $_.Exception.Message
        }
        if ($i -lt $MaxAttempts) { Start-Sleep -Seconds $DelaySeconds }
    }
    throw "Rollback health check failed for $Uri after $MaxAttempts attempts (expected=$ExpectedCode, lastCode=$lastCode, lastError=$lastError)"
}

if ($env:COMPUTERNAME -ine $ExpectedServerHostname) {
    throw "Hostname guard failed: current machine is '$env:COMPUTERNAME', expected '$ExpectedServerHostname'"
}
if (-not (Test-Path $Pm2ParserScript)) { throw "Required PM2 parser helper missing: $Pm2ParserScript" }

$canonRepo = Get-CanonicalPath -PathValue $RepoRoot
$canonBackupParent = Get-CanonicalPath -PathValue $AllowedBackupParent
$canonBackupRoot = Get-CanonicalPath -PathValue $BackupRoot

if (-not (Test-Path $canonRepo)) { throw "RepoRoot not found: $canonRepo" }
if (-not (Test-IsStrictChildPath -ChildPath $canonBackupRoot -ParentPath $canonBackupParent)) {
    throw "BackupRoot '$canonBackupRoot' must be a strict child of '$canonBackupParent'"
}
if (-not (Test-Path $canonBackupRoot)) { throw "BackupRoot not found: $canonBackupRoot" }

$manifestPath = Join-Path $canonBackupRoot "backup-manifest.json"
$preServicesPath = Join-Path $canonBackupRoot "pre-services.json"
if (-not (Test-Path $manifestPath)) { throw "Missing backup-manifest.json: $manifestPath" }

$manifest = Get-Content -Path $manifestPath -Raw | ConvertFrom-Json
if ($manifest.baselineSha -ne $BaselineSha -or $manifest.targetSha -ne $TargetSha) {
    throw "Backup manifest SHA mismatch! baseline=$($manifest.baselineSha) target=$($manifest.targetSha)"
}

$webBackupDir = Join-Path $canonBackupRoot "web\.next"
$genBackupDir = Join-Path $canonBackupRoot "prisma-generated"
Verify-BackupManifest -BackupDir $webBackupDir -ExpectedFiles $manifest.webFiles

Push-Location $canonRepo
try {
    $dirty = & git status --short
    if ($LASTEXITCODE -ne 0) { throw "git status failed" }
    if ($dirty) { throw "Refusing rollback on dirty working tree:`n$($dirty -join "`n")" }

    $head = (& git rev-parse HEAD).Trim()
    if ($AllowPartialRecovery) {
        if ($head -ne $TargetSha -and $head -ne $BaselineSha) {
            throw "Refusing partial recovery on unexpected HEAD '$head'"
        }
    } else {
        if ($head -ne $TargetSha) {
            throw "Refusing rollback on unexpected HEAD '$head' (expected '$TargetSha')"
        }
    }

    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $preserveDir = Join-Path $canonBackupRoot "rolled-back-$stamp"
    New-Item -ItemType Directory -Force -Path "$preserveDir\web" | Out-Null
    if (Test-Path (Join-Path $canonRepo "apps\web\.next")) {
        & robocopy (Join-Path $canonRepo "apps\web\.next") "$preserveDir\web\.next" /MIR /NFL /NDL /NJH /NJS | Out-Null
    }

    $preRollbackPm2 = Get-Pm2ProcessMap
    if ($preRollbackPm2.ContainsKey($WebProcess) -and $preRollbackPm2[$WebProcess].status -ne "stopped") {
        & pm2 stop $WebProcess
        if ($LASTEXITCODE -ne 0) { throw "pm2 stop $WebProcess failed" }
    }

    $restoreBranch = if ($null -ne $manifest.preBranch) { ([string]$manifest.preBranch).Trim() } else { "" }
    if ($AllowedPreBranches -notcontains $restoreBranch) {
        throw "Refusing rollback to unexpected preBranch '$restoreBranch' in backup-manifest.json"
    }
    if ($restoreBranch.Length -gt 0) {
        & git checkout $restoreBranch
        if ($LASTEXITCODE -ne 0) { throw "git checkout $restoreBranch failed" }
        $afterCoHead = (& git rev-parse HEAD).Trim()
        if ($afterCoHead -ne $BaselineSha) {
            & git reset --keep $BaselineSha
            if ($LASTEXITCODE -ne 0) { throw "git reset --keep $BaselineSha failed" }
        }
    } else {
        & git checkout --detach $BaselineSha
        if ($LASTEXITCODE -ne 0) { throw "git checkout --detach $BaselineSha failed" }
    }

    $restoredHead = (& git rev-parse HEAD).Trim()
    if ($restoredHead -ne $BaselineSha) { throw "HEAD verification failed after rollback: $restoredHead" }

    Copy-GeneratedClientSafe -SourceDir $genBackupDir -DestDir (Join-Path $canonRepo "packages\database\src\generated")

    & robocopy $webBackupDir (Join-Path $canonRepo "apps\web\.next") /MIR /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Failed restoring Web .next from backup ($LASTEXITCODE)" }

    & pm2 restart $WebProcess
    if ($LASTEXITCODE -ne 0) { throw "pm2 restart $WebProcess failed" }

    foreach ($url in @(
        "http://127.0.0.1:3200/api/auth/csrf",
        "http://10.10.50.24:3200/api/auth/csrf"
    )) {
        Wait-HttpStatusCode -Uri $url -ExpectedCode 200 -MaxAttempts 8 -DelaySeconds 2 | Out-Null
    }

    $unauthCode = Get-HttpStatusCode -Uri "http://10.10.50.24:3200/api/v1/employees"
    if ($unauthCode -ne 401) {
        throw "Rollback auth guard check failed: expected 401 on unauthenticated /api/v1/employees, got $unauthCode"
    }

    $postPm2 = Get-Pm2ProcessMap
    if (-not $postPm2.ContainsKey($WebProcess) -or $postPm2[$WebProcess].status -ne "online") {
        throw "Web is not online after rollback restart"
    }
    if (Test-Path $preServicesPath) {
        $preSnap = Get-Content -Path $preServicesPath -Raw | ConvertFrom-Json
        foreach ($svc in $ProtectedServices) {
            if (-not $postPm2.ContainsKey($svc) -or $postPm2[$svc].status -ne "online") {
                throw "Protected service $svc is missing or not online after rollback!"
            }
            $before = $preSnap.$svc
            $after = $postPm2[$svc]
            if ($after.pid -ne $before.pid -or $after.restarts -ne $before.restarts) {
                throw "Protected service $svc state changed during rollback!"
            }
        }
    }
    if ($postPm2.ContainsKey($ForbiddenWorker) -and $postPm2[$ForbiddenWorker].status -eq "online") {
        throw "Forbidden worker $ForbiddenWorker is online after rollback!"
    }

    $finalBranch = ((& git branch --show-current) -join "").Trim()
    Write-Host "FM1A_ROLLBACK_OK (Code, Build & Web Service Restored)"
    Write-Host "  Branch       : $(if ($finalBranch) { $finalBranch } else { '<DETACHED HEAD>' })"
    Write-Host "  HEAD         : $restoredHead"
    Write-Host "  PreservedDir : $preserveDir"
    Write-Host "  DB Note      : Additive FM-1A DB migration was NOT reverted automatically. Full DB restore from $canonBackupRoot\db-pre-fm1a.sql requires separate CIO authorization."
} finally {
    Pop-Location
}
