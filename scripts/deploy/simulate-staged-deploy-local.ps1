<#
.SYNOPSIS
    AHH WFM - Isolated Windows LOCAL Simulation Harness for deploy-web-staged.ps1 (Gate 2C-C).
.DESCRIPTION
    Tests the real scripts/deploy/deploy-web-staged.ps1 end-to-end inside an isolated temp sandbox:
      1. Scenario 1: Successful staging build with -SkipLiveCutover (live untouched, pm2 never stopped).
      2. Scenario 2: Deliberate staging failure (live untouched, pm2 never stopped, STAGING_FAILED_LIVE_UNTOUCHED).
      3. Scenario 3: Deliberate post-cutover HTTP failure -> automatic zero-rebuild rollback verified by exact SHA-256 hashes
                     with 0 rebuilds during rollback, port-PID ownership check, case-variant PM2 keys (username/USERNAME),
                     and zero impact on mobile or worker PM2 processes (ROLLBACK_COMPLETE).
.NOTES
    RUN ON LOCAL ONLY. NEVER touches real SERVER, real PM2, real database, or live application directories.
#>
[CmdletBinding()]
param(
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
    [int]$SimPort = 39200,
    [switch]$KeepSandbox
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Hard safety guard: never run simulation on SERVER host or against production/SERVER paths
if ($env:COMPUTERNAME -ieq "AHH-WFM-SERV") {
    throw "BLOCKED: simulate-staged-deploy-local.ps1 must NEVER be executed on SERVER (AHH-WFM-SERV)."
}
if ($RepoRoot -match '\\\\' -or $RepoRoot -imatch 'Apps\\AHH-WFM') {
    throw "BLOCKED: Refusing SERVER/UNC/production RepoRoot path: $RepoRoot"
}

$deployScript = Join-Path $RepoRoot "scripts\deploy\deploy-web-staged.ps1"
$parsePm2Script = Join-Path $RepoRoot "scripts\deploy\parse-pm2-jlist.js"
$verifyPrismaScript = Join-Path $RepoRoot "scripts\verify-prisma-engine.js"
$copyClientScript = Join-Path $RepoRoot "packages\database\scripts\copy-generated-client.js"

foreach ($req in @($deployScript, $parsePm2Script, $verifyPrismaScript, $copyClientScript)) {
    if (-not (Test-Path $req)) {
        throw "Required file missing: $req"
    }
}

$tempBase = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$sandbox = [System.IO.Path]::GetFullPath((Join-Path $tempBase "ahh-wfm-gate2cc-sim-$ts"))
if (-not $sandbox.StartsWith($tempBase, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "BLOCKED: Sandbox path '$sandbox' escaped disposable temp root '$tempBase'."
}
$shimDir = Join-Path $sandbox "shims"
$simServerProc = $null

$trackedEnvVars = @("PATH", "SIM_PM2_LOG", "SIM_PM2_STATE", "SIM_NPM_LOG", "SIM_MODE_FILE", "SIM_FAIL_STAGING")
$savedEnv = @{}
foreach ($v in $trackedEnvVars) {
    $savedEnv[$v] = [System.Environment]::GetEnvironmentVariable($v, "Process")
}

function Get-Sha256 {
    param([string]$Path)
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) {
        throw "ASSERTION FAILED: $Message"
    }
    Write-Host "  [PASS] $Message"
}

function Write-Scenario3Forensics {
    param(
        [string]$TempBase,
        [string]$Timestamp,
        [int]$SimPort,
        $SimServerProc,
        [string]$HttpStdout,
        [string]$HttpStderr,
        [string]$ModeFile,
        [hashtable]$Fixture,
        [string]$ParsePm2Script,
        [string]$NodeExe,
        [System.Collections.IDictionary]$PreHashes,
        [string]$FailureMessage
    )
    try {
        $forensicsId = [guid]::NewGuid().ToString("N").Substring(0, 8)
        $forensicsPath = Join-Path $TempBase ("ahh-wfm-gate2cc-s3-forensics-{0}-{1}.log" -f $Timestamp, $forensicsId)
        $lines = New-Object System.Collections.Generic.List[string]
        $lines.Add("=== GATE 2C-C SCENARIO 3 FAILURE FORENSICS ===")
        $lines.Add("CAPTURED_UTC=$([DateTime]::UtcNow.ToString('o'))")
        $lines.Add("TIMESTAMP=$Timestamp")
        $lines.Add("SIM_PORT=$SimPort")
        $lines.Add("FAILURE_MESSAGE=$FailureMessage")

        # 1. Mock Node.js process PID, exit state, and stdout/stderr logs
        $lines.Add("=== 1. MOCK NODE PROCESS STATE ===")
        try {
            if ($null -ne $SimServerProc) {
                $SimServerProc.Refresh()
                $hasExited = [bool]$SimServerProc.HasExited
                $exitCodeStr = if ($hasExited) { [string]$SimServerProc.ExitCode } else { "STILL_RUNNING" }
                $lines.Add("MOCK_NODE_PID=$($SimServerProc.Id)")
                $lines.Add("MOCK_NODE_HAS_EXITED=$hasExited")
                $lines.Add("MOCK_NODE_EXIT_CODE=$exitCodeStr")
            } else {
                $lines.Add("MOCK_NODE_PID=NULL")
            }
            if ($HttpStdout -and (Test-Path -LiteralPath $HttpStdout)) {
                $lines.Add("--- sim-http-stdout.log (tail 40) ---")
                foreach ($s in @(Get-Content -LiteralPath $HttpStdout -Tail 40 -ErrorAction SilentlyContinue)) { $lines.Add("  $s") }
            }
            if ($HttpStderr -and (Test-Path -LiteralPath $HttpStderr)) {
                $lines.Add("--- sim-http-stderr.log (tail 40) ---")
                foreach ($s in @(Get-Content -LiteralPath $HttpStderr -Tail 40 -ErrorAction SilentlyContinue)) { $lines.Add("  $s") }
            }
        } catch {
            $lines.Add("  [FORENSICS_ERROR] $($_.Exception.Message)")
        }

        # 2. Process ancestry (PID, ParentProcessId, Name only; excludes CommandLine)
        $lines.Add("=== 2. PROCESS ANCESTRY & CHILDREN (NO COMMANDLINE) ===")
        try {
            if ($null -ne $SimServerProc) {
                $curPid = [int]$SimServerProc.Id
                $hops = 0
                while ($curPid -gt 0 -and $hops -lt 8) {
                    $procObj = Get-CimInstance Win32_Process -Filter "ProcessId = $curPid" -ErrorAction SilentlyContinue
                    if (-not $procObj) {
                        $lines.Add("  ANCESTOR[$hops]: PID=$curPid (not present in Win32_Process)")
                        break
                    }
                    $lines.Add("  ANCESTOR[$hops]: PID=$($procObj.ProcessId) PPID=$($procObj.ParentProcessId) NAME=$($procObj.Name)")
                    if ([int]$procObj.ParentProcessId -eq $curPid) { break }
                    $curPid = [int]$procObj.ParentProcessId
                    $hops++
                }
                $childProcs = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $([int]$SimServerProc.Id)" -ErrorAction SilentlyContinue)
                $lines.Add("  DIRECT_CHILDREN_COUNT=$($childProcs.Count)")
                foreach ($cp in $childProcs) {
                    $lines.Add("  CHILD: PID=$($cp.ProcessId) PPID=$($cp.ParentProcessId) NAME=$($cp.Name)")
                }
            }
        } catch {
            $lines.Add("  [FORENSICS_ERROR] $($_.Exception.Message)")
        }

        # 3. HTTP mode file, mock PM2 call log, and sanitized PM2 state
        $lines.Add("=== 3. HTTP MODE & MOCK PM2 LOG/STATE (SANITIZED) ===")
        try {
            if ($ModeFile -and (Test-Path -LiteralPath $ModeFile)) {
                $modeRaw = Get-Content -LiteralPath $ModeFile -Raw -ErrorAction SilentlyContinue
                $lines.Add("HTTP_MODE_VALUE=$($modeRaw.Trim()) (LEN=$($modeRaw.Length))")
            } else {
                $lines.Add("HTTP_MODE_VALUE=MISSING")
            }
            if ($Fixture -and $Fixture.Pm2Log -and (Test-Path -LiteralPath $Fixture.Pm2Log)) {
                $lines.Add("--- pm2-calls.log ---")
                foreach ($pl in @(Get-Content -LiteralPath $Fixture.Pm2Log -ErrorAction SilentlyContinue)) { $lines.Add("  $pl") }
            }
            if ($Fixture -and $Fixture.Pm2StateFile -and (Test-Path -LiteralPath $Fixture.Pm2StateFile)) {
                $lines.Add("--- pm2-state.json (sanitized via parse-pm2-jlist.js) ---")
                $rawState = Get-Content -LiteralPath $Fixture.Pm2StateFile -Raw -ErrorAction SilentlyContinue
                $sanitizedState = ($rawState | & $NodeExe $ParsePm2Script 2>&1)
                foreach ($sl in @($sanitizedState)) { $lines.Add("  $sl") }
            }
        } catch {
            $lines.Add("  [FORENSICS_ERROR] $($_.Exception.Message)")
        }

        # 4. Unfiltered TCP socket enumeration (Get-NetTCPConnection vs netstat -ano)
        $lines.Add("=== 4. TCP ENUMERATION (Get-NetTCPConnection vs netstat -ano) ===")
        try {
            $allCim = @(Get-NetTCPConnection -LocalPort $SimPort -ErrorAction SilentlyContinue)
            $cimListenCount = @($allCim | Where-Object { [string]$_.State -eq "Listen" }).Count
            $lines.Add("--- Get-NetTCPConnection -LocalPort $SimPort (ALL STATES, count=$($allCim.Count), listen=$cimListenCount) ---")
            foreach ($c in $allCim) {
                $lines.Add("  $($c.LocalAddress):$($c.LocalPort) -> $($c.RemoteAddress):$($c.RemotePort) State=$($c.State) OwningProcess=$($c.OwningProcess)")
            }
            $netstatMatches = @(& "$env:SystemRoot\System32\netstat.exe" -ano 2>$null | Select-String ":$SimPort\b")
            $netstatListenCount = @($netstatMatches | Where-Object { $_.Line -match '\bLISTENING\b' }).Count
            $lines.Add("--- netstat.exe -ano matching :$SimPort (ALL PROTOCOLS/STATES, count=$($netstatMatches.Count), listening=$netstatListenCount) ---")
            foreach ($n in $netstatMatches) {
                $lines.Add("  $($n.Line)")
            }
            $lines.Add("TCP_ENUMERATION_SUMMARY: CIM_LISTEN_COUNT=$cimListenCount | NETSTAT_LISTEN_COUNT=$netstatListenCount | DISAGREEMENT=$($cimListenCount -ne $netstatListenCount)")
        } catch {
            $lines.Add("  [FORENSICS_ERROR] $($_.Exception.Message)")
        }

        # 5. Independent local HTTP /login probe
        $lines.Add("=== 5. INDEPENDENT LOCAL HTTP /login PROBE ===")
        try {
            $probeResp = Invoke-WebRequest -Uri "http://127.0.0.1:$SimPort/login" -UseBasicParsing -TimeoutSec 5
            $lines.Add("LOCAL_LOGIN_HTTP_STATUS=$([int]$probeResp.StatusCode)")
            $lines.Add("LOCAL_LOGIN_CONTENT_LENGTH=$($probeResp.RawContentLength)")
        } catch {
            $errStatus = "NONE"
            if ($_.Exception -and ($_.Exception.PSObject.Properties.Match("Response").Count -gt 0) -and $_.Exception.Response) {
                try { $errStatus = [string]([int]$_.Exception.Response.StatusCode) } catch {}
            }
            $lines.Add("LOCAL_LOGIN_HTTP_STATUS=$errStatus")
            $lines.Add("LOCAL_LOGIN_ERROR=$($_.Exception.Message)")
        }

        # 6. Rollback manifest, restored Git HEAD, and artifact SHA-256 hashes
        $lines.Add("=== 6. ROLLBACK MANIFEST, GIT HEAD & RESTORED ARTIFACT HASHES ===")
        try {
            if ($Fixture -and $Fixture.LiveRepo -and (Test-Path -LiteralPath $Fixture.LiveRepo)) {
                $restoredHead = ((& git -C $Fixture.LiveRepo rev-parse HEAD 2>&1) -join "").Trim()
                $lines.Add("RESTORED_GIT_HEAD=$restoredHead")
                $lines.Add("EXPECTED_BASELINE_SHA=$($Fixture.BaselineSha)")
            }
            if ($Fixture -and $Fixture.BackupRoot -and (Test-Path -LiteralPath $Fixture.BackupRoot)) {
                $mf = Get-ChildItem -Path $Fixture.BackupRoot -Filter "deploy-manifest-*.json" -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($mf) {
                    $lines.Add("--- deploy-manifest: $($mf.Name) ---")
                    foreach ($ml in @(Get-Content -LiteralPath $mf.FullName -ErrorAction SilentlyContinue)) { $lines.Add("  $ml") }
                }
                $hf = Get-ChildItem -Path $Fixture.BackupRoot -Filter "pre-cutover-hashes-*.json" -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($hf) {
                    $lines.Add("--- pre-cutover-hashes: $($hf.Name) ---")
                    foreach ($hl in @(Get-Content -LiteralPath $hf.FullName -ErrorAction SilentlyContinue)) { $lines.Add("  $hl") }
                }
            }
            if ($PreHashes -and $Fixture -and $Fixture.LiveRepo) {
                $lines.Add("--- Restored Artifact SHA-256 Comparison ---")
                foreach ($rel in $PreHashes.Keys) {
                    $fullPath = Join-Path $Fixture.LiveRepo $rel
                    if (Test-Path -LiteralPath $fullPath) {
                        $actualHash = (Get-FileHash -Path $fullPath -Algorithm SHA256).Hash.ToUpperInvariant()
                        $matchFlag = ($actualHash -eq $PreHashes[$rel])
                        $lines.Add("  $rel | EXPECTED=$($PreHashes[$rel]) | ACTUAL=$actualHash | MATCH=$matchFlag")
                    } else {
                        $lines.Add("  $rel | EXPECTED=$($PreHashes[$rel]) | ACTUAL=MISSING | MATCH=False")
                    }
                }
            }
        } catch {
            $lines.Add("  [FORENSICS_ERROR] $($_.Exception.Message)")
        }

        Set-Content -Path $forensicsPath -Value $lines -Encoding ASCII
        Write-Host ($lines -join "`n")
        Write-Host "S3_FORENSICS_LOG: $forensicsPath"
    } catch {
        [Console]::Error.WriteLine("S3_FORENSICS_CAPTURE_ERROR: $($_.Exception.Message)")
    }
}

function New-MockWebServerScript {
    param([string]$Path)
    $code = @'
const http = require("http");
const fs = require("fs");
const port = parseInt(process.argv[2], 10);
const modeFile = process.argv[3];
const expectedNonce = process.argv[4] || "";

const server = http.createServer((req, res) => {
  if (req.url === "/__sim_identity") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ pid: process.pid, port: port, nonce: expectedNonce }));
    return;
  }

  let mode = "HEALTHY";
  try {
    mode = fs.readFileSync(modeFile, "utf8").trim();
  } catch (_) {}

  if (mode === "FAIL_CUTOVER") {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Simulated cutover failure");
    return;
  }

  if (req.url === "/login") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html><body>Login OK</body></html>");
    return;
  }
  if (req.url === "/api/v1/commercial/opportunities") {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

server.on("error", (err) => {
  console.error("SIM_SERVER_ERROR:" + (err.code || "UNKNOWN") + ":" + err.message + ":TS=" + new Date().toISOString());
  process.exit(1);
});

process.on("uncaughtExceptionMonitor", (err, origin) => {
  console.error("SIM_SERVER_UNCAUGHT:" + new Date().toISOString() + ":PID=" + process.pid + ":" + origin + ":" + (err && err.stack ? err.stack : String(err)));
});

process.on("exit", (code) => {
  console.log("SIM_SERVER_EXIT:" + new Date().toISOString() + ":PID=" + process.pid + ":CODE=" + code);
});

server.on("close", () => {
  console.log("SIM_SERVER_CLOSE:" + new Date().toISOString() + ":PID=" + process.pid);
});

server.listen(port, "127.0.0.1", () => {
  console.log("SIM_SERVER_READY:" + port + ":PID=" + process.pid + ":TS=" + new Date().toISOString());
});
'@
    Set-Content -Path $Path -Value $code -Encoding ASCII
}

function Invoke-SimFixtureGit {
    param(
        [string]$Label,
        [string[]]$GitArguments
    )

    $previousPreference = $ErrorActionPreference
    $exitCode = -1
    $output = @()

    try {
        $ErrorActionPreference = "Continue"
        $output = @(& git.exe @GitArguments 2>&1)
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }

    if ($exitCode -ne 0) {
        $detail = ($output | ForEach-Object { [string]$_ }) -join " | "
        throw "SIM_GIT_FIXTURE_FAILED: $Label (exit code $exitCode): $detail"
    }
}

function New-SimFixture {
    param(
        [string]$ScenarioName,
        [int]$ServerPid,
        [string]$ModeFile,
        [switch]$FailStagingBuild
    )
    $root = Join-Path $sandbox $ScenarioName
    $originRepo = Join-Path $root "origin.git"
    $liveRepo = Join-Path $root "live"
    $stagingRoot = Join-Path $root "staging"
    $backupRoot = Join-Path $root "backups"
    $pm2Log = Join-Path $root "pm2-calls.log"
    $npmLog = Join-Path $root "npm-calls.log"
    $pm2StateFile = Join-Path $root "pm2-state.json"

    New-Item -ItemType Directory -Force -Path $root, $stagingRoot, $backupRoot | Out-Null

    # Create bare origin + baseline commit + target commit
    Invoke-SimFixtureGit "init bare origin" @("init", "--bare", $originRepo)
    Invoke-SimFixtureGit "clone disposable fixture" @("clone", $originRepo, $liveRepo)
    Invoke-SimFixtureGit "set fixture email" @("-C", $liveRepo, "config", "user.email", "sim@ahh.local")
    Invoke-SimFixtureGit "set fixture username" @("-C", $liveRepo, "config", "user.name", "AHH Sim")

    # Copy real scripts into mock repo so deploy-web-staged.ps1 runs real verifiers
    $dirs = @(
        "apps\web",
        "packages\database\prisma",
        "packages\database\scripts",
        "packages\database\src",
        "scripts\deploy"
    )
    foreach ($d in $dirs) {
        New-Item -ItemType Directory -Force -Path (Join-Path $liveRepo $d) | Out-Null
    }
    Copy-Item -Force $deployScript (Join-Path $liveRepo "scripts\deploy\deploy-web-staged.ps1")
    Copy-Item -Force $parsePm2Script (Join-Path $liveRepo "scripts\deploy\parse-pm2-jlist.js")
    Copy-Item -Force $verifyPrismaScript (Join-Path $liveRepo "scripts\verify-prisma-engine.js")
    Copy-Item -Force $copyClientScript (Join-Path $liveRepo "packages\database\scripts\copy-generated-client.js")
    Set-Content -Path (Join-Path $liveRepo ".gitignore") -Value "apps/web/.next/`npackages/database/dist/`npackages/database/src/generated/`n" -Encoding ASCII
    Set-Content -Path (Join-Path $liveRepo "package-lock.json") -Value "{}" -Encoding ASCII
    Set-Content -Path (Join-Path $liveRepo "packages\database\prisma\schema.prisma") -Value "datasource db { provider = `"mysql`" }" -Encoding ASCII
    Set-Content -Path (Join-Path $liveRepo "apps\web\marker.txt") -Value "baseline-v1" -Encoding ASCII

    Invoke-SimFixtureGit "stage baseline" @("-C", $liveRepo, "add", ".")
    Invoke-SimFixtureGit "commit baseline" @("-C", $liveRepo, "commit", "-m", "sim: baseline commit")
    Invoke-SimFixtureGit "set fixture branch" @("-C", $liveRepo, "branch", "-M", "sim-r4")
    Invoke-SimFixtureGit "push fixture baseline" @("-C", $liveRepo, "push", "-u", "origin", "sim-r4")
    $baselineSha = (& git -C $liveRepo rev-parse HEAD).Trim()

    # Create target commit (zero prisma or lockfile diff)
    Set-Content -Path (Join-Path $liveRepo "apps\web\marker.txt") -Value "target-v2" -Encoding ASCII
    Invoke-SimFixtureGit "stage target" @("-C", $liveRepo, "add", "apps/web/marker.txt")
    Invoke-SimFixtureGit "commit target" @("-C", $liveRepo, "commit", "-m", "sim: target R4 UI commit")
    Invoke-SimFixtureGit "push fixture target" @("-C", $liveRepo, "push", "origin", "sim-r4")
    $targetSha = (& git -C $liveRepo rev-parse HEAD).Trim()

    # Reset live repo back to baselineSha
    Invoke-SimFixtureGit "reset disposable fixture to baseline" @("-C", $liveRepo, "checkout", "--detach", $baselineSha)

    # Seed untracked live runtime artifacts (.next, dist/index.js, dist/index.d.ts, generated client + DLL)
    $liveNext = Join-Path $liveRepo "apps\web\.next"
    $liveNextServer = Join-Path $liveNext "server\chunks"
    $liveSrcGen = Join-Path $liveRepo "packages\database\src\generated\client"
    $liveDistGen = Join-Path $liveRepo "packages\database\dist\generated\client"
    New-Item -ItemType Directory -Force -Path $liveNextServer, (Join-Path $liveSrcGen "runtime"), (Join-Path $liveDistGen "runtime") | Out-Null

    Set-Content -LiteralPath (Join-Path $liveNext "BUILD_ID") -Value "baseline-build-001" -Encoding ASCII
    Set-Content -LiteralPath (Join-Path $liveNextServer "app.js") -Value "module.exports = 'baseline-v1';" -Encoding ASCII
    $bracketSpecs = @(
        @{ Rel = "server\app\api\v1\commercial\opportunities\[id]\workflow\route.js"; Content = "exports.route='baseline-id-v1';" },
        @{ Rel = "server\app\api\auth\[...nextauth]\route.js"; Content = "exports.route='baseline-nextauth-v1';" },
        @{ Rel = "server\app\api\v1\settings\[entityType]\[id]\versions\[versionId]\route.js"; Content = "exports.route='baseline-nested-v1';" },
        @{ Rel = "static\chunks\page [id] chunk.js"; Content = "exports.chunk='baseline-spaced-bracket-v1';" },
        @{ Rel = "server\app\empty marker\empty.txt"; Content = "" },
        @{ Rel = "server\app\api\decoy\[a]\route.js"; Content = "exports.target='baseline-literal-bracket-a-v1';" },
        @{ Rel = "server\app\api\decoy\a\route.js"; Content = "exports.decoy='baseline-wildcard-decoy-a-v1';" }
    )
    foreach ($sp in $bracketSpecs) {
        $fullPath = Join-Path $liveNext $sp.Rel
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $fullPath) | Out-Null
        [System.IO.File]::WriteAllText($fullPath, $sp.Content, [System.Text.Encoding]::ASCII)
    }

    foreach ($g in @($liveSrcGen, $liveDistGen)) {
        Set-Content -Path (Join-Path $g "index.js") -Value "const config = {}; config.dirname = 'D:\\Apps\\AHH-WFM\\dev\\packages\\database\\dist\\generated\\client'; class PrismaClient {} module.exports = { PrismaClient, Prisma: {} };" -Encoding ASCII
        Set-Content -Path (Join-Path $g "index.d.ts") -Value "export class PrismaClient {}" -Encoding ASCII
        Set-Content -Path (Join-Path $g "default.js") -Value "module.exports = require('./index.js');" -Encoding ASCII
        Set-Content -Path (Join-Path $g "default.d.ts") -Value "export * from './index';" -Encoding ASCII
        Set-Content -Path (Join-Path $g "package.json") -Value '{"name":".prisma/client"}' -Encoding ASCII
        Set-Content -Path (Join-Path $g "schema.prisma") -Value 'datasource db { provider = "mysql" }' -Encoding ASCII
        Set-Content -Path (Join-Path $g "runtime\library.js") -Value "module.exports = {};" -Encoding ASCII
        [System.IO.File]::WriteAllBytes((Join-Path $g "query_engine-windows.dll.node"), [System.Text.Encoding]::ASCII.GetBytes("SIM-WIN-ENGINE-DLL-V522-IDENTICAL"))
    }

    $distIndexCode = @'
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("./generated/client/index.js");
function resolveLocalQueryEngineLibrary(baseDir = __dirname) {
  const p = path.join(baseDir, "generated", "client", "query_engine-windows.dll.node");
  if (fs.existsSync(p)) { process.env.PRISMA_QUERY_ENGINE_LIBRARY = p; return p; }
  return null;
}
resolveLocalQueryEngineLibrary(__dirname);
exports.resolveLocalQueryEngineLibrary = resolveLocalQueryEngineLibrary;
exports.prisma = new PrismaClient();
exports.__simVersion = "baseline-dist-index-v1";
'@
    Set-Content -Path (Join-Path $liveRepo "packages\database\dist\index.js") -Value $distIndexCode -Encoding ASCII
    Set-Content -Path (Join-Path $liveRepo "packages\database\dist\index.d.ts") -Value "export const prisma: any; // baseline-v1" -Encoding ASCII

    # Verify clean Git status after seeding ignored runtime artifacts
    $postSeedPorcelain = (& git -C $liveRepo status --porcelain)
    Assert-True (-not $postSeedPorcelain) "Fixture '$ScenarioName' has empty git status --porcelain after seeding runtime artifacts"

    # Write mock PM2 jlist state WITH Windows duplicate-case env keys (username + USERNAME) + 6 named processes
    $pm2Json = @"
[
  {
    "name": "ahh-wfm-web-dev",
    "pid": $ServerPid,
    "pm_id": 0,
    "pm2_env": {
      "status": "online",
      "restart_time": 1,
      "pm_uptime": 1730000000000,
      "pm_cwd": "D:\\Apps\\AHH-WFM\\dev",
      "pm_exec_path": "D:\\Apps\\AHH-WFM\\dev\\start-web-dev.js",
      "env": {
        "username": "svc_wfm",
        "USERNAME": "SIM-HOST$",
        "DATABASE_URL": "mysql://sim:hidden@127.0.0.1:3306/sim"
      }
    }
  },
  { "name": "ahh-wfm-mobile-dev", "pid": 9001, "pm_id": 1, "pm2_env": { "status": "online", "restart_time": 0, "pm_uptime": 1730000000001, "env": { "username": "svc", "USERNAME": "SIM$" } } },
  { "name": "ahh-wfm-manpower-reconciliation-worker-dev", "pid": 9002, "pm_id": 2, "pm2_env": { "status": "online", "restart_time": 0, "pm_uptime": 1730000000002, "env": { "username": "svc", "USERNAME": "SIM$" } } },
  { "name": "ahh-wfm-secfac-evaluation-worker-dev", "pid": 9003, "pm_id": 3, "pm2_env": { "status": "online", "restart_time": 0, "pm_uptime": 1730000000003, "env": { "username": "svc", "USERNAME": "SIM$" } } },
  { "name": "ahh-wfm-secfac-monitoring-worker-dev", "pid": 9004, "pm_id": 4, "pm2_env": { "status": "online", "restart_time": 0, "pm_uptime": 1730000000004, "env": { "username": "svc", "USERNAME": "SIM$" } } },
  { "name": "ahh-wfm-secfac-notification-worker-dev", "pid": 9005, "pm_id": 5, "pm2_env": { "status": "online", "restart_time": 0, "pm_uptime": 1730000000005, "env": { "username": "svc", "USERNAME": "SIM$" } } }
]
"@
    Set-Content -Path $pm2StateFile -Value $pm2Json -Encoding ASCII

    return @{
        Root = $root
        LiveRepo = $liveRepo
        StagingRoot = $stagingRoot
        BackupRoot = $backupRoot
        BaselineSha = $baselineSha
        TargetSha = $targetSha
        Pm2Log = $pm2Log
        NpmLog = $npmLog
        Pm2StateFile = $pm2StateFile
        FailStagingBuild = [bool]$FailStagingBuild
        ModeFile = $ModeFile
    }
}

function Write-MockShims {
    param([hashtable]$Fixture)
    New-Item -ItemType Directory -Force -Path $shimDir | Out-Null

    # Mock pm2.cmd (logs all calls, serves jlist, switches HTTP mode on start during cutover/rollback)
    $pm2Js = Join-Path $shimDir "mock-pm2.js"
    $pm2JsCode = @'
const fs = require("fs");
const args = process.argv.slice(2);
const logFile = process.env.SIM_PM2_LOG;
const stateFile = process.env.SIM_PM2_STATE;
const modeFile = process.env.SIM_MODE_FILE;
fs.appendFileSync(logFile, args.join(" ") + "\n", "utf8");

if (args[0] === "jlist") {
  process.stdout.write(fs.readFileSync(stateFile, "utf8"));
  process.exit(0);
}
if (args[0] === "start" && modeFile) {
  const cur = fs.existsSync(modeFile) ? fs.readFileSync(modeFile, "utf8").trim() : "HEALTHY";
  if (cur === "ARM_FAIL_ON_FIRST_START") {
    fs.writeFileSync(modeFile, "FAIL_CUTOVER", "utf8");
  } else if (cur === "FAIL_CUTOVER") {
    fs.writeFileSync(modeFile, "HEALTHY", "utf8");
  }
}
process.exit(0);
'@
    Set-Content -Path $pm2Js -Value $pm2JsCode -Encoding ASCII
    Set-Content -Path (Join-Path $shimDir "pm2.cmd") -Value "@echo off`r`nnode `"$pm2Js`" %*`r`n" -Encoding ASCII

    # Mock npm.cmd & npx.cmd (logs every call, builds mock staging artifacts without touching live)
    $npmJs = Join-Path $shimDir "mock-npm.js"
    $npmJsCode = @'
const fs = require("fs");
const path = require("path");
const args = process.argv.slice(2);
const cwd = process.cwd();
fs.appendFileSync(process.env.SIM_NPM_LOG, args.join(" ") + " @ " + cwd + "\n", "utf8");

if (args[0] === "ci") {
  process.exit(0);
}
if (args[0] === "prisma" && args[1] === "generate") {
  const srcGen = path.join(cwd, "packages", "database", "src", "generated", "client");
  fs.mkdirSync(path.join(srcGen, "runtime"), { recursive: true });
  fs.writeFileSync(path.join(srcGen, "index.js"), "const config = {}; config.dirname = " + JSON.stringify(srcGen) + "; class PrismaClient {} module.exports = { PrismaClient, Prisma: {} };");
  fs.writeFileSync(path.join(srcGen, "index.d.ts"), "export class PrismaClient {}");
  fs.writeFileSync(path.join(srcGen, "default.js"), "module.exports = require('./index.js');");
  fs.writeFileSync(path.join(srcGen, "default.d.ts"), "export * from './index';");
  fs.writeFileSync(path.join(srcGen, "package.json"), '{"name":".prisma/client"}');
  fs.writeFileSync(path.join(srcGen, "schema.prisma"), 'datasource db { provider = "mysql" }');
  fs.writeFileSync(path.join(srcGen, "runtime", "library.js"), "module.exports = {};");
  const dllVal = process.env.SIM_FAIL_STAGING === "1" ? "MISMATCHED-DLL" : "SIM-WIN-ENGINE-DLL-V522-IDENTICAL";
  fs.writeFileSync(path.join(srcGen, "query_engine-windows.dll.node"), Buffer.from(dllVal, "ascii"));
  process.exit(0);
}
if (args[0] === "run" && args[1] === "build:database") {
  const { syncGeneratedClient } = require(path.join(cwd, "packages", "database", "scripts", "copy-generated-client.js"));
  syncGeneratedClient({
    srcDir: path.join(cwd, "packages", "database", "src", "generated", "client"),
    dstDir: path.join(cwd, "packages", "database", "dist", "generated", "client"),
    label: "sim-build:database",
    silent: true
  });
  const distIndex = `const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("./generated/client/index.js");
function resolveLocalQueryEngineLibrary(baseDir = __dirname) {
  const p = path.join(baseDir, "generated", "client", "query_engine-windows.dll.node");
  if (fs.existsSync(p)) { process.env.PRISMA_QUERY_ENGINE_LIBRARY = p; return p; }
  return null;
}
resolveLocalQueryEngineLibrary(__dirname);
exports.resolveLocalQueryEngineLibrary = resolveLocalQueryEngineLibrary;
exports.prisma = new PrismaClient();
exports.__simVersion = "target-dist-index-v2";
`;
  fs.writeFileSync(path.join(cwd, "packages", "database", "dist", "index.js"), distIndex);
  fs.writeFileSync(path.join(cwd, "packages", "database", "dist", "index.d.ts"), "export const prisma: any; // target-v2");
  process.exit(0);
}
if (args[0] === "run" && args[1] === "build") {
  const nextDir = path.join(cwd, "apps", "web", ".next", "server", "chunks");
  fs.mkdirSync(nextDir, { recursive: true });
  fs.writeFileSync(path.join(cwd, "apps", "web", ".next", "BUILD_ID"), "target-build-002");
  fs.writeFileSync(path.join(nextDir, "app.js"), "const db = require('@ahh-wfm/database'); module.exports = 'target-v2';");
  const extraNextFiles = [
    ["server/app/api/v1/commercial/opportunities/[id]/workflow/route.js", "exports.route='target-id-v2';"],
    ["server/app/api/auth/[...nextauth]/route.js", "exports.route='target-nextauth-v2';"],
    ["server/app/api/v1/settings/[entityType]/[id]/versions/[versionId]/route.js", "exports.route='target-nested-v2';"],
    ["static/chunks/page [id] chunk.js", "exports.chunk='target-spaced-bracket-v2';"],
    ["server/app/empty marker/empty.txt", ""],
    ["server/app/api/decoy/[a]/route.js", "exports.target='target-literal-bracket-a-v2';"],
    ["server/app/api/decoy/a/route.js", "exports.decoy='target-wildcard-decoy-a-v2';"]
  ];
  for (const [rel, body] of extraNextFiles) {
    const fp = path.join(cwd, "apps", "web", ".next", rel);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, body, "ascii");
  }
  process.exit(0);
}
process.exit(0);
'@
    Set-Content -Path $npmJs -Value $npmJsCode -Encoding ASCII
    Set-Content -Path (Join-Path $shimDir "npm.cmd") -Value "@echo off`r`nnode `"$npmJs`" %*`r`n" -Encoding ASCII
    Set-Content -Path (Join-Path $shimDir "npx.cmd") -Value "@echo off`r`nnode `"$npmJs`" %*`r`n" -Encoding ASCII
}

try {
    New-Item -ItemType Directory -Force -Path $sandbox, $shimDir | Out-Null
    $modeFile = Join-Path $sandbox "http-mode.txt"
    Set-Content -Path $modeFile -Value "HEALTHY" -Encoding ASCII

    # Verify simulation port is FREE before starting mock HTTP server
    $existingListeners = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { [int]$_.LocalPort -eq $SimPort })
    if ($existingListeners.Count -gt 0) {
        $busyPids = ($existingListeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
        throw "BLOCKED: Simulation port $SimPort is already in use by PID(s): $busyPids"
    }

    # Start isolated local HTTP server and confirm OS listener ownership + supplementary nonce/PID identity
    $serverScript = Join-Path $sandbox "sim-http-server.js"
    New-MockWebServerScript -Path $serverScript
    $httpStdout = Join-Path $sandbox "sim-http-stdout.log"
    $httpStderr = Join-Path $sandbox "sim-http-stderr.log"
    $simNonce = [guid]::NewGuid().ToString("N")
    $nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
    $nodeArgs = @(
        ('"{0}"' -f $serverScript),
        [string]$SimPort,
        ('"{0}"' -f $modeFile),
        $simNonce
    )

    $simServerProc = Start-Process -FilePath $nodeExe -ArgumentList $nodeArgs -PassThru -WindowStyle Hidden -RedirectStandardOutput $httpStdout -RedirectStandardError $httpStderr
    $simListeners = @()
    $startupDeadline = (Get-Date).AddSeconds(15)

    do {
        $simServerProc.Refresh()
        if ($simServerProc.HasExited) {
            throw "BLOCKED: Mock HTTP process exited before readiness. ExitCode=$($simServerProc.ExitCode)"
        }

        # Primary OS check (mirrors production deploy-web-staged.ps1): Get-NetTCPConnection -State Listen
        $cimListeners = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { [int]$_.LocalPort -eq $SimPort })
        if ($cimListeners.Count -gt 0) {
            $simListeners = $cimListeners
            break
        }

        # Secondary OS check: netstat.exe -ano -p TCP LISTENING entry on 127.0.0.1:$SimPort or 0.0.0.0:$SimPort
        $netstatOut = @(& "$env:SystemRoot\System32\netstat.exe" -ano -p TCP 2>$null)
        if ($LASTEXITCODE -eq 0) {
            $simListeners = @(
                $netstatOut | ForEach-Object {
                    $m = [regex]::Match([string]$_, '^\s*TCP\s+(?<local>\S+)\s+\S+\s+LISTENING\s+(?<pid>\d+)\s*$')
                    if ($m.Success -and (($m.Groups['local'].Value -eq ("127.0.0.1:" + $SimPort)) -or ($m.Groups['local'].Value -eq ("0.0.0.0:" + $SimPort)))) {
                        [pscustomobject]@{
                            OwningProcess = [int]$m.Groups['pid'].Value
                            LocalPort     = [int]$SimPort
                        }
                    }
                }
            )
            if ($simListeners.Count -gt 0) {
                break
            }
        }

        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $startupDeadline)

    if ($simListeners.Count -eq 0) {
        $forensicsLog = Join-Path $tempBase "ahh-wfm-gate2cc-forensics-$ts.log"
        $lines = New-Object System.Collections.Generic.List[string]
        $lines.Add("TIMESTAMP=$ts")
        $lines.Add("MOCK_HTTP_NODE_EXE=$nodeExe")
        $simServerProc.Refresh()
        $lines.Add("EXPECTED_PID=$($simServerProc.Id)")
        $lines.Add("MOCK_HTTP_PROCESS_EXITED=$($simServerProc.HasExited)")
        $lines.Add("=== UNFILTERED Get-NetTCPConnection (LocalPort=$SimPort, ALL STATES) ===")
        $allCim = @(Get-NetTCPConnection -LocalPort $SimPort -ErrorAction SilentlyContinue)
        foreach ($c in $allCim) {
            $lines.Add("  $($c.LocalAddress):$($c.LocalPort) -> $($c.RemoteAddress):$($c.RemotePort) State=$($c.State) PID=$($c.OwningProcess)")
        }
        $lines.Add("=== UNFILTERED netstat.exe -ano (matching :$SimPort, ALL PROTOCOLS/STATES) ===")
        foreach ($n in @(& "$env:SystemRoot\System32\netstat.exe" -ano 2>$null | Select-String ":$SimPort\b")) {
            $lines.Add("  $($n.Line)")
        }
        if (Test-Path -LiteralPath $httpStdout) {
            $lines.Add("=== MOCK HTTP STDOUT ===")
            foreach ($s in @(Get-Content -LiteralPath $httpStdout -Tail 30)) { $lines.Add($s) }
        }
        if (Test-Path -LiteralPath $httpStderr) {
            $lines.Add("=== MOCK HTTP STDERR ===")
            foreach ($s in @(Get-Content -LiteralPath $httpStderr -Tail 30)) { $lines.Add($s) }
        }
        Set-Content -Path $forensicsLog -Value $lines -Encoding ASCII
        Write-Host ($lines -join "`n")
        Write-Host "FORENSICS_LOG: $forensicsLog"
        throw "BLOCKED: Mock HTTP listener not ready in LISTENING state on port $SimPort after bounded polling. PID=$($simServerProc.Id)"
    }

    $ownedBySim = $simListeners | Where-Object { [int]$_.OwningProcess -eq [int]$simServerProc.Id } | Select-Object -First 1
    if (-not $ownedBySim) {
        throw "BLOCKED: Simulation port $SimPort is not owned by spawned mock HTTP PID $($simServerProc.Id)."
    }

    # Supplementary simulation-only challenge/response identity verification (does not replace OS PID ownership)
    $idResp = Invoke-WebRequest -Uri "http://127.0.0.1:$SimPort/__sim_identity" -UseBasicParsing -TimeoutSec 5
    $idJson = $idResp.Content | ConvertFrom-Json
    Assert-True (([int]$idJson.pid -eq [int]$simServerProc.Id) -and ($idJson.nonce -eq $simNonce)) "Supplementary /__sim_identity nonce & PID match spawned mock HTTP process ($($simServerProc.Id))"

    $env:PATH = "$shimDir;$($savedEnv['PATH'])"

    # =========================================================================
    # SCENARIO 1: SUCCESSFUL STAGING WITH -SkipLiveCutover
    # =========================================================================
    Write-Host "`n=== SCENARIO 1: SUCCESSFUL STAGING (-SkipLiveCutover) ==="
    $f1 = New-SimFixture -ScenarioName "s1-skip-cutover" -ServerPid $simServerProc.Id -ModeFile $modeFile
    Write-MockShims -Fixture $f1

    # Fail closed if pm2, npm, or npx do NOT resolve exclusively to disposable mock shims
    foreach ($tool in @("pm2", "npm", "npx")) {
        $resolvedSrc = (Get-Command $tool -ErrorAction Stop).Source
        if (-not $resolvedSrc.StartsWith($shimDir, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "BLOCKED: Tool '$tool' resolved outside mock shimDir: $resolvedSrc"
        }
        Assert-True ($resolvedSrc.StartsWith($shimDir, [System.StringComparison]::OrdinalIgnoreCase)) "Tool '$tool' resolves exclusively to mock shim ($resolvedSrc)"
    }

    $env:SIM_PM2_LOG = $f1.Pm2Log
    $env:SIM_PM2_STATE = $f1.Pm2StateFile
    $env:SIM_NPM_LOG = $f1.NpmLog
    $env:SIM_MODE_FILE = $modeFile
    $env:SIM_FAIL_STAGING = "0"

    $preBuildIdHash = Get-Sha256 (Join-Path $f1.LiveRepo "apps\web\.next\BUILD_ID")
    $preDistIndexHash = Get-Sha256 (Join-Path $f1.LiveRepo "packages\database\dist\index.js")
    $liveDllPath1 = Join-Path $f1.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node"
    $liveDllBytes1 = [System.IO.File]::ReadAllBytes($liveDllPath1)
    Assert-True ((-not ($liveDllBytes1 -contains 13)) -and (-not ($liveDllBytes1 -contains 10))) "Mock live DLL contains zero CR/LF bytes (binary-safe fixture)"
    $preDllHash = Get-Sha256 $liveDllPath1
    Assert-True ($preDllHash -eq "3A2EC81EF2F9C2FA2F42B9FBBDB7DDBC2974EA31D78FD4BCFAF3677A4349F2EC") "Mock live DLL SHA256 matches deterministic staged DLL hash ($preDllHash)"

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $f1.LiveRepo "scripts\deploy\deploy-web-staged.ps1") `
        -ExpectedBaselineSha $f1.BaselineSha `
        -TargetSha $f1.TargetSha `
        -Branch "sim-r4" `
        -LiveRepo $f1.LiveRepo `
        -StagingRoot $f1.StagingRoot `
        -BackupRoot $f1.BackupRoot `
        -ExpectedHost $env:COMPUTERNAME `
        -HealthPort $SimPort `
        -LanHost "127.0.0.1" `
        -SkipLiveCutover
    Assert-True ($LASTEXITCODE -eq 0) "Scenario 1 exited with code 0"

    $m1 = Get-Content (Get-ChildItem $f1.BackupRoot -Filter "deploy-manifest-*.json" | Select-Object -First 1).FullName -Raw | ConvertFrom-Json
    Assert-True ($m1.status -eq "STAGING_BUILD_VERIFIED") "Manifest status is STAGING_BUILD_VERIFIED"
    Assert-True ($m1.snapshotVerified -eq $true) "Pre-cutover snapshotVerified is true"
    Assert-True ($m1.liveCutoverStarted -eq $false) "liveCutoverStarted is false"
    $pm2Calls1 = Get-Content $f1.Pm2Log -Raw
    Assert-True ($pm2Calls1 -notmatch "stop") "pm2 stop was NEVER called on -SkipLiveCutover"
    Assert-True ((Get-Sha256 (Join-Path $f1.LiveRepo "apps\web\.next\BUILD_ID")) -eq $preBuildIdHash) "Live .next/BUILD_ID SHA256 unchanged"
    Assert-True ((Get-Sha256 (Join-Path $f1.LiveRepo "packages\database\dist\index.js")) -eq $preDistIndexHash) "Live dist/index.js SHA256 unchanged"
    Assert-True ((Get-Sha256 (Join-Path $f1.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node")) -eq $preDllHash) "Live shared DLL SHA256 unchanged"
    Assert-True ((@(Get-ChildItem $f1.StagingRoot -ErrorAction SilentlyContinue)).Count -eq 0) "Staging directory cleaned up by finally"

    # =========================================================================
    # SCENARIO 2: DELIBERATE STAGING FAILURE (LIVE UNTOUCHED)
    # =========================================================================
    Write-Host "`n=== SCENARIO 2: DELIBERATE STAGING FAILURE (LIVE UNTOUCHED) ==="
    $f2 = New-SimFixture -ScenarioName "s2-staging-fail" -ServerPid $simServerProc.Id -ModeFile $modeFile -FailStagingBuild
    Write-MockShims -Fixture $f2
    $env:SIM_PM2_LOG = $f2.Pm2Log
    $env:SIM_PM2_STATE = $f2.Pm2StateFile
    $env:SIM_NPM_LOG = $f2.NpmLog
    $env:SIM_MODE_FILE = $modeFile
    $env:SIM_FAIL_STAGING = "1"

    $preBuildIdHash2 = Get-Sha256 (Join-Path $f2.LiveRepo "apps\web\.next\BUILD_ID")
    $preDistIndexHash2 = Get-Sha256 (Join-Path $f2.LiveRepo "packages\database\dist\index.js")
    $preDllHash2 = Get-Sha256 (Join-Path $f2.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node")

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $f2.LiveRepo "scripts\deploy\deploy-web-staged.ps1") `
        -ExpectedBaselineSha $f2.BaselineSha `
        -TargetSha $f2.TargetSha `
        -Branch "sim-r4" `
        -LiveRepo $f2.LiveRepo `
        -StagingRoot $f2.StagingRoot `
        -BackupRoot $f2.BackupRoot `
        -ExpectedHost $env:COMPUTERNAME `
        -HealthPort $SimPort `
        -LanHost "127.0.0.1"
    Assert-True ($LASTEXITCODE -ne 0) "Scenario 2 exited non-zero on staging failure"

    $m2 = Get-Content (Get-ChildItem $f2.BackupRoot -Filter "deploy-manifest-*.json" | Select-Object -First 1).FullName -Raw | ConvertFrom-Json
    Assert-True ($m2.status -eq "STAGING_FAILED_LIVE_UNTOUCHED") "Manifest status is STAGING_FAILED_LIVE_UNTOUCHED"
    Assert-True ($m2.liveCutoverStarted -eq $false) "liveCutoverStarted is false"
    $pm2Calls2 = Get-Content $f2.Pm2Log -Raw
    Assert-True ($pm2Calls2 -notmatch "stop") "pm2 stop was NEVER called on staging failure"
    Assert-True (((& git -C $f2.LiveRepo rev-parse HEAD).Trim()) -eq $f2.BaselineSha) "Live Git HEAD remains at baseline"
    Assert-True ((Get-Sha256 (Join-Path $f2.LiveRepo "apps\web\.next\BUILD_ID")) -eq $preBuildIdHash2) "Live .next/BUILD_ID SHA256 unchanged"
    Assert-True ((Get-Sha256 (Join-Path $f2.LiveRepo "packages\database\dist\index.js")) -eq $preDistIndexHash2) "Live dist/index.js SHA256 unchanged"
    Assert-True ((Get-Sha256 (Join-Path $f2.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node")) -eq $preDllHash2) "Live shared DLL SHA256 unchanged"
    Assert-True ((@(Get-ChildItem $f2.StagingRoot -ErrorAction SilentlyContinue)).Count -eq 0) "Staging directory cleaned up after staging failure"

    # =========================================================================
    # SCENARIO 3: CUTOVER FAILURE -> ZERO-REBUILD EXACT SHA-256 ROLLBACK
    # =========================================================================
    Write-Host "`n=== SCENARIO 3: CUTOVER FAILURE -> ZERO-REBUILD SHA-256 ROLLBACK ==="
    $f3 = New-SimFixture -ScenarioName "s3-cutover-rollback" -ServerPid $simServerProc.Id -ModeFile $modeFile
    Write-MockShims -Fixture $f3
    Set-Content -Path $modeFile -Value "ARM_FAIL_ON_FIRST_START" -Encoding ASCII
    $env:SIM_PM2_LOG = $f3.Pm2Log
    $env:SIM_PM2_STATE = $f3.Pm2StateFile
    $env:SIM_NPM_LOG = $f3.NpmLog
    $env:SIM_MODE_FILE = $modeFile
    $env:SIM_FAIL_STAGING = "0"

    $preMarkerHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\marker.txt")
    $preBuildIdHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\.next\BUILD_ID")
    $preChunkHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\.next\server\chunks\app.js")
    $preDistIndexHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\index.js")
    $preDistDtsHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\index.d.ts")
    $preDllHash3 = Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node")

    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $f3.LiveRepo "scripts\deploy\deploy-web-staged.ps1") `
        -ExpectedBaselineSha $f3.BaselineSha `
        -TargetSha $f3.TargetSha `
        -Branch "sim-r4" `
        -LiveRepo $f3.LiveRepo `
        -StagingRoot $f3.StagingRoot `
        -BackupRoot $f3.BackupRoot `
        -ExpectedHost $env:COMPUTERNAME `
        -HealthPort $SimPort `
        -LanHost "127.0.0.1"
    try {
        Assert-True ($LASTEXITCODE -ne 0) "Scenario 3 exited non-zero after cutover failure + rollback"

        $m3 = Get-Content (Get-ChildItem $f3.BackupRoot -Filter "deploy-manifest-*.json" | Select-Object -First 1).FullName -Raw | ConvertFrom-Json
        Assert-True ($m3.status -eq "ROLLBACK_COMPLETE") "Manifest status is ROLLBACK_COMPLETE"
        Assert-True ([bool]$m3.originalError) "Manifest preserved originalError context"
        $hashManifestFile3 = Get-ChildItem $f3.BackupRoot -Filter "pre-cutover-hashes-*.json" | Select-Object -First 1
        Assert-True ($null -ne $hashManifestFile3) "Saved pre-cutover-hashes manifest exists in backup root"
        $hashManifest3 = Get-Content $hashManifestFile3.FullName -Raw | ConvertFrom-Json
        $restoredNextFiles3 = @(Get-ChildItem -Path (Join-Path $f3.LiveRepo "apps\web\.next") -Recurse -File)
        Assert-True ($restoredNextFiles3.Count -eq [int]$hashManifest3.nextFileCount) "Restored .next file count ($($restoredNextFiles3.Count)) matches pre-cutover manifest ($($hashManifest3.nextFileCount))"
        Assert-True (((& git -C $f3.LiveRepo rev-parse HEAD).Trim()) -eq $f3.BaselineSha) "Live Git HEAD restored to baseline"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\marker.txt")) -eq $preMarkerHash3) "Rolled-back apps/web/marker.txt SHA256 matches pre-cutover exact hash"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\.next\BUILD_ID")) -eq $preBuildIdHash3) "Rolled-back .next/BUILD_ID SHA256 matches pre-cutover exact hash"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "apps\web\.next\server\chunks\app.js")) -eq $preChunkHash3) "Rolled-back .next chunk SHA256 matches pre-cutover exact hash"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\index.js")) -eq $preDistIndexHash3) "Rolled-back dist/index.js SHA256 matches pre-cutover exact hash"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\index.d.ts")) -eq $preDistDtsHash3) "Rolled-back dist/index.d.ts SHA256 matches pre-cutover exact hash"
        Assert-True ((Get-Sha256 (Join-Path $f3.LiveRepo "packages\database\dist\generated\client\query_engine-windows.dll.node")) -eq $preDllHash3) "Shared DLL SHA256 untouched across cutover & rollback"

        # Verify ZERO npm run build calls occurred against live repo (zero-rebuild rollback)
        $npmCalls3 = Get-Content $f3.NpmLog -Raw
        Assert-True ($npmCalls3 -notmatch [regex]::Escape($f3.LiveRepo)) "ZERO npm/prisma commands executed in live directory (zero-rebuild rollback confirmed)"

        # Verify ONLY ahh-wfm-web-dev was stopped/started (mobile & workers untouched, no pm2 restart all)
        $pm2Lines3 = Get-Content $f3.Pm2Log
        $nonWebAction = $pm2Lines3 | Where-Object { ($_ -match "^(stop|start|restart)") -and ($_ -notmatch "ahh-wfm-web-dev") }
        Assert-True (-not $nonWebAction) "ONLY ahh-wfm-web-dev was stopped/started; mobile & workers untouched"
        Assert-True (($pm2Lines3 -join "`n") -notmatch "restart all") "pm2 restart all was NEVER invoked"
    } catch {
        $s3Err = $_
        Write-Scenario3Forensics `
            -TempBase $tempBase `
            -Timestamp $ts `
            -SimPort $SimPort `
            -SimServerProc $simServerProc `
            -HttpStdout $httpStdout `
            -HttpStderr $httpStderr `
            -ModeFile $modeFile `
            -Fixture $f3 `
            -ParsePm2Script $parsePm2Script `
            -NodeExe $nodeExe `
            -PreHashes ([ordered]@{
                "apps\web\marker.txt"                                                  = $preMarkerHash3
                "apps\web\.next\BUILD_ID"                                              = $preBuildIdHash3
                "apps\web\.next\server\chunks\app.js"                                  = $preChunkHash3
                "packages\database\dist\index.js"                                      = $preDistIndexHash3
                "packages\database\dist\index.d.ts"                                    = $preDistDtsHash3
                "packages\database\dist\generated\client\query_engine-windows.dll.node" = $preDllHash3
            }) `
            -FailureMessage $s3Err.Exception.Message
        throw $s3Err
    }

    # =========================================================================
    # SCENARIO 4 (EXECUTABLE): REAL Get-DescendantPids SINGLE-PID & PARENT-CHILD CHECK
    # =========================================================================
    Write-Host "`n=== REAL Get-DescendantPids VERIFICATION (SINGLE-PID + PARENT-CHILD) ==="
    $parseErrs = $null
    $deployAst = [System.Management.Automation.Language.Parser]::ParseFile($deployScript, [ref]$null, [ref]$parseErrs)
    Assert-True ($parseErrs.Count -eq 0) "deploy-web-staged.ps1 parsed cleanly with 0 AST errors"
    $fnAst = $deployAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq "Get-DescendantPids" }, $true)
    Assert-True ($null -ne $fnAst) "Located real Get-DescendantPids function definition in deploy-web-staged.ps1"
    Invoke-Expression $fnAst.Extent.Text

    # Case A1: Existing simulator listener process fixture ($simServerProc.Id) - preserves original static & runtime contract
    $simRootPid = [int]$simServerProc.Id
    [int[]]$singlePids = @(Get-DescendantPids -RootPid ([int]$simServerProc.Id))
    Assert-True ($singlePids -contains $simRootPid) "Real Get-DescendantPids flat [int[]] matches direct listener PID via -contains"
    $simHasNested = $false
    foreach ($elem in $singlePids) {
        if (($elem -is [System.Array]) -or ($elem -is [System.Collections.ICollection]) -or (-not ($elem -is [int]))) {
            $simHasNested = $true
        }
    }
    Assert-True (-not $simHasNested) "Case A1 Get-DescendantPids returns flat integer collection with zero nested arrays"
    $uniqueSimPids = @($singlePids | Select-Object -Unique)
    Assert-True ($uniqueSimPids.Count -eq $singlePids.Count) "Case A1 Get-DescendantPids returns zero duplicate PIDs ($($singlePids -join ','))"

    # Independently establish expected Win32_Process descendant inventory for $simServerProc.Id
    $expectedConhostPath = Join-Path $env:SystemRoot "System32\conhost.exe"
    $simOsChildren = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $simRootPid" -ErrorAction SilentlyContinue)
    $expectedSimTreePids = @($simRootPid)
    foreach ($ch in $simOsChildren) {
        $chPid = [int]$ch.ProcessId
        $chName = [string]$ch.Name
        $chPath = [string]$ch.ExecutablePath
        $chParent = [int]$ch.ParentProcessId
        $isLegitConhost = ($chName -ieq "conhost.exe") -and ($chParent -eq $simRootPid) -and ($chPath -ieq $expectedConhostPath)
        Assert-True $isLegitConhost "Case A1 listener child PID $chPid ($chName, parent=$chParent, path=$chPath) must be strictly verified System32 conhost.exe"
        $grandChildren = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $chPid" -ErrorAction SilentlyContinue)
        Assert-True ($grandChildren.Count -eq 0) "Case A1 verified conhost.exe ($chPid) must have zero unexpected descendants (found=$($grandChildren.Count))"
        $expectedSimTreePids += $chPid
    }
    $missingSimExpected = @($expectedSimTreePids | Where-Object { $singlePids -notcontains $_ })
    $unexpectedSimActual = @($singlePids | Where-Object { $expectedSimTreePids -notcontains $_ })
    Assert-True ($missingSimExpected.Count -eq 0 -and $unexpectedSimActual.Count -eq 0 -and $singlePids.Count -eq $expectedSimTreePids.Count) "Case A1 exact process-tree membership verified (actual=[$($singlePids -join ',')], expected=[$($expectedSimTreePids -join ',')])"

    # Case A2: Genuine single-process leaf verification reusing independently verified Case A1 inventory
    $leafPid = 0
    $leafReason = ""
    $leafExpectedParent = 0
    $leafExpectedPath = ""
    if ($simOsChildren.Count -eq 0) {
        $leafPid = $simRootPid
        $leafReason = "simRoot_zero_descendants"
        $leafExpectedParent = [int]$PID
        $leafExpectedPath = (Get-Item -LiteralPath $nodeExe -ErrorAction Stop).FullName
    } elseif ($simOsChildren.Count -eq 1) {
        $leafPid = [int]$simOsChildren[0].ProcessId
        $leafReason = "verified_conhost_leaf"
        $leafExpectedParent = $simRootPid
        $leafExpectedPath = $expectedConhostPath
    } else {
        Assert-True $false "Case A2 rejected unexpected Case A1 child count ($($simOsChildren.Count)); expected 0 or 1 verified leaf"
    }
    Assert-True ($leafPid -gt 0) "Case A2 selected valid leaf PID ($leafPid, reason=$leafReason)"

    # Pre-invocation fail-closed liveness, identity, creation-time, parent, executable and zero-descendant checks
    $leafLiveBefore = Get-Process -Id $leafPid -ErrorAction Stop
    Assert-True (($null -ne $leafLiveBefore) -and ([int]$leafLiveBefore.Id -eq $leafPid)) "Case A2 leaf PID ($leafPid) is alive before Get-DescendantPids"
    $leafCimRowsBefore = @(Get-CimInstance Win32_Process -Filter "ProcessId = $leafPid" -ErrorAction Stop)
    Assert-True ($leafCimRowsBefore.Count -eq 1) "Case A2 Win32_Process pre-check returned exact 1 row for leaf PID ($leafPid)"
    $leafCimBefore = $leafCimRowsBefore[0]
    $leafCreationBefore = [string]$leafCimBefore.CreationDate
    $leafNameBefore = [string]$leafCimBefore.Name
    $leafPathBefore = [string]$leafCimBefore.ExecutablePath
    $leafParentBefore = [int]$leafCimBefore.ParentProcessId
    Assert-True (-not [string]::IsNullOrWhiteSpace($leafCreationBefore)) "Case A2 leaf PID ($leafPid) CreationDate captured ($leafCreationBefore)"
    Assert-True ($leafParentBefore -eq $leafExpectedParent) "Case A2 leaf PID ($leafPid) parent ($leafParentBefore) matches expected parent ($leafExpectedParent)"
    Assert-True ($leafPathBefore -ieq $leafExpectedPath) "Case A2 leaf PID ($leafPid) trusted executable path verified ($leafPathBefore)"
    $leafChildrenBefore = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $leafPid" -ErrorAction Stop)
    Assert-True ($leafChildrenBefore.Count -eq 0) "Case A2 leaf PID ($leafPid) independently verified via Win32_Process to have zero descendants before invocation (found=$($leafChildrenBefore.Count))"

    # Invoke production Get-DescendantPids directly and validate raw return shape without wrapper masking
    $rawLeaf = Get-DescendantPids -RootPid $leafPid
    Assert-True ($null -ne $rawLeaf) "Case A2 raw Get-DescendantPids return must not be null"
    $rawLeafTypeValid = ($rawLeaf -is [int]) -or ($rawLeaf -is [int[]])
    Assert-True $rawLeafTypeValid "Case A2 raw Get-DescendantPids return type is flat integer contract (actualType=$($rawLeaf.GetType().FullName))"

    $leafList = @($rawLeaf)
    $leafHasNested = $false
    foreach ($elem in $leafList) {
        if (($elem -is [System.Array]) -or ($elem -is [System.Collections.ICollection]) -or (-not ($elem -is [int]))) {
            $leafHasNested = $true
        }
    }
    Assert-True (-not $leafHasNested) "Case A2 Get-DescendantPids returns zero nested arrays or non-integer elements"
    $uniqueLeaf = @($leafList | Select-Object -Unique)
    Assert-True ($uniqueLeaf.Count -eq $leafList.Count) "Case A2 Get-DescendantPids returns zero duplicate PIDs ($($leafList -join ','))"
    Assert-True ($leafList.Count -eq 1) "Case A2 genuine single-process Get-DescendantPids returns strict Count -eq 1 (actual=$($leafList.Count), pids=[$($leafList -join ',')])"
    Assert-True (([int]$leafList[0] -eq $leafPid) -and ($leafList -contains $leafPid)) "Case A2 single-process Get-DescendantPids returns exact leaf PID ($leafPid)"

    # Post-invocation fail-closed identity, liveness and zero-descendant reconfirmation (PID reuse guard)
    $leafLiveAfter = Get-Process -Id $leafPid -ErrorAction Stop
    Assert-True (($null -ne $leafLiveAfter) -and ([int]$leafLiveAfter.Id -eq $leafPid)) "Case A2 leaf PID ($leafPid) remained alive after Get-DescendantPids"
    $leafCimRowsAfter = @(Get-CimInstance Win32_Process -Filter "ProcessId = $leafPid" -ErrorAction Stop)
    Assert-True ($leafCimRowsAfter.Count -eq 1) "Case A2 Win32_Process post-check returned exact 1 row for leaf PID ($leafPid)"
    $leafCimAfter = $leafCimRowsAfter[0]
    Assert-True (([string]$leafCimAfter.CreationDate -eq $leafCreationBefore) -and ([string]$leafCimAfter.ExecutablePath -ieq $leafPathBefore) -and ([int]$leafCimAfter.ParentProcessId -eq $leafParentBefore)) "Case A2 leaf PID ($leafPid) identity and CreationDate unchanged after Get-DescendantPids (no PID reuse)"
    $leafChildrenAfter = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $leafPid" -ErrorAction Stop)
    Assert-True ($leafChildrenAfter.Count -eq 0) "Case A2 leaf PID ($leafPid) independently confirmed zero descendants after invocation (found=$($leafChildrenAfter.Count))"
    Write-Host "CASE_A2_LEAF_DIAG: leafPid=$leafPid reason=$leafReason exe=$leafNameBefore path=$leafPathBefore parent=$leafParentBefore created=$leafCreationBefore beforeDesc=$($leafChildrenBefore.Count) afterDesc=$($leafChildrenAfter.Count) rawType=$($rawLeaf.GetType().FullName) returned=[$($leafList -join ',')] count=$($leafList.Count) identityPreserved=True"

    # Case B: Parent-child process hierarchy ($PID spawned $simServerProc.Id via Start-Process)
    [int[]]$parentChildPids = @(Get-DescendantPids -RootPid ([int]$PID))
    Assert-True ($parentChildPids.Count -ge 2) "Real Get-DescendantPids returns >=2 PIDs for parent process ($PID)"
    Assert-True (($parentChildPids -contains [int]$PID) -and ($parentChildPids -contains [int]$simServerProc.Id)) "Real Get-DescendantPids flat [int[]] matches both parent ($PID) and child listener ($($simServerProc.Id)) via -contains"

    # =========================================================================
    # SCENARIO 5 (EXECUTABLE): NATIVE PS 5.1 Get-FileSha256Strict & WILDCARD REGRESSION
    # =========================================================================
    Write-Host "`n=== SCENARIO 5: LITERAL-PATH SHA-256 & WILDCARD NEGATIVE MATRIX ==="
    foreach ($fnName in @("Get-FileSha256Strict", "Get-DirectoryHashManifest", "Assert-DirectoryMatchesManifest")) {
        $fAst = $deployAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fnName }, $true)
        Assert-True ($null -ne $fAst) "Located real $fnName function in deploy-web-staged.ps1"
        Invoke-Expression $fAst.Extent.Text
    }
    $s3NextRoot = Join-Path $f3.LiveRepo "apps\web\.next"
    $sampleIdPath = Join-Path $s3NextRoot "server\app\api\v1\commercial\opportunities\[id]\workflow\route.js"
    $sampleNextAuthPath = Join-Path $s3NextRoot "server\app\api\auth\[...nextauth]\route.js"
    $sampleNestedPath = Join-Path $s3NextRoot "server\app\api\v1\settings\[entityType]\[id]\versions\[versionId]\route.js"
    $sampleSpacePath = Join-Path $s3NextRoot "static\chunks\page [id] chunk.js"
    $sampleEmptyPath = Join-Path $s3NextRoot "server\app\empty marker\empty.txt"
    $sampleBracketA = Join-Path $s3NextRoot "server\app\api\decoy\[a]\route.js"
    $sampleDecoyA = Join-Path $s3NextRoot "server\app\api\decoy\a\route.js"

    # Reproduce original PS 5.1 Get-FileHash -Path wildcard defect on [id] and [...nextauth]
    $wildcardNullId = Get-FileHash -Path $sampleIdPath -Algorithm SHA256 -ErrorAction SilentlyContinue
    Assert-True ($null -eq $wildcardNullId) "Reproduced original Get-FileHash -Path wildcard null return on [id] path"
    $wildcardNullAuth = Get-FileHash -Path $sampleNextAuthPath -Algorithm SHA256 -ErrorAction SilentlyContinue
    Assert-True ($null -eq $wildcardNullAuth) "Reproduced original Get-FileHash -Path wildcard null return on [...nextauth] path"

    # Verify Get-FileSha256Strict succeeds on all realistic paths and distinguishes [a] from wildcard decoy a
    $hId = Get-FileSha256Strict -FilePath $sampleIdPath
    $hAuth = Get-FileSha256Strict -FilePath $sampleNextAuthPath
    $hNested = Get-FileSha256Strict -FilePath $sampleNestedPath
    $hSpace = Get-FileSha256Strict -FilePath $sampleSpacePath
    $hEmpty = Get-FileSha256Strict -FilePath $sampleEmptyPath
    $hLitA = Get-FileSha256Strict -FilePath $sampleBracketA
    $hDecA = Get-FileSha256Strict -FilePath $sampleDecoyA
    Assert-True ($hEmpty -eq "E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855") "Empty file SHA-256 matches exact empty-string SHA-256"
    Assert-True ($hLitA -ne $hDecA) "Literal [a] hash ($hLitA) is distinct from wildcard-matching decoy a hash ($hDecA)"
    Assert-True (($hId -match '^[A-F0-9]{64}$') -and ($hAuth -match '^[A-F0-9]{64}$') -and ($hNested -match '^[A-F0-9]{64}$') -and ($hSpace -match '^[A-F0-9]{64}$')) "All bracketed/nested/spaced files hashed cleanly via Get-FileSha256Strict"

    # Verify fail-closed negative cases: missing file & directory passed as file
    $missingFailed = $false
    try { [void](Get-FileSha256Strict -FilePath (Join-Path $s3NextRoot "nonexistent-[id].js")) } catch { $missingFailed = $true }
    Assert-True $missingFailed "Get-FileSha256Strict fails closed on missing file"
    $dirFailed = $false
    try { [void](Get-FileSha256Strict -FilePath $s3NextRoot) } catch { $dirFailed = $true }
    Assert-True $dirFailed "Get-FileSha256Strict fails closed when directory passed as file"

    # Verify Scenario 3 rolled-back .next inventory contains all 9 realistic files and matches pre-cutover manifest
    $postS3Manifest = Get-DirectoryHashManifest -RootDir $s3NextRoot
    Assert-True ($postS3Manifest.Count -eq 9) "Scenario 3 rolled-back .next contains all 9 realistic files (actual=$($postS3Manifest.Count))"
    Assert-True ($postS3Manifest.Contains("server\app\api\decoy\[a]\route.js") -and $postS3Manifest.Contains("server\app\api\decoy\a\route.js")) "Rolled-back manifest preserves both literal [a] and decoy a"
    Write-Host "LITERAL_PATH_HASH_REGRESSION_VERIFIED"

    Write-Host "`n=== ALL 3 GATE 2C-C SIMULATION SCENARIOS + REAL PID CHECKS PASSED ==="
    exit 0
} finally {
    foreach ($v in $trackedEnvVars) {
        [System.Environment]::SetEnvironmentVariable($v, $savedEnv[$v], "Process")
    }
    if ($simServerProc -and -not $simServerProc.HasExited) {
        Stop-Process -Id $simServerProc.Id -Force -ErrorAction SilentlyContinue
    }
    if (-not $KeepSandbox -and (Test-Path $sandbox)) {
        Remove-Item -Recurse -Force $sandbox -ErrorAction SilentlyContinue
    }
}
