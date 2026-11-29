import { NextResponse } from "next/server";
import { prisma, ComplianceRuleScopeType } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  resolveComplianceListCompanyFilter,
} from "@/lib/compliance-api-auth";
import { authorizeExistingClientAccess } from "@/lib/commercial-client-resolution";

const VALID_SCOPES = new Set<string>([
  "GLOBAL",
  "OPERATION_TYPE",
  "SECTOR",
  "CATEGORY",
  "CLIENT",
  "CONTRACT",
  "PROJECT",
  "SITE",
]);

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

  const rules = await prisma.complianceRequirementRule.findMany({
    where,
    include: {
      documentType: { select: { id: true, code: true, name: true, category: true } },
      manpowerCategory: { select: { id: true, name: true } },
      contract: { select: { id: true, contractNumber: true, title: true } },
      project: { select: { id: true, name: true } },
      site: { select: { id: true, name: true } },
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ rules });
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
      permission: "compliance.rules.manage",
      operationType,
      companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const documentTypeId =
      typeof body.documentTypeId === "string" ? body.documentTypeId.trim() : "";
    const scopeType =
      typeof body.scopeType === "string" && VALID_SCOPES.has(body.scopeType.trim().toUpperCase())
        ? (body.scopeType.trim().toUpperCase() as ComplianceRuleScopeType)
        : "OPERATION_TYPE";

    if (!documentTypeId) {
      return NextResponse.json({ error: "documentTypeId is required" }, { status: 400 });
    }

    // Verify document type belongs to same company
    const docType = await prisma.complianceDocumentTypeMaster.findUnique({
      where: { id: documentTypeId },
    });
    if (!docType || docType.companyId !== companyId) {
      return NextResponse.json(
        { error: "Document type not found in the authorized company scope" },
        { status: 404 }
      );
    }

    // Fail-closed Existing Client authorization (Zero DG-2 dependency)
    let validatedClientId: string | null = null;
    if (body.clientId && String(body.clientId).trim() !== "") {
      const clientAuth = await authorizeExistingClientAccess({
        user: auth.user,
        existingClientId: String(body.clientId),
        expectedOperationType: operationType,
      });
      if (!clientAuth.ok) {
        return NextResponse.json({ error: clientAuth.error }, { status: clientAuth.status });
      }
      validatedClientId = clientAuth.client.id;
    }

    const actorId = auth.user.employeeId || auth.user.id;
    const rule = await prisma.complianceRequirementRule.create({
      data: {
        companyId,
        operationType,
        documentTypeId,
        scopeType,
        sectorCode: body.sectorCode ? String(body.sectorCode).trim() : null,
        manpowerCategoryId: body.manpowerCategoryId ? String(body.manpowerCategoryId).trim() : null,
        designation: body.designation ? String(body.designation).trim() : null,
        roleCode: body.roleCode ? String(body.roleCode).trim() : null,
        clientId: validatedClientId,
        contractId: body.contractId ? String(body.contractId).trim() : null,
        projectId: body.projectId ? String(body.projectId).trim() : null,
        siteId: body.siteId ? String(body.siteId).trim() : null,
        isMandatory: body.isMandatory !== false,
        enforcementMode:
          body.enforcementMode === "WARNING_ONLY" ? "WARNING_ONLY" : "HARD_BLOCK",
        renewalLeadDays: Number(body.renewalLeadDays || docType.defaultRenewalLeadDays || 30),
        effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : new Date(),
        effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null,
        isActive: body.isActive !== false,
        remarks: body.remarks ? String(body.remarks).trim() : null,
        createdById: actorId,
        updatedById: actorId,
      },
      include: {
        documentType: { select: { id: true, code: true, name: true, category: true } },
      },
    });

    return NextResponse.json(rule, { status: 201 });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Failed to create compliance requirement rule" },
      { status: 500 }
    );
  }
}
