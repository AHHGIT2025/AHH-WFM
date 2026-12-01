import crypto from "crypto";
import fs from "fs";

export const APPROVED_UAT_R4_PROSPECT_IDS = Object.freeze([
  "5f6c4c89-1762-4724-8d1b-4082cf8cdada",
  "77017beb-f323-478d-9250-5c843a5e0381",
  "bb10e73a-c5cc-41c7-b83a-28f5e76f71fa",
  "e5c7c95e-9f7f-45e2-9c5c-dfafd74052ce",
] as const);

export const APPROVED_UAT_R4_OPPORTUNITY_IDS = Object.freeze([
  "045ce00d-2e3b-4a00-9aec-e8a0b3ff4037",
  "1fd0c0e2-5e64-484e-9f8b-8e7be86b31a6",
  "43974043-7f2b-4a07-8de2-407a4b57c117",
  "48307f56-4b9d-4fbe-a637-dacced3e08e1",
  "5bd93ecf-0c37-49ed-9c05-a981b5da7f62",
  "7288fa74-46e9-441c-94d7-9990a44ccdc0",
  "78199ae5-34d4-442d-b6b4-266142f1d0a7",
  "9d02cf12-94e5-45a6-8dba-7041b71faac3",
  "b0530034-f3ed-49c4-90c7-937b6d099c1d",
  "b2c563c8-4254-488f-b766-93c0d618940a",
  "c3514b1a-c8bc-4f9c-9a65-27e86271f1b4",
] as const);

export const DEFAULT_ALLOWED_UAT_DATABASES = Object.freeze(["ahh_wfm_dev"] as const);

export interface OwnershipParentEntry {
  id: string;
  expectedOldCompanyId: string | null;
  expectedUpdatedAt: string;
  approvedCompanyId: string;
  approver: string;
}

export interface OwnershipChildEntry {
  table: "PreContractSurvey" | "PreContractCostEstimate" | "PreContractProposal";
  id: string;
  caseId: string;
  expectedOldCompanyId: string | null;
  expectedUpdatedAt: string;
  approvedCompanyId: string;
  approver: string;
}

export interface OwnershipManifest {
  targetDatabase: string;
  approvalRef: string;
  approvalDate: string;
  approvedByUserId: string;
  backupFilePath: string;
  backupSha256: string;
  prospects: OwnershipParentEntry[];
  opportunities: OwnershipParentEntry[];
  childRecords: OwnershipChildEntry[];
}

export interface OwnershipExecutionOptions {
  /** Override allowed database names ONLY in automated test suites (defaults to ['ahh_wfm_dev']). */
  allowedDatabases?: readonly string[];
  /** Override exact ID allowlist ONLY in automated test suites (defaults to the 4+11 UAT R4 allowlist). */
  testAllowlistOverride?: {
    prospectIds: readonly string[];
    opportunityIds: readonly string[];
  };
  /** Test-only hook (honored ONLY when NODE_ENV === 'test') to prove full atomic rollback. */
  injectFailureAfterUpdates?: boolean;
}

export interface OwnershipExecutionResult {
  targetDatabase: string;
  prospectsUpdated: number;
  opportunitiesUpdated: number;
  childrenUpdated: number;
  auditLogsWritten: number;
  approvalRef: string;
}

const PLACEHOLDER_RE = /<[^>]+>|PENDING/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const FORBIDDEN_PROD_DB_RE = /(prod|production|live)/i;

function assertNonPlaceholder(value: unknown, fieldLabel: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`MANIFEST_INVALID: Missing required field '${fieldLabel}'.`);
  }
  const trimmed = value.trim();
  if (PLACEHOLDER_RE.test(trimmed)) {
    throw new Error(`MANIFEST_INVALID: Field '${fieldLabel}' contains an unapproved placeholder ('${trimmed}').`);
  }
  return trimmed;
}

function assertValidIsoDate(value: unknown, fieldLabel: string): Date {
  const str = assertNonPlaceholder(value, fieldLabel);
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) {
    throw new Error(`MANIFEST_INVALID: Field '${fieldLabel}' is not a valid ISO timestamp.`);
  }
  return dt;
}

export function verifyBackupFileAndChecksum(backupFilePath: string, expectedSha256: string): void {
  const resolvedPath = assertNonPlaceholder(backupFilePath, "backupFilePath");
  const expected = assertNonPlaceholder(expectedSha256, "backupSha256").toLowerCase();
  if (!SHA256_RE.test(expected)) {
    throw new Error("BACKUP_VERIFICATION_FAILED: 'backupSha256' must be a valid 64-character hex SHA-256 checksum.");
  }
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`BACKUP_VERIFICATION_FAILED: Backup file does not exist at '${resolvedPath}'.`);
  }
  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile() || stat.size <= 0) {
    throw new Error(`BACKUP_VERIFICATION_FAILED: Backup file '${resolvedPath}' is empty or not a regular file.`);
  }
  const content = fs.readFileSync(resolvedPath);
  const actualSha = crypto.createHash("sha256").update(content).digest("hex").toLowerCase();
  if (actualSha !== expected) {
    throw new Error(
      `BACKUP_VERIFICATION_FAILED: SHA-256 mismatch for '${resolvedPath}' (expected ${expected}, actual ${actualSha}).`
    );
  }
  const tailText = content.subarray(Math.max(0, content.length - 512)).toString("utf8");
  if (!/-- Dump completed on /i.test(tailText)) {
    throw new Error(
      `BACKUP_VERIFICATION_FAILED: Backup file '${resolvedPath}' is missing native '-- Dump completed on' completion marker.`
    );
  }
}

export function validateOwnershipManifest(
  manifest: OwnershipManifest,
  options: OwnershipExecutionOptions = {}
): {
  distinctCompanyIds: string[];
  allowedProspectIds: Set<string>;
  allowedOpportunityIds: Set<string>;
} {
  if (options.testAllowlistOverride && process.env.NODE_ENV !== "test") {
    throw new Error("SECURITY_VIOLATION: testAllowlistOverride is permitted only when NODE_ENV === 'test'.");
  }
  if (options.injectFailureAfterUpdates && process.env.NODE_ENV !== "test") {
    throw new Error("SECURITY_VIOLATION: injectFailureAfterUpdates is permitted only when NODE_ENV === 'test'.");
  }

  const allowedProspectList = options.testAllowlistOverride?.prospectIds ?? APPROVED_UAT_R4_PROSPECT_IDS;
  const allowedOppList = options.testAllowlistOverride?.opportunityIds ?? APPROVED_UAT_R4_OPPORTUNITY_IDS;
  const allowedProspectIds = new Set(allowedProspectList);
  const allowedOpportunityIds = new Set(allowedOppList);

  if (!manifest || typeof manifest !== "object") {
    throw new Error("MANIFEST_INVALID: Manifest payload must be a JSON object.");
  }

  const targetDb = assertNonPlaceholder(manifest.targetDatabase, "targetDatabase");
  if (FORBIDDEN_PROD_DB_RE.test(targetDb)) {
    throw new Error(`DATABASE_IDENTITY_FAILED: Target database '${targetDb}' appears to be a production database and is strictly forbidden.`);
  }
  const allowedDbs = options.allowedDatabases ?? DEFAULT_ALLOWED_UAT_DATABASES;
  if (!allowedDbs.includes(targetDb)) {
    throw new Error(
      `DATABASE_IDENTITY_FAILED: Target database '${targetDb}' is not in the authorized database allowlist [${allowedDbs.join(", ")}].`
    );
  }

  assertNonPlaceholder(manifest.approvalRef, "approvalRef");
  assertValidIsoDate(manifest.approvalDate, "approvalDate");
  assertNonPlaceholder(manifest.approvedByUserId, "approvedByUserId");
  assertNonPlaceholder(manifest.backupFilePath, "backupFilePath");
  const sha = assertNonPlaceholder(manifest.backupSha256, "backupSha256");
  if (!SHA256_RE.test(sha)) {
    throw new Error("MANIFEST_INVALID: 'backupSha256' must be a valid 64-character hexadecimal SHA-256 checksum.");
  }

  if (!Array.isArray(manifest.prospects) || manifest.prospects.length !== allowedProspectIds.size) {
    throw new Error(
      `ALLOWLIST_VIOLATION: Expected exactly ${allowedProspectIds.size} approved prospect entries, received ${
        Array.isArray(manifest.prospects) ? manifest.prospects.length : 0
      }.`
    );
  }
  if (!Array.isArray(manifest.opportunities) || manifest.opportunities.length !== allowedOpportunityIds.size) {
    throw new Error(
      `ALLOWLIST_VIOLATION: Expected exactly ${allowedOpportunityIds.size} approved opportunity entries, received ${
        Array.isArray(manifest.opportunities) ? manifest.opportunities.length : 0
      }.`
    );
  }
  if (!Array.isArray(manifest.childRecords)) {
    throw new Error("MANIFEST_INVALID: 'childRecords' must be an array.");
  }

  const companySet = new Set<string>();
  const seenProspectIds = new Set<string>();
  const seenOppIds = new Set<string>();
  const seenChildKeys = new Set<string>();

  for (const [idx, p] of manifest.prospects.entries()) {
    const id = assertNonPlaceholder(p?.id, `prospects[${idx}].id`);
    if (seenProspectIds.has(id)) {
      throw new Error(`ALLOWLIST_VIOLATION: Duplicate prospect id '${id}'.`);
    }
    if (!allowedProspectIds.has(id)) {
      throw new Error(`ALLOWLIST_VIOLATION: Prospect id '${id}' is not in the exact approved 4-prospect allowlist.`);
    }
    seenProspectIds.add(id);
    if (p.expectedOldCompanyId !== null) {
      throw new Error(`MANIFEST_INVALID: prospects[${idx}] expectedOldCompanyId must be null.`);
    }
    assertValidIsoDate(p.expectedUpdatedAt, `prospects[${idx}].expectedUpdatedAt`);
    companySet.add(assertNonPlaceholder(p.approvedCompanyId, `prospects[${idx}].approvedCompanyId`));
    assertNonPlaceholder(p.approver, `prospects[${idx}].approver`);
  }

  for (const [idx, o] of manifest.opportunities.entries()) {
    const id = assertNonPlaceholder(o?.id, `opportunities[${idx}].id`);
    if (seenOppIds.has(id)) {
      throw new Error(`ALLOWLIST_VIOLATION: Duplicate opportunity id '${id}'.`);
    }
    if (!allowedOpportunityIds.has(id)) {
      throw new Error(`ALLOWLIST_VIOLATION: Opportunity id '${id}' is not in the exact approved 11-opportunity allowlist.`);
    }
    seenOppIds.add(id);
    if (o.expectedOldCompanyId !== null) {
      throw new Error(`MANIFEST_INVALID: opportunities[${idx}] expectedOldCompanyId must be null.`);
    }
    assertValidIsoDate(o.expectedUpdatedAt, `opportunities[${idx}].expectedUpdatedAt`);
    companySet.add(assertNonPlaceholder(o.approvedCompanyId, `opportunities[${idx}].approvedCompanyId`));
    assertNonPlaceholder(o.approver, `opportunities[${idx}].approver`);
  }

  for (const [idx, c] of manifest.childRecords.entries()) {
    if (
      c?.table !== "PreContractSurvey" &&
      c?.table !== "PreContractCostEstimate" &&
      c?.table !== "PreContractProposal"
    ) {
      throw new Error(`MANIFEST_INVALID: childRecords[${idx}].table '${(c as any)?.table}' is unsupported.`);
    }
    const id = assertNonPlaceholder(c.id, `childRecords[${idx}].id`);
    const caseId = assertNonPlaceholder(c.caseId, `childRecords[${idx}].caseId`);
    if (!seenOppIds.has(caseId)) {
      throw new Error(`ALLOWLIST_VIOLATION: childRecords[${idx}].caseId '${caseId}' is not in the approved 11 opportunities.`);
    }
    const key = `${c.table}:${id}`;
    if (seenChildKeys.has(key)) throw new Error(`MANIFEST_INVALID: Duplicate child record '${key}'.`);
    seenChildKeys.add(key);
    if (c.expectedOldCompanyId !== null) {
      throw new Error(`MANIFEST_INVALID: childRecords[${idx}] expectedOldCompanyId must be null.`);
    }
    assertValidIsoDate(c.expectedUpdatedAt, `childRecords[${idx}].expectedUpdatedAt`);
    companySet.add(assertNonPlaceholder(c.approvedCompanyId, `childRecords[${idx}].approvedCompanyId`));
    assertNonPlaceholder(c.approver, `childRecords[${idx}].approver`);
  }

  return {
    distinctCompanyIds: Array.from(companySet),
    allowedProspectIds,
    allowedOpportunityIds,
  };
}

/**
 * Executes an approval-controlled, zero-stored-procedure transactional ownership remediation.
 * Enforces exact 4+11 ID allowlist, verified backup file + SHA-256 + dump completion marker,
 * authorized database identity, complete dependent-child inventory mapping, optimistic concurrency,
 * row-count assertions, parent+child audit logs, and atomic rollback on any failure.
 */
export async function executeOwnershipRemediation(
  prismaClient: any,
  manifest: OwnershipManifest,
  options: OwnershipExecutionOptions = {}
): Promise<OwnershipExecutionResult> {
  const { distinctCompanyIds } = validateOwnershipManifest(manifest, options);

  // Verify physical backup file existence, non-zero size, native dump footer, and exact SHA-256
  verifyBackupFileAndChecksum(manifest.backupFilePath, manifest.backupSha256);

  // Verify live connected database identity BEFORE opening write transaction
  const dbRows: Array<{ dbName: string | null }> = await prismaClient.$queryRawUnsafe(
    "SELECT DATABASE() AS dbName"
  );
  const actualDbName = dbRows?.[0]?.dbName?.trim() || "";
  if (!actualDbName) {
    throw new Error("DATABASE_IDENTITY_FAILED: Unable to resolve active MySQL database name.");
  }
  if (FORBIDDEN_PROD_DB_RE.test(actualDbName)) {
    throw new Error(`DATABASE_IDENTITY_FAILED: Active database '${actualDbName}' appears to be production. Aborting.`);
  }
  const allowedDbs = options.allowedDatabases ?? DEFAULT_ALLOWED_UAT_DATABASES;
  if (actualDbName !== manifest.targetDatabase.trim() || !allowedDbs.includes(actualDbName)) {
    throw new Error(
      `DATABASE_IDENTITY_FAILED: Connected database '${actualDbName}' does not match authorized manifest target '${manifest.targetDatabase}'.`
    );
  }

  return prismaClient.$transaction(
    async (tx: any) => {
      // 1. Verify every approved target company exists in Company Master
      const companies = await tx.company.findMany({
        where: { id: { in: distinctCompanyIds } },
        select: { id: true },
      });
      const existingCompanyIds = new Set(companies.map((c: any) => c.id));
      for (const cid of distinctCompanyIds) {
        if (!existingCompanyIds.has(cid)) {
          throw new Error(`PRECONDITION_FAILED: Approved target company '${cid}' does not exist.`);
        }
      }

      // 2. Verify complete dependent-child inventory BEFORE mutating any record
      const oppIds = manifest.opportunities.map((o) => o.id);
      const approvedOppCompanyMap = new Map<string, string>(
        manifest.opportunities.map((o) => [o.id, o.approvedCompanyId])
      );
      const manifestChildKeys = new Set(manifest.childRecords.map((c) => `${c.table}:${c.id}`));

      const [dbSurveys, dbCostEstimates, dbProposals] = await Promise.all([
        tx.preContractSurvey.findMany({
          where: { caseId: { in: oppIds } },
          select: { id: true, caseId: true, companyId: true },
        }),
        tx.preContractCostEstimate.findMany({
          where: { caseId: { in: oppIds } },
          select: { id: true, caseId: true, companyId: true },
        }),
        tx.preContractProposal.findMany({
          where: { caseId: { in: oppIds } },
          select: { id: true, caseId: true, companyId: true },
        }),
      ]);

      const checkChildInventory = (
        table: "PreContractSurvey" | "PreContractCostEstimate" | "PreContractProposal",
        rows: Array<{ id: string; caseId: string; companyId: string | null }>
      ) => {
        for (const row of rows) {
          const targetParentCompany = approvedOppCompanyMap.get(row.caseId);
          if (row.companyId === null) {
            if (!manifestChildKeys.has(`${table}:${row.id}`)) {
              throw new Error(
                `MISSING_CHILD_MAPPING: Dependent ${table} '${row.id}' (case '${row.caseId}') has NULL companyId and is missing from manifest.childRecords.`
              );
            }
          } else if (targetParentCompany && row.companyId !== targetParentCompany) {
            throw new Error(
              `PRECONDITION_FAILED: Dependent ${table} '${row.id}' already has companyId='${row.companyId}' which conflicts with parent approved company '${targetParentCompany}'.`
            );
          }
        }
      };

      checkChildInventory("PreContractSurvey", dbSurveys);
      checkChildInventory("PreContractCostEstimate", dbCostEstimates);
      checkChildInventory("PreContractProposal", dbProposals);

      let prospectsUpdated = 0;
      let opportunitiesUpdated = 0;
      let childrenUpdated = 0;
      let auditLogsWritten = 0;

      // 3. Update approved prospects with optimistic lock + null companyId check + audit log
      for (const p of manifest.prospects) {
        const current = await tx.preContractProspectClient.findUnique({
          where: { id: p.id },
          select: { id: true, companyId: true, operationType: true, updatedAt: true },
        });
        if (!current) {
          throw new Error(`PRECONDITION_FAILED: Prospect '${p.id}' not found.`);
        }
        if (current.companyId !== null) {
          throw new Error(
            `ALREADY_ASSIGNED: Prospect '${p.id}' already has companyId='${current.companyId}' (repeated execution rejected).`
          );
        }
        if (current.operationType !== "SECURITY_GUARDING") {
          throw new Error(`PRECONDITION_FAILED: Prospect '${p.id}' is not SECURITY_GUARDING.`);
        }
        if (current.updatedAt.toISOString() !== new Date(p.expectedUpdatedAt).toISOString()) {
          throw new Error(
            `CONCURRENCY_CONFLICT: Prospect '${p.id}' changed since preflight (expected ${p.expectedUpdatedAt}, actual ${current.updatedAt.toISOString()}).`
          );
        }

        const res = await tx.preContractProspectClient.updateMany({
          where: {
            id: p.id,
            companyId: null,
            updatedAt: current.updatedAt,
            operationType: "SECURITY_GUARDING",
          },
          data: { companyId: p.approvedCompanyId },
        });
        if (res.count !== 1) {
          throw new Error(`ROW_COUNT_MISMATCH: Prospect '${p.id}' update affected ${res.count} rows (expected 1).`);
        }
        prospectsUpdated += 1;

        await tx.userActivityLog.create({
          data: {
            id: crypto.randomUUID(),
            userId: manifest.approvedByUserId,
            action: "UAT_R4_OWNERSHIP_REMEDIATION",
            entityType: "PreContractProspectClient",
            entityId: p.id,
            beforeJson: JSON.stringify({ companyId: null }),
            afterJson: JSON.stringify({
              companyId: p.approvedCompanyId,
              approver: p.approver,
              approvalRef: manifest.approvalRef,
              approvalDate: manifest.approvalDate,
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      // 4. Update approved opportunities with optimistic lock + null companyId check + audit log
      for (const o of manifest.opportunities) {
        const current = await tx.preContractCase.findUnique({
          where: { id: o.id },
          select: { id: true, companyId: true, operationType: true, updatedAt: true },
        });
        if (!current) {
          throw new Error(`PRECONDITION_FAILED: Opportunity '${o.id}' not found.`);
        }
        if (current.companyId !== null) {
          throw new Error(
            `ALREADY_ASSIGNED: Opportunity '${o.id}' already has companyId='${current.companyId}' (repeated execution rejected).`
          );
        }
        if (current.operationType !== "SECURITY_GUARDING") {
          throw new Error(`PRECONDITION_FAILED: Opportunity '${o.id}' is not SECURITY_GUARDING.`);
        }
        if (current.updatedAt.toISOString() !== new Date(o.expectedUpdatedAt).toISOString()) {
          throw new Error(
            `CONCURRENCY_CONFLICT: Opportunity '${o.id}' changed since preflight (expected ${o.expectedUpdatedAt}, actual ${current.updatedAt.toISOString()}).`
          );
        }

        const res = await tx.preContractCase.updateMany({
          where: {
            id: o.id,
            companyId: null,
            updatedAt: current.updatedAt,
            operationType: "SECURITY_GUARDING",
          },
          data: { companyId: o.approvedCompanyId },
        });
        if (res.count !== 1) {
          throw new Error(`ROW_COUNT_MISMATCH: Opportunity '${o.id}' update affected ${res.count} rows (expected 1).`);
        }
        opportunitiesUpdated += 1;

        await tx.userActivityLog.create({
          data: {
            id: crypto.randomUUID(),
            userId: manifest.approvedByUserId,
            action: "UAT_R4_OWNERSHIP_REMEDIATION",
            entityType: "PreContractCase",
            entityId: o.id,
            beforeJson: JSON.stringify({ companyId: null }),
            afterJson: JSON.stringify({
              companyId: o.approvedCompanyId,
              approver: o.approver,
              approvalRef: manifest.approvalRef,
              approvalDate: manifest.approvalDate,
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      // 5. Update approved dependent child records + write audit log for each modified child
      for (const c of manifest.childRecords) {
        const parentCompany = approvedOppCompanyMap.get(c.caseId);
        if (parentCompany && c.approvedCompanyId !== parentCompany) {
          throw new Error(
            `PRECONDITION_FAILED: Child ${c.table} '${c.id}' approvedCompanyId '${c.approvedCompanyId}' does not match parent opportunity '${c.caseId}' ('${parentCompany}').`
          );
        }

        const delegate =
          c.table === "PreContractSurvey"
            ? tx.preContractSurvey
            : c.table === "PreContractCostEstimate"
              ? tx.preContractCostEstimate
              : tx.preContractProposal;

        const current = await delegate.findUnique({
          where: { id: c.id },
          select: { id: true, caseId: true, companyId: true, updatedAt: true },
        });
        if (!current || current.caseId !== c.caseId) {
          throw new Error(`PRECONDITION_FAILED: Child ${c.table} '${c.id}' for case '${c.caseId}' not found.`);
        }
        if (current.companyId !== null) {
          throw new Error(
            `ALREADY_ASSIGNED: Child ${c.table} '${c.id}' already has companyId='${current.companyId}'.`
          );
        }
        if (current.updatedAt.toISOString() !== new Date(c.expectedUpdatedAt).toISOString()) {
          throw new Error(`CONCURRENCY_CONFLICT: Child ${c.table} '${c.id}' changed since preflight.`);
        }

        const res = await delegate.updateMany({
          where: { id: c.id, caseId: c.caseId, companyId: null, updatedAt: current.updatedAt },
          data: { companyId: c.approvedCompanyId },
        });
        if (res.count !== 1) {
          throw new Error(`ROW_COUNT_MISMATCH: Child ${c.table} '${c.id}' update affected ${res.count} rows.`);
        }
        childrenUpdated += 1;

        await tx.userActivityLog.create({
          data: {
            id: crypto.randomUUID(),
            userId: manifest.approvedByUserId,
            action: "UAT_R4_OWNERSHIP_REMEDIATION",
            entityType: c.table,
            entityId: c.id,
            beforeJson: JSON.stringify({ companyId: null, caseId: c.caseId }),
            afterJson: JSON.stringify({
              companyId: c.approvedCompanyId,
              caseId: c.caseId,
              approver: c.approver,
              approvalRef: manifest.approvalRef,
              approvalDate: manifest.approvalDate,
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      if (options.injectFailureAfterUpdates && process.env.NODE_ENV === "test") {
        throw new Error("INJECTED_ROLLBACK_TEST_FAILURE: Verifying complete atomic rollback.");
      }

      // 6. Postcondition check: zero company mismatches across all remediated opportunities & linked entities
      const verifyOpps = await tx.preContractCase.findMany({
        where: { id: { in: oppIds } },
        select: {
          id: true,
          companyId: true,
          prospectClient: { select: { id: true, companyId: true } },
          surveys: { select: { id: true, companyId: true } },
          costEstimates: { select: { id: true, companyId: true } },
          proposals: { select: { id: true, companyId: true } },
        },
      });
      for (const opp of verifyOpps) {
        if (!opp.companyId) {
          throw new Error(`POSTCONDITION_FAILED: Opportunity '${opp.id}' still has NULL companyId.`);
        }
        if (opp.prospectClient && opp.prospectClient.companyId !== opp.companyId) {
          throw new Error(
            `POSTCONDITION_FAILED: Opportunity '${opp.id}' (${opp.companyId}) mismatches prospect '${opp.prospectClient.id}' (${opp.prospectClient.companyId}).`
          );
        }
        for (const s of opp.surveys || []) {
          if (s.companyId !== opp.companyId) {
            throw new Error(`POSTCONDITION_FAILED: Survey '${s.id}' mismatches opportunity '${opp.id}'.`);
          }
        }
        for (const ce of opp.costEstimates || []) {
          if (ce.companyId !== opp.companyId) {
            throw new Error(`POSTCONDITION_FAILED: CostEstimate '${ce.id}' mismatches opportunity '${opp.id}'.`);
          }
        }
        for (const pr of opp.proposals || []) {
          if (pr.companyId !== opp.companyId) {
            throw new Error(`POSTCONDITION_FAILED: Proposal '${pr.id}' mismatches opportunity '${opp.id}'.`);
          }
        }
      }

      return {
        targetDatabase: actualDbName,
        prospectsUpdated,
        opportunitiesUpdated,
        childrenUpdated,
        auditLogsWritten,
        approvalRef: manifest.approvalRef,
      };
    },
    { isolationLevel: "RepeatableRead" }
  );
}
