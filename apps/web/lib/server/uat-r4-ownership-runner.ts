import crypto from "crypto";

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
  approvalRef: string;
  approvedByUserId: string;
  backupFilePath: string;
  backupSha256: string;
  prospects: OwnershipParentEntry[];
  opportunities: OwnershipParentEntry[];
  childRecords: OwnershipChildEntry[];
}

export interface OwnershipExecutionOptions {
  expectedProspectCount?: number;
  expectedOpportunityCount?: number;
  /** Test-only hook to force a mid-transaction error and verify full rollback. */
  injectFailureAfterUpdates?: boolean;
}

export interface OwnershipExecutionResult {
  prospectsUpdated: number;
  opportunitiesUpdated: number;
  childrenUpdated: number;
  auditLogsWritten: number;
  approvalRef: string;
}

const PLACEHOLDER_RE = /<[^>]+>|PENDING/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;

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

export function validateOwnershipManifest(
  manifest: OwnershipManifest,
  options: OwnershipExecutionOptions = {}
): {
  distinctCompanyIds: string[];
} {
  const expectedProspectCount = options.expectedProspectCount ?? 4;
  const expectedOpportunityCount = options.expectedOpportunityCount ?? 11;

  if (!manifest || typeof manifest !== "object") {
    throw new Error("MANIFEST_INVALID: Manifest payload must be a JSON object.");
  }

  assertNonPlaceholder(manifest.approvalRef, "approvalRef");
  assertNonPlaceholder(manifest.approvedByUserId, "approvedByUserId");
  assertNonPlaceholder(manifest.backupFilePath, "backupFilePath");
  const sha = assertNonPlaceholder(manifest.backupSha256, "backupSha256");
  if (!SHA256_RE.test(sha)) {
    throw new Error("MANIFEST_INVALID: 'backupSha256' must be a valid 64-character hexadecimal SHA-256 checksum.");
  }

  if (!Array.isArray(manifest.prospects) || manifest.prospects.length !== expectedProspectCount) {
    throw new Error(
      `MANIFEST_INVALID: Expected exactly ${expectedProspectCount} prospect entries, received ${
        Array.isArray(manifest.prospects) ? manifest.prospects.length : 0
      }.`
    );
  }
  if (!Array.isArray(manifest.opportunities) || manifest.opportunities.length !== expectedOpportunityCount) {
    throw new Error(
      `MANIFEST_INVALID: Expected exactly ${expectedOpportunityCount} opportunity entries, received ${
        Array.isArray(manifest.opportunities) ? manifest.opportunities.length : 0
      }.`
    );
  }
  if (!Array.isArray(manifest.childRecords)) {
    throw new Error("MANIFEST_INVALID: 'childRecords' must be an array.");
  }

  const companySet = new Set<string>();
  const prospectIds = new Set<string>();
  const oppIds = new Set<string>();
  const childKeys = new Set<string>();

  for (const [idx, p] of manifest.prospects.entries()) {
    const id = assertNonPlaceholder(p?.id, `prospects[${idx}].id`);
    if (prospectIds.has(id)) throw new Error(`MANIFEST_INVALID: Duplicate prospect id '${id}'.`);
    prospectIds.add(id);
    if (p.expectedOldCompanyId !== null) {
      throw new Error(`MANIFEST_INVALID: prospects[${idx}] expectedOldCompanyId must be null.`);
    }
    assertValidIsoDate(p.expectedUpdatedAt, `prospects[${idx}].expectedUpdatedAt`);
    companySet.add(assertNonPlaceholder(p.approvedCompanyId, `prospects[${idx}].approvedCompanyId`));
    assertNonPlaceholder(p.approver, `prospects[${idx}].approver`);
  }

  for (const [idx, o] of manifest.opportunities.entries()) {
    const id = assertNonPlaceholder(o?.id, `opportunities[${idx}].id`);
    if (oppIds.has(id)) throw new Error(`MANIFEST_INVALID: Duplicate opportunity id '${id}'.`);
    oppIds.add(id);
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
    if (!oppIds.has(caseId)) {
      throw new Error(`MANIFEST_INVALID: childRecords[${idx}].caseId '${caseId}' is not in approved opportunities.`);
    }
    const key = `${c.table}:${id}`;
    if (childKeys.has(key)) throw new Error(`MANIFEST_INVALID: Duplicate child record '${key}'.`);
    childKeys.add(key);
    if (c.expectedOldCompanyId !== null) {
      throw new Error(`MANIFEST_INVALID: childRecords[${idx}] expectedOldCompanyId must be null.`);
    }
    assertValidIsoDate(c.expectedUpdatedAt, `childRecords[${idx}].expectedUpdatedAt`);
    companySet.add(assertNonPlaceholder(c.approvedCompanyId, `childRecords[${idx}].approvedCompanyId`));
    assertNonPlaceholder(c.approver, `childRecords[${idx}].approver`);
  }

  return { distinctCompanyIds: Array.from(companySet) };
}

/**
 * Executes an approval-controlled, zero-stored-procedure transactional ownership remediation.
 * Automatically rolls back all parent, child, and audit mutations if any precondition,
 * optimistic concurrency check, row-count assertion, or postcondition fails.
 */
export async function executeOwnershipRemediation(
  prismaClient: any,
  manifest: OwnershipManifest,
  options: OwnershipExecutionOptions = {}
): Promise<OwnershipExecutionResult> {
  const { distinctCompanyIds } = validateOwnershipManifest(manifest, options);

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

      let prospectsUpdated = 0;
      let opportunitiesUpdated = 0;
      let childrenUpdated = 0;
      let auditLogsWritten = 0;

      // 2. Update approved prospects with optimistic lock + null companyId check + audit log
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
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      // 3. Update approved opportunities with optimistic lock + null companyId check + audit log
      const approvedOppCompanyMap = new Map<string, string>();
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
        approvedOppCompanyMap.set(o.id, o.approvedCompanyId);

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
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      // 4. Update approved dependent child records + write audit log for each modified child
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
              backupSha256: manifest.backupSha256,
            }),
          },
        });
        auditLogsWritten += 1;
      }

      if (options.injectFailureAfterUpdates) {
        throw new Error("INJECTED_ROLLBACK_TEST_FAILURE: Verifying complete atomic rollback.");
      }

      // 5. Postcondition check: zero company mismatches across all remediated opportunities & linked entities
      const oppIds = manifest.opportunities.map((o) => o.id);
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
