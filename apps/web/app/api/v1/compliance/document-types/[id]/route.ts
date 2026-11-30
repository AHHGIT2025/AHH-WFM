import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { requireComplianceAuth } from "@/lib/compliance-api-auth";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const existing = await prisma.complianceDocumentTypeMaster.findUnique({
    where: { id: params.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Document type not found" }, { status: 404 });
  }

  const auth = await requireComplianceAuth({
    permission: "compliance.catalog.manage",
    operationType: existing.operationType,
    companyId: existing.companyId,
    requireCompanyOnWrite: true,
  });
  if (auth.error) return auth.error;

  const body = await request.json();
  const actorId = auth.user.employeeId || auth.user.id;

  const updated = await prisma.complianceDocumentTypeMaster.update({
    where: { id: existing.id },
    data: {
      name: body.name !== undefined ? String(body.name).trim() : undefined,
      category: body.category !== undefined ? String(body.category).trim().toUpperCase() : undefined,
      description: body.description !== undefined ? (body.description ? String(body.description).trim() : null) : undefined,
      expiryRequired: body.expiryRequired !== undefined ? Boolean(body.expiryRequired) : undefined,
      attachmentRequired: body.attachmentRequired !== undefined ? Boolean(body.attachmentRequired) : undefined,
      isMandatoryLegal: body.isMandatoryLegal !== undefined ? Boolean(body.isMandatoryLegal) : undefined,
      defaultRenewalLeadDays: body.defaultRenewalLeadDays !== undefined ? Number(body.defaultRenewalLeadDays) : undefined,
      issuingAuthority: body.issuingAuthority !== undefined ? (body.issuingAuthority ? String(body.issuingAuthority).trim() : null) : undefined,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      updatedById: actorId,
    },
  });

  return NextResponse.json(updated);
}
