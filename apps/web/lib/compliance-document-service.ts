import { prisma } from "@ahh-wfm/database";

export type ExpiryBucket = "EXPIRED" | "EXPIRING_7D" | "EXPIRING_30D" | "VALID" | "NO_EXPIRY";

export function classifyExpiryBucket(
  expiryDate: Date | null | undefined,
  now: Date = new Date()
): { bucket: ExpiryBucket; daysRemaining: number | null } {
  if (!expiryDate) return { bucket: "NO_EXPIRY", daysRemaining: null };
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const expUtc = Date.UTC(
    expiryDate.getUTCFullYear(),
    expiryDate.getUTCMonth(),
    expiryDate.getUTCDate()
  );
  const daysRemaining = Math.floor((expUtc - todayUtc) / (1000 * 60 * 60 * 24));
  if (daysRemaining < 0) return { bucket: "EXPIRED", daysRemaining };
  if (daysRemaining <= 7) return { bucket: "EXPIRING_7D", daysRemaining };
  if (daysRemaining <= 30) return { bucket: "EXPIRING_30D", daysRemaining };
  return { bucket: "VALID", daysRemaining };
}

export function maskCompliancePii(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.length <= 4) return "****";
  return "*".repeat(trimmed.length - 4) + trimmed.slice(-4);
}

export function maskDateOfBirth(dob: Date | null | undefined): string | null {
  if (!dob) return null;
  return `${dob.getUTCFullYear()}-**-**`;
}

export interface ObserveEmployeeGap {
  employeeId: string;
  employeeName: string;
  companyId: string | null;
  operationType: string;
  verificationStatus: string;
  stage: "OBSERVE";
  wouldBlockInEnforce: boolean;
  gaps: Array<{
    code: string;
    severity: "HARD_BLOCK" | "WARNING_ONLY";
    message: string;
    documentTypeCode?: string;
  }>;
}

/**
 * FM-1A STAGE 1 (OBSERVE) Compliance Evaluator.
 * Computes compliance gaps for reporting/audit ONLY — NEVER blocks scheduling or publishing.
 */
export async function evaluateEmployeesInObserveMode(params: {
  companyIds: string[];
  operationType: string;
  limit?: number;
  now?: Date;
}): Promise<{
  stage: "OBSERVE";
  evaluatedCount: number;
  compliantCount: number;
  withGapsCount: number;
  wouldBlockInEnforceCount: number;
  employees: ObserveEmployeeGap[];
}> {
  const now = params.now || new Date();
  const limit = Math.min(Math.max(params.limit || 200, 1), 500);

  const [employees, rules] = await Promise.all([
    prisma.employee.findMany({
      where: {
        isActive: true,
        companyId: { in: params.companyIds },
        operationType: params.operationType,
      },
      select: {
        id: true,
        name: true,
        companyId: true,
        operationType: true,
        verificationStatus: true,
        qidNumber: true,
        qidExpiryDate: true,
        positionCategoryId: true,
        defaultSiteId: true,
        defaultProjectId: true,
        complianceDocuments: {
          where: { supersededById: null },
          include: {
            documentType: { select: { id: true, code: true, name: true, isMandatoryLegal: true } },
          },
        },
      },
      take: limit,
      orderBy: { name: "asc" },
    }),
    prisma.complianceRequirementRule.findMany({
      where: {
        companyId: { in: params.companyIds },
        operationType: params.operationType,
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      include: {
        documentType: { select: { id: true, code: true, name: true, isMandatoryLegal: true } },
      },
    }),
  ]);

  const results: ObserveEmployeeGap[] = [];
  let compliantCount = 0;
  let withGapsCount = 0;
  let wouldBlockInEnforceCount = 0;

  for (const emp of employees) {
    const gaps: ObserveEmployeeGap["gaps"] = [];
    const status = emp.verificationStatus || "REGISTERED";

    if (status !== "VERIFIED") {
      gaps.push({
        code: "EMPLOYEE_NOT_VERIFIED",
        severity: "HARD_BLOCK",
        message: `Employee verification status is ${status} (VERIFIED required in ENFORCE stage)`,
      });
    }

    if (!emp.qidNumber || emp.qidNumber.trim() === "") {
      gaps.push({
        code: "QID_MISSING",
        severity: "HARD_BLOCK",
        message: "Qatar ID number is missing",
        documentTypeCode: "QID",
      });
    } else if (!emp.qidExpiryDate) {
      gaps.push({
        code: "QID_EXPIRY_MISSING",
        severity: "HARD_BLOCK",
        message: "Qatar ID expiry date is missing",
        documentTypeCode: "QID",
      });
    } else {
      const qidExp = classifyExpiryBucket(emp.qidExpiryDate, now);
      if (qidExp.bucket === "EXPIRED") {
        gaps.push({
          code: "QID_EXPIRED",
          severity: "HARD_BLOCK",
          message: `Qatar ID expired ${Math.abs(qidExp.daysRemaining || 0)} day(s) ago`,
          documentTypeCode: "QID",
        });
      } else if (qidExp.bucket === "EXPIRING_7D" || qidExp.bucket === "EXPIRING_30D") {
        gaps.push({
          code: "QID_EXPIRING_SOON",
          severity: "WARNING_ONLY",
          message: `Qatar ID expires in ${qidExp.daysRemaining} day(s)`,
          documentTypeCode: "QID",
        });
      }
    }

    // Evaluate applicable company/operation/category/site rules
    const applicableRules = rules.filter((r) => {
      if (r.companyId !== emp.companyId) return false;
      if (r.manpowerCategoryId && r.manpowerCategoryId !== emp.positionCategoryId) return false;
      if (r.siteId && r.siteId !== emp.defaultSiteId) return false;
      if (r.projectId && r.projectId !== emp.defaultProjectId) return false;
      return true;
    });

    for (const rule of applicableRules) {
      const doc = emp.complianceDocuments.find((d) => d.documentTypeId === rule.documentTypeId);
      const sev: "HARD_BLOCK" | "WARNING_ONLY" =
        rule.enforcementMode === "WARNING_ONLY" ? "WARNING_ONLY" : "HARD_BLOCK";

      if (!doc) {
        if (rule.isMandatory) {
          gaps.push({
            code: "MANDATORY_DOCUMENT_MISSING",
            severity: sev,
            message: `Missing required document: ${rule.documentType.name}`,
            documentTypeCode: rule.documentType.code,
          });
        }
        continue;
      }

      if (doc.status !== "VERIFIED") {
        gaps.push({
          code: "DOCUMENT_NOT_VERIFIED",
          severity: sev,
          message: `${rule.documentType.name} status is ${doc.status}`,
          documentTypeCode: rule.documentType.code,
        });
      } else if (doc.expiryDate) {
        const exp = classifyExpiryBucket(doc.expiryDate, now);
        if (exp.bucket === "EXPIRED") {
          gaps.push({
            code: "DOCUMENT_EXPIRED",
            severity: sev,
            message: `${rule.documentType.name} expired`,
            documentTypeCode: rule.documentType.code,
          });
        } else if (
          exp.daysRemaining !== null &&
          exp.daysRemaining <= (rule.renewalLeadDays || 30)
        ) {
          gaps.push({
            code: "DOCUMENT_EXPIRING_SOON",
            severity: "WARNING_ONLY",
            message: `${rule.documentType.name} expires in ${exp.daysRemaining} day(s)`,
            documentTypeCode: rule.documentType.code,
          });
        }
      }
    }

    const wouldBlock = gaps.some((g) => g.severity === "HARD_BLOCK");
    if (gaps.length === 0) compliantCount++;
    else withGapsCount++;
    if (wouldBlock) wouldBlockInEnforceCount++;

    results.push({
      employeeId: emp.id,
      employeeName: emp.name,
      companyId: emp.companyId,
      operationType: emp.operationType || params.operationType,
      verificationStatus: status,
      stage: "OBSERVE",
      wouldBlockInEnforce: wouldBlock,
      gaps,
    });
  }

  return {
    stage: "OBSERVE",
    evaluatedCount: results.length,
    compliantCount,
    withGapsCount,
    wouldBlockInEnforceCount,
    employees: results,
  };
}
