param(
    [switch]$ExecuteDeployment,
    [switch]$TestServerSnapshotMode,
    [string]$ExpectedServerHostname = "AHH-WFM-SERV",
    [string]$RepoRoot = "D:\Apps\AHH-WFM\dev",
    [string]$AllowedBackupParent = "D:\Apps\AHH-WFM\backups",
    [string]$BackupRoot = "D:\Apps\AHH-WFM\backups\fm1a-5bac68d9",
    [string]$AllowedStagingParent = "D:\Apps\AHH-WFM\staging",
    [string]$StagingRoot = "D:\Apps\AHH-WFM\staging\fm1a-5bac68d9",
    [string]$ExpectedComplianceStorageRoot = "D:\Apps\AHH-WFM\storage\compliance",
    [string]$BackupCertificationPath = "D:\Apps\AHH-WFM\backups\fm1a-backup-certification.json",
    [string]$SnapshotCertificationPath = "D:\Apps\AHH-WFM\backups\fm1a-uat-snapshot-certification.json",
    [string]$MySqlDumpPath = "",
    [string]$Pm2ParserScript = ""
)

$ErrorActionPreference = "Stop"

# ==============================================================================
# AHH WFM — FM-1A Employee Compliance Foundation Gate D Deployment Script (SERVER)
# Default Mode  : FAIL-CLOSED READ-ONLY PREFLIGHT (zero writes, zero fetch, zero PM2/DB mutations)
# Live Mode     : Requires explicit -ExecuteDeployment switch after CIO Gate D approval
# Target Branch : release/fm1a-on-shana-uat-run3
# Target SHA    : 5bac68d9b50732a4b0b4e24686862935947bcacb
# Baseline SHA  : 75b68b56bc87df00195a40090362f4b332a87f61 (Shana UAT Run 3)
# Migration     : 20261129131500_add_fm1a_employee_compliance_verification (additive)
# Scope         : OBSERVE-only Web cutover + additive DB migration (0 Mobile/Worker restarts)
# Interruption  : Brief Web-only interruption (~5-15s) during cutover & PM2 restart
# ==============================================================================

$AllowedPreBranches = @("fix/shana-uat-run3-blockers", "")
$TargetBranch = "release/fm1a-on-shana-uat-run3"
$BaselineSha = "75b68b56bc87df00195a40090362f4b332a87f61"
$TargetSha = "5bac68d9b50732a4b0b4e24686862935947bcacb"
$ExpectedOrigin = "https://github.com/AHHGIT2025/AHH-WFM.git"

# Cryptographically pinned FM-1A migration & schema Git blobs from 5bac68d9b50732a4b0b4e24686862935947bcacb
$ExpectedMigration = "20261129131500_add_fm1a_employee_compliance_verification"
$ExpectedMigrationRelPath = "packages/database/prisma/migrations/$ExpectedMigration/migration.sql"
$ExpectedMigrationGitBlob = "3cfb9612142fd2ed5949a4e432736fefeac596a3"
$ExpectedSchemaGitBlob = "46c5757d2a203e32157d58fb77c048487155e202"
$ExpectedDiffFileCount = 36

$WebProcess = "ahh-wfm-web-dev"
$ProtectedServices = @(
    "ahh-wfm-mobile-dev",
    "ahh-wfm-manpower-reconciliation-worker-dev",
    "ahh-wfm-secfac-evaluation-worker-dev",
    "ahh-wfm-secfac-monitoring-worker-dev",
    "ahh-wfm-secfac-notification-worker-dev"
)
$ForbiddenWorker = "ahh-wfm-commercial-reminder-worker-dev"
$StagingOwnerMarker = ".fm1a-gate-d-staging-owner"

if (-not $Pm2ParserScript) {
    $Pm2ParserScript = Join-Path $PSScriptRoot "parse-pm2-jlist.js"
}

function Get-CanonicalPath {
    param([string]$PathValue)
    if ([string]::IsNullOrWhiteSpace($PathValue)) {
        throw "Empty path provided for canonicalization"
    }
    return [System.IO.Path]::GetFullPath($PathValue).TrimEnd('\')
}

function Test-IsStrictChildPath {
    param([string]$ChildPath, [string]$ParentPath)
    $c = (Get-CanonicalPath -PathValue $ChildPath).ToLowerInvariant()
    $p = (Get-CanonicalPath -PathValue $ParentPath).ToLowerInvariant()
    return ($c -ne $p) -and $c.StartsWith($p + "\")
}

function Assert-ProtectedDirectoryAcl {
    param(
        [string]$DirPath,
        [string]$Label
    )
    if (-not (Test-Path $DirPath)) {
        throw "$Label directory does not exist for ACL check: $DirPath"
    }
    $acl = Get-Acl -Path $DirPath
    $unsafeIdentities = @(
        "Everyone",
        "BUILTIN\Users",
        "NT AUTHORITY\Authenticated Users",
        "BUILTIN\IIS_IUSRS",
        "BUILTIN\Guests",
        "NT AUTHORITY\Anonymous Logon"
    )
    foreach ($rule in $acl.Access) {
        if ($rule.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow) { continue }
        $id = $rule.IdentityReference.Value
        foreach ($bad in $unsafeIdentities) {
            if ($id -ieq $bad) {
                throw "Unsafe NTFS ACL on $Label ($DirPath): broad identity '$id' has Allow '$($rule.FileSystemRights)'"
            }
        }
    }
    if (-not $acl.AreAccessRulesProtected) {
        throw "Unsafe NTFS ACL on $Label ($DirPath): ACL inheritance is NOT disabled (AreAccessRulesProtected=False)"
    }
}

function Protect-DirectoryAcl {
    param(
        [string]$DirPath,
        [string]$Label
    )
    if (-not (Test-Path $DirPath)) {
        New-Item -ItemType Directory -Force -Path $DirPath | Out-Null
    }
    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $grantArgs = @(
        $DirPath,
        "/inheritance:r",
        "/grant:r", "NT AUTHORITY\SYSTEM:(OI)(CI)F",
        "/grant:r", "BUILTIN\Administrators:(OI)(CI)F",
        "/grant:r", "${currentUser}:(OI)(CI)F"
    )
    & icacls @grantArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed hardening NTFS ACL via icacls on $Label ($DirPath), exit=$LASTEXITCODE"
    }
    Assert-ProtectedDirectoryAcl -DirPath $DirPath -Label $Label
}

function Assert-BackupCertification {
    param(
        [string]$CertPath,
        [string]$CanonicalStorageRoot
    )
    if (-not (Test-Path $CertPath)) {
        throw "Backup certification record missing: $CertPath (required to certify DB restore, uploads, compliance storage, and off-server backup)"
    }
    try {
        $cert = Get-Content -Path $CertPath -Raw | ConvertFrom-Json
    } catch {
        throw "Backup certification JSON is invalid ($CertPath): $($_.Exception.Message)"
    }
    if ($cert.dbRestoreTested -ne $true -or [string]::IsNullOrWhiteSpace([string]$cert.dbRestoreEvidence)) {
        throw "Backup certification failed: dbRestoreTested=true and non-empty dbRestoreEvidence are required"
    }
    if ($cert.uploadsBackupCovered -ne $true) {
        throw "Backup certification failed: uploadsBackupCovered=true is required"
    }
    if ($cert.complianceStorageBackupCovered -ne $true) {
        throw "Backup certification failed: complianceStorageBackupCovered=true is required"
    }
    $certStorage = Get-CanonicalPath -PathValue ([string]$cert.complianceStorageRoot)
    if ($certStorage.ToLowerInvariant() -ne $CanonicalStorageRoot.ToLowerInvariant()) {
        throw "Backup certification storage mismatch: certified='$certStorage', expected='$CanonicalStorageRoot'"
    }
    if ($cert.offServerBackupProtected -ne $true -or [string]::IsNullOrWhiteSpace([string]$cert.offServerTarget)) {
        throw "Backup certification failed: offServerBackupProtected=true and non-empty offServerTarget are required"
    }
    if ([string]::IsNullOrWhiteSpace([string]$cert.certifiedBy) -or [string]::IsNullOrWhiteSpace([string]$cert.certifiedAt)) {
        throw "Backup certification failed: certifiedBy and certifiedAt are required"
    }
    return $cert
}

function Assert-UatSnapshotCertification {
    param(
        [string]$CertPath,
        [string]$ExpectedHostname,
        [string]$CanonicalStorageRoot
    )
    if ($env:COMPUTERNAME -ine $ExpectedHostname) {
        throw "UAT Snapshot Mode refused: current hostname '$env:COMPUTERNAME' does not match named UAT server '$ExpectedHostname'"
    }
    if (-not (Test-Path $CertPath)) {
        throw "UAT Snapshot certification record missing: $CertPath (fail-closed; never fabricate snapshot evidence)"
    }
    try {
        $snap = Get-Content -Path $CertPath -Raw | ConvertFrom-Json
    } catch {
        throw "UAT Snapshot certification JSON is invalid ($CertPath): $($_.Exception.Message)"
    }
    if ([string]::IsNullOrWhiteSpace([string]$snap.serverHostname) -or ([string]$snap.serverHostname).Trim() -ine $ExpectedHostname) {
        throw "UAT Snapshot certification failed: serverHostname='$($snap.serverHostname)' does not match named UAT server '$ExpectedHostname'"
    }
    if ([string]::IsNullOrWhiteSpace([string]$snap.snapshotReference)) {
        throw "UAT Snapshot certification failed: non-empty snapshotReference is required"
    }
    if ([string]::IsNullOrWhiteSpace([string]$snap.snapshotCreatedAt)) {
        throw "UAT Snapshot certification failed: non-empty snapshotCreatedAt timestamp is required"
    }
    $parsedTs = [DateTimeOffset]::MinValue
    if (-not [DateTimeOffset]::TryParse([string]$snap.snapshotCreatedAt, [ref]$parsedTs)) {
        throw "UAT Snapshot certification failed: snapshotCreatedAt '$($snap.snapshotCreatedAt)' is not a valid timestamp"
    }
    if ($snap.coversApplicationVolumes -ne $true) {
        throw "UAT Snapshot certification failed: coversApplicationVolumes=true is required"
    }
    if ($snap.coversDatabase -ne $true) {
        throw "UAT Snapshot certification failed: coversDatabase=true is required"
    }
    if ($snap.coversComplianceStorage -ne $true) {
        throw "UAT Snapshot certification failed: coversComplianceStorage=true is required"
    }
    $snapStorage = Get-CanonicalPath -PathValue ([string]$snap.complianceStorageRoot)
    if ($snapStorage.ToLowerInvariant() -ne $CanonicalStorageRoot.ToLowerInvariant()) {
        throw "UAT Snapshot certification storage mismatch: certified='$snapStorage', expected='$CanonicalStorageRoot'"
    }
    $hasUncoveredProp = $null -ne $snap.PSObject.Properties["uncoveredExternalDependencies"]
    if (-not $hasUncoveredProp -or $null -eq $snap.uncoveredExternalDependencies) {
        throw "UAT Snapshot certification failed: uncoveredExternalDependencies array must be explicitly declared (use [] if none)"
    }
    if ($snap.cioAccepted -ne $true -or [string]::IsNullOrWhiteSpace([string]$snap.cioAcceptedBy) -or [string]::IsNullOrWhiteSpace([string]$snap.cioAcceptedAt)) {
        throw "UAT Snapshot certification failed: cioAccepted=true, cioAcceptedBy, and cioAcceptedAt are required"
    }
    return $snap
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

function Get-ProtectedServiceSnapshot {
    param([hashtable]$Pm2Map)
    $snap = @{}
    foreach ($svc in $ProtectedServices) {
        if (-not $Pm2Map.ContainsKey($svc)) {
            throw "Required protected PM2 service missing: $svc"
        }
        if ($Pm2Map[$svc].status -ne "online") {
            throw "Required protected PM2 service is not online: $svc (status=$($Pm2Map[$svc].status))"
        }
        $snap[$svc] = [PSCustomObject]@{
            present  = $true
            status   = $Pm2Map[$svc].status
            pid      = $Pm2Map[$svc].pid
            restarts = $Pm2Map[$svc].restarts
            pm2User  = $Pm2Map[$svc].pm2User
        }
    }
    return $snap
}

function Assert-ProtectedServicesUnchanged {
    param(
        [hashtable]$BeforeSnap,
        [hashtable]$AfterPm2Map
    )
    foreach ($svc in $ProtectedServices) {
        if (-not $AfterPm2Map.ContainsKey($svc)) {
            throw "Protected service missing after operation: $svc"
        }
        $before = $BeforeSnap[$svc]
        $after = $AfterPm2Map[$svc]
        if ($after.status -ne "online" -or $after.status -ne $before.status -or $after.pid -ne $before.pid -or $after.restarts -ne $before.restarts) {
            throw "Protected service $svc state changed! Before(status=$($before.status),pid=$($before.pid),restarts=$($before.restarts)) After(status=$($after.status),pid=$($after.pid),restarts=$($after.restarts))"
        }
    }
    if ($AfterPm2Map.ContainsKey($ForbiddenWorker) -and $AfterPm2Map[$ForbiddenWorker].status -eq "online") {
        throw "Forbidden worker $ForbiddenWorker is online!"
    }
}

function Get-EnvFilesForDir {
    param([string]$DirPath)
    if (-not (Test-Path $DirPath)) { return @() }
    return @(Get-ChildItem -Path $DirPath -Filter ".env*" -File -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notmatch '\.(example|sample|template)$' } |
        Sort-Object Name)
}

function Find-EnvKeyStatus {
    param(
        [string]$RootPath,
        [string]$KeyName,
        [int]$MinLength = 1
    )
    $procVal = [Environment]::GetEnvironmentVariable($KeyName)
    if ($procVal -and $procVal.Trim().Length -ge $MinLength) {
        return [PSCustomObject]@{ ok = $true; source = "process-env"; value = $procVal.Trim() }
    }
    $searchDirs = @((Join-Path $RootPath "apps\web"), (Join-Path $RootPath "packages\database"), $RootPath)
    foreach ($dir in $searchDirs) {
        foreach ($f in (Get-EnvFilesForDir -DirPath $dir)) {
            $lines = Get-Content -Path $f.FullName -ErrorAction SilentlyContinue
            foreach ($line in $lines) {
                if ($line -match "^\s*${KeyName}\s*=\s*(.+?)\s*$") {
                    $val = $Matches[1].Trim().Trim('"').Trim("'")
                    if ($val.Length -ge $MinLength) {
                        $rel = $f.FullName.Substring($RootPath.Length).TrimStart('\')
                        return [PSCustomObject]@{ ok = $true; source = $rel; value = $val }
                    }
                }
            }
        }
    }
    return [PSCustomObject]@{ ok = $false; source = $null; value = $null }
}

function Get-DirSha256Manifest {
    param([string]$RootPath)
    $files = Get-ChildItem -Path $RootPath -Recurse -File | Sort-Object FullName
    $entries = @()
    foreach ($f in $files) {
        $rel = $f.FullName.Substring($RootPath.Length).TrimStart('\')
        $hash = (Get-FileHash -Path $f.FullName -Algorithm SHA256).Hash
        $entries += [PSCustomObject]@{
            path   = $rel
            sha256 = $hash
            bytes  = $f.Length
        }
    }
    return $entries
}

function Copy-GeneratedClientSafe {
    param([string]$SourceDir, [string]$DestDir)
    if (-not (Test-Path $SourceDir)) { throw "Missing generated Prisma client source: $SourceDir" }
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

function Remove-OwnedStagingSafe {
    param(
        [string]$PathToClean,
        [string]$RepoPath,
        [string]$AllowedParent,
        [bool]$CreatedByThisRun
    )
    if (-not $CreatedByThisRun) { return }
    if (-not (Test-Path $PathToClean)) { return }
    if (-not (Test-IsStrictChildPath -ChildPath $PathToClean -ParentPath $AllowedParent)) {
        throw "Refusing staging cleanup outside allowed parent: $PathToClean"
    }
    $markerFile = Join-Path $PathToClean $StagingOwnerMarker
    if (-not (Test-Path $markerFile)) {
        throw "Refusing staging cleanup without ownership marker: $PathToClean"
    }
    $nmJunction = Join-Path $PathToClean "node_modules"
    if (Test-Path $nmJunction) {
        $item = Get-Item -Path $nmJunction -Force
        if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
            cmd /c rmdir "$nmJunction" | Out-Null
        }
    }
    Push-Location $RepoPath
    try {
        & git worktree remove --force "$PathToClean" 2>$null | Out-Null
    } finally {
        Pop-Location
    }
    if (Test-Path $PathToClean) {
        Remove-Item -Path $PathToClean -Recurse -Force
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
    throw "Health check failed for $Uri after $MaxAttempts attempts (expected=$ExpectedCode, lastCode=$lastCode, lastError=$lastError)"
}

function Resolve-MySqlDumpExecutable {
    param([string]$ExplicitPath = "")
    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) {
        $cand = Get-CanonicalPath -PathValue $ExplicitPath
        if (-not (Test-Path $cand -PathType Leaf)) {
            throw "Explicit -MySqlDumpPath does not exist: $cand"
        }
        $leaf = (Split-Path $cand -Leaf).ToLowerInvariant()
        if ($leaf -ne "mysqldump.exe" -and $leaf -ne "mysqldump.cmd") {
            throw "Explicit -MySqlDumpPath must point to mysqldump.exe: $cand"
        }
        $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        & $cand --version 2>&1 | Out-Null
        $verExit = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($verExit -ne 0) { throw "Explicit -MySqlDumpPath failed --version check (exit=$verExit): $cand" }
        return $cand
    }

    $fromPath = Get-Command mysqldump -ErrorAction SilentlyContinue
    if ($fromPath) { return $fromPath.Source }

    $searchPatterns = @(
        "C:\Program Files\MySQL\MySQL Server *\bin\mysqldump.exe",
        "C:\Program Files\MySQL\MySQL Shell *\bin\mysqldump.exe",
        "C:\Program Files\MariaDB *\bin\mysqldump.exe",
        "C:\xampp\mysql\bin\mysqldump.exe",
        "D:\MySQL\*\bin\mysqldump.exe"
    )
    foreach ($pat in $searchPatterns) {
        $found = Get-Item -Path $pat -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
        if ($found) {
            $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
            & $found.FullName --version 2>&1 | Out-Null
            $verExit = $LASTEXITCODE
            $ErrorActionPreference = $prev
            if ($verExit -eq 0) { return $found.FullName }
        }
    }
    throw "mysqldump.exe not found in PATH or standard MySQL install directories. Locate mysqldump.exe (read-only) and pass -MySqlDumpPath '<full path>'. Pre-migration database backup cannot be bypassed."
}

function Invoke-MySqlBackupFromUrl {
    param([string]$DatabaseUrl, [string]$OutputSqlPath, [string]$LogPath, [string]$MySqlDumpExe)
    if ([string]::IsNullOrWhiteSpace($MySqlDumpExe) -or -not (Test-Path $MySqlDumpExe -PathType Leaf)) {
        throw "Resolved mysqldump executable is invalid: $MySqlDumpExe"
    }
    $u = [System.Uri]$DatabaseUrl
    $userInfo = $u.UserInfo.Split(':', 2)
    $dbUser = [System.Uri]::UnescapeDataString($userInfo[0])
    $dbPass = if ($userInfo.Length -gt 1) { [System.Uri]::UnescapeDataString($userInfo[1]) } else { "" }
    $dbHost = $u.Host
    $dbPort = if ($u.Port -gt 0) { $u.Port } else { 3306 }
    $dbName = $u.AbsolutePath.TrimStart('/')

    $prevMysqlPwd = $env:MYSQL_PWD
    $prevEap = $ErrorActionPreference
    try {
        $env:MYSQL_PWD = $dbPass
        $ErrorActionPreference = "Continue"
        & $MySqlDumpExe "--host=$dbHost" "--port=$dbPort" "--user=$dbUser" --single-transaction --routines --triggers --hex-blob "--result-file=$OutputSqlPath" $dbName 2> $LogPath
        $dumpExit = $LASTEXITCODE
    } finally {
        $env:MYSQL_PWD = $prevMysqlPwd
        $ErrorActionPreference = $prevEap
    }
    if ($dumpExit -ne 0) { throw "Pre-migration mysqldump failed with exit code $dumpExit (see $LogPath)" }
    if (-not (Test-Path $OutputSqlPath)) { throw "Pre-migration mysqldump output missing: $OutputSqlPath" }
    $dumpItem = Get-Item $OutputSqlPath
    if ($dumpItem.Length -lt 1024) { throw "Pre-migration mysqldump file unexpectedly small ($($dumpItem.Length) bytes): $OutputSqlPath" }
    $tailLines = (Get-Content -Path $OutputSqlPath -Tail 10) -join "`n"
    if ($tailLines -notmatch 'Dump completed') {
        throw "Pre-migration mysqldump consistency check failed: missing 'Dump completed' footer in $OutputSqlPath"
    }
    $dumpSha = (Get-FileHash -Path $OutputSqlPath -Algorithm SHA256).Hash
    return [PSCustomObject]@{ path = $OutputSqlPath; bytes = $dumpItem.Length; sha256 = $dumpSha; dbName = $dbName }
}

# ==============================================================================
# FAIL-CLOSED READ-ONLY PREFLIGHT (DEFAULT MODE — zero writes, zero fetch, zero PM2/DB mutations)
# ==============================================================================
if ($env:COMPUTERNAME -ine $ExpectedServerHostname) {
    throw "Hostname guard failed: current machine is '$env:COMPUTERNAME', expected '$ExpectedServerHostname'"
}

foreach ($toolName in @("git", "node", "npm", "pm2", "robocopy", "icacls")) {
    if (-not (Get-Command $toolName -ErrorAction SilentlyContinue)) {
        throw "Required deployment tool missing from PATH: $toolName"
    }
}
$resolvedMySqlDump = Resolve-MySqlDumpExecutable -ExplicitPath $MySqlDumpPath
if (-not (Test-Path $Pm2ParserScript)) {
    throw "Required PM2 parser helper missing: $Pm2ParserScript"
}

$canonRepo = Get-CanonicalPath -PathValue $RepoRoot
$canonBackupParent = Get-CanonicalPath -PathValue $AllowedBackupParent
$canonBackupRoot = Get-CanonicalPath -PathValue $BackupRoot
$canonStagingParent = Get-CanonicalPath -PathValue $AllowedStagingParent
$canonStagingRoot = Get-CanonicalPath -PathValue $StagingRoot
$canonExpectedStorage = Get-CanonicalPath -PathValue $ExpectedComplianceStorageRoot
$canonPublicDir = Get-CanonicalPath -PathValue (Join-Path $canonRepo "apps\web\public")

if (-not (Test-Path $canonRepo)) { throw "RepoRoot not found: $canonRepo" }
if (-not (Test-Path (Join-Path $canonRepo ".git"))) { throw "Not a git repository: $canonRepo" }
if (-not (Test-IsStrictChildPath -ChildPath $canonBackupRoot -ParentPath $canonBackupParent)) {
    throw "BackupRoot '$canonBackupRoot' must be a strict child of '$canonBackupParent'"
}
if (-not (Test-IsStrictChildPath -ChildPath $canonStagingRoot -ParentPath $canonStagingParent)) {
    throw "StagingRoot '$canonStagingRoot' must be a strict child of '$canonStagingParent'"
}
if ((Test-IsStrictChildPath -ChildPath $canonBackupRoot -ParentPath $canonRepo) -or (Test-IsStrictChildPath -ChildPath $canonStagingRoot -ParentPath $canonRepo)) {
    throw "BackupRoot and StagingRoot must be strictly outside RepoRoot ($canonRepo)"
}
if (($canonExpectedStorage.ToLowerInvariant() -eq $canonRepo.ToLowerInvariant()) -or (Test-IsStrictChildPath -ChildPath $canonExpectedStorage -ParentPath $canonRepo)) {
    throw "ExpectedComplianceStorageRoot must be strictly outside RepoRoot: $canonExpectedStorage"
}
if (($canonExpectedStorage.ToLowerInvariant() -eq $canonPublicDir.ToLowerInvariant()) -or (Test-IsStrictChildPath -ChildPath $canonExpectedStorage -ParentPath $canonPublicDir)) {
    throw "ExpectedComplianceStorageRoot must be strictly outside public webroot: $canonExpectedStorage"
}
if (Test-Path $canonBackupRoot) {
    throw "BackupRoot already exists: $canonBackupRoot (refusing overwrite; pass a fresh -BackupRoot)"
}
if (Test-Path $canonStagingRoot) {
    throw "StagingRoot already exists: $canonStagingRoot (refusing destructive cleanup of pre-existing path; pass a fresh -StagingRoot)"
}

Push-Location $canonRepo
try {
    $dirty = & git status --short
    if ($LASTEXITCODE -ne 0) { throw "git status failed" }
    if ($dirty) { throw "Working tree is not clean:`n$($dirty -join "`n")" }

    $branch = ((& git branch --show-current) -join "").Trim()
    if ($AllowedPreBranches -notcontains $branch) {
        throw "Unexpected pre-deploy branch '$branch' (allowed only at exact Shana UAT baseline $BaselineSha`: 'fix/shana-uat-run3-blockers' or detached HEAD)"
    }

    $head = (& git rev-parse HEAD).Trim()
    if ($head -ne $BaselineSha) {
        throw "Unexpected HEAD '$head' on branch '$(if ($branch) { $branch } else { '<DETACHED HEAD>' })' (expected exact Shana UAT Run 3 baseline '$BaselineSha')"
    }

    $originUrl = (& git remote get-url origin).Trim()
    if ($originUrl -ne $ExpectedOrigin) {
        throw "Unexpected origin '$originUrl' (expected Company GitHub '$ExpectedOrigin')"
    }

    $webBuildIdPath = Join-Path $canonRepo "apps\web\.next\BUILD_ID"
    if (-not (Test-Path $webBuildIdPath)) { throw "Missing Web BUILD_ID: $webBuildIdPath" }
    $webBuildId = (Get-Content $webBuildIdPath -Raw).Trim()

    $prePm2 = Get-Pm2ProcessMap
    if (-not $prePm2.ContainsKey($WebProcess) -or $prePm2[$WebProcess].status -ne "online") {
        throw "Required Web PM2 service not online: $WebProcess"
    }
    if ($prePm2.ContainsKey($ForbiddenWorker) -and $prePm2[$ForbiddenWorker].status -eq "online") {
        throw "Forbidden worker $ForbiddenWorker must be absent/stopped, but is online"
    }
    $preProtectedSnap = Get-ProtectedServiceSnapshot -Pm2Map $prePm2

    $nextAuthCheck = Find-EnvKeyStatus -RootPath $canonRepo -KeyName "NEXTAUTH_SECRET" -MinLength 32
    if (-not $nextAuthCheck.ok) { throw "Missing or short NEXTAUTH_SECRET (>=32 chars required)." }

    $dbUrlCheck = Find-EnvKeyStatus -RootPath $canonRepo -KeyName "DATABASE_URL" -MinLength 10
    if (-not $dbUrlCheck.ok) { throw "Missing DATABASE_URL." }

    $storageKeyCheck = Find-EnvKeyStatus -RootPath $canonRepo -KeyName "COMPLIANCE_STORAGE_ROOT" -MinLength 3
    if (-not $storageKeyCheck.ok) {
        throw "COMPLIANCE_STORAGE_ROOT is not configured in process env or .env* files."
    }
    $actualStorageCanon = Get-CanonicalPath -PathValue $storageKeyCheck.value
    if ($actualStorageCanon.ToLowerInvariant() -ne $canonExpectedStorage.ToLowerInvariant()) {
        throw "COMPLIANCE_STORAGE_ROOT mismatch: configured='$actualStorageCanon', required='$canonExpectedStorage'"
    }
    if (-not (Test-Path $canonExpectedStorage)) {
        throw "Compliance storage directory does not exist: $canonExpectedStorage"
    }
    Assert-ProtectedDirectoryAcl -DirPath $canonExpectedStorage -Label "ComplianceStorageRoot"

    $recoveryMode = if ($TestServerSnapshotMode) { "UAT_SNAPSHOT_MODE" } else { "PRODUCTION_BACKUP_CERTIFICATION" }
    $backupCert = $null
    $snapshotCert = $null
    if ($TestServerSnapshotMode) {
        $snapshotCert = Assert-UatSnapshotCertification `
            -CertPath $SnapshotCertificationPath `
            -ExpectedHostname $ExpectedServerHostname `
            -CanonicalStorageRoot $canonExpectedStorage
    } else {
        $backupCert = Assert-BackupCertification `
            -CertPath $BackupCertificationPath `
            -CanonicalStorageRoot $canonExpectedStorage
    }

    $storageDriveName = ([System.IO.Path]::GetPathRoot($canonExpectedStorage)).TrimEnd(':\')
    $driveInfo = Get-PSDrive -Name $storageDriveName -ErrorAction SilentlyContinue
    $freeGb = if ($driveInfo) { [Math]::Round($driveInfo.Free / 1GB, 2) } else { -1 }

    Write-Host "PREFLIGHT SUMMARY (FM-1A Employee Compliance Foundation — Gate D):"
    Write-Host "  Mode                    : $(if ($ExecuteDeployment) { 'LIVE DEPLOYMENT (-ExecuteDeployment)' } else { 'FAIL-CLOSED READ-ONLY PREFLIGHT (DEFAULT)' })"
    Write-Host "  Recovery Mode           : $recoveryMode"
    Write-Host "  Hostname                : $env:COMPUTERNAME (verified=$ExpectedServerHostname)"
    Write-Host "  RepoRoot                : $canonRepo"
    Write-Host "  Pre-Branch              : $(if ($branch) { $branch } else { '<DETACHED HEAD>' })"
    Write-Host "  HEAD                    : $head"
    Write-Host "  TargetBranch            : $TargetBranch"
    Write-Host "  TargetSha               : $TargetSha"
    Write-Host "  Origin                  : $originUrl"
    Write-Host "  BackupRoot              : $canonBackupRoot (fresh=True)"
    Write-Host "  StagingRoot             : $canonStagingRoot (fresh=True)"
    Write-Host "  NEXTAUTH_SECRET         : CONFIGURED (>=32 chars via $($nextAuthCheck.source))"
    Write-Host "  DATABASE_URL            : CONFIGURED (via $($dbUrlCheck.source))"
    Write-Host "  mysqldump Executable    : VERIFIED ($resolvedMySqlDump)"
    Write-Host "  COMPLIANCE_STORAGE_ROOT : VERIFIED ($actualStorageCanon via $($storageKeyCheck.source); ACL=PROTECTED; driveFreeGB=$freeGb)"
    if ($TestServerSnapshotMode) {
        $uncovCount = @($snapshotCert.uncoveredExternalDependencies).Count
        Write-Host "  UAT Snapshot Cert       : VERIFIED (ref=$($snapshotCert.snapshotReference), createdAt=$($snapshotCert.snapshotCreatedAt), cioAcceptedBy=$($snapshotCert.cioAcceptedBy), uncoveredExternalCount=$uncovCount; autoSnapshotRestore=DISABLED)"
    } else {
        Write-Host "  Backup Certification    : VERIFIED (certifiedBy=$($backupCert.certifiedBy), certifiedAt=$($backupCert.certifiedAt), offServerTarget=$($backupCert.offServerTarget))"
    }
    Write-Host "  Web Process             : $WebProcess status=$($prePm2[$WebProcess].status) pid=$($prePm2[$WebProcess].pid) restarts=$($prePm2[$WebProcess].restarts)"
    Write-Host "  Protected Services (All 5 Online & Preserved):"
    foreach ($svc in $ProtectedServices) {
        $s = $preProtectedSnap[$svc]
        Write-Host "    - $svc : status=$($s.status) pid=$($s.pid) restarts=$($s.restarts)"
    }

    if (-not $ExecuteDeployment) {
        Write-Host "PREFLIGHT_OK (Fail-closed read-only preflight passed. Pass -ExecuteDeployment only after explicit CIO Gate D approval.)"
        exit 0
    }

    # ==========================================================================
    # STAGE 1: Fetch Company GitHub & Cryptographically Verify Target, Migration, Schema & OBSERVE Lock
    # ==========================================================================
    & git fetch origin $TargetBranch
    if ($LASTEXITCODE -ne 0) { throw "git fetch origin $TargetBranch failed" }

    $remoteRefSha = (& git rev-parse "origin/$TargetBranch").Trim()
    if ($LASTEXITCODE -ne 0 -or $remoteRefSha -ne $TargetSha) {
        throw "Remote origin/$TargetBranch SHA mismatch: got '$remoteRefSha', expected '$TargetSha'"
    }

    & git merge-base --is-ancestor $BaselineSha $TargetSha
    if ($LASTEXITCODE -ne 0) { throw "Baseline $BaselineSha is not an ancestor of target $TargetSha" }

    $allDiffFiles = @(& git diff --name-only "$BaselineSha..$TargetSha")
    if ($LASTEXITCODE -ne 0 -or $allDiffFiles.Count -ne $ExpectedDiffFileCount) {
        throw "Reviewed FM-1A diff file count mismatch: expected $ExpectedDiffFileCount, got $($allDiffFiles.Count)"
    }

    $newMigrations = @(& git diff --name-only "$BaselineSha..$TargetSha" -- "packages/database/prisma/migrations/" | Sort-Object)
    if ($LASTEXITCODE -ne 0 -or ($newMigrations -join "|") -ne $ExpectedMigrationRelPath) {
        throw "Unexpected migration diff!`nExpected: $ExpectedMigrationRelPath`nActual:   $($newMigrations -join ', ')"
    }

    $actualMigBlob = (& git rev-parse "${TargetSha}:$ExpectedMigrationRelPath").Trim()
    if ($LASTEXITCODE -ne 0 -or $actualMigBlob -ne $ExpectedMigrationGitBlob) {
        throw "Migration blob mismatch! Expected '$ExpectedMigrationGitBlob', got '$actualMigBlob'"
    }

    $actualSchemaBlob = (& git rev-parse "${TargetSha}:packages/database/prisma/schema.prisma").Trim()
    if ($LASTEXITCODE -ne 0 -or $actualSchemaBlob -ne $ExpectedSchemaGitBlob) {
        throw "Schema blob mismatch! Expected '$ExpectedSchemaGitBlob', got '$actualSchemaBlob'"
    }

    $policiesSrc = (& git show "${TargetSha}:apps/web/app/api/v1/compliance/policies/route.ts") -join "`n"
    if ($policiesSrc -notmatch 'STAGE_NOT_AUTHORIZED_IN_FM1A' -or $policiesSrc -notmatch 'requestedStage !== "OBSERVE"') {
        throw "OBSERVE-only enforcement guard missing from compliance policies route — aborting!"
    }

    # ==========================================================================
    # STAGE 2: Protected Backup Directory (NTFS ACLs BEFORE Writing SQL Backup)
    # ==========================================================================
    Protect-DirectoryAcl -DirPath $canonBackupRoot -Label "BackupRoot"
    $webBackupDir = Join-Path $canonBackupRoot "web\.next"
    $genBackupDir = Join-Path $canonBackupRoot "prisma-generated"
    New-Item -ItemType Directory -Force -Path $webBackupDir, $genBackupDir | Out-Null

    & robocopy (Join-Path $canonRepo "apps\web\.next") $webBackupDir /MIR /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Web .next backup robocopy failed ($LASTEXITCODE)" }

    $liveGenClient = Join-Path $canonRepo "packages\database\src\generated"
    if (Test-Path $liveGenClient) {
        & robocopy $liveGenClient $genBackupDir /MIR /NFL /NDL /NJH /NJS | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Prisma generated client backup failed ($LASTEXITCODE)" }
    }

    $dbBackupInfo = Invoke-MySqlBackupFromUrl `
        -DatabaseUrl $dbUrlCheck.value `
        -OutputSqlPath (Join-Path $canonBackupRoot "db-pre-fm1a.sql") `
        -LogPath (Join-Path $canonBackupRoot "mysqldump-stderr.log") `
        -MySqlDumpExe $resolvedMySqlDump

    $manifest = [PSCustomObject]@{
        createdAt             = (Get-Date).ToString("o")
        hostname              = $env:COMPUTERNAME
        preBranch             = $branch
        targetBranch          = $TargetBranch
        baselineSha           = $BaselineSha
        targetSha             = $TargetSha
        expectedMigration     = $ExpectedMigration
        migrationGitBlob      = $ExpectedMigrationGitBlob
        schemaGitBlob         = $ExpectedSchemaGitBlob
        webBuildId            = $webBuildId
        complianceStorageRoot = $canonExpectedStorage
        recoveryMode          = $recoveryMode
        backupCertification   = $backupCert
        snapshotCertification = $snapshotCert
        dbBackup              = $dbBackupInfo
        webFiles              = Get-DirSha256Manifest -RootPath $webBackupDir
    }
    $manifest | ConvertTo-Json -Depth 6 | Set-Content -Path (Join-Path $canonBackupRoot "backup-manifest.json") -Encoding UTF8
    $preProtectedSnap | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $canonBackupRoot "pre-services.json") -Encoding UTF8

    # ==========================================================================
    # STAGE 3: Isolated Staging Worktree (Protected ACL BEFORE .env* Copy; No Sub-Package Junctions)
    # ==========================================================================
    $stagingCreatedByThisRun = $false
    $liveDbMigrated = $false
    $liveWebMutated = $false
    $buildLogPath = Join-Path $canonBackupRoot "staged-web-build.log"
    $prismaGenLogPath = Join-Path $canonBackupRoot "staged-prisma-generate.log"
    $migrateLogPath = Join-Path $canonBackupRoot "prisma-migrate-deploy.log"

    & git worktree add --detach $canonStagingRoot $TargetSha
    if ($LASTEXITCODE -ne 0) { throw "git worktree add failed" }
    $stagingCreatedByThisRun = $true
    Set-Content -Path (Join-Path $canonStagingRoot $StagingOwnerMarker) -Value "owned-by-fm1a-gate-d-$TargetSha" -Encoding ASCII
    Protect-DirectoryAcl -DirPath $canonStagingRoot -Label "StagingRoot"

    try {
        foreach ($envDirRel in @("", "apps\web", "packages\database")) {
            $srcDir = if ($envDirRel) { Join-Path $canonRepo $envDirRel } else { $canonRepo }
            $dstDir = if ($envDirRel) { Join-Path $canonStagingRoot $envDirRel } else { $canonStagingRoot }
            foreach ($envFile in (Get-EnvFilesForDir -DirPath $srcDir)) {
                Copy-Item -Path $envFile.FullName -Destination (Join-Path $dstDir $envFile.Name) -Force
            }
        }

        # Single root node_modules junction only (Prisma output is staging-local packages/database/src/generated/client)
        $srcRootNm = Join-Path $canonRepo "node_modules"
        $dstRootNm = Join-Path $canonStagingRoot "node_modules"
        if ((Test-Path $srcRootNm) -and -not (Test-Path $dstRootNm)) {
            cmd /c mklink /J "$dstRootNm" "$srcRootNm" | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "Failed to junction root node_modules into staging" }
        }

        Push-Location $canonStagingRoot
        $prevEap = $ErrorActionPreference
        try {
            $ErrorActionPreference = "Continue"
            & .\node_modules\.bin\prisma.cmd validate --schema packages/database/prisma/schema.prisma 2>&1 | Tee-Object -FilePath $prismaGenLogPath
            if ($LASTEXITCODE -ne 0) { throw "Staged prisma validate failed (see $prismaGenLogPath)" }

            & .\node_modules\.bin\prisma.cmd generate --schema packages/database/prisma/schema.prisma 2>&1 | Tee-Object -FilePath $prismaGenLogPath -Append
            if ($LASTEXITCODE -ne 0) { throw "Staged prisma generate failed (see $prismaGenLogPath)" }

            & npm run build --workspace=apps/web 2>&1 | Tee-Object -FilePath $buildLogPath
            $buildExitCode = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $prevEap
            Pop-Location
        }
        if ($buildExitCode -ne 0) {
            throw "Staged Web build failed (exit=$buildExitCode). Live SERVER untouched. Full log: $buildLogPath"
        }

        $stagedWebBuildId = Join-Path $canonStagingRoot "apps\web\.next\BUILD_ID"
        if (-not (Test-Path $stagedWebBuildId)) { throw "Staged Web BUILD_ID missing after build" }

        # Verify staging did not mutate live RepoRoot before Stage 4
        $preCutoverDirty = & git status --short
        if ($preCutoverDirty) {
            throw "Live RepoRoot became dirty during staging! Aborting before migration/cutover:`n$($preCutoverDirty -join "`n")"
        }

        # ======================================================================
        # STAGE 4: Additive Prisma Migration Deploy (from Staging)
        # ======================================================================
        Push-Location $canonStagingRoot
        $prevEap = $ErrorActionPreference
        try {
            $ErrorActionPreference = "Continue"
            $liveDbMigrated = $true
            & .\node_modules\.bin\prisma.cmd migrate deploy --schema packages/database/prisma/schema.prisma 2>&1 | Tee-Object -FilePath $migrateLogPath
            $migExit = $LASTEXITCODE
            $statusExit = 1
            if ($migExit -eq 0) {
                & .\node_modules\.bin\prisma.cmd migrate status --schema packages/database/prisma/schema.prisma 2>&1 | Tee-Object -FilePath $migrateLogPath -Append
                $statusExit = $LASTEXITCODE
            }
        } finally {
            $ErrorActionPreference = $prevEap
            Pop-Location
        }
        if ($migExit -ne 0 -or $statusExit -ne 0) {
            throw "Prisma migrate deploy/status failed (migExit=$migExit, statusExit=$statusExit). See $migrateLogPath. Do NOT auto-rollback DB; review with CIO."
        }

        # ======================================================================
        # STAGE 5: Web-Only Cutover (Brief ~5-15s Web Interruption; Zero Protected Worker Restarts)
        # ======================================================================
        $liveWebMutated = $true
        & pm2 stop $WebProcess
        if ($LASTEXITCODE -ne 0) { throw "pm2 stop $WebProcess failed" }

        & git checkout -B $TargetBranch $TargetSha
        if ($LASTEXITCODE -ne 0) { throw "git checkout -B $TargetBranch $TargetSha failed" }
        $newHead = (& git rev-parse HEAD).Trim()
        if ($newHead -ne $TargetSha) { throw "HEAD mismatch after checkout: $newHead" }
        if ($branch -and $branch -ne $TargetBranch) {
            $preBranchShaAfter = (& git rev-parse "refs/heads/$branch").Trim()
            if ($LASTEXITCODE -ne 0 -or $preBranchShaAfter -ne $BaselineSha) {
                throw "Pre-deploy branch '$branch' unexpectedly moved! Expected '$BaselineSha', got '$preBranchShaAfter'"
            }
        }

        Copy-GeneratedClientSafe `
            -SourceDir (Join-Path $canonStagingRoot "packages\database\src\generated") `
            -DestDir (Join-Path $canonRepo "packages\database\src\generated")

        & robocopy (Join-Path $canonStagingRoot "apps\web\.next") (Join-Path $canonRepo "apps\web\.next") /MIR /NFL /NDL /NJH /NJS | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Failed swapping staged Web .next" }

        & pm2 restart $WebProcess
        if ($LASTEXITCODE -ne 0) { throw "pm2 restart $WebProcess failed" }
    } catch {
        Write-Error ("FM-1A GATE D FAILED (liveDbMigrated={0}, liveWebMutated={1}). Do NOT auto-rollback. Inspect logs in {2} and obtain CIO approval before running rollback-fm1a-gate-d.ps1. Error: {3}" -f $liveDbMigrated, $liveWebMutated, $canonBackupRoot, $_.Exception.Message)
        throw
    } finally {
        Remove-OwnedStagingSafe -PathToClean $canonStagingRoot -RepoPath $canonRepo -AllowedParent $canonStagingParent -CreatedByThisRun $stagingCreatedByThisRun
    }

    # ==========================================================================
    # STAGE 6: Post-Deploy Verification (HTTP 200, Auth 401, Compliance Endpoints, PM2)
    # ==========================================================================
    foreach ($url in @(
        "http://127.0.0.1:3200/api/auth/csrf",
        "http://10.10.50.24:3200/api/auth/csrf"
    )) {
        Wait-HttpStatusCode -Uri $url -ExpectedCode 200 -MaxAttempts 8 -DelaySeconds 2 | Out-Null
    }

    foreach ($authUrl in @(
        "http://10.10.50.24:3200/api/v1/employees",
        "http://10.10.50.24:3200/api/v1/commercial/activities",
        "http://10.10.50.24:3200/api/v1/compliance/policies",
        "http://10.10.50.24:3200/api/v1/compliance/verification/queue",
        "http://10.10.50.24:3200/api/v1/compliance/observe-summary"
    )) {
        $unauthCode = Get-HttpStatusCode -Uri $authUrl
        if ($unauthCode -ne 401) {
            throw "Auth guard check failed: expected 401 on unauthenticated $authUrl, got $unauthCode"
        }
    }

    $postPm2 = Get-Pm2ProcessMap
    if (-not $postPm2.ContainsKey($WebProcess) -or $postPm2[$WebProcess].status -ne "online") {
        throw "Web is not online after restart"
    }
    Assert-ProtectedServicesUnchanged -BeforeSnap $preProtectedSnap -AfterPm2Map $postPm2

    Write-Host "FM1A_GATE_D_DEPLOYED_OK"
    Write-Host "  Branch       : $((( & git branch --show-current ) -join '').Trim())"
    Write-Host "  HEAD         : $newHead"
    Write-Host "  Web BUILD_ID : $((Get-Content $webBuildIdPath -Raw).Trim())"
    Write-Host "  BackupRoot   : $canonBackupRoot"
    Write-Host "  DB Backup    : $($dbBackupInfo.path) (SHA256=$($dbBackupInfo.sha256))"
} finally {
    Pop-Location
}
