import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { checkApiAuth, checkRecordCompanyAccess } from "@/lib/api-guards";
import { hasPermission, isAdminUser } from "@/lib/permissions";
import { assessCostingValidation, formatCostingValidationBlockError, generateCostingSnapshot, serializeCostingEstimate } from "@/lib/precontract-costing";
import { resolveCommercialWorkflowTemplate } from "@/lib/commercial-workflow-template";
import {
  evaluateUatCostingException,
  hasSubmitterApproverConflict,
  UAT_UNVALIDATED_COSTING_BANNER
} from "@/lib/uat-costing-exception";

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await checkApiAuth();
  if (auth.error) return auth.error;

  const user = auth.session?.user as any;
  const estimateId = params.id;

  try {
    const body = await request.json();
    const { action, remarks } = body; // "SUBMIT", "APPROVE", "REJECT", "RETURN"

    if (!action || !["SUBMIT", "APPROVE", "REJECT", "RETURN"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid action. Allowed actions: SUBMIT, APPROVE, REJECT, RETURN." },
        { status: 400 }
      );
    }

    // 1. Permission Check
    const isAuthorized =
      isAdminUser(user) ||
      (action === "SUBMIT" && (hasPermission(user, "precontract.workflow.submit") || hasPermission(user, "precontract.costing.manage"))) ||
      (action !== "SUBMIT" && (hasPermission(user, "precontract.workflow.approve") || hasPermission(user, "precontract.workflow.review"))) ||
      hasPermission(user, "manpower.admin.full_access");

    if (!isAuthorized) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to execute commercial costing workflow actions." },
        { status: 403 }
      );
    }

    const estimate = await prisma.preContractCostEstimate.findUnique({
      where: { id: estimateId },
      include: {
        survey: { include: { responses: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          include: {
            items: true,
            overrides: true
          }
        }
      }
    });

    if (!estimate) {
      return NextResponse.json({ error: "Costing estimate not found." }, { status: 404 });
    }

    // 2. Company Boundary Check (fail closed on unassigned/null or unauthorized company ownership)
    const companyErr = checkRecordCompanyAccess(user, estimate.companyId, {
      crossCompanyPermissions: ["precontract.costing.crossCompany"],
      requireAssignedCompany: true,
    });
    if (companyErr) return companyErr;

    // 3. Operation Scope Check
    if (!isAdminUser(user) && !hasPermission(user, "manpower.admin.full_access")) {
      const allowedSG = user?.operationAccess?.allowedSecurityGuarding ?? true;
      const allowedFM = user?.operationAccess?.allowedFacilityManagement ?? true;

      if (estimate.operationType === "SECURITY_GUARDING" && !allowedSG) {
        return NextResponse.json({ error: "Forbidden: You do not have access to Security Guarding operational data." }, { status: 403 });
      }
      if (estimate.operationType === "FACILITY_MANAGEMENT" && !allowedFM) {
        return NextResponse.json({ error: "Forbidden: You do not have access to Facility Management operational data." }, { status: 403 });
      }
    }

    const currentVersion = estimate.versions[0];
    if (!currentVersion) {
      return NextResponse.json({ error: "No version found for this costing estimate." }, { status: 404 });
    }

    let uatExceptionAudit: any = null;
    if (action === "SUBMIT" || action === "APPROVE") {
      const validationSummary = assessCostingValidation(estimate.survey?.responses, currentVersion);
      if (validationSummary.blocksCommercialSubmission) {
        const uatDecision = evaluateUatCostingException({
          estimate: {
            id: estimate.id,
            caseId: estimate.caseId,
            estimateCode: `COST-${estimate.id.slice(0, 8).toUpperCase()}`,
          },
          validationSummary,
          user,
          action,
          reason: remarks,
        });
        if (!uatDecision.allowed || !uatDecision.auditPayload) {
          return NextResponse.json(
            {
              error: formatCostingValidationBlockError(validationSummary, action.toLowerCase()),
              validationSummary
            },
            { status: 400 }
          );
        }
        uatExceptionAudit = uatDecision.auditPayload;
      }
    }

    // 4. Resolve Central Workflow Instance
    let workflowInstance = await prisma.workflowInstance.findFirst({
      where: {
        referenceId: estimateId,
        moduleType: "PRE_CONTRACT_COSTING"
      },
      include: { history: true }
    });

    if (action === "SUBMIT") {
      if (estimate.status === "IN_WORKFLOW") {
        return NextResponse.json({ error: "Invalid Action: Costing estimate is already in workflow approval." }, { status: 400 });
      }

      // Mandatory Centralized Workflow Resolution from Settings > Workflow Setup
      // Deterministic resolution across PRE_CONTRACT_COSTING / COMMERCIAL_COSTING / COSTING (never PRE_CONTRACT_CASE)
      const templateResolution = await resolveCommercialWorkflowTemplate(prisma, "COSTING");
      if (!templateResolution.ok) {
        return NextResponse.json(
          { error: templateResolution.error },
          { status: 400 }
        );
      }
      const template = templateResolution.template;

      const { savedInstance, updatedEstimate } = await prisma.$transaction(async (tx) => {
        let inst;
        if (workflowInstance) {
          inst = await tx.workflowInstance.update({
            where: { id: workflowInstance.id },
            data: {
              templateId: template.id,
              status: "IN_PROGRESS",
              currentLevelNumber: 1,
              updatedAt: new Date()
            },
            include: { history: true }
          });
        } else {
          inst = await tx.workflowInstance.create({
            data: {
              templateId: template.id,
              moduleType: "PRE_CONTRACT_COSTING",
              referenceId: estimateId,
              status: "IN_PROGRESS",
              currentLevelNumber: 1,
              companyId: estimate.companyId,
              operationScope: estimate.operationType
            },
            include: { history: true }
          });
        }

        // Log SUBMIT action using stable authenticated user ID for SoD & audit integrity
        await tx.workflowActionHistory.create({
          data: {
            instanceId: inst.id,
            levelNumber: 1,
            action: "SUBMIT",
            actedBy: user?.id || user?.employeeId || user?.email || "USER",
            remarks: remarks?.trim() || "Submitted for commercial costing approval."
          }
        });

        if (uatExceptionAudit) {
          await tx.userActivityLog.create({
            data: {
              userId: user?.id || "system",
              action: "UAT_COSTING_FALLBACK_EXCEPTION",
              entityType: "PreContractCostEstimate",
              entityId: estimateId,
              afterJson: JSON.stringify(uatExceptionAudit)
            }
          });
        }

        // Update version & header projection atomically
        await tx.preContractCostEstimateVersion.update({
          where: { id: currentVersion.id },
          data: {
            status: "SUBMITTED",
            workflowTemplateId: template.id,
            workflowInstanceId: inst.id,
            updatedAt: new Date()
          }
        });

        const updEst = await tx.preContractCostEstimate.update({
          where: { id: estimateId },
          data: {
            status: "IN_WORKFLOW",
            updatedAt: new Date()
          },
          include: {
            case: { include: { prospectClient: true } },
            survey: { include: { prospectiveSite: true } },
            versions: {
              orderBy: { versionNumber: "desc" },
              include: {
                items: true,
                overrides: { orderBy: { overriddenAt: "desc" } }
              }
            }
          }
        });

        return { savedInstance: inst, updatedEstimate: updEst };
      });

      return NextResponse.json({
        estimate: serializeCostingEstimate(updatedEstimate),
        ...(uatExceptionAudit
          ? {
              uatException: {
                active: true,
                banner: UAT_UNVALIDATED_COSTING_BANNER,
                ...uatExceptionAudit,
              },
            }
          : {}),
        workflow: {
          instanceId: savedInstance.id,
          action: "SUBMIT",
          status: "IN_PROGRESS",
          currentLevelNumber: 1
        }
      });
    }

    // Processing APPROVE / REJECT / RETURN
    if (!workflowInstance || workflowInstance.status !== "IN_PROGRESS") {
      const isClosed = workflowInstance && workflowInstance.status !== "IN_PROGRESS";
      return NextResponse.json(
        { error: "Invalid Action: No active workflow instance in progress for this costing estimate." },
        { status: isClosed ? 409 : 400 }
      );
    }

    const template = await prisma.workflowTemplate.findUnique({
      where: { id: workflowInstance.templateId },
      include: {
        levels: {
          orderBy: { levelNumber: "asc" },
          include: { approvers: true }
        }
      }
    });

    const levels = template?.levels || [];
    const currentLevel = levels.find((l) => l.levelNumber === workflowInstance.currentLevelNumber);

    if (currentLevel?.approvalRule === "ALL_REQUIRED") {
      return NextResponse.json(
        { error: "UNSUPPORTED_WORKFLOW_RULE: ALL_REQUIRED parallel signoff is not supported." },
        { status: 400 }
      );
    }

    // Approver Eligibility
    let isLevelApprover = false;
    if (!currentLevel || currentLevel.approvers.length === 0) {
      isLevelApprover = user.role === "SUPER_ADMIN" || user.role === "ADMIN" || hasPermission(user, "manpower.admin.full_access");
    } else {
      isLevelApprover = currentLevel.approvers.some((ap) => {
        if (ap.approverType === "SPECIFIC_EMPLOYEE" && ap.employeeId) {
          return user.id === ap.employeeId;
        }
        if (ap.approverType === "ROLE_BASED" && ap.roleName) {
          return user.role === ap.roleName;
        }
        return user.role === "SUPER_ADMIN" || user.role === "ADMIN" || hasPermission(user, "manpower.admin.full_access");
      });
      if (!isLevelApprover && (user.role === "SUPER_ADMIN" || hasPermission(user, "manpower.admin.full_access"))) {
        isLevelApprover = true;
      }
    }

    if (!isLevelApprover) {
      return NextResponse.json(
        { error: `Forbidden: You are not an authorized approver for Level ${workflowInstance.currentLevelNumber} of this costing workflow.` },
        { status: 403 }
      );
    }

    // Segregation of Duties (SoD) Check — uses stable authenticated SUBMIT actor & creator IDs
    // Under UAT costing exception, NO role (including ADMIN / SUPER_ADMIN) may self-approve.
    if (action === "APPROVE") {
      const sodCheck = hasSubmitterApproverConflict({
        user,
        workflowHistory: workflowInstance.history,
        creatorIds: [estimate.createdBy, currentVersion.createdBy]
      });
      if (sodCheck.conflict) {
        if (uatExceptionAudit) {
          return NextResponse.json(
            {
              error:
                "Forbidden: Segregation of Duties prohibits the user who submitted or created this costing from approving it under the UAT costing exception."
            },
            { status: 403 }
          );
        }
        if (user.role !== "SUPER_ADMIN") {
          const isExplicitSelfApprover = currentLevel?.approvers.some(
            (ap) => ap.approverType === "SPECIFIC_EMPLOYEE" && ap.employeeId === user.id
          );
          if (!isExplicitSelfApprover) {
            return NextResponse.json(
              { error: "Forbidden: Segregation of Duties policy prohibits costing preparer or submitter from self-approving." },
              { status: 403 }
            );
          }
        }
      }
    }

    let newEstimateStatus = estimate.status;
    let newVersionStatus = currentVersion.status;
    let newWorkflowStatus = workflowInstance.status;
    let newCurrentLevelNumber = workflowInstance.currentLevelNumber;

    if (action === "APPROVE") {
      const nextLevel = levels.find((l) => l.levelNumber === workflowInstance.currentLevelNumber + 1);
      if (nextLevel) {
        newCurrentLevelNumber = nextLevel.levelNumber;
        newWorkflowStatus = "IN_PROGRESS";
        newEstimateStatus = "IN_WORKFLOW";
        newVersionStatus = "SUBMITTED";
      } else {
        // Final Level Approved!
        newWorkflowStatus = "APPROVED";
        newEstimateStatus = "APPROVED";
        newVersionStatus = "APPROVED";
      }
    } else if (action === "REJECT") {
      newWorkflowStatus = "REJECTED";
      newEstimateStatus = "REJECTED";
      newVersionStatus = "REJECTED";
    } else if (action === "RETURN") {
      newWorkflowStatus = "RETURNED";
      newEstimateStatus = "DRAFT";
      newVersionStatus = "DRAFT";
    }

    const updatedEstimate = await prisma.$transaction(async (tx) => {
      // Update WorkflowInstance & Action History
      await tx.workflowInstance.update({
        where: { id: workflowInstance!.id },
        data: {
          status: newWorkflowStatus,
          currentLevelNumber: newCurrentLevelNumber,
          updatedAt: new Date()
        }
      });

      await tx.workflowActionHistory.create({
        data: {
          instanceId: workflowInstance!.id,
          levelNumber: workflowInstance!.currentLevelNumber,
          action,
          actedBy: user?.name || user?.email || user?.id || "USER",
          remarks: remarks?.trim() || `Workflow action ${action} executed.`
        }
      });

      const snapshotPayload =
        action === "APPROVE" && newWorkflowStatus === "APPROVED"
          ? (() => {
              const { snapshotJson, checksum } = generateCostingSnapshot(
                estimate,
                currentVersion,
                currentVersion.items
              );
              return { snapshotJson, checksum };
            })()
          : {};

      await tx.preContractCostEstimateVersion.update({
        where: { id: currentVersion.id },
        data: {
          status: newVersionStatus,
          ...snapshotPayload,
          updatedAt: new Date()
        }
      });

      const updated = await tx.preContractCostEstimate.update({
        where: { id: estimateId },
        data: {
          status: newEstimateStatus,
          updatedAt: new Date()
        },
        include: {
          case: { include: { prospectClient: true } },
          survey: { include: { prospectiveSite: true } },
          versions: {
            orderBy: { versionNumber: "desc" },
            include: {
              items: true,
              overrides: { orderBy: { overriddenAt: "desc" } }
            }
          }
        }
      });

      await tx.userActivityLog.create({
        data: {
          userId: user?.id || "system",
          action: `COSTING_${action}`,
          entityType: "PreContractCostEstimate",
          entityId: estimateId,
          afterJson: JSON.stringify({
            action,
            status: newEstimateStatus,
            workflowStatus: newWorkflowStatus,
            instanceId: workflowInstance!.id
          })
        }
      });

      if (uatExceptionAudit) {
        await tx.userActivityLog.create({
          data: {
            userId: user?.id || "system",
            action: "UAT_COSTING_FALLBACK_EXCEPTION",
            entityType: "PreContractCostEstimate",
            entityId: estimateId,
            afterJson: JSON.stringify(uatExceptionAudit)
          }
        });
      }

      return updated;
    });

    return NextResponse.json({
      estimate: serializeCostingEstimate(updatedEstimate),
      ...(uatExceptionAudit
        ? {
            uatException: {
              active: true,
              banner: UAT_UNVALIDATED_COSTING_BANNER,
              ...uatExceptionAudit,
            },
          }
        : {}),
      workflow: {
        instanceId: workflowInstance.id,
        action,
        status: newWorkflowStatus,
        currentLevelNumber: newCurrentLevelNumber
      }
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to execute costing workflow action." },
      { status: 500 }
    );
  }
}
