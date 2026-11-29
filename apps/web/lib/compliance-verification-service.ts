import { prisma, EmployeeVerificationStatus } from "@ahh-wfm/database";
import { WorkflowEngine } from "@/lib/workflow-engine";
import { UserSessionContext } from "@/lib/workflow/approver-resolution";
import { classifyExpiryBucket } from "@/lib/compliance-document-service";

export const VERIFICATION_STATES = [
  "REGISTERED",
  "PENDING_VERIFICATION",
  "UNDER_REVIEW",
  "VERIFIED",
  "REJECTED",
  "EXPIRED",
  "REQUIRES_REVERIFICATION",
] as const;

export type VerificationAction =
  | "submit"
  | "start-review"
  | "verify"
  | "reject"
  | "return"
  | "trigger-reverification";

export class ComplianceVerificationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "ComplianceVerificationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function collectActorIds(user: UserSessionContext): Set<string> {
  const ids = new Set<string>();
  if (user.id && user.id.trim()) ids.add(user.id.trim());
  if (user.employeeId && user.employeeId.trim()) ids.add(user.employeeId.trim());
  return ids;
}

/**
 * Strict Maker/Checker SoD check for FM-1A verification actions.
 * ZERO ADMIN or SUPER_ADMIN bypass permitted.
 */
export function assertStrictVerificationSoD(params: {
  actor: UserSessionContext;
  targetEmployeeId: string;
  submittedById?: string | null;
  uploadedByIds?: Array<string | null | undefined>;
}) {
  const actorIds = collectActorIds(params.actor);

  if (actorIds.has(params.targetEmployeeId.trim())) {
    throw new ComplianceVerificationError(
      "SOD_VIOLATION: You cannot verify or review your own employee record",
      403,
      "SOD_VIOLATION"
    );
  }

  if (params.submittedById && actorIds.has(params.submittedById.trim())) {
    throw new ComplianceVerificationError(
      "SOD_VIOLATION: Maker/Checker separation prohibits approving or reviewing your own verification submission (no Admin/SuperAdmin bypass)",
      403,
      "SOD_VIOLATION"
    );
  }

  for (const uploaderId of params.uploadedByIds || []) {
    if (uploaderId && actorIds.has(uploaderId.trim())) {
      throw new ComplianceVerificationError(
        "SOD_VIOLATION: Maker/Checker separation prohibits verifying a compliance document you uploaded (no Admin/SuperAdmin bypass)",
        403,
        "SOD_VIOLATION"
      );
    }
  }
}

/**
 * Executes a governed transition in the exact 7-state EmployeeVerificationStatus state machine.
 */
export async function executeEmployeeVerificationAction(params: {
  employeeId: string;
  action: VerificationAction;
  actor: UserSessionContext;
  remarks?: string;
  verificationExpiresAt?: string | null;
}) {
  const { employeeId, action, actor, remarks, verificationExpiresAt } = params;

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: {
      complianceDocuments: {
        where: { supersededById: null },
        include: { documentType: true },
      },
      verificationHistory: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!employee) {
    throw new ComplianceVerificationError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");
  }

  if (!employee.companyId || employee.companyId.trim() === "") {
    throw new ComplianceVerificationError(
      "Company context is missing on employee record; cannot execute verification transition",
      400,
      "COMPANY_CONTEXT_REQUIRED"
    );
  }

  const companyId = employee.companyId;
  const operationType = employee.operationType || "FACILITY_MANAGEMENT";
  const currentStatus: EmployeeVerificationStatus =
    employee.verificationStatus || "REGISTERED";
  const actorId = actor.employeeId || actor.id;
  const trimmedRemarks = remarks?.trim() || null;

  // Find latest submitter for strict SoD checks
  const latestSubmitEntry = employee.verificationHistory.find(
    (h) => h.action === "SUBMIT" || h.toStatus === "PENDING_VERIFICATION"
  );
  const lastSubmittedById = latestSubmitEntry?.actedById || null;

  let nextStatus: EmployeeVerificationStatus;
  let historyAction: string;
  let workflowInstanceId = employee.verificationWorkflowInstanceId || null;
  let nextVerifiedAt = employee.verifiedAt;
  let nextVerifiedById = employee.verifiedById;
  let nextExpiresAt = employee.verificationExpiresAt;

  switch (action) {
    case "submit": {
      if (
        currentStatus !== "REGISTERED" &&
        currentStatus !== "REJECTED" &&
        currentStatus !== "EXPIRED" &&
        currentStatus !== "REQUIRES_REVERIFICATION"
      ) {
        throw new ComplianceVerificationError(
          `Cannot submit employee for verification from state ${currentStatus}`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }

      // Optionally start WorkflowEngine instance if a Settings > Workflow Setup template is configured
      try {
        const wf = await WorkflowEngine.submitCase(
          "FM_EMPLOYEE_VERIFICATION",
          employee.id,
          companyId,
          operationType,
          actorId
        );
        workflowInstanceId = wf.id;
      } catch (e: any) {
        // Allow submission in OBSERVE stage even if no workflow template is seeded yet,
        // while preserving Settings > Workflow Setup integration whenever a template exists.
        if (!String(e?.message || "").includes("No active workflow configuration exists")) {
          throw e;
        }
      }

      nextStatus = "PENDING_VERIFICATION";
      historyAction = "SUBMIT";
      break;
    }

    case "start-review": {
      if (currentStatus !== "PENDING_VERIFICATION") {
        throw new ComplianceVerificationError(
          `Cannot start review from state ${currentStatus}`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }
      assertStrictVerificationSoD({
        actor,
        targetEmployeeId: employee.id,
        submittedById: lastSubmittedById,
      });
      nextStatus = "UNDER_REVIEW";
      historyAction = "START_REVIEW";
      break;
    }

    case "verify": {
      if (currentStatus !== "UNDER_REVIEW") {
        throw new ComplianceVerificationError(
          `Employee must be in UNDER_REVIEW before VERIFIED (current: ${currentStatus})`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }

      assertStrictVerificationSoD({
        actor,
        targetEmployeeId: employee.id,
        submittedById: lastSubmittedById,
      });

      // Mandatory QID validation before VERIFIED
      if (!employee.qidNumber || employee.qidNumber.trim() === "") {
        throw new ComplianceVerificationError(
          "QID_REQUIRED_BEFORE_VERIFIED: Valid Qatar ID number is mandatory before verifying an employee",
          422,
          "QID_REQUIRED_BEFORE_VERIFIED"
        );
      }
      if (!employee.qidExpiryDate) {
        throw new ComplianceVerificationError(
          "QID_REQUIRED_BEFORE_VERIFIED: Valid Qatar ID expiry date is mandatory before verifying an employee",
          422,
          "QID_REQUIRED_BEFORE_VERIFIED"
        );
      }
      const qidBucket = classifyExpiryBucket(employee.qidExpiryDate);
      if (qidBucket.bucket === "EXPIRED") {
        throw new ComplianceVerificationError(
          "QID_EXPIRED: Cannot verify an employee with an expired Qatar ID",
          422,
          "QID_EXPIRED"
        );
      }

      // Mandatory verified QID document evidence before VERIFIED
      const verifiedQidDoc = employee.complianceDocuments.find(
        (d) =>
          d.documentType?.code?.toUpperCase() === "QID" &&
          d.status === "VERIFIED" &&
          (!d.expiryDate || classifyExpiryBucket(d.expiryDate).bucket !== "EXPIRED")
      );
      if (!verifiedQidDoc) {
        throw new ComplianceVerificationError(
          "QID_EVIDENCE_REQUIRED: A verified, non-expired QID compliance document is mandatory before transitioning to VERIFIED",
          422,
          "QID_EVIDENCE_REQUIRED"
        );
      }

      // If linked to an active WorkflowInstance, execute strict-SoD approval via WorkflowEngine
      if (workflowInstanceId) {
        const wfInst = await prisma.workflowInstance.findUnique({
          where: { id: workflowInstanceId },
        });
        if (wfInst && wfInst.status === "IN_PROGRESS") {
          try {
            await WorkflowEngine.executeAction({
              instanceId: workflowInstanceId,
              action: "APPROVE",
              user: actor,
              remarks: trimmedRemarks || "Employee verification approved",
              creatorId: lastSubmittedById,
              submittedById: lastSubmittedById,
              targetEmployeeId: employee.id,
              enforceStrictSoD: true,
            });
          } catch (wfErr: any) {
            const msg = String(wfErr?.message || "Workflow approval failed");
            if (msg.includes("SOD_VIOLATION")) {
              throw new ComplianceVerificationError(msg, 403, "SOD_VIOLATION");
            }
            throw new ComplianceVerificationError(msg, 403, "WORKFLOW_APPROVAL_DENIED");
          }
        }
      }

      nextStatus = "VERIFIED";
      historyAction = "VERIFY";
      nextVerifiedAt = new Date();
      nextVerifiedById = actorId;
      nextExpiresAt = verificationExpiresAt
        ? new Date(verificationExpiresAt)
        : employee.qidExpiryDate;
      break;
    }

    case "reject": {
      if (currentStatus !== "UNDER_REVIEW" && currentStatus !== "PENDING_VERIFICATION") {
        throw new ComplianceVerificationError(
          `Cannot reject from state ${currentStatus}`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }
      if (!trimmedRemarks) {
        throw new ComplianceVerificationError(
          "Remarks are mandatory when rejecting employee verification",
          400,
          "REMARKS_REQUIRED"
        );
      }
      assertStrictVerificationSoD({
        actor,
        targetEmployeeId: employee.id,
        submittedById: lastSubmittedById,
      });
      if (workflowInstanceId) {
        const wfInst = await prisma.workflowInstance.findUnique({
          where: { id: workflowInstanceId },
        });
        if (wfInst && wfInst.status === "IN_PROGRESS") {
          await WorkflowEngine.executeAction({
            instanceId: workflowInstanceId,
            action: "REJECT",
            user: actor,
            remarks: trimmedRemarks,
            creatorId: lastSubmittedById,
            submittedById: lastSubmittedById,
            targetEmployeeId: employee.id,
            enforceStrictSoD: true,
          });
        }
      }
      nextStatus = "REJECTED";
      historyAction = "REJECT";
      break;
    }

    case "return": {
      if (currentStatus !== "UNDER_REVIEW" && currentStatus !== "PENDING_VERIFICATION") {
        throw new ComplianceVerificationError(
          `Cannot return for re-verification from state ${currentStatus}`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }
      if (!trimmedRemarks) {
        throw new ComplianceVerificationError(
          "Remarks are mandatory when returning employee for re-verification",
          400,
          "REMARKS_REQUIRED"
        );
      }
      assertStrictVerificationSoD({
        actor,
        targetEmployeeId: employee.id,
        submittedById: lastSubmittedById,
      });
      if (workflowInstanceId) {
        const wfInst = await prisma.workflowInstance.findUnique({
          where: { id: workflowInstanceId },
        });
        if (wfInst && wfInst.status === "IN_PROGRESS") {
          await WorkflowEngine.executeAction({
            instanceId: workflowInstanceId,
            action: "RETURN",
            user: actor,
            remarks: trimmedRemarks,
            creatorId: lastSubmittedById,
            submittedById: lastSubmittedById,
            targetEmployeeId: employee.id,
            enforceStrictSoD: true,
          });
        }
      }
      nextStatus = "REQUIRES_REVERIFICATION";
      historyAction = "RETURN";
      break;
    }

    case "trigger-reverification": {
      if (currentStatus !== "VERIFIED") {
        throw new ComplianceVerificationError(
          `Can only trigger re-verification from VERIFIED (current: ${currentStatus})`,
          409,
          "INVALID_STATE_TRANSITION"
        );
      }
      if (!trimmedRemarks) {
        throw new ComplianceVerificationError(
          "Remarks are mandatory when triggering re-verification",
          400,
          "REMARKS_REQUIRED"
        );
      }
      nextStatus = "REQUIRES_REVERIFICATION";
      historyAction = "TRIGGER_REVERIFICATION";
      break;
    }

    default:
      throw new ComplianceVerificationError(
        `Unsupported verification action: ${action}`,
        400,
        "INVALID_ACTION"
      );
  }

  const [updatedEmployee, historyEntry] = await prisma.$transaction([
    prisma.employee.update({
      where: { id: employee.id },
      data: {
        verificationStatus: nextStatus,
        verifiedAt: nextVerifiedAt,
        verifiedById: nextVerifiedById,
        verificationExpiresAt: nextExpiresAt,
        verificationWorkflowInstanceId: workflowInstanceId,
        verificationRemarks: trimmedRemarks,
      },
    }),
    prisma.employeeVerificationHistory.create({
      data: {
        companyId,
        operationType,
        employeeId: employee.id,
        fromStatus: currentStatus,
        toStatus: nextStatus,
        action: historyAction,
        actedById: actorId,
        actedByName: (actor as any).name || null,
        actedByRole: actor.role || null,
        workflowInstanceId,
        remarks: trimmedRemarks,
        metadata: {
          qidPresent: Boolean(employee.qidNumber),
          qidExpiryDate: employee.qidExpiryDate
            ? employee.qidExpiryDate.toISOString().slice(0, 10)
            : null,
        },
      },
    }),
  ]);

  await prisma.userActivityLog
    .create({
      data: {
        id: `LOG-VERIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: actorId,
        action: `COMPLIANCE_VERIFICATION_${historyAction}`,
        entityType: "EMPLOYEE_VERIFICATION",
        entityId: employee.id,
        afterJson: JSON.stringify({
          fromStatus: currentStatus,
          toStatus: nextStatus,
          companyId,
          operationType,
          workflowInstanceId,
        }),
        ipAddress: "127.0.0.1",
        userAgent: "API",
      },
    })
    .catch(() => {});

  return { employee: updatedEmployee, historyEntry };
}

/**
 * HR/SAP Sync Non-Resetting Transition Helper.
 * NEVER resets an existing VERIFIED (or in-flight) employee back to REGISTERED.
 * If material identity fields mutate on a VERIFIED employee, transitions to
 * REQUIRES_REVERIFICATION (or EXPIRED if QID is already expired) with an immutable audit row.
 */
export async function handleEmployeeIdentityUpdateForVerification(params: {
  employeeId: string;
  previous: {
    companyId?: string | null;
    operationType?: string | null;
    verificationStatus?: EmployeeVerificationStatus | null;
    qidNumber?: string | null;
    qidExpiryDate?: Date | null;
  };
  next: {
    qidNumber?: string | null;
    qidExpiryDate?: Date | null;
    operationType?: string | null;
  };
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  source: "EMPLOYEE_PATCH" | "HR_SAP_SYNC";
}): Promise<{ transitionedTo: EmployeeVerificationStatus | null; changedFields: string[] }> {
  const currentStatus = params.previous.verificationStatus;
  if (currentStatus !== "VERIFIED") {
    // Never reset REGISTERED / PENDING_VERIFICATION / UNDER_REVIEW / REJECTED / EXPIRED / REQUIRES_REVERIFICATION
    return { transitionedTo: null, changedFields: [] };
  }

  const changedFields: string[] = [];
  const prevQid = (params.previous.qidNumber || "").trim();
  const nextQid =
    params.next.qidNumber !== undefined ? (params.next.qidNumber || "").trim() : prevQid;
  if (params.next.qidNumber !== undefined && nextQid !== prevQid) {
    changedFields.push("qidNumber");
  }

  const prevOp = (params.previous.operationType || "").trim();
  const nextOp =
    params.next.operationType !== undefined ? (params.next.operationType || "").trim() : prevOp;
  if (params.next.operationType !== undefined && nextOp !== prevOp) {
    changedFields.push("operationType");
  }

  let qidNowExpired = false;
  if (params.next.qidExpiryDate !== undefined) {
    const nextExp = params.next.qidExpiryDate;
    if (nextExp && classifyExpiryBucket(nextExp).bucket === "EXPIRED") {
      qidNowExpired = true;
      changedFields.push("qidExpiryDate(expired)");
    }
  }

  if (changedFields.length === 0) {
    return { transitionedTo: null, changedFields: [] };
  }

  const targetStatus: EmployeeVerificationStatus = qidNowExpired
    ? "EXPIRED"
    : "REQUIRES_REVERIFICATION";
  const companyId = params.previous.companyId;
  const operationType = nextOp || prevOp || "FACILITY_MANAGEMENT";

  await prisma.employee.update({
    where: { id: params.employeeId },
    data: {
      verificationStatus: targetStatus,
      verificationRemarks: `Material identity update via ${params.source}: ${changedFields.join(", ")}`,
    },
  });

  if (companyId) {
    await prisma.employeeVerificationHistory.create({
      data: {
        companyId,
        operationType,
        employeeId: params.employeeId,
        fromStatus: "VERIFIED",
        toStatus: targetStatus,
        action: `${params.source}_MATERIAL_CHANGE`,
        actedById: params.actorId || null,
        actedByName: params.actorName || null,
        actedByRole: params.actorRole || null,
        remarks: `Material identity fields changed: ${changedFields.join(", ")}`,
        metadata: { source: params.source, changedFields },
      },
    });
  }

  return { transitionedTo: targetStatus, changedFields };
}
