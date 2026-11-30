# AHH WFM — FM-1A Employee Compliance Foundation Gate D Runbook (Git-Based UAT & Production)

**Status:** PREPARED ON LOCAL — **NO GIT PUSH OR SERVER EXECUTION AUTHORIZED YET**  
**Tooling Branch:** `release/fm1a-gate-d-tools` (`release-tools/fm1a/`)  
**Approved Application Branch:** `release/fm1a-on-shana-uat-run3` (SHA `5bac68d9b50732a4b0b4e24686862935947bcacb` — UNCHANGED)  
**Current UAT Baseline (SERVER):** `fix/shana-uat-run3-blockers` (SHA `75b68b56bc87df00195a40090362f4b332a87f61`)  
**Migration:** `20261129131500_add_fm1a_employee_compliance_verification` (Git blob `3cfb9612142fd2ed5949a4e432736fefeac596a3`; schema blob `46c5757d2a203e32157d58fb77c048487155e202`; 36 reviewed files; **OBSERVE-only**)

---

## 1. Git-Versioned Release Tooling (`release-tools/fm1a/`)
1. `deploy-fm1a-gate-d.ps1` — Fail-closed read-only preflight by default; live mode requires `-ExecuteDeployment`; supports production backup certification (default) AND UAT `-TestServerSnapshotMode`.
2. `rollback-fm1a-gate-d.ps1` — Recovers code, `.next`, generated Prisma client, and `ahh-wfm-web-dev` ONLY.
3. `parse-pm2-jlist.js` — Hardened case-sensitive Node.js PM2 parser (immune to PowerShell 5.1 `ConvertFrom-Json` duplicate `username`/`USERNAME` crashes).
4. `RUNBOOK_FM1A_GATE_D.md` — This operational runbook.

---

## 2. Recovery Modes (UAT Snapshot Mode vs Production Certification)

### A. UAT Server Mode (`-TestServerSnapshotMode` — `AHH-WFM-SERV` Only)
Applicable **only** on the named UAT server (`AHH-WFM-SERV`). Requires `D:\Apps\AHH-WFM\backups\fm1a-uat-snapshot-certification.json` (fails closed if missing or incomplete; **never** auto-restores a VM snapshot; still takes pre-migration `mysqldump` + Web `.next` SHA-256 backup as additional recovery options):

```json
{
  "serverHostname": "AHH-WFM-SERV",
  "snapshotReference": "<actual-vm-snapshot-id-or-name>",
  "snapshotCreatedAt": "2026-11-30T15:00:00+03:00",
  "coversApplicationVolumes": true,
  "coversDatabase": true,
  "coversComplianceStorage": true,
  "complianceStorageRoot": "D:\\Apps\\AHH-WFM\\storage\\compliance",
  "uncoveredExternalDependencies": [],
  "cioAccepted": true,
  "cioAcceptedBy": "CIO",
  "cioAcceptedAt": "2026-11-30T15:05:00+03:00"
}
```

### B. Production Mode (Default — Without `-TestServerSnapshotMode`)
Requires `D:\Apps\AHH-WFM\backups\fm1a-backup-certification.json` certifying `dbRestoreTested=true` + `dbRestoreEvidence`, `uploadsBackupCovered=true`, `complianceStorageBackupCovered=true` + `complianceStorageRoot`, `offServerBackupProtected=true` + `offServerTarget`, `certifiedBy`, and `certifiedAt`.

---

## 3. Git-Based SERVER Tooling Retrieval Procedure (`RUN ON SERVER` — PowerShell 5.1 Safe)
**Prerequisite:** CIO has approved and completed Gate C tooling promotion (`LOCAL` → `origin` → `company`) for `release/fm1a-gate-d-tools` at exact approved `<TOOLING_SHA>`.  
**Guarantees:** Uses `git archive --format=tar` + `tar -xf` (100% byte-preserving, zero PowerShell text redirection), does **NOT** change deployed `HEAD` (`75b68b56...`), does **NOT** touch MySQL, and does **NOT** restart PM2.

```powershell
# RUN ON SERVER (AHH-WFM-SERV) — ONLY AFTER CIO APPROVAL OF <TOOLING_SHA> & HASHES
$ErrorActionPreference = "Stop"
$RepoRoot   = "D:\Apps\AHH-WFM\dev"
$DeployDir  = "D:\Apps\AHH-WFM\deploy-tools"
$ToolRef    = "release/fm1a-gate-d-tools"
$ToolSha    = "<APPROVED_TOOLING_SHA>"
$Stamp      = Get-Date -Format "yyyyMMdd-HHmmss"
$StageDir   = "D:\Apps\AHH-WFM\staging\fm1a-tools-$Stamp"
$BackupDir  = "D:\Apps\AHH-WFM\backups\deploy-tools-pre-fm1a-$Stamp"
$TarPath    = Join-Path $StageDir "fm1a-tools.tar"

# 1. Verify hostname & current deployed application HEAD remains untouched
if ($env:COMPUTERNAME -ine "AHH-WFM-SERV") { throw "Wrong host: $env:COMPUTERNAME" }
Push-Location $RepoRoot
try {
    $preHead = (& git rev-parse HEAD).Trim()
    & git fetch origin $ToolRef
    if ($LASTEXITCODE -ne 0) { throw "git fetch origin $ToolRef failed" }
    $fetchedSha = (& git rev-parse "origin/$ToolRef").Trim()
    if ($fetchedSha -ne $ToolSha) { throw "Tooling SHA mismatch: got $fetchedSha, expected $ToolSha" }

    # 2. Byte-preserving extraction via git archive into protected staging dir
    New-Item -ItemType Directory -Force -Path $StageDir | Out-Null
    & icacls $StageDir /inheritance:r /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" /grant:r "BUILTIN\Administrators:(OI)(CI)F" | Out-Null
    & git archive --format=tar --output="$TarPath" $ToolSha release-tools/fm1a
    if ($LASTEXITCODE -ne 0) { throw "git archive failed" }
    & tar -xf "$TarPath" -C "$StageDir"
    if ($LASTEXITCODE -ne 0) { throw "tar extraction failed" }

    # 3. Verify extracted SHA-256 hashes against CIO-approved table
    $ExpectedHashes = @{
        "deploy-fm1a-gate-d.ps1"   = "<APPROVED_DEPLOY_SHA256>"
        "rollback-fm1a-gate-d.ps1" = "<APPROVED_ROLLBACK_SHA256>"
        "parse-pm2-jlist.js"       = "<APPROVED_PARSER_SHA256>"
        "RUNBOOK_FM1A_GATE_D.md"   = "<APPROVED_RUNBOOK_SHA256>"
    }
    $ExtractedDir = Join-Path $StageDir "release-tools\fm1a"
    foreach ($f in $ExpectedHashes.Keys) {
        $actual = (Get-FileHash (Join-Path $ExtractedDir $f) -Algorithm SHA256).Hash
        if ($actual -ne $ExpectedHashes[$f]) { throw "Extracted SHA-256 mismatch on ${f}: $actual" }
    }

    # 4. Backup existing deploy-tools before promotion
    New-Item -ItemType Directory -Force -Path $BackupDir, $DeployDir | Out-Null
    foreach ($f in $ExpectedHashes.Keys) {
        $existing = Join-Path $DeployDir $f
        if (Test-Path $existing) { Copy-Item $existing (Join-Path $BackupDir $f) -Force }
    }

    # 5. Promote verified files & re-verify destination SHA-256 hashes
    foreach ($f in $ExpectedHashes.Keys) {
        Copy-Item (Join-Path $ExtractedDir $f) (Join-Path $DeployDir $f) -Force
        $destHash = (Get-FileHash (Join-Path $DeployDir $f) -Algorithm SHA256).Hash
        if ($destHash -ne $ExpectedHashes[$f]) { throw "Destination SHA-256 mismatch on ${f}: $destHash" }
    }

    # 6. Confirm deployed application HEAD never changed
    $postHead = (& git rev-parse HEAD).Trim()
    if ($postHead -ne $preHead) { throw "Unexpected HEAD mutation during tooling retrieval!" }
    Write-Host "TOOLING_RETRIEVAL_OK (HEAD unchanged: $postHead, Backup: $BackupDir)"
} finally {
    Pop-Location
    if (Test-Path $StageDir) { Remove-Item $StageDir -Recurse -Force }
}
```

---

## 4. Tooling Rollback Procedure (`RUN ON SERVER`)
If promoted files in `D:\Apps\AHH-WFM\deploy-tools` must be reverted to the prior versions preserved in `$BackupDir`:
```powershell
# RUN ON SERVER — Restore prior deploy-tools snapshot
foreach ($f in @("deploy-fm1a-gate-d.ps1","rollback-fm1a-gate-d.ps1","parse-pm2-jlist.js","RUNBOOK_FM1A_GATE_D.md")) {
    $bak = Join-Path $BackupDir $f
    $dst = Join-Path "D:\Apps\AHH-WFM\deploy-tools" $f
    if (Test-Path $bak) { Copy-Item $bak $dst -Force } else { if (Test-Path $dst) { Remove-Item $dst -Force } }
}
```

---

## 5. UAT Preflight & Controlled Gate D Execution (`RUN ON SERVER`)
```powershell
# STEP 1: Read-only UAT preflight (zero writes, zero fetch, zero PM2/DB mutations)
Set-Location 'D:\Apps\AHH-WFM\deploy-tools'
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy-fm1a-gate-d.ps1 -TestServerSnapshotMode

# STEP 2: Live UAT Gate D ONLY after PREFLIGHT_OK and explicit CIO Gate D authorization
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy-fm1a-gate-d.ps1 -TestServerSnapshotMode -ExecuteDeployment
```
