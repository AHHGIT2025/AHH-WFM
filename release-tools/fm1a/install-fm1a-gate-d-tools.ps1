param(
    [switch]$ExecuteInstall,
    [string]$RollbackFromBackup = "",
    [string]$ExpectedServerHostname = "AHH-WFM-SERV",
    [string]$RepoRoot = "D:\Apps\AHH-WFM\dev",
    [string]$DeployToolsDir = "D:\Apps\AHH-WFM\deploy-tools",
    [string]$AllowedStagingParent = "D:\Apps\AHH-WFM\staging",
    [string]$AllowedBackupParent = "D:\Apps\AHH-WFM\backups",
    [string]$ToolingRef = "release/fm1a-gate-d-tools",
    [string]$ExpectedToolingSha = "",
    [hashtable]$ExpectedFileHashes = $null
)

$ErrorActionPreference = "Stop"

# ==============================================================================
# AHH WFM — Hardened Git-Based FM-1A Gate D Tooling Installer & Rollback (SERVER)
# - PowerShell 5.1 compatible, fail-closed, byte-preserving (`git -c core.autocrlf=false archive`)
# - Never reuses or deletes pre-existing staging/backup directories
# - Hardens NTFS ACLs before extraction or backup writes
# - Never modifies deployed Git HEAD, database, or PM2 processes
# ==============================================================================

$ExpectedOrigin = "https://github.com/AHHGIT2025/AHH-WFM.git"
$OwnerMarkerName = ".fm1a-tools-install-owner"

function Get-CanonicalPath {
    param([string]$PathValue)
    if ([string]::IsNullOrWhiteSpace($PathValue)) { throw "Empty path provided" }
    return [System.IO.Path]::GetFullPath($PathValue).TrimEnd('\')
}

function Test-IsStrictChildPath {
    param([string]$ChildPath, [string]$ParentPath)
    $c = (Get-CanonicalPath -PathValue $ChildPath).ToLowerInvariant()
    $p = (Get-CanonicalPath -PathValue $ParentPath).ToLowerInvariant()
    return ($c -ne $p) -and $c.StartsWith($p + "\")
}

function Assert-ProtectedDirectoryAcl {
    param([string]$DirPath, [string]$Label)
    if (-not (Test-Path $DirPath)) { throw "$Label does not exist: $DirPath" }
    $acl = Get-Acl -Path $DirPath
    $unsafe = @("Everyone", "BUILTIN\Users", "NT AUTHORITY\Authenticated Users", "BUILTIN\IIS_IUSRS", "BUILTIN\Guests", "NT AUTHORITY\Anonymous Logon")
    foreach ($rule in $acl.Access) {
        if ($rule.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow) { continue }
        foreach ($bad in $unsafe) {
            if ($rule.IdentityReference.Value -ieq $bad) {
                throw "Unsafe NTFS ACL on $Label ($DirPath): '$($rule.IdentityReference.Value)' has Allow '$($rule.FileSystemRights)'"
            }
        }
    }
    if (-not $acl.AreAccessRulesProtected) {
        throw "Unsafe NTFS ACL on $Label ($DirPath): ACL inheritance is not disabled"
    }
}

function Protect-NewDirectory {
    param([string]$DirPath, [string]$Label)
    if (Test-Path $DirPath) {
        throw "$Label already exists (refusing overwrite or reuse): $DirPath"
    }
    New-Item -ItemType Directory -Force -Path $DirPath | Out-Null
    $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $DirPath /inheritance:r /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" /grant:r "BUILTIN\Administrators:(OI)(CI)F" /grant:r "${me}:(OI)(CI)F" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "icacls failed on $Label ($DirPath), exit=$LASTEXITCODE" }
    Assert-ProtectedDirectoryAcl -DirPath $DirPath -Label $Label
}

if ($env:COMPUTERNAME -ine $ExpectedServerHostname) {
    throw "Hostname guard failed: current machine is '$env:COMPUTERNAME', expected '$ExpectedServerHostname'"
}

$canonRepo = Get-CanonicalPath -PathValue $RepoRoot
$canonDeployDir = Get-CanonicalPath -PathValue $DeployToolsDir
$canonStagingParent = Get-CanonicalPath -PathValue $AllowedStagingParent
$canonBackupParent = Get-CanonicalPath -PathValue $AllowedBackupParent

# ==============================================================================
# MODE A: GUARDED TOOLING ROLLBACK (-RollbackFromBackup)
# ==============================================================================
if (-not [string]::IsNullOrWhiteSpace($RollbackFromBackup)) {
    $canonRollbackDir = Get-CanonicalPath -PathValue $RollbackFromBackup
    if (-not (Test-IsStrictChildPath -ChildPath $canonRollbackDir -ParentPath $canonBackupParent)) {
        throw "RollbackFromBackup '$canonRollbackDir' must be a strict child of '$canonBackupParent'"
    }
    $manifestPath = Join-Path $canonRollbackDir "tooling-backup-manifest.json"
    if (-not (Test-Path $manifestPath)) { throw "Missing tooling-backup-manifest.json in $canonRollbackDir" }
    $manifest = Get-Content -Path $manifestPath -Raw | ConvertFrom-Json
    if ((Get-CanonicalPath -PathValue ([string]$manifest.deployToolsDir)).ToLowerInvariant() -ne $canonDeployDir.ToLowerInvariant()) {
        throw "Backup manifest deployToolsDir mismatch: $($manifest.deployToolsDir)"
    }
    # Verify all backed-up files before mutating DeployToolsDir
    foreach ($entry in $manifest.files) {
        if ($entry.existedBefore -eq $true) {
            $bakFile = Join-Path $canonRollbackDir $entry.name
            if (-not (Test-Path $bakFile)) { throw "Missing backed-up file: $bakFile" }
            $actual = (Get-FileHash -Path $bakFile -Algorithm SHA256).Hash
            if ($actual -ne $entry.priorSha256) { throw "Backup SHA-256 mismatch on $($entry.name)" }
        }
    }
    foreach ($entry in $manifest.files) {
        $dstFile = Join-Path $canonDeployDir $entry.name
        if ($entry.existedBefore -eq $true) {
            $bakFile = Join-Path $canonRollbackDir $entry.name
            Copy-Item -Path $bakFile -Destination $dstFile -Force
            $restoredHash = (Get-FileHash -Path $dstFile -Algorithm SHA256).Hash
            if ($restoredHash -ne $entry.priorSha256) { throw "Restored SHA-256 mismatch on $($entry.name)" }
        } else {
            if (Test-Path $dstFile) { Remove-Item -Path $dstFile -Force }
        }
    }
    Write-Host "TOOLING_ROLLBACK_OK"
    Write-Host "  RestoredFrom : $canonRollbackDir"
    Write-Host "  DeployTools  : $canonDeployDir"
    exit 0
}

# ==============================================================================
# MODE B: VERIFY / INSTALL TOOLING FROM COMPANY GITHUB VIA GIT ARCHIVE
# ==============================================================================
foreach ($tool in @("git", "tar", "icacls")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Required tool missing from PATH: $tool"
    }
}
if ([string]::IsNullOrWhiteSpace($ExpectedToolingSha) -or $ExpectedToolingSha -notmatch '^[0-9a-fA-F]{40}$') {
    throw "ExpectedToolingSha must be an explicit 40-character commit SHA"
}
if ($null -eq $ExpectedFileHashes -or $ExpectedFileHashes.Count -eq 0) {
    throw "ExpectedFileHashes hashtable is required (filename -> expected LF SHA-256)"
}
if (-not (Test-Path (Join-Path $canonRepo ".git"))) {
    throw "Not a git repository: $canonRepo"
}

$runId = (Get-Date -Format "yyyyMMdd-HHmmss") + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
$stageDir = Join-Path $canonStagingParent "fm1a-tools-$runId"
$backupDir = Join-Path $canonBackupParent "deploy-tools-pre-fm1a-$runId"
$stageCreatedByThisRun = $false

Push-Location $canonRepo
try {
    $originUrl = (& git remote get-url origin).Trim()
    if ($originUrl -ne $ExpectedOrigin) {
        throw "Unexpected origin '$originUrl' (expected Company GitHub '$ExpectedOrigin')"
    }
    $preHead = (& git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0) { throw "git rev-parse HEAD failed" }

    & git fetch origin $ToolingRef
    if ($LASTEXITCODE -ne 0) { throw "git fetch origin $ToolingRef failed" }
    $fetchedSha = (& git rev-parse "origin/$ToolingRef").Trim()
    if ($LASTEXITCODE -ne 0 -or $fetchedSha -ine $ExpectedToolingSha) {
        throw "Tooling ref origin/$ToolingRef SHA mismatch: got '$fetchedSha', expected '$ExpectedToolingSha'"
    }

    # Create protected unique staging directory with ownership marker
    New-Item -ItemType Directory -Force -Path $canonStagingParent | Out-Null
    Protect-NewDirectory -DirPath $stageDir -Label "ToolingStagingDir"
    $stageCreatedByThisRun = $true
    Set-Content -Path (Join-Path $stageDir $OwnerMarkerName) -Value "owned-by-fm1a-tools-installer-$runId" -Encoding ASCII

    $tarPath = Join-Path $stageDir "fm1a-tools.tar"
    & git -c core.autocrlf=false archive --format=tar --output="$tarPath" $ExpectedToolingSha release-tools/fm1a
    if ($LASTEXITCODE -ne 0) { throw "git archive failed with exit code $LASTEXITCODE" }
    & tar -xf "$tarPath" -C "$stageDir"
    if ($LASTEXITCODE -ne 0) { throw "tar extraction failed with exit code $LASTEXITCODE" }

    $extractedDir = Join-Path $stageDir "release-tools\fm1a"
    foreach ($fname in ($ExpectedFileHashes.Keys | Sort-Object)) {
        $extFile = Join-Path $extractedDir $fname
        if (-not (Test-Path $extFile)) { throw "Expected artifact missing from archive: $fname" }
        $actual = (Get-FileHash -Path $extFile -Algorithm SHA256).Hash
        if ($actual -ine $ExpectedFileHashes[$fname]) {
            throw "Extracted LF SHA-256 mismatch on ${fname}: actual=$actual, expected=$($ExpectedFileHashes[$fname])"
        }
    }

    $midHead = (& git rev-parse HEAD).Trim()
    if ($midHead -ne $preHead) { throw "Unexpected HEAD change during archive verification!" }

    if (-not $ExecuteInstall) {
        Write-Host "TOOLING_VERIFY_OK (Dry-run verified all $($ExpectedFileHashes.Count) LF SHA-256 hashes; DeployToolsDir untouched. Pass -ExecuteInstall to promote.)"
        Write-Host "  ToolingSha : $ExpectedToolingSha"
        Write-Host "  RepoHEAD   : $midHead (unchanged)"
        exit 0
    }

    # Create protected unique backup directory before modifying DeployToolsDir
    New-Item -ItemType Directory -Force -Path $canonBackupParent, $canonDeployDir | Out-Null
    Protect-NewDirectory -DirPath $backupDir -Label "ToolingBackupDir"

    $backupRecords = @()
    foreach ($fname in ($ExpectedFileHashes.Keys | Sort-Object)) {
        $existing = Join-Path $canonDeployDir $fname
        if (Test-Path $existing) {
            $priorSha = (Get-FileHash -Path $existing -Algorithm SHA256).Hash
            Copy-Item -Path $existing -Destination (Join-Path $backupDir $fname) -Force
            $backupRecords += [PSCustomObject]@{ name = $fname; existedBefore = $true; priorSha256 = $priorSha }
        } else {
            $backupRecords += [PSCustomObject]@{ name = $fname; existedBefore = $false; priorSha256 = $null }
        }
    }
    [PSCustomObject]@{
        createdAt      = (Get-Date).ToString("o")
        hostname       = $env:COMPUTERNAME
        toolingSha     = $ExpectedToolingSha
        deployToolsDir = $canonDeployDir
        files          = $backupRecords
    } | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $backupDir "tooling-backup-manifest.json") -Encoding UTF8

    # Promote verified files & re-verify destination hashes
    foreach ($fname in ($ExpectedFileHashes.Keys | Sort-Object)) {
        $srcFile = Join-Path $extractedDir $fname
        $dstFile = Join-Path $canonDeployDir $fname
        Copy-Item -Path $srcFile -Destination $dstFile -Force
        $destSha = (Get-FileHash -Path $dstFile -Algorithm SHA256).Hash
        if ($destSha -ine $ExpectedFileHashes[$fname]) {
            throw "Destination SHA-256 mismatch on ${fname}: actual=$destSha, expected=$($ExpectedFileHashes[$fname])"
        }
    }

    $postHead = (& git rev-parse HEAD).Trim()
    if ($postHead -ne $preHead) { throw "Unexpected HEAD mutation during tooling installation!" }

    Write-Host "TOOLING_INSTALL_OK"
    Write-Host "  ToolingSha  : $ExpectedToolingSha"
    Write-Host "  DeployTools : $canonDeployDir"
    Write-Host "  BackupDir   : $backupDir"
    Write-Host "  RepoHEAD    : $postHead (unchanged)"
} finally {
    Pop-Location
    if ($stageCreatedByThisRun -and (Test-Path $stageDir) -and (Test-IsStrictChildPath -ChildPath $stageDir -ParentPath $canonStagingParent) -and (Test-Path (Join-Path $stageDir $OwnerMarkerName))) {
        Remove-Item -Path $stageDir -Recurse -Force
    }
}
