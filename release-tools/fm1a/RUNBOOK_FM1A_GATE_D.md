# AHH WFM — FM-1A Employee Compliance Foundation Gate D Runbook (Hardened Git-Based UAT & Production)

**Status:** HARDENED ON LOCAL — **NO GIT PUSH OR SERVER EXECUTION AUTHORIZED YET**  
**Tooling Branch:** `release/fm1a-gate-d-tools` (`release-tools/fm1a/`)  
**Approved Application Branch:** `release/fm1a-on-shana-uat-run3` (SHA `5bac68d9b50732a4b0b4e24686862935947bcacb` — UNCHANGED)  
**Current UAT Baseline (SERVER):** `fix/shana-uat-run3-blockers` (SHA `75b68b56bc87df00195a40090362f4b332a87f61`)  
**Migration:** `20261129131500_add_fm1a_employee_compliance_verification` (Git blob `3cfb9612142fd2ed5949a4e432736fefeac596a3`; schema blob `46c5757d2a203e32157d58fb77c048487155e202`; 36 reviewed files; **OBSERVE-only**)

---

## 1. Git-Versioned Release Tooling (`release-tools/fm1a/`)
1. `install-fm1a-gate-d-tools.ps1` — Hardened PowerShell 5.1 Git-archive installer & guarded tooling rollback (default dry-run verify; `-ExecuteInstall` to promote; `-RollbackFromBackup` to restore).
2. `deploy-fm1a-gate-d.ps1` — Fail-closed read-only preflight by default; supports `-MySqlDumpPath` + read-only `mysqldump.exe` discovery; supports production backup certification (default) AND UAT `-TestServerSnapshotMode`; live mode requires `-ExecuteDeployment`.
3. `rollback-fm1a-gate-d.ps1` — Recovers code, `.next`, generated Prisma client, and `ahh-wfm-web-dev` ONLY.
4. `parse-pm2-jlist.js` — Hardened case-sensitive Node.js PM2 parser.
5. `RUNBOOK_FM1A_GATE_D.md` — This operational runbook.

---

## 2. Read-Only `mysqldump.exe` Discovery on UAT SERVER (`RUN ON SERVER`)
If `mysqldump.exe` is not in `PATH`, run read-only discovery to locate the actual installed binary (do **not** weaken or bypass the pre-migration database backup):

```powershell
# RUN ON SERVER (READ-ONLY)
Get-Command mysqldump -ErrorAction SilentlyContinue | Select-Object Source
Get-ChildItem 'C:\Program Files\MySQL','C:\Program Files\MariaDB','C:\xampp\mysql','D:\MySQL' -Filter 'mysqldump.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object FullName, Length, LastWriteTime
```

`deploy-fm1a-gate-d.ps1` automatically checks `PATH` and those standard directories, or accepts an explicit verified path via `-MySqlDumpPath "<full path to mysqldump.exe>"`.

---

## 3. Hardened Git-Based SERVER Tooling Installation (`RUN ON SERVER` — PowerShell 5.1 Safe)
**Prerequisite:** CIO has approved and completed GitHub promotion of `release/fm1a-gate-d-tools` at exact `<APPROVED_TOOLING_SHA>` and approved LF SHA-256 table.

1. **Bootstrap only `install-fm1a-gate-d-tools.ps1`** into a unique, protected directory using `git -c core.autocrlf=false archive` and verify its LF SHA-256 before executing:
   ```powershell
   # RUN ON SERVER — Bootstrap installer only (never mutates HEAD, DB, or PM2)
   $ErrorActionPreference = "Stop"
   $Sha = "<APPROVED_TOOLING_SHA>"
   $BootDir = "D:\Apps\AHH-WFM\staging\fm1a-boot-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
   if (Test-Path $BootDir) { throw "BootDir already exists: $BootDir" }
   New-Item -ItemType Directory -Force -Path $BootDir | Out-Null
   & icacls $BootDir /inheritance:r /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" /grant:r "BUILTIN\Administrators:(OI)(CI)F" | Out-Null
   Push-Location "D:\Apps\AHH-WFM\dev"
   try {
       & git fetch origin release/fm1a-gate-d-tools
       & git -c core.autocrlf=false archive --format=tar --output="$BootDir\inst.tar" $Sha release-tools/fm1a/install-fm1a-gate-d-tools.ps1
       & tar -xf "$BootDir\inst.tar" -C $BootDir
   } finally { Pop-Location }
   $inst = Join-Path $BootDir "release-tools\fm1a\install-fm1a-gate-d-tools.ps1"
   if ((Get-FileHash $inst -Algorithm SHA256).Hash -ine "<APPROVED_INSTALLER_LF_SHA256>") { throw "Installer SHA-256 mismatch!" }
   ```
2. **Dry-run verify (`-ExecuteInstall` omitted)** then **Install (`-ExecuteInstall`)**:
   ```powershell
   $Hashes = @{
       "deploy-fm1a-gate-d.ps1"         = "<APPROVED_DEPLOY_LF_SHA256>"
       "rollback-fm1a-gate-d.ps1"       = "<APPROVED_ROLLBACK_LF_SHA256>"
       "parse-pm2-jlist.js"             = "<APPROVED_PARSER_LF_SHA256>"
       "RUNBOOK_FM1A_GATE_D.md"         = "<APPROVED_RUNBOOK_LF_SHA256>"
       "install-fm1a-gate-d-tools.ps1"  = "<APPROVED_INSTALLER_LF_SHA256>"
   }
   # Dry-run verify first (zero writes to deploy-tools)
   & $inst -ExpectedToolingSha $Sha -ExpectedFileHashes $Hashes
   # Promote only after TOOLING_VERIFY_OK and explicit CIO approval
   & $inst -ExpectedToolingSha $Sha -ExpectedFileHashes $Hashes -ExecuteInstall
   ```
3. **Guarded Tooling Rollback (if ever needed):**
   ```powershell
   & "D:\Apps\AHH-WFM\deploy-tools\install-fm1a-gate-d-tools.ps1" -RollbackFromBackup "<BackupDir printed by TOOLING_INSTALL_OK>"
   ```

---

## 4. Read-Only UAT Snapshot Verification Checklist (Task 3 — No Fabricated Values)
Before creating `D:\Apps\AHH-WFM\backups\fm1a-uat-snapshot-certification.json` for `-TestServerSnapshotMode`, the UAT/Infrastructure owner and CIO must verify **all 6 items** directly from the hypervisor/backup console (never fabricate or assume CIO acceptance):

| # | Verification Item | Required Evidence |
|---|---|---|
| 1 | **Snapshot Reference & Timestamp** | Exact hypervisor/backup snapshot ID/name and creation timestamp (`ISO-8601`), confirmed recent enough to reflect Shana's current UAT baseline (`75b68b56...`). |
| 2 | **VM & Disk Coverage** | Confirm VM `AHH-WFM-SERV` AND both OS (`C:`) and data (`D:` containing `D:\Apps\AHH-WFM\dev`) disks are included in the snapshot. |
| 3 | **Database Location & Consistency** | Confirm whether MySQL runs locally on `AHH-WFM-SERV` (included in snapshot with crash/VSS consistency) or on a separate DB host; pair with pre-migration `mysqldump`. |
| 4 | **Compliance Storage Coverage** | Confirm `D:\Apps\AHH-WFM\storage\compliance` resides on a disk covered by the snapshot. |
| 5 | **Uncovered External Dependencies** | Explicitly enumerate any external DB, file share, or service NOT covered by the VM snapshot (`[]` only if verified none). |
| 6 | **Recovery Responsibility & CIO Acceptance** | Named infrastructure owner responsible for manual VM snapshot restore (script **never** triggers snapshot restore) and explicit CIO sign-off (`cioAccepted=true`, `cioAcceptedBy`, `cioAcceptedAt`). |
