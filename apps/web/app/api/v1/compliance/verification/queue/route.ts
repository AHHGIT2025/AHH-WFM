import { NextResponse } from "next/server";
import { prisma, EmployeeVerificationStatus } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  resolveComplianceListCompanyFilter,
  canViewSensitiveIdentity,
} from "@/lib/compliance-api-auth";
import {
  classifyExpiryBucket,
  maskCompliancePii,
} from "@/lib/compliance-document-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedCompanyId = searchParams.get("companyId");
  const operationType = searchParams.get("operationType") || "FACILITY_MANAGEMENT";
  const statusParam = searchParams.get("status");

  const auth = await requireComplianceAuth({
    permission: "compliance.verification.review",
    operationType,
  });
  if (auth.error) return auth.error;

  const companyFilter = resolveComplianceListCompanyFilter(auth.user, requestedCompanyId);
  if (companyFilter.error) return companyFilter.error;

  const allowedStatuses: EmployeeVerificationStatus[] = statusParam
    ? ([statusParam.trim().toUpperCase()] as EmployeeVerificationStatus[])
    : ["PENDING_VERIFICATION", "UNDER_REVIEW", "REQUIRES_REVERIFICATION", "EXPIRED"];

  const where: any = {
    isActive: true,
    operationType,
    verificationStatus: { in: allowedStatuses },
  };
  if (companyFilter.companyId) {
    where.companyId = companyFilter.companyId;
  } else if (companyFilter.companyIds) {
    where.companyId = { in: companyFilter.companyIds };
  }

  const canViewPii = canViewSensitiveIdentity(auth.user);
  const employees = await prisma.employee.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      companyId: true,
      operationType: true,
      verificationStatus: true,
      qidNumber: true,
      qidExpiryDate: true,
      verificationRemarks: true,
      complianceDocuments: {
        where: { supersededById: null },
        select: {
          id: true,
          status: true,
          expiryDate: true,
          documentType: { select: { code: true, name: true } },
        },
      },
      verificationHistory: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { action: true, actedById: true, actedByName: true, createdAt: true },
      },
    },
    orderBy: { name: "asc" },
    take: 200,
  });

  const actorId = auth.user.employeeId || auth.user.id;
  return NextResponse.json({
    items: employees.map((e) => {
      const latestHist = e.verificationHistory[0] || null;
      const submittedById =
        latestHist?.action === "SUBMIT" ? latestHist.actedById : null;
      return {
        employeeId: e.id,
        name: e.name,
        email: e.email,
        companyId: e.companyId,
        operationType: e.operationType,
        verificationStatus: e.verificationStatus || "REGISTERED",
        qidNumber: canViewPii ? e.qidNumber : maskCompliancePii(e.qidNumber),
        qidExpiryDate: e.qidExpiryDate,
        qidExpiryStatus: classifyExpiryBucket(e.qidExpiryDate),
        verificationRemarks: e.verificationRemarks,
        documentCount: e.complianceDocuments.length,
        verifiedDocumentCount: e.complianceDocuments.filter((d) => d.status === "VERIFIED").length,
        submittedById,
        submittedByName: latestHist?.actedByName || null,
        sodSelfBlocked:
          e.id === actorId || (submittedById !== null && submittedById === actorId),
        updatedAt: latestHist?.createdAt || null,
      };
    }),
  });
}
