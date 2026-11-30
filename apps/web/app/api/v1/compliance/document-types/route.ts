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
    permission: "compliance.catalog.view",
    operationType,
  });
  if (auth.error) return auth.error;

  const companyFilter = resolveComplianceListCompanyFilter(auth.user, requestedCompanyId);
  if (companyFilter.error) return companyFilter.error;

  const where: any = {
    operationType: { in: [operationType, "ALL"] },
  };
  if (companyFilter.companyId) {
    where.companyId = companyFilter.companyId;
  } else if (companyFilter.companyIds) {
    where.companyId = { in: companyFilter.companyIds };
  }

  const documentTypes = await prisma.complianceDocumentTypeMaster.findMany({
    where,
    orderBy: [{ isMandatoryLegal: "desc" }, { name: "asc" }],
  });

  return NextResponse.json({ documentTypes });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const companyId = typeof body.companyId === "string" ? body.companyId.trim() : "";
    const operationType =
      typeof body.operationType === "string" && body.operationType.trim()
        ? body.operationType.trim().toUpperCase()
        : "FACILITY_MANAGEMENT";

    const auth = await requireComplianceAuth({
      permission: "compliance.catalog.manage",
      operationType,
      companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const category =
      typeof body.category === "string" && body.category.trim()
        ? body.category.trim().toUpperCase()
        : "OTHER";

    if (!code || !name) {
      return NextResponse.json(
        { error: "code and name are required" },
        { status: 400 }
      );
    }

    const actorId = auth.user.employeeId || auth.user.id;
    const created = await prisma.complianceDocumentTypeMaster.create({
      data: {
        companyId,
        operationType,
        code,
        name,
        category,
        description: body.description ? String(body.description).trim() : null,
        expiryRequired: body.expiryRequired !== false,
        attachmentRequired: body.attachmentRequired !== false,
        isMandatoryLegal: Boolean(body.isMandatoryLegal),
        defaultRenewalLeadDays: Number(body.defaultRenewalLeadDays || 30),
        issuingAuthority: body.issuingAuthority
          ? String(body.issuingAuthority).trim()
          : null,
        isActive: body.isActive !== false,
        createdById: actorId,
        updatedById: actorId,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (e: any) {
    if (e?.code === "P2002") {
      return NextResponse.json(
        { error: "Document type code already exists for this company", code: "DUPLICATE_CODE" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: e?.message || "Failed to create compliance document type" },
      { status: 500 }
    );
  }
}
