# AHH WFM — Shana UAT R4 Ownership Remediation & Backup Runbook

> **STATUS: PREPARED — NOT APPROVED FOR EXECUTION**
>
> Do **NOT** execute any backup, database update, or restore step until:
> 1. Every individual record in Section 2 has an explicit Business Approver sign-off and target `companyId`.
> 2. Preflight timestamps (`updatedAt`) and dependent child IDs have been captured via Section 3.
> 3. Explicit CIO written authorization is issued for UAT SERVER execution.
>
> **NO STORED PROCEDURES:** This package never creates or drops stored procedures (`CREATE PROCEDURE` / `DROP PROCEDURE`) on the UAT database.

---

## 1. Release & Environment Identity

- **Target Environment:** UAT SERVER (`AHH-WFM-SERV`)
- **Application Directory:** `D:\Apps\AHH-WFM\dev`
- **Backup Directory:** `D:\Apps\AHH-WFM\backups`
- **Authoritative Company Reference:** `COMP-001` (AHH) — *supporting creator evidence only; every record target requires explicit per-record business approval.*
- **Protected Record (DO NOT MODIFY):** `OPP9` (already assigned to `COMP-001`).
- **Preservation Guarantees:** Preserves all original IDs, `duplicateCheckStatus` (`MATCH_FOUND` / `CLEARED`), `matchedClientMasterId`, `lifecycle`, `businessOutcome`, `prospectClientId`, `existingClientId`, and existing audit history.

---

## 2. Individual Per-Record Business Approval Schedule

> **Rule:** Never hardcode `COMP-001` as an automatic target. Each row requires explicit business verification and sign-off before populating the execution manifest.

### 2.1 Four SG Prospects (`PreContractProspectClient`, Current `companyId = NULL`)

| # | Exact Prospect ID | Current `duplicateCheckStatus` | Linked Opportunities | Current `companyId` | Preflight `updatedAt` | Approved Target `companyId` | Business Approver & Date |
|---|---|---|---|---|---|---|---|
| P1 | `5f6c4c89-1762-4724-8d1b-4082cf8cdada` | `MATCH_FOUND` | 9 | `NULL` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| P2 | `77017beb-f323-478d-9250-5c843a5e0381` | `CLEARED` | 2 | `NULL` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| P3 | `bb10e73a-c5cc-41c7-b83a-28f5e76f71fa` | `CLEARED` | 0 | `NULL` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| P4 | `e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce` | `MATCH_FOUND` | 0 | `NULL` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |

### 2.2 Eleven SG Opportunities (`PreContractCase`, Current `companyId = NULL`, Excluding `OPP9`)

*(Creator company for all eleven records resolves to `COMP-001` — supporting evidence only, not automatic approval.)*

| # | Exact Opportunity ID | Current `companyId` | Supporting Evidence | Preflight `updatedAt` | Approved Target `companyId` | Business Approver & Date |
|---|---|---|---|---|---|---|
| O1 | `045ce00d-2e3b-4a00-9aec-e8a0b3ff4037` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O2 | `1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O3 | `43974043-7f2b-4a07-8de2-407a4b57c117` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O4 | `48307f56-4b9d-4fbe-a637-dacced3e08e1` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O5 | `5bd93ecf-0c37-49ed-9c05-a981b5da7f62` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O6 | `7288fa74-46e9-441c-94d7-9990a44ccdc0` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O7 | `78199ae5-34d4-442d-b6b4-266142f1d0a7` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O8 | `9d02cf12-94e5-45a6-8dba-7041b71faac3` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O9 | `b0530034-f3ed-49c4-90c7-937b6d099c1d` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O10 | `b2c563c8-4254-488f-b766-93c0d618940a` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |
| O11 | `c3514b1a-c8bc-4f9c-9a65-27e86271f1b4` | `NULL` | Creator → `COMP-001` | `<CAPTURE_IN_PREFLIGHT>` | `<PENDING_BUSINESS_APPROVAL>` | `<PENDING>` |

---

## 3. Read-Only Preflight Verification (`RUN ON SERVER` — ZERO MUTATIONS)

Run before backup and before populating the approval manifest to capture exact `updatedAt` optimistic-lock timestamps and any dependent child records (`PreContractSurvey`, `PreContractCostEstimate`, `PreContractProposal`):

```sql
-- RUN ON SERVER (READ-ONLY PREFLIGHT)

-- 1. Verify active database and authoritative company catalog
SELECT DATABASE() AS activeDatabase, @@hostname AS serverHost;
SELECT id, companyCode, companyName FROM Company ORDER BY id;

-- 2. Verify exact 4 prospects (capture exact updatedAt for optimistic locking)
SELECT id, operationType, duplicateCheckStatus, matchedClientMasterId, isActive, companyId, updatedAt
FROM PreContractProspectClient
WHERE id IN (
  '5f6c4c89-1762-4724-8d1b-4082cf8cdada',
  '77017beb-f323-478d-9250-5c843a5e0381',
  'bb10e73a-c5cc-41c7-b83a-28f5e76f71fa',
  'e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce'
)
ORDER BY id;

-- 3. Verify exact 11 opportunities (capture exact updatedAt for optimistic locking)
SELECT id, operationType, lifecycle, businessOutcome, prospectClientId, existingClientId, companyId, createdBy, updatedAt
FROM PreContractCase
WHERE id IN (
  '045ce00d-2e3b-4a00-9aec-e8a0b3ff4037',
  '1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6',
  '43974043-7f2b-4a07-8de2-407a4b57c117',
  '48307f56-4b9d-4fbe-a637-dacced3e08e1',
  '5bd93ecf-0c37-49ed-9c05-a981b5da7f62',
  '7288fa74-46e9-441c-94d7-9990a44ccdc0',
  '78199ae5-34d4-442d-b6b4-266142f1d0a7',
  '9d02cf12-94e5-45a6-8dba-7041b71faac3',
  'b0530034-f3ed-49c4-90c7-937b6d099c1d',
  'b2c563c8-4254-488f-b766-93c0d618940a',
  'c3514b1a-c8bc-4f9c-9a65-27e86271f1b4'
)
ORDER BY id;

-- 4. Enumerate all dependent child records (Surveys, Cost Estimates, Proposals) for the 11 opportunities
SELECT 'PreContractSurvey' AS childTable, id AS childId, caseId, companyId, updatedAt
FROM PreContractSurvey
WHERE caseId IN (
  '045ce00d-2e3b-4a00-9aec-e8a0b3ff4037','1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6',
  '43974043-7f2b-4a07-8de2-407a4b57c117','48307f56-4b9d-4fbe-a637-dacced3e08e1',
  '5bd93ecf-0c37-49ed-9c05-a981b5da7f62','7288fa74-46e9-441c-94d7-9990a44ccdc0',
  '78199ae5-34d4-442d-b6b4-266142f1d0a7','9d02cf12-94e5-45a6-8dba-7041b71faac3',
  'b0530034-f3ed-49c4-90c7-937b6d099c1d','b2c563c8-4254-488f-b766-93c0d618940a',
  'c3514b1a-c8bc-4f9c-9a65-27e86271f1b4'
)
UNION ALL
SELECT 'PreContractCostEstimate', id, caseId, companyId, updatedAt
FROM PreContractCostEstimate
WHERE caseId IN (
  '045ce00d-2e3b-4a00-9aec-e8a0b3ff4037','1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6',
  '43974043-7f2b-4a07-8de2-407a4b57c117','48307f56-4b9d-4fbe-a637-dacced3e08e1',
  '5bd93ecf-0c37-49ed-9c05-a981b5da7f62','7288fa74-46e9-441c-94d7-9990a44ccdc0',
  '78199ae5-34d4-442d-b6b4-266142f1d0a7','9d02cf12-94e5-45a6-8dba-7041b71faac3',
  'b0530034-f3ed-49c4-90c7-937b6d099c1d','b2c563c8-4254-488f-b766-93c0d618940a',
  'c3514b1a-c8bc-4f9c-9a65-27e86271f1b4'
)
UNION ALL
SELECT 'PreContractProposal', id, caseId, companyId, updatedAt
FROM PreContractProposal
WHERE caseId IN (
  '045ce00d-2e3b-4a00-9aec-e8a0b3ff4037','1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6',
  '43974043-7f2b-4a07-8de2-407a4b57c117','48307f56-4b9d-4fbe-a637-dacced3e08e1',
  '5bd93ecf-0c37-49ed-9c05-a981b5da7f62','7288fa74-46e9-441c-94d7-9990a44ccdc0',
  '78199ae5-34d4-442d-b6b4-266142f1d0a7','9d02cf12-94e5-45a6-8dba-7041b71faac3',
  'b0530034-f3ed-49c4-90c7-937b6d099c1d','b2c563c8-4254-488f-b766-93c0d618940a',
  'c3514b1a-c8bc-4f9c-9a65-27e86271f1b4'
);
```

---

## 4. Task 2 — Corrected Native Backup & Restore Procedure (`RUN ON SERVER` — DO NOT EXECUTE UNTIL AUTHORIZED)

> Uses `mysqldump.exe --result-file=<path>` (never PowerShell `>` redirection, which risks UTF-16 encoding corruption on Windows). Uses the existing authorized MySQL option file / environment connection without printing credentials.

### 4.1 Verified Pre-Change Backup (`RUN ON SERVER`)

```powershell
# RUN ON SERVER — ONLY AFTER SEPARATE CIO AUTHORIZATION
$ErrorActionPreference = "Stop"

# 1. Verify exact SERVER identity
if ($env:COMPUTERNAME -ine "AHH-WFM-SERV") {
    throw "BLOCKED: Incorrect host '$env:COMPUTERNAME'. Expected AHH-WFM-SERV."
}

$mysqldump = "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe"
if (-not (Test-Path $mysqldump)) { throw "BLOCKED: mysqldump.exe not found at $mysqldump" }

# 2. Resolve authorized DB name from existing server .env (never print credentials)
$envFile = "D:\Apps\AHH-WFM\dev\.env"
if (-not (Test-Path $envFile)) { throw "BLOCKED: Missing server .env at $envFile" }
$dbUrlLine = (Get-Content $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1)
$dbUri = [System.Uri](($dbUrlLine -replace '^DATABASE_URL=', '').Trim('"').Trim("'"))
$dbHost = $dbUri.Host
$dbPort = if ($dbUri.Port -gt 0) { $dbUri.Port } else { 3306 }
$dbName = $dbUri.AbsolutePath.TrimStart('/')
$userInfo = $dbUri.UserInfo.Split(':', 2)
$dbUser = [System.Uri]::UnescapeDataString($userInfo[0])
$env:MYSQL_PWD = [System.Uri]::UnescapeDataString($userInfo[1])

Write-Host "Verified target: host=$dbHost port=$dbPort database=$dbName"

# 3. Create verified unique backup destination (fail if already exists)
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = "D:\Apps\AHH-WFM\backups\uat-r4-ownership-$ts"
if (Test-Path $backupDir) { throw "BLOCKED: Backup directory already exists: $backupDir" }
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
$backupFile = Join-Path $backupDir "$dbName-pre-ownership-$ts.sql"

try {
    & $mysqldump `
        --host=$dbHost `
        --port=$dbPort `
        --user=$dbUser `
        --single-transaction `
        --routines `
        --triggers `
        --hex-blob `
        --default-character-set=utf8mb4 `
        --result-file=$backupFile `
        $dbName

    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        throw "BLOCKED: mysqldump exited with code $exitCode"
    }
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

# 4. Verify non-zero file size
if (-not (Test-Path $backupFile)) { throw "BLOCKED: Backup file not created." }
$fileSize = (Get-Item $backupFile).Length
if ($fileSize -le 0) { throw "BLOCKED: Backup file is empty (0 bytes)." }

# 5. Native dump-completion verification (tail check for "-- Dump completed on")
$tailLines = Get-Content -Path $backupFile -Tail 10
if (-not ($tailLines -match '^-- Dump completed on ')) {
    throw "BLOCKED: Dump completion marker '-- Dump completed on' missing. Backup is incomplete."
}

# 6. Compute and record SHA-256 checksum
$hash = (Get-FileHash -Path $backupFile -Algorithm SHA256).Hash
"$hash  $(Split-Path $backupFile -Leaf)" | Set-Content -Path "$backupFile.sha256" -Encoding ASCII

Write-Host "BACKUP VERIFIED:"
Write-Host "  File:   $backupFile"
Write-Host "  Bytes:  $fileSize"
Write-Host "  SHA256: $hash"
```

### 4.2 Recorded Restore Instructions (`RUN ON SERVER` — Emergency Rollback Only)

```powershell
# RUN ON SERVER — EMERGENCY RESTORE ONLY (REQUIRES CIO AUTHORIZATION)
# 1. Verify backup SHA-256 matches recorded .sha256 file:
#    Get-FileHash -Path "<backupFile>" -Algorithm SHA256
# 2. Stop named PM2 processes to prevent concurrent writes (NEVER use 'pm2 restart all'):
#    pm2 stop ahh-wfm-web-dev ahh-wfm-mobile-dev
# 3. Restore via native mysql.exe using the authorized connection (without printing MYSQL_PWD):
#    & "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" --host=$dbHost --port=$dbPort --user=$dbUser --default-character-set=utf8mb4 $dbName -e "SOURCE <backupFile_with_forward_slashes>;"
# 4. Verify exit code 0, restart named PM2 processes, and re-run read-only preflight checks.
```

---

## 5. Task 1 — Transactional, Approval-Driven Ownership Remediation Script (Zero Stored Procedures)

> **DO NOT EXECUTE** until:
> 1. Section 2 approval schedule is signed for all 15 records.
> 2. Section 3 preflight has captured exact `updatedAt` timestamps and any child IDs.
> 3. Section 4 backup has passed all 6 verification checks.
> 4. CIO authorizes execution.

### 5.1 Approval Manifest (`ownership-approval-manifest.json` — Populate Every Record Explicitly)

```json
{
  "targetDatabase": "ahh_wfm_dev",
  "approvalRef": "<CIO_APPROVAL_TICKET_OR_DATE>",
  "approvalDate": "<YYYY-MM-DD>",
  "approvedByUserId": "<APPROVER_EMPLOYEE_ID>",
  "backupFilePath": "<VERIFIED_BACKUP_SQL_PATH>",
  "backupSha256": "<VERIFIED_64_CHAR_SHA256>",
  "prospects": [
    { "id": "5f6c4c89-1762-4724-8d1b-4082cf8cdada", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "77017beb-f323-478d-9250-5c843a5e0381", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "bb10e73a-c5cc-41c7-b83a-28f5e76f71fa", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" }
  ],
  "opportunities": [
    { "id": "045ce00d-2e3b-4a00-9aec-e8a0b3ff4037", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "43974043-7f2b-4a07-8de2-407a4b57c117", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "48307f56-4b9d-4fbe-a637-dacced3e08e1", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "5bd93ecf-0c37-49ed-9c05-a981b5da7f62", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "7288fa74-46e9-441c-94d7-9990a44ccdc0", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "78199ae5-34d4-442d-b6b4-266142f1d0a7", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "9d02cf12-94e5-45a6-8dba-7041b71faac3", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "b0530034-f3ed-49c4-90c7-937b6d099c1d", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "b2c563c8-4254-488f-b766-93c0d618940a", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" },
    { "id": "c3514b1a-c8bc-4f9c-9a65-27e86271f1b4", "expectedOldCompanyId": null, "expectedUpdatedAt": "<PREFLIGHT_ISO>", "approvedCompanyId": "<APPROVED_COMPANY_ID>", "approver": "<BUSINESS_APPROVER>" }
  ],
  "childRecords": []
}
```

### 5.2 Transactional Runner Logic (Zero Stored Procedures — Automatic Rollback on Any Failure)

When CIO execution is approved, run via a single Prisma interactive transaction (`prisma.$transaction(async (tx) => { ... }, { isolationLevel: 'RepeatableRead' })`) that enforces:

1. **Manifest Validation:** Rejects any placeholder (`<...>`), duplicate ID, missing `approver`, missing `backupSha256`, or non-4/non-11 counts.
2. **Company Catalog Check:** Confirms every distinct `approvedCompanyId` exists in `Company`.
3. **Optimistic Concurrency & Idempotency Guard:** For every prospect, opportunity, and listed child record:
   - Fetches current row inside the transaction.
   - Aborts & rolls back if row is missing, if `companyId !== expectedOldCompanyId` (safely rejecting repeated execution), or if `row.updatedAt.toISOString() !== expectedUpdatedAt` (aborting if any record changed since preflight).
4. **Exact-ID Updates with Row-Count Assertions:**
   - Executes `updateMany({ where: { id, companyId: null, updatedAt: new Date(expectedUpdatedAt), operationType: 'SECURITY_GUARDING' }, data: { companyId: approvedCompanyId } })` per record and asserts `res.count === 1` (else throws to roll back the entire transaction).
   - Executes exact-ID updates for each approved child record (`PreContractSurvey`, `PreContractCostEstimate`, `PreContractProposal`) asserting `res.count === 1`.
5. **Immutable Audit Log for Every Modified Parent AND Child Record:**
   - Inserts one `UserActivityLog` row (`action: 'UAT_R4_OWNERSHIP_REMEDIATION'`, `entityType`, `entityId`, `beforeJson`, `afterJson` containing `approvedCompanyId`, `approver`, `approvalRef`, `backupSha256`) for every single modified prospect, opportunity, and child record inside the same transaction.
6. **Postcondition Verification Inside Transaction:**
   - Verifies zero company mismatches between the 11 opportunities and their linked prospects, surveys, cost estimates, and proposals. Any mismatch throws and rolls back the entire transaction cleanly.

---

## 6. Read-Only Post-Correction Verification (`RUN ON SERVER`)

```sql
-- RUN ON SERVER (READ-ONLY POST-CORRECTION VERIFICATION)
SELECT 'Prospects_Target4_StillNull' AS checkName, COUNT(*) AS cnt
FROM PreContractProspectClient
WHERE id IN (
  '5f6c4c89-1762-4724-8d1b-4082cf8cdada','77017beb-f323-478d-9250-5c843a5e0381',
  'bb10e73a-c5cc-41c7-b83a-28f5e76f71fa','e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce'
) AND companyId IS NULL
UNION ALL
SELECT 'Opportunities_Target11_StillNull', COUNT(*)
FROM PreContractCase
WHERE id IN (
  '045ce00d-2e3b-4a00-9aec-e8a0b3ff4037','1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6',
  '43974043-7f2b-4a07-8de2-407a4b57c117','48307f56-4b9d-4fbe-a637-dacced3e08e1',
  '5bd93ecf-0c37-49ed-9c05-a981b5da7f62','7288fa74-46e9-441c-94d7-9990a44ccdc0',
  '78199ae5-34d4-442d-b6b4-266142f1d0a7','9d02cf12-94e5-45a6-8dba-7041b71faac3',
  'b0530034-f3ed-49c4-90c7-937b6d099c1d','b2c563c8-4254-488f-b766-93c0d618940a',
  'c3514b1a-c8bc-4f9c-9a65-27e86271f1b4'
) AND companyId IS NULL
UNION ALL
SELECT 'AuditLogs_Written', COUNT(*)
FROM UserActivityLog
WHERE action = 'UAT_R4_OWNERSHIP_REMEDIATION';
```

---

## 7. Task 5 — Final Business Acceptance Register

| # | Business Dependency | Owner | Current State | Acceptance Criteria |
|---|---|---|---|---|
| 1 | Company assignment approval for all 4 SG prospects (`5f6c4c89...`, `77017beb...`, `bb10e73a...`, `e5c7c95e...`) | Commercial / Business Owner | PENDING | Signed per-record target `companyId` in Section 2.1 |
| 2 | Company assignment approval for all 11 SG opportunities (`045ce00d...` .. `c3514b1a...`; `OPP9` untouched) | Commercial / Business Owner | PENDING | Signed per-record target `companyId` in Section 2.2 |
| 3 | Dependent child-record corrections (`PreContractSurvey`, `PreContractCostEstimate`, `PreContractProposal`) | Commercial / CIO | PENDING | Captured via Section 3 Q4 and included in manifest if `companyId IS NULL` |
| 4 | `MATCH_FOUND` duplicate reconciliation (`5f6c4c89-1762-4724-8d1b-4082cf8cdada`, 9 linked opps; `e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce`, 0 linked opps) | Commercial / CRM Reviewer | PENDING | Verified whether matched `ManpowerClient` is legitimate SG Client Master; no automatic `MATCH_FOUND → CLEARED` flip |
| 5 | Shana Basheer (`ADMIN`) authenticated client-list session verification | UAT Tester / CIO | PENDING | Confirm `GET /api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING` returns 5 active SG clients with `existingClientsRestrictedReason = null` (while `UAT-002` stays restricted) |
| 6 | Finance-approved PC-2A Rate Card data (DEF-104) | Finance / Commercial | PENDING | Approved `BASIC_PAY`, `ALLOWANCES`, `RELIEVER_COST`, effective dates, currency, and optional `CostElementMaster` catalog rows for approved company |
| 7 | Independent Maker-Checker approval & activation of PC-2A Rate Card | Finance Maker + Independent Checker + Activator | PENDING | `DRAFT → UNDER_REVIEW → APPROVED → ACTIVE` via distinct users; new SG costing links `costConfigVersionId` with `usesFallbackRates = false` |
