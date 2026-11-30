import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  resolveComplianceListCompanyFilter,
} from "@/lib/compliance-api-auth";
import { classifyExpiryBucket } from "@/lib/compliance-document-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedCompanyId = searchParams.get("companyId");
  const operationType = searchParams.get("operationType") || "FACILITY_MANAGEMENT";

  const auth = await requireComplianceAuth({
    permission: "compliance.documents.view",
    operationType,
  });
  if (auth.error) return auth.error;

  const companyFilter = resolveComplianceListCompanyFilter(auth.user, requestedCompanyId);
  if (companyFilter.error) return companyFilter.error;

  const where: any = {
    operationType,
    supersededById: null,
    expiryDate: { not: null },
  };
  if (companyFilter.companyId) {
    where.companyId = companyFilter.companyId;
  } else if (companyFilter.companyIds) {
    where.companyId = { in: companyFilter.companyIds };
  }

  const docs = await prisma.employeeComplianceDocument.findMany({
    where,
    include: {
      employee: { select: { id: true, name: true, verificationStatus: true } },
      documentType: { select: { id: true, code: true, name: true, category: true } },
    },
    orderBy: { expiryDate: "asc" },
    take: 300,
  });

  const now = new Date();
  const buckets = { EXPIRED: 0, EXPIRING_7D: 0, EXPIRING_30D: 0, VALID: 0 };
  const items = docs.map((d) => {
    const cls = classifyExpiryBucket(d.expiryDate, now);
    if (cls.bucket in buckets) {
      (buckets as any)[cls.bucket]++;
    }
    return {
      id: d.id,
      employeeId: d.employeeId,
      employeeName: d.employee.name,
      verificationStatus: d.employee.verificationStatus || "REGISTERED",
      documentType: d.documentType,
      status: d.status,
      expiryDate: d.expiryDate,
      bucket: cls.bucket,
      daysRemaining: cls.daysRemaining,
    };
  });

  return NextResponse.json({ buckets, items });
}
