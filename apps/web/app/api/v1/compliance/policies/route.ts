import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  resolveComplianceListCompanyFilter,
} from "@/lib/compliance-api-auth";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedCompanyId = searchParams.get("companyId");
  const operationType = searchParams.get("operationType") || "FACILITY_MANAGEMENT";

  const auth = await requireComplianceAuth({
    permission: "compliance.rules.view",
    operationType,
  });
  if (auth.error) return auth.error;

  const companyFilter = resolveComplianceListCompanyFilter(auth.user, requestedCompanyId);
  if (companyFilter.error) return companyFilter.error;

  const where: any = { operationType };
  if (companyFilter.companyId) {
    where.companyId = companyFilter.companyId;
  } else if (companyFilter.companyIds) {
    where.companyId = { in: companyFilter.companyIds };
  }

  const policies = await prisma.complianceEnforcementPolicy.findMany({
    where,
    orderBy: [{ companyId: "asc" }, { operationType: "asc" }],
  });

  return NextResponse.json({
    defaultStage: "OBSERVE",
    fm1aHardEnforcementLocked: true,
    policies,
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  const companyId = typeof body.companyId === "string" ? body.companyId.trim() : "";
  const operationType =
    typeof body.operationType === "string" && body.operationType.trim()
      ? body.operationType.trim().toUpperCase()
      : "FACILITY_MANAGEMENT";

  const auth = await requireComplianceAuth({
    permission: "compliance.rules.manage",
    operationType,
    companyId,
    requireCompanyOnWrite: true,
  });
  if (auth.error) return auth.error;

  const requestedStage = String(body.stage || "OBSERVE").trim().toUpperCase();
  if (requestedStage !== "OBSERVE") {
    return NextResponse.json(
      {
        error:
          "Forbidden: PILOT and ENFORCE stages are not authorized in FM-1A. All policies must operate in OBSERVE mode until CIO FM-1B Gate C/D approval.",
        code: "STAGE_NOT_AUTHORIZED_IN_FM1A",
      },
      { status: 403 }
    );
  }

  const actorId = auth.user.employeeId || auth.user.id;
  const policy = await prisma.complianceEnforcementPolicy.upsert({
    where: { companyId_operationType: { companyId, operationType } },
    create: {
      companyId,
      operationType,
      stage: "OBSERVE",
      gracePeriodDays: Number(body.gracePeriodDays || 0),
      requireVerifiedEmployee: body.requireVerifiedEmployee !== false,
      requireValidQid: body.requireValidQid !== false,
      defaultRenewalLeadDays: Number(body.defaultRenewalLeadDays || 30),
      remarks: body.remarks ? String(body.remarks).trim() : null,
      createdById: actorId,
      updatedById: actorId,
    },
    update: {
      stage: "OBSERVE",
      gracePeriodDays:
        body.gracePeriodDays !== undefined ? Number(body.gracePeriodDays) : undefined,
      requireVerifiedEmployee:
        body.requireVerifiedEmployee !== undefined
          ? Boolean(body.requireVerifiedEmployee)
          : undefined,
      requireValidQid:
        body.requireValidQid !== undefined ? Boolean(body.requireValidQid) : undefined,
      defaultRenewalLeadDays:
        body.defaultRenewalLeadDays !== undefined
          ? Number(body.defaultRenewalLeadDays)
          : undefined,
      remarks: body.remarks !== undefined ? String(body.remarks).trim() : undefined,
      updatedById: actorId,
    },
  });

  return NextResponse.json(policy, { status: 200 });
}

export async function PATCH(request: Request) {
  return POST(request);
}
