<#
.SYNOPSIS
    AHH WFM - Isolated Staging Build, Atomic Cutover, and Zero-Rebuild Rollback for Web-Only Deployments.
.DESCRIPTION
    Builds and validates the target commit in an isolated Git worktree BEFORE stopping ahh-wfm-web-dev.
    Never regenerates Prisma or runs Next.js build inside the active SERVER application directory.
    Never shares writable node_modules or generated files with the live application.
    Performs zero-rebuild automatic rollback using an immutable pre-cutover .next snapshot if health checks fail.
    Verifies HTTP 200 is served by the intended ahh-wfm-web-dev PM2 process (or its direct child), not another service.
.NOTES
    RUN ON SERVER ONLY AFTER EXPLICIT CIO "DEPLOYMENT APPROVED" AUTHORIZATION.
    Never prints secrets, .env contents, tokens, or connection strings.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-f0-9]{40}$')]
    [string]$ExpectedBaselineSha,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-f0-9]{40}$')]
    [string]$TargetSha,

    [Parameter(Mandatory = $true)]
    [string]$Branch,

    [string]$LiveRepo = "D:\Apps\AHH-WFM\dev",
    [string]$StagingRoot = "D:\Apps\AHH-WFM\staging",
    [string]$BackupRoot = "D:\Apps\AHH-WFM\backups",
    [string]$ExpectedHost = "AHH-WFM-SERV",
    [string]$Pm2ProcessName = "ahh-wfm-web-dev",
    [int]$HealthPort = 3200,
    [string]$LanHost = "10.10.50.24",
    [switch]$AllowDependencySync,
    [switch]$SkipLiveCutover
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$shortTarget = $TargetSha.Substring(0, 8)
$shortBaseline = $ExpectedBaselineSha.Substring(0, 8)
$stagingDir = Join-Path $StagingRoot "web-$shortTarget-$timestamp"
$snapshotDir = Join-Path $BackupRoot "web-snapshot-$shortBaseline-$timestamp"
$manifestPath = Join-Path $BackupRoot "deploy-manifest-$shortTarget-$timestamp.json"
$liveNextDir = Join-Path $LiveRepo "apps\web\.next"
$livePrevNextDir = Join-Path $LiveRepo "apps\web\.next.prev-$timestamp"
$liveDbDistIndex = Join-Path $LiveRepo "packages\database\dist\index.js"
$liveDbDistDts = Join-Path $LiveRepo "packages\database\dist\index.d.ts"
$snapshotDbDistIndex = Join-Path $BackupRoot "db-dist-index-$shortBaseline-$timestamp.js"
$snapshotDbDistDts = Join-Path $BackupRoot "db-dist-index-$shortBaseline-$timestamp.d.ts"

$manifest = [ordered]@{
    timestamp           = $timestamp
    host                = $env:COMPUTERNAME
    liveRepo            = $LiveRepo
    branch              = $Branch
    expectedBaselineSha = $ExpectedBaselineSha
    targetSha           = $TargetSha
    pm2ProcessName      = $Pm2ProcessName
    healthPort          = $HealthPort
    stagingDir          = $stagingDir
    snapshotDir         = $snapshotDir
    snapshotVerified    = $false
    status              = "INITIALIZED"
    liveCutoverStarted  = $false
    originalError       = $null
    error               = $null
}

function Save-Manifest {
    param(
        [string]$Status,
        [string]$ErrorMessage = $null,
        [string]$OriginalError = $null
    )
    $manifest.status = $Status
    $manifest.error = $ErrorMessage
    if ($null -ne $OriginalError) {
        $manifest.originalError = $OriginalError
    }
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
    $manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
}

function Invoke-CheckedCommand {
    param(
        [string]$FilePath,
        [string[]]$ArgumentList,
        [string]$WorkingDirectory = $null,
        [string]$Label = $FilePath
    )
    if ($WorkingDirectory) { Push-Location $WorkingDirectory }
    try {
        & $FilePath @ArgumentList
        if ($LASTEXITCODE -ne 0) {
            throw "Command failed ($Label) with exit code $LASTEXITCODE"
        }
    } finally {
        if ($WorkingDirectory) { Pop-Location }
    }
}

function Get-Pm2ProcessList {
    $parserScript = Join-Path $PSScriptRoot "parse-pm2-jlist.js"
    if (-not (Test-Path $parserScript)) {
        throw "Required PM2 parser script missing: $parserScript"
    }
    $raw = (& pm2 jlist)
    if ($LASTEXITCODE -ne 0) {
        throw "pm2 jlist failed with exit code $LASTEXITCODE"
    }
    $sanitized = ($raw -join "`n") | & node $parserScript
    if ($LASTEXITCODE -ne 0) {
        throw "parse-pm2-jlist.js failed with exit code $LASTEXITCODE"
    }
    return @((($sanitized -join "`n") | ConvertFrom-Json))
}

function Get-FileSha256Strict {
    param(
        [Parameter(Mandatory = $true)]
        [string]$FilePath
    )
    if ([string]::IsNullOrWhiteSpace($FilePath)) {
        throw "BLOCKED: Get-FileSha256Strict requires a non-empty file path."
    }
    if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) {
        throw "BLOCKED: Required file missing or not a leaf file: $FilePath"
    }
    $rawHash = @(Get-FileHash -LiteralPath $FilePath -Algorithm SHA256 -ErrorAction Stop)
    if ($rawHash.Count -ne 1) {
        throw "BLOCKED: Expected exactly 1 SHA-256 hash result for '$FilePath', got $($rawHash.Count)."
    }
    $entry = $rawHash[0]
    if ($null -eq $entry -or -not ($entry.PSObject.Properties.Name -contains "Hash")) {
        throw "BLOCKED: SHA-256 hash result missing required 'Hash' property for '$FilePath'."
    }
    $hex = [string]$entry.Hash
    if ($hex -notmatch '^[A-Fa-f0-9]{64}$') {
        throw "BLOCKED: Invalid SHA-256 digest '$hex' for '$FilePath'."
    }
    return $hex.ToUpperInvariant()
}

function Get-DirectoryHashManifest {
    param([string]$RootDir)
    $resolvedRoot = (Resolve-Path -LiteralPath $RootDir).Path.TrimEnd('\')
    $manifestMap = [ordered]@{}
    $files = @(Get-ChildItem -LiteralPath $resolvedRoot -Recurse -File | Sort-Object FullName)
    foreach ($f in $files) {
        $rel = $f.FullName.Substring($resolvedRoot.Length + 1)
        $manifestMap[$rel] = Get-FileSha256Strict -FilePath $f.FullName
    }
    return $manifestMap
}

function Assert-DirectoryMatchesManifest {
    param(
        [string]$RootDir,
        [System.Collections.IDictionary]$ExpectedManifest,
        [string]$Label
    )
    if (-not (Test-Path -LiteralPath $RootDir)) {
        throw "Verification failed ($Label): directory missing: $RootDir"
    }
    $actual = Get-DirectoryHashManifest -RootDir $RootDir
    if ($actual.Count -ne $ExpectedManifest.Count) {
        throw "Verification failed ($Label): file count mismatch (expected $($ExpectedManifest.Count), got $($actual.Count))."
    }
    foreach ($rel in $ExpectedManifest.Keys) {
        if (-not $actual.Contains($rel)) {
            throw "Verification failed ($Label): missing file '$rel'."
        }
        if ($actual[$rel] -ne $ExpectedManifest[$rel]) {
            throw "Verification failed ($Label): SHA-256 mismatch for '$rel' (expected $($ExpectedManifest[$rel]), got $($actual[$rel]))."
        }
    }
}

function Get-DescendantPids {
    param([int]$RootPid)
    $pidList = New-Object System.Collections.Generic.List[int]
    $seen = New-Object System.Collections.Generic.HashSet[int]
    if ($seen.Add($RootPid)) {
        $pidList.Add($RootPid)
    }
    $queue = New-Object System.Collections.Generic.Queue[int]
    $queue.Enqueue($RootPid)
    while ($queue.Count -gt 0) {
        $parentId = $queue.Dequeue()
        $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $parentId" -ErrorAction SilentlyContinue
        if ($children) {
            foreach ($child in @($children)) {
                if ($child -and $child.ProcessId -and $seen.Add([int]$child.ProcessId)) {
                    $pidList.Add([int]$child.ProcessId)
                    $queue.Enqueue([int]$child.ProcessId)
                }
            }
        }
    }
    return $pidList.ToArray()
}

function Assert-WebHealthAndOwnership {
    param(
        [hashtable]$BaselineOtherProcesses
    )
    $procs = Get-Pm2ProcessList
    $webProc = $procs | Where-Object { $_.name -eq $Pm2ProcessName } | Select-Object -First 1
    if (-not $webProc) {
        throw "PM2 process '$Pm2ProcessName' not found in pm2 jlist."
    }
    if ($webProc.status -ne "online") {
        throw "PM2 process '$Pm2ProcessName' is not online (status: $($webProc.status))."
    }

    # Verify other named PM2 processes were NOT restarted
    foreach ($otherName in $BaselineOtherProcesses.Keys) {
        $otherProc = $procs | Where-Object { $_.name -eq $otherName } | Select-Object -First 1
        if (-not $otherProc) {
            throw "Protected PM2 process '$otherName' disappeared."
        }
        if ($otherProc.restart_time -ne $BaselineOtherProcesses[$otherName]) {
            throw "Protected PM2 process '$otherName' restart_time changed unexpectedly."
        }
    }

    # Verify listening port OwningProcess belongs to ahh-wfm-web-dev or its descendant child process (flat [int[]] safe for single-PID and parent-child trees)
    [int[]]$allowedPids = @(Get-DescendantPids -RootPid ([int]$webProc.pid))
    $listeners = @(Get-NetTCPConnection -LocalPort $HealthPort -State Listen -ErrorAction Stop)
    $matchedListener = $listeners | Where-Object { $allowedPids -contains ([int]$_.OwningProcess) } | Select-Object -First 1
    if (-not $matchedListener) {
        $actualPids = ($listeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
        throw "Port $HealthPort is NOT owned by '$Pm2ProcessName' (PM2 PID=$($webProc.pid), allowed=[$($allowedPids -join ',')]); listening PID(s): $actualPids"
    }

    # HTTP 200 localhost + LAN checks
    $localResp = Invoke-WebRequest -Uri "http://127.0.0.1:$HealthPort/login" -UseBasicParsing -TimeoutSec 15
    if ([int]$localResp.StatusCode -ne 200) {
        throw "Localhost /login returned HTTP $($localResp.StatusCode), expected 200."
    }
    $lanResp = Invoke-WebRequest -Uri "http://${LanHost}:$HealthPort/login" -UseBasicParsing -TimeoutSec 15
    if ([int]$lanResp.StatusCode -ne 200) {
        throw "LAN /login returned HTTP $($lanResp.StatusCode), expected 200."
    }

    # Unauthenticated API fail-closed check (401)
    $apiStatus = $null
    try {
        $apiResp = Invoke-WebRequest -Uri "http://127.0.0.1:$HealthPort/api/v1/commercial/opportunities" -UseBasicParsing -TimeoutSec 15
        $apiStatus = [int]$apiResp.StatusCode
    } catch {
        if ($_.Exception -and ($_.Exception.PSObject.Properties.Match("Response").Count -gt 0) -and $_.Exception.Response) {
            $apiStatus = [int]$_.Exception.Response.StatusCode
        }
    }
    if ($apiStatus -ne 401) {
        throw "Unauthenticated API guard returned HTTP $apiStatus, expected 401."
    }
}

function Invoke-ZeroRebuildRollback {
    param(
        [hashtable]$BaselineOtherProcesses,
        [string]$OriginalError = $null
    )
    [Console]::Error.WriteLine("=== INITIATING ZERO-REBUILD ATOMIC ROLLBACK TO $ExpectedBaselineSha ===")
    try {
        Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("stop", $Pm2ProcessName) -Label "pm2 stop (rollback)"
        Invoke-CheckedCommand -FilePath "git" -ArgumentList @("-C", $LiveRepo, "checkout", "--detach", $ExpectedBaselineSha) -Label "git checkout baseline"

        if ((Test-Path $snapshotDbDistIndex) -and (Test-Path (Split-Path $liveDbDistIndex))) {
            Copy-Item -Force -LiteralPath $snapshotDbDistIndex -Destination $liveDbDistIndex
        }
        if ((Test-Path $snapshotDbDistDts) -and (Test-Path (Split-Path $liveDbDistDts))) {
            Copy-Item -Force -LiteralPath $snapshotDbDistDts -Destination $liveDbDistDts
        }

        if (Test-Path $liveNextDir) {
            Remove-Item -Recurse -Force -LiteralPath $liveNextDir
        }
        if (Test-Path $livePrevNextDir) {
            Move-Item -LiteralPath $livePrevNextDir -Destination $liveNextDir
        } elseif (Test-Path $snapshotDir) {
            Copy-Item -Recurse -Force -LiteralPath $snapshotDir -Destination $liveNextDir
        } else {
            throw "No verified .next snapshot found for rollback."
        }

        # Verify COMPLETE restored artifact inventory and SHA-256 hashes BEFORE starting or marking ROLLBACK_COMPLETE
        if ($null -eq $liveNextManifest -or $liveNextManifest.Count -eq 0) {
            throw "Pre-cutover .next hash manifest unavailable for rollback verification."
        }
        Assert-DirectoryMatchesManifest -RootDir $liveNextDir -ExpectedManifest $liveNextManifest -Label "post-rollback .next"
        if ($liveDbDistIndexSha256) {
            if (-not (Test-Path $liveDbDistIndex) -or ((Get-FileSha256Strict -FilePath $liveDbDistIndex) -ne $liveDbDistIndexSha256)) {
                throw "Post-rollback verification failed: dist/index.js SHA-256 mismatch."
            }
        }
        if ($liveDbDistDtsSha256) {
            if (-not (Test-Path $liveDbDistDts) -or ((Get-FileSha256Strict -FilePath $liveDbDistDts) -ne $liveDbDistDtsSha256)) {
                throw "Post-rollback verification failed: dist/index.d.ts SHA-256 mismatch."
            }
        }

        Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("start", $Pm2ProcessName) -Label "pm2 start (rollback)"
        Start-Sleep -Seconds 5
        Assert-WebHealthAndOwnership -BaselineOtherProcesses $BaselineOtherProcesses
        Save-Manifest -Status "ROLLBACK_COMPLETE" -ErrorMessage $OriginalError -OriginalError $OriginalError
        Write-Host "=== ROLLBACK_COMPLETE - Baseline $ExpectedBaselineSha restored and SHA-256 verified without rebuild ==="
    } catch {
        $rollbackErr = $_.Exception.Message
        $combinedErr = if ($OriginalError) { "Original error: $OriginalError | Rollback error: $rollbackErr" } else { "Rollback error: $rollbackErr" }
        Save-Manifest -Status "ROLLBACK_FAILED" -ErrorMessage $combinedErr -OriginalError $OriginalError
        [Console]::Error.WriteLine("CRITICAL: Rollback failed: $combinedErr")
    }
}

$baselineOtherProcesses = @{}
$liveNextManifest = $null
$liveDbDistIndexSha256 = $null
$liveDbDistDtsSha256 = $null
$snapshotManifestPath = Join-Path $BackupRoot "pre-cutover-hashes-$shortBaseline-$timestamp.json"

try {
    # =========================================================================
    # PHASE 1: READ-ONLY PREFLIGHT (LIVE WEB REMAINS ONLINE AND UNTOUCHED)
    # =========================================================================
    if ($env:COMPUTERNAME -ine $ExpectedHost) {
        throw "BLOCKED: Incorrect host '$env:COMPUTERNAME'. Expected '$ExpectedHost'."
    }
    $dirty = (& git -C $LiveRepo status --short)
    if ($dirty) {
        throw "BLOCKED: Dirty SERVER working tree in $LiveRepo"
    }
    $currentHead = (& git -C $LiveRepo rev-parse HEAD).Trim()
    if ($currentHead -ne $ExpectedBaselineSha) {
        throw "BLOCKED: Current HEAD '$currentHead' != ExpectedBaselineSha '$ExpectedBaselineSha'."
    }

    Invoke-CheckedCommand -FilePath "git" -ArgumentList @("-C", $LiveRepo, "fetch", "origin", $Branch) -Label "git fetch"
    $remoteSha = (& git -C $LiveRepo rev-parse "origin/$Branch").Trim()
    if ($remoteSha -ne $TargetSha) {
        throw "BLOCKED: Remote origin/$Branch SHA '$remoteSha' != TargetSha '$TargetSha'."
    }

    # Verify zero Prisma schema/migration diff
    $prismaDiff = (& git -C $LiveRepo diff --name-only "$ExpectedBaselineSha..$TargetSha" -- "packages/database/prisma/")
    if ($prismaDiff) {
        throw "BLOCKED: Unexpected Prisma schema/migration diff detected: $prismaDiff"
    }

    # Verify package-lock.json did not change unless -AllowDependencySync is explicitly approved
    $lockDiff = (& git -C $LiveRepo diff --name-only "$ExpectedBaselineSha..$TargetSha" -- "package-lock.json")
    if ($lockDiff -and -not $AllowDependencySync) {
        throw "BLOCKED: package-lock.json changed between baseline and target. Re-run with -AllowDependencySync after CIO approval."
    }

    # Record baseline restart counts of all OTHER PM2 processes (must remain untouched)
    $initialPm2 = Get-Pm2ProcessList
    if ($initialPm2) {
        foreach ($p in @($initialPm2)) {
            if ($p -and $p.name -ne $Pm2ProcessName) {
                $baselineOtherProcesses[$p.name] = $p.restart_time
            }
        }
    }

    # Verify live shared Prisma DLL exists and record SHA-256 (Web-only deploy must never overwrite shared mobile/worker DLL)
    $liveEngineDll = Join-Path $LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node"
    if (-not (Test-Path $liveEngineDll)) {
        throw "BLOCKED: Live Prisma query engine DLL missing: $liveEngineDll"
    }
    $liveEngineSha256 = Get-FileSha256Strict -FilePath $liveEngineDll

    # Capture immutable pre-cutover snapshot of ALL release-dependent artifacts BEFORE any build or stop
    if (-not (Test-Path (Join-Path $liveNextDir "BUILD_ID"))) {
        throw "BLOCKED: Live .next/BUILD_ID missing in $liveNextDir; cannot capture verified rollback snapshot."
    }
    $liveNextManifest = Get-DirectoryHashManifest -RootDir $liveNextDir
    if ($liveNextManifest.Count -eq 0) {
        throw "BLOCKED: Live .next directory contains zero files."
    }
    if (Test-Path $liveDbDistIndex) {
        $liveDbDistIndexSha256 = (Get-FileSha256Strict -FilePath $liveDbDistIndex)
    }
    if (Test-Path $liveDbDistDts) {
        $liveDbDistDtsSha256 = (Get-FileSha256Strict -FilePath $liveDbDistDts)
    }

    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
    Copy-Item -Recurse -Force -LiteralPath $liveNextDir -Destination $snapshotDir
    if (Test-Path $liveDbDistIndex) {
        Copy-Item -Force -LiteralPath $liveDbDistIndex -Destination $snapshotDbDistIndex
    }
    if (Test-Path $liveDbDistDts) {
        Copy-Item -Force -LiteralPath $liveDbDistDts -Destination $snapshotDbDistDts
    }

    # Verify COMPLETE pre-cutover snapshot file inventory and SHA-256 hashes BEFORE any staging build or PM2 stop
    Assert-DirectoryMatchesManifest -RootDir $snapshotDir -ExpectedManifest $liveNextManifest -Label "pre-cutover .next snapshot"
    if ($liveDbDistIndexSha256) {
        if (-not (Test-Path $snapshotDbDistIndex) -or ((Get-FileSha256Strict -FilePath $snapshotDbDistIndex) -ne $liveDbDistIndexSha256)) {
            throw "BLOCKED: Incomplete pre-cutover snapshot - dist/index.js SHA-256 mismatch."
        }
    }
    if ($liveDbDistDtsSha256) {
        if (-not (Test-Path $snapshotDbDistDts) -or ((Get-FileSha256Strict -FilePath $snapshotDbDistDts) -ne $liveDbDistDtsSha256)) {
            throw "BLOCKED: Incomplete pre-cutover snapshot - dist/index.d.ts SHA-256 mismatch."
        }
    }
    [ordered]@{
        baselineSha        = $ExpectedBaselineSha
        nextFileCount      = $liveNextManifest.Count
        nextFiles          = $liveNextManifest
        dbDistIndexSha256  = $liveDbDistIndexSha256
        dbDistDtsSha256    = $liveDbDistDtsSha256
        sharedEngineSha256 = $liveEngineSha256
    } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $snapshotManifestPath -Encoding UTF8

    $manifest.snapshotVerified = $true
    Save-Manifest -Status "PREFLIGHT_AND_SNAPSHOT_COMPLETE"

    # =========================================================================
    # PHASE 2: ISOLATED STAGING BUILD (LIVE WEB STILL ONLINE AND UNTOUCHED)
    # =========================================================================
    New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null
    Invoke-CheckedCommand -FilePath "git" -ArgumentList @("-C", $LiveRepo, "worktree", "add", "--detach", $stagingDir, $TargetSha) -Label "git worktree add (staging)"

    # Install isolated dependencies inside staging (NEVER share writable node_modules with live)
    Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("ci", "--offline") -WorkingDirectory $stagingDir -Label "npm ci --offline (staging)"

    # Generate Prisma Client + compile database package + verify engine BEFORE Next.js build
    Invoke-CheckedCommand -FilePath "npx" -ArgumentList @("prisma", "generate", "--schema", "packages/database/prisma/schema.prisma") -WorkingDirectory $stagingDir -Label "prisma generate (staging)"
    Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("run", "build:database") -WorkingDirectory $stagingDir -Label "build:database (staging)"
    Invoke-CheckedCommand -FilePath "node" -ArgumentList @("scripts/verify-prisma-engine.js", "--root=$stagingDir", "--allow-staging-dirname", "--check-runtime") -WorkingDirectory $stagingDir -Label "pre-build Prisma engine gate"

    # Confirm staged engine DLL matches live shared DLL SHA-256 (fail closed rather than overwriting shared mobile/worker DLL)
    $stagedEngineDll = Join-Path $stagingDir "packages\database\dist\generated\client\query_engine-windows.dll.node"
    $stagedEngineSha256 = Get-FileSha256Strict -FilePath $stagedEngineDll
    if ($stagedEngineSha256 -ne $liveEngineSha256) {
        throw "BLOCKED: Staged Prisma engine DLL SHA-256 ($stagedEngineSha256) != live shared DLL SHA-256 ($liveEngineSha256). Full maintenance window required."
    }

    # Build Next.js Web app in staging
    Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("run", "build", "--workspace=apps/web") -WorkingDirectory $stagingDir -Label "next build (staging)"

    # Post-build portability gate: verify BUILD_ID exists and ZERO staging paths leaked into .next/server
    $stagedNextDir = Join-Path $stagingDir "apps\web\.next"
    $stagedDbDistIndex = Join-Path $stagingDir "packages\database\dist\index.js"
    $stagedDbDistDts = Join-Path $stagingDir "packages\database\dist\index.d.ts"
    Invoke-CheckedCommand -FilePath "node" -ArgumentList @("scripts/verify-prisma-engine.js", "--root=$stagingDir", "--allow-staging-dirname", "--check-next=$stagedNextDir") -WorkingDirectory $stagingDir -Label "post-build portability gate"

    Save-Manifest -Status "STAGING_BUILD_VERIFIED"

    if ($SkipLiveCutover) {
        Write-Host "=== SkipLiveCutover enabled - staging build verified; live service was NOT touched ==="
    } else {
        # =====================================================================
        # PHASE 3: ATOMIC LIVE CUTOVER (ONLY REACHABLE AFTER ALL STAGING GATES PASS)
        # =====================================================================
        if (-not $manifest.snapshotVerified) {
            throw "BLOCKED: Refusing live cutover because pre-cutover snapshot was not verified."
        }
        $manifest.liveCutoverStarted = $true
        Save-Manifest -Status "CUTOVER_IN_PROGRESS"

        Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("stop", $Pm2ProcessName) -Label "pm2 stop $Pm2ProcessName"
        Invoke-CheckedCommand -FilePath "git" -ArgumentList @("-C", $LiveRepo, "checkout", "--detach", $TargetSha) -Label "git checkout target"

        # Copy portable compiled database entrypoint (contains __dirname-anchored engine resolution, zero staging paths)
        if (Test-Path $stagedDbDistIndex) {
            Copy-Item -Force -LiteralPath $stagedDbDistIndex -Destination $liveDbDistIndex
        }
        if (Test-Path $stagedDbDistDts) {
            Copy-Item -Force -LiteralPath $stagedDbDistDts -Destination $liveDbDistDts
        }

        # Verify live compiled database runtime resolves its co-located engine DLL cleanly (zero DB writes)
        Invoke-CheckedCommand -FilePath "node" -ArgumentList @("scripts/verify-prisma-engine.js", "--root=$LiveRepo", "--allow-staging-dirname", "--check-runtime") -WorkingDirectory $LiveRepo -Label "live runtime Prisma engine check"

        # Atomic swap of apps/web/.next
        Move-Item -LiteralPath $liveNextDir -Destination $livePrevNextDir
        Copy-Item -Recurse -Force -LiteralPath $stagedNextDir -Destination $liveNextDir

        Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("start", $Pm2ProcessName) -Label "pm2 start $Pm2ProcessName"
        Start-Sleep -Seconds 5

        # =====================================================================
        # PHASE 4: POST-CUTOVER VERIFICATION (PROCESS OWNERSHIP + HTTP 200 + 401)
        # =====================================================================
        Assert-WebHealthAndOwnership -BaselineOtherProcesses $baselineOtherProcesses

        # Cleanup previous .next after verified cutover
        if (Test-Path $livePrevNextDir) {
            Remove-Item -Recurse -Force -LiteralPath $livePrevNextDir
        }
        Save-Manifest -Status "DEPLOY_VERIFIED"
        Write-Host "=== DEPLOY_VERIFIED - $TargetSha live on $Pm2ProcessName (port $HealthPort) ==="
    }
} catch {
    $errMsg = $_.Exception.Message
    [Console]::Error.WriteLine("Deployment error: $errMsg")
    if ($manifest.liveCutoverStarted) {
        Invoke-ZeroRebuildRollback -BaselineOtherProcesses $baselineOtherProcesses -OriginalError $errMsg
    } else {
        Save-Manifest -Status "STAGING_FAILED_LIVE_UNTOUCHED" -ErrorMessage $errMsg -OriginalError $errMsg
        [Console]::Error.WriteLine("=== STAGING FAILED - Live service $Pm2ProcessName was NEVER stopped or modified ===")
    }
    exit 1
} finally {
    if (Test-Path $stagingDir) {
        try {
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            & git -C $LiveRepo worktree remove --force $stagingDir 2>$null | Out-Null
            $ErrorActionPreference = $prevEap
        } catch {
            # Ignore worktree cleanup error and fall back to directory removal
        }
        if (Test-Path $stagingDir) {
            Remove-Item -Recurse -Force -LiteralPath $stagingDir -ErrorAction SilentlyContinue
        }
    }
}
