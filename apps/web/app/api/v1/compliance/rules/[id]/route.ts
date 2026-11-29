import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { requireComplianceAuth } from "@/lib/compliance-api-auth";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const existing = await prisma.complianceRequirementRule.findUnique({
    where: { id: params.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Compliance rule not found" }, { status: 404 });
  }

  const auth = await requireComplianceAuth({
    permission: "compliance.rules.manage",
    operationType: existing.operationType,
    companyId: existing.companyId,
    requireCompanyOnWrite: true,
  });
  if (auth.error) return auth.error;

  const body = await request.json();
  const actorId = auth.user.employeeId || auth.user.id;

  const updated = await prisma.complianceRequirementRule.update({
    where: { id: existing.id },
    data: {
      isMandatory: body.isMandatory !== undefined ? Boolean(body.isMandatory) : undefined,
      enforcementMode:
        body.enforcementMode !== undefined
          ? body.enforcementMode === "WARNING_ONLY"
            ? "WARNING_ONLY"
            : "HARD_BLOCK"
          : undefined,
      renewalLeadDays:
        body.renewalLeadDays !== undefined ? Number(body.renewalLeadDays) : undefined,
      effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : undefined,
      effectiveTo:
        body.effectiveTo !== undefined
          ? body.effectiveTo
            ? new Date(body.effectiveTo)
            : null
          : undefined,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      remarks:
        body.remarks !== undefined
          ? body.remarks
            ? String(body.remarks).trim()
            : null
          : undefined,
      updatedById: actorId,
    },
  });

  return NextResponse.json(updated);
}
