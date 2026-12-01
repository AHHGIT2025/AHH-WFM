# AHH WFM — Shana UAT R4 Web-Only Deployment & Rollback Runbook

> **STATUS: PREPARED — NOT APPROVED FOR EXECUTION**
>
> Execute **ONLY** after explicit CIO `DEPLOYMENT APPROVED` authorization for the final promoted commit SHA.

---

## 1. Deployment Scope & Hard Guardrails

- **Target Host:** `AHH-WFM-SERV` (UAT SERVER)
- **SERVER Repository:** `D:\Apps\AHH-WFM\dev`
- **Current SERVER Baseline SHA:** `5bac68d9b50732a4b0b4e24686862935947bcacb` (`release/fm1a-on-shana-uat-run3`)
- **Release Branch:** `fix/shana-uat-r4-client-pipeline-costing` (Company GitHub: `https://github.com/AHHGIT2025/AHH-WFM.git`)
- **Database Migrations:** **NONE** (`0` Prisma schema or migration changes; do **NOT** run `prisma migrate deploy` or `prisma db push`; existing UAT database preserved untouched).
- **FM-1A Policies & Application Data:** **UNCHANGED** (FM-1A remains `OBSERVE`-only; zero rate-card or ownership mutations performed by this deployment).
- **PM2 Restart Scope (STRICT):**
  - **ONLY restart `ahh-wfm-web-dev`**.
  - **NEVER** run `pm2 restart all`.
  - Do **NOT** restart `ahh-wfm-mobile-dev`, `ahh-wfm-manpower-reconciliation-worker-dev`, `ahh-wfm-secfac-evaluation-worker-dev`, `ahh-wfm-secfac-monitoring-worker-dev`, or `ahh-wfm-secfac-notification-worker-dev`.

---

## 2. Pre-Deployment Checklist (`RUN ON SERVER` — ONLY After CIO Approval)

1. Confirm Hyper-V VM checkpoint / fresh pre-change backup per [RUNBOOK_SHANA_UAT_R4_OWNERSHIP_REMEDIATION.md](RUNBOOK_SHANA_UAT_R4_OWNERSHIP_REMEDIATION.md) Section 4 (`mysqldump.exe --result-file=<verified-path>` + `-- Dump completed on` + SHA-256).
2. Confirm exact approved target SHA matches Company GitHub `fix/shana-uat-r4-client-pipeline-costing`.
3. Confirm `D:\Apps\AHH-WFM\dev` has clean working tree (`git status --short` empty) and `HEAD` equals baseline `5bac68d9b50732a4b0b4e24686862935947bcacb`.

---

## 3. Controlled Web-Only Deployment Script (`RUN ON SERVER` — DO NOT EXECUTE UNTIL APPROVED)

```powershell
# RUN ON SERVER — ONLY AFTER EXPLICIT CIO "DEPLOYMENT APPROVED" AUTHORIZATION
# Replace <APPROVED_FINAL_SHA> with the exact 40-char CIO-approved commit SHA.
& {
    $ErrorActionPreference = "Stop"

    $repo        = "D:\Apps\AHH-WFM\dev"
    $baselineSha = "5bac68d9b50732a4b0b4e24686862935947bcacb"
    $targetSha   = "<APPROVED_FINAL_SHA>"
    $branch      = "fix/shana-uat-r4-client-pipeline-costing"

    Write-Host "=== AHH WFM — SHANA UAT R4 WEB-ONLY DEPLOYMENT ==="

    # 1. Host & Administrator Preflight
    if ($env:COMPUTERNAME -ine "AHH-WFM-SERV") {
        throw "BLOCKED: Incorrect host '$env:COMPUTERNAME'. Expected AHH-WFM-SERV."
    }
    if ($targetSha -notmatch '^[a-f0-9]{40}$') {
        throw "BLOCKED: Replace <APPROVED_FINAL_SHA> with an exact 40-character commit SHA."
    }

    # 2. Repository Preflight
    $dirty = (& git -C $repo status --short)
    if ($dirty) { throw "BLOCKED: Dirty SERVER working tree in $repo" }

    $currentHead = (& git -C $repo rev-parse HEAD).Trim()
    if ($currentHead -ne $baselineSha) {
        throw "BLOCKED: Current HEAD '$currentHead' does not match expected baseline '$baselineSha'."
    }

    # 3. Fetch Approved Commit from Company GitHub (Read-Only Fetch First)
    & git -C $repo fetch origin $branch
    if ($LASTEXITCODE -ne 0) { throw "BLOCKED: git fetch failed." }

    $remoteSha = (& git -C $repo rev-parse "origin/$branch").Trim()
    if ($remoteSha -ne $targetSha) {
        throw "BLOCKED: Remote SHA '$remoteSha' does not match approved SHA '$targetSha'."
    }

    # 4. Verify ZERO Prisma Schema / Migration Changes in Delta
    $prismaDiff = (& git -C $repo diff --name-only "$baselineSha..$targetSha" -- "packages/database/prisma/")
    if ($prismaDiff) {
        throw "BLOCKED: Unexpected Prisma schema/migration diff detected: $prismaDiff"
    }

    # 5. Checkout Approved Commit (Detached or Branch Reset to Exact Verified SHA)
    & git -C $repo checkout --detach $targetSha
    if ($LASTEXITCODE -ne 0) { throw "BLOCKED: git checkout failed." }

    $newHead = (& git -C $repo rev-parse HEAD).Trim()
    if ($newHead -ne $targetSha) {
        throw "BLOCKED: Post-checkout HEAD '$newHead' != '$targetSha'."
    }

    # 6. Build Web Application ONLY (Zero Prisma Migrations, Zero Mobile/Worker Builds)
    Push-Location (Join-Path $repo "apps\web")
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "BLOCKED: Web production build failed." }
    } finally {
        Pop-Location
    }

    # 7. Restart ONLY ahh-wfm-web-dev (NEVER pm2 restart all)
    & pm2 restart ahh-wfm-web-dev
    if ($LASTEXITCODE -ne 0) { throw "BLOCKED: pm2 restart ahh-wfm-web-dev failed." }

    Start-Sleep -Seconds 5

    # 8. Post-Deployment Verification
    Write-Host "--- Deployed Commit ---"
    & git -C $repo rev-parse HEAD

    Write-Host "--- PM2 Status ---"
    & pm2 list

    Write-Host "--- Localhost HTTP Health Check (3200) ---"
    $localResp = Invoke-WebRequest -Uri "http://127.0.0.1:3200/login" -UseBasicParsing -TimeoutSec 15
    Write-Host "LOCALHOST HTTP STATUS: $($localResp.StatusCode)"

    Write-Host "--- LAN HTTP Health Check (10.10.50.24:3200) ---"
    $lanResp = Invoke-WebRequest -Uri "http://10.10.50.24:3200/login" -UseBasicParsing -TimeoutSec 15
    Write-Host "LAN HTTP STATUS: $($lanResp.StatusCode)"

    Write-Host "--- Unauthenticated API Guard Check (Expect 401) ---"
    try {
        Invoke-WebRequest -Uri "http://127.0.0.1:3200/api/v1/commercial/opportunities" -UseBasicParsing -TimeoutSec 15
        throw "UNEXPECTED: Unauthenticated API call succeeded."
    } catch {
        $statusCode = [int]$_.Exception.Response.StatusCode
        Write-Host "UNAUTH API STATUS (expected 401): $statusCode"
        if ($statusCode -ne 401) { throw "BLOCKED: Expected 401, received $statusCode" }
    }

    Write-Host "--- Targeted Web Logs (Last 30 Lines) ---"
    & pm2 logs ahh-wfm-web-dev --lines 30 --nostream

    Write-Host "=== WEB-ONLY DEPLOYMENT VERIFICATION COMPLETE ==="
}
```

---

## 4. Rollback Script (`RUN ON SERVER` — Immediate Web-Only Rollback to `5bac68d9b50732a4b0b4e24686862935947bcacb`)

Because this release introduces **zero database migrations**, rolling back the application requires **no database rollback**:

```powershell
# RUN ON SERVER — EMERGENCY WEB-ONLY ROLLBACK TO 5bac68d9b50732a4b0b4e24686862935947bcacb
& {
    $ErrorActionPreference = "Stop"

    $repo        = "D:\Apps\AHH-WFM\dev"
    $baselineSha = "5bac68d9b50732a4b0b4e24686862935947bcacb"

    if ($env:COMPUTERNAME -ine "AHH-WFM-SERV") {
        throw "BLOCKED: Incorrect host '$env:COMPUTERNAME'."
    }

    & git -C $repo checkout --detach $baselineSha
    if ($LASTEXITCODE -ne 0) { throw "ROLLBACK FAILED: git checkout $baselineSha" }

    Push-Location (Join-Path $repo "apps\web")
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "ROLLBACK FAILED: Web build failed." }
    } finally {
        Pop-Location
    }

    & pm2 restart ahh-wfm-web-dev
    if ($LASTEXITCODE -ne 0) { throw "ROLLBACK FAILED: pm2 restart ahh-wfm-web-dev failed." }

    Start-Sleep -Seconds 5
    & git -C $repo rev-parse HEAD
    & pm2 list
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:3200/login" -UseBasicParsing -TimeoutSec 15
    Write-Host "ROLLBACK COMPLETE — HTTP STATUS: $($resp.StatusCode)"
}
```
