# AHH WFM — FM-1A Employee Compliance Foundation Gate D Runbook (UAT & Production)

**Status:** UPDATED ON LOCAL — **NO GIT PUSH OR SERVER EXECUTION AUTHORIZED YET**  
**Tooling Branch:** `release/fm1a-gate-d-tools` (`release-tools/fm1a/`)  
**Approved Application Branch:** `release/fm1a-on-shana-uat-run3` (SHA `5bac68d9b50732a4b0b4e24686862935947bcacb` — UNCHANGED)  
**Current UAT Baseline (SERVER):** `fix/shana-uat-run3-blockers` (SHA `75b68b56bc87df00195a40090362f4b332a87f61`)  
**Migration:** `20261129131500_add_fm1a_employee_compliance_verification` (Git blob `3cfb9612142fd2ed5949a4e432736fefeac596a3`; schema blob `46c5757d2a203e32157d58fb77c048487155e202`; 36 reviewed files; **OBSERVE-only**)

---

## 1. Git-Versioned Release Tooling (`release-tools/fm1a/`)
1. `install-fm1a-gate-d-tools.ps1` — Hardened PowerShell 5.1 Git-archive installer & guarded tooling rollback (default dry-run verify; `-ExecuteInstall` to promote; `-RollbackFromBackup` to restore).
2. `deploy-fm1a-gate-d.ps1` — Fail-closed read-only preflight by default; supports `-MySqlDumpPath` + read-only `mysqldump.exe` discovery; supports production backup certification (default) AND simplified UAT `-TestServerSnapshotMode -UatRecoveryConfirmed`; live mode requires `-ExecuteDeployment`.
3. `rollback-fm1a-gate-d.ps1` — Recovers code, `.next`, generated Prisma client, and `ahh-wfm-web-dev` ONLY.
4. `parse-pm2-jlist.js` — Hardened case-sensitive Node.js PM2 parser.
5. `RUNBOOK_FM1A_GATE_D.md` — This operational runbook.

---

## 2. Recovery Modes (UAT Manual Checkpoint Confirmation vs Production Certification)

### A. UAT Mode (`-TestServerSnapshotMode -UatRecoveryConfirmed` — `AHH-WFM-SERV` Only)
- Valid **only** on the named UAT server (`AHH-WFM-SERV`).
- Requires **both** `-TestServerSnapshotMode` and `-UatRecoveryConfirmed` (passing `-TestServerSnapshotMode` alone fails closed; passing `-UatRecoveryConfirmed` alone fails closed and cannot bypass production backup certification).
- Does **not** require `fm1a-uat-snapshot-certification.json` and does **not** request or store any Hyper-V checkpoint ID, name, or timestamp.
- Clearly reports `UAT RECOVERY: CIO MANUAL CHECKPOINT CONFIRMATION`.
- **Preserves** mandatory pre-migration `mysqldump` backup (with SHA-256 + `Dump completed` footer), Web `.next` SHA-256 backup, migration/schema blob verification, clean-tree, NTFS ACL, OBSERVE-only, and all 5 protected PM2 service checks.
- **Never** automatically restores a VM checkpoint.

### B. Production Mode (Default — Without `-TestServerSnapshotMode`)
- Unchanged: requires `D:\Apps\AHH-WFM\backups\fm1a-backup-certification.json` certifying DB restore testing, uploads, compliance storage, and protected off-server backup.

---

## 3. Read-Only `mysqldump.exe` Discovery (`RUN ON SERVER`)
```powershell
# RUN ON SERVER (READ-ONLY)
Get-Command mysqldump -ErrorAction SilentlyContinue | Select-Object Source
Get-ChildItem 'C:\Program Files\MySQL','C:\Program Files\MariaDB','C:\xampp\mysql','D:\MySQL' -Filter 'mysqldump.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object FullName, Length, LastWriteTime
```
If `mysqldump.exe` is outside `PATH`, pass `-MySqlDumpPath "<full path to mysqldump.exe>"` to `deploy-fm1a-gate-d.ps1`.

---

## 4. UAT Preflight & Controlled Gate D Execution (`RUN ON SERVER` — ONLY After CIO Approval)
```powershell
# STEP 1: Read-only UAT preflight (zero writes, zero fetch, zero PM2/DB mutations)
Set-Location 'D:\Apps\AHH-WFM\deploy-tools'
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy-fm1a-gate-d.ps1 -TestServerSnapshotMode -UatRecoveryConfirmed
# (Add -MySqlDumpPath '<path>' if mysqldump.exe is not in PATH or standard MySQL directories)

# STEP 2: Live UAT Gate D ONLY after PREFLIGHT_OK and explicit CIO Gate D authorization
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy-fm1a-gate-d.ps1 -TestServerSnapshotMode -UatRecoveryConfirmed -ExecuteDeployment
```

---

## 5. Application Rollback (`RUN ON SERVER`)
```powershell
# Restores code, .next, generated Prisma client, and ahh-wfm-web-dev to 75b68b56bc87df00195a40090362f4b332a87f61
powershell -NoProfile -ExecutionPolicy Bypass -File .\rollback-fm1a-gate-d.ps1
# (Use -AllowPartialRecovery if cutover failed mid-stage; DB restore from db-pre-fm1a.sql or manual VM checkpoint restore is a separate CIO decision)
```
