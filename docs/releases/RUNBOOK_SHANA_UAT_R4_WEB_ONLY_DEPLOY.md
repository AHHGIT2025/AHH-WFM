# AHH WFM — Shana UAT R4 Web-Only Deployment & Rollback Runbook

> **STATUS: PREPARED — NOT APPROVED FOR EXECUTION**
>
> Execute **ONLY** after explicit CIO `DEPLOYMENT APPROVED` authorization for the final promoted commit SHA.

---

## 1. Deployment Scope & Hard Guardrails

- **Target Host:** `AHH-WFM-SERV` (UAT SERVER)
- **SERVER Repository:** `D:\Apps\AHH-WFM\dev`
- **Recovered SERVER Baseline SHA:** `f39da38b8acf7e1150901b22d88c73505fdd76c0`
- **Release Branch:** `fix/shana-uat-r4-client-pipeline-costing` (Company GitHub: `https://github.com/AHHGIT2025/AHH-WFM.git`)
- **Database Migrations:** **NONE** (`0` Prisma schema or migration changes; do **NOT** run `prisma migrate deploy` or `prisma db push`; existing UAT database preserved untouched).
- **FM-1A Policies & Application Data:** **UNCHANGED** (FM-1A remains `OBSERVE`-only; zero rate-card or ownership mutations performed by this deployment).
- **Build Isolation (MANDATORY):**
  - **NEVER** regenerate Prisma or run `next build` inside live `D:\Apps\AHH-WFM\dev`.
  - All builds run inside an isolated staging worktree (`D:\Apps\AHH-WFM\staging\web-<sha>-<ts>`) via `scripts/deploy/deploy-web-staged.ps1`.
  - Live `ahh-wfm-web-dev` is **NEVER** stopped until staging Prisma engine verification, Next.js build, and `.next/server` portability checks all pass.
- **PM2 Restart Scope (STRICT):**
  - **ONLY stop/start `ahh-wfm-web-dev`**.
  - **NEVER** run `pm2 restart all`.
  - Do **NOT** restart `ahh-wfm-mobile-dev`, `ahh-wfm-manpower-reconciliation-worker-dev`, `ahh-wfm-secfac-evaluation-worker-dev`, `ahh-wfm-secfac-monitoring-worker-dev`, or `ahh-wfm-secfac-notification-worker-dev`.

---

## 2. Unresolved SERVER-Only Startup Wrapper Dependency (`SERVER READ-ONLY` Preflight)

Confirmed diagnostics identified that PM2 runs a SERVER-local `start-web-dev.js` wrapper (not present in Git) while PM2 metadata references port `3000` and live health checks succeed on port `3200`. Before executing any future approved deployment, inspect this read-only on SERVER (without printing secrets):

```powershell
# RUN ON SERVER — READ-ONLY DIAGNOSTIC (NO WRITES, NO RESTARTS, CASE-SENSITIVE, SECRET-FREE)
pm2 jlist | node "D:\Apps\AHH-WFM\dev\scripts\deploy\parse-pm2-jlist.js" | ConvertFrom-Json | Where-Object { $_.name -eq "ahh-wfm-web-dev" } | Select-Object name, pid, pm_exec_path, pm_cwd, status
Get-NetTCPConnection -LocalPort 3200 -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
```

---

## 3. Controlled Staged Web-Only Deployment (`RUN ON SERVER` — DO NOT EXECUTE UNTIL APPROVED)

```powershell
# RUN ON SERVER — ONLY AFTER EXPLICIT CIO "DEPLOYMENT APPROVED" AUTHORIZATION
# Replace <APPROVED_FINAL_SHA> with the exact 40-char CIO-approved commit SHA.
powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Apps\AHH-WFM\dev\scripts\deploy\deploy-web-staged.ps1" `
  -ExpectedBaselineSha "f39da38b8acf7e1150901b22d88c73505fdd76c0" `
  -TargetSha "<APPROVED_FINAL_SHA>" `
  -Branch "fix/shana-uat-r4-client-pipeline-costing" `
  -HealthPort 3200
```

For a dry-run staging build validation without touching `ahh-wfm-web-dev`, append `-SkipLiveCutover`.

---

## 4. Zero-Rebuild Rollback Design

`scripts/deploy/deploy-web-staged.ps1` captures an immutable pre-cutover snapshot of `apps\web\.next` and `packages\database\dist\index.js` under `D:\Apps\AHH-WFM\backups\` before stopping `ahh-wfm-web-dev`.

- If any staging gate fails: live `ahh-wfm-web-dev` is **never stopped** (`STAGING_FAILED_LIVE_UNTOUCHED`).
- If any post-cutover health, port-PID ownership, or `401` API guard check fails: the script automatically stops `ahh-wfm-web-dev`, checks out `$ExpectedBaselineSha`, restores `.next` and `dist/index.js` from the verified snapshot **without running `npm run build`**, restarts `ahh-wfm-web-dev`, re-verifies `200` + `401` + port-PID ownership, and writes `ROLLBACK_COMPLETE` to the manifest.
