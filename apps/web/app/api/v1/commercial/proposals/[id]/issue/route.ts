import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { checkApiAuth, checkRecordCompanyAccess } from "../../../../../../../lib/api-guards";
import { toClientSafeProposalDTO } from "../../../../../../../lib/precontract-proposal";
import { assessCostingValidation, formatCostingValidationBlockError } from "../../../../../../../lib/precontract-costing";
import { isAllowlistedUatCostingRecord, UAT_UNVALIDATED_COSTING_BANNER } from "../../../../../../../lib/uat-costing-exception";
import { authorizeExistingClientAccess } from "../../../../../../../lib/commercial-client-resolution";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { session, error } = await checkApiAuth(undefined, {
    requiredPermission: "precontract.proposal.issue"
  });

  if (error || !session || !session.user) {
    return error || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = session.user as any;

  try {
    const proposalId = params.id;
    const body = await req.json().catch(() => ({}));
    const { recipientName, recipientEmail, deliveryMethod, remarks } = body;

    const proposal = await prisma.preContractProposal.findUnique({
      where: { id: proposalId },
      include: {
        case: {
          include: { prospectClient: true }
        },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            costEstimate: {
              include: {
                survey: { include: { responses: true } }
              }
            },
            costEstimateVersion: {
              include: {
                items: true,
                overrides: true
              }
            }
          }
        }
      }
    });

    if (!proposal) {
      return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    }

    const issueCompanyErr = checkRecordCompanyAccess(user, proposal.companyId, {
      crossCompanyPermissions: ["precontract.proposal.crossCompany"],
      requireAssignedCompany: true,
    });
    if (issueCompanyErr) return issueCompanyErr;

    const currentVersion = proposal.versions[0];
    if (!currentVersion) {
      return NextResponse.json({ error: "Proposal version not found." }, { status: 404 });
    }

    if (currentVersion.status !== "APPROVED_INTERNAL" && currentVersion.status !== "ISSUED_TO_CLIENT") {
      return NextResponse.json(
        { error: `Issuance Guard: Proposal version v${currentVersion.versionNumber} is in ${currentVersion.status} status. Only APPROVED_INTERNAL proposals can be issued to client.` },
        { status: 400 }
      );
    }

    // Priority 2 Guard: Verify an actual valid, active linked client before genuine external proposal issuance
    const linkedProspectId = proposal.case?.prospectClientId?.trim() || null;
    const linkedExistingClientId = proposal.case?.existingClientId?.trim() || null;
    let hasVerifiedClient = false;

    if (
      linkedProspectId &&
      proposal.case?.prospectClient?.id === linkedProspectId &&
      proposal.case.prospectClient.isActive &&
      proposal.case.prospectClient.duplicateCheckStatus === "CLEARED" &&
      (!proposal.case.prospectClient.operationType ||
        !proposal.case.operationType ||
        proposal.case.prospectClient.operationType === proposal.case.operationType)
    ) {
      hasVerifiedClient = true;
    } else if (linkedExistingClientId) {
      const clientAuth = await authorizeExistingClientAccess({
        user,
        existingClientId: linkedExistingClientId,
        expectedOperationType: proposal.case?.operationType,
      });
      if (!clientAuth.ok) {
        return NextResponse.json({ error: clientAuth.error }, { status: clientAuth.status });
      }
      hasVerifiedClient = true;
    }

    if (!hasVerifiedClient) {
      return NextResponse.json(
        {
          error:
            "Client Verification Guard: Cannot issue proposal externally because no verified, active prospect or existing client is linked to this opportunity. Link a valid client before external issuance."
        },
        { status: 400 }
      );
    }

    if (currentVersion.costEstimateVersion) {
      const validationSummary = assessCostingValidation(
        currentVersion.costEstimate?.survey?.responses,
        currentVersion.costEstimateVersion
      );
      if (validationSummary.blocksCommercialSubmission) {
        const isUat = currentVersion.costEstimate
          ? isAllowlistedUatCostingRecord({
              id: currentVersion.costEstimate.id,
              caseId: currentVersion.costEstimate.caseId,
              estimateCode: `COST-${currentVersion.costEstimate.id.slice(0, 8).toUpperCase()}`,
            })
          : false;
        const baseError = formatCostingValidationBlockError(validationSummary, "issuing proposal to client", "DEF-104 Issuance Guard");
        return NextResponse.json(
          {
            error: isUat
              ? `${UAT_UNVALIDATED_COSTING_BANNER}: Real client issuance and external sending are blocked for UAT-excepted unvalidated costing. ${baseError}`
              : baseError,
            uatBanner: isUat ? UAT_UNVALIDATED_COSTING_BANNER : undefined,
            validationSummary
          },
          { status: 400 }
        );
      }
    }

    const issuedAt = new Date();
    const issuedBy = user.name || user.email || user.id;

    const issuanceLog = await prisma.proposalIssuanceLog.create({
      data: {
        proposalVersionId: currentVersion.id,
        issuedBy,
        issuedAt,
        recipientName: recipientName?.trim() || null,
        recipientEmail: recipientEmail?.trim() || null,
        deliveryMethod: deliveryMethod || "MANUAL",
        remarks: remarks?.trim() || null
      }
    });

    await prisma.preContractProposalVersion.update({
      where: { id: currentVersion.id },
      data: {
        status: "ISSUED_TO_CLIENT",
        issuedAt,
        issuedBy,
        updatedAt: new Date()
      }
    });

    if (proposal.versions.length > 1) {
      const priorVersionIds = proposal.versions
        .slice(1)
        .filter((v) => v.status === "ISSUED_TO_CLIENT" || v.status === "APPROVED_INTERNAL")
        .map((v) => v.id);

      if (priorVersionIds.length > 0) {
        await prisma.preContractProposalVersion.updateMany({
          where: { id: { in: priorVersionIds } },
          data: { status: "SUPERSEDED" }
        });
      }
    }

    const updatedProposal = await prisma.preContractProposal.update({
      where: { id: proposalId },
      data: {
        status: "ISSUED_TO_CLIENT",
        updatedAt: new Date()
      },
      include: {
        case: { include: { prospectClient: true } },
        versions: { orderBy: { versionNumber: "desc" } }
      }
    });

    const dto = toClientSafeProposalDTO(updatedProposal, updatedProposal.versions[0]);

    return NextResponse.json({
      proposal: updatedProposal,
      issuanceLog,
      dto
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to record proposal issuance." },
      { status: 500 }
    );
  }
}
