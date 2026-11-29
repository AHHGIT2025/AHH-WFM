import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  resolveComplianceListCompanyFilter,
} from "@/lib/compliance-api-auth";
import { evaluateEmployeesInObserveMode } from "@/lib/compliance-document-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedCompanyId = searchParams.get("companyId");
  const operationType = searchParams.get("operationType") || "FACILITY_MANAGEMENT";

  const auth = await requireComplianceAuth({
    permission: "compliance.audit.view",
    operationType,
  });
  if (auth.error) return auth.error;

  const companyFilter = resolveComplianceListCompanyFilter(auth.user, requestedCompanyId);
  if (companyFilter.error) return companyFilter.error;

  let companyIds: string[] = [];
  if (companyFilter.companyId) {
    companyIds = [companyFilter.companyId];
  } else if (companyFilter.companyIds) {
    companyIds = companyFilter.companyIds;
  } else {
    const allCompanies = await prisma.company.findMany({ select: { id: true } });
    companyIds = allCompanies.map((c) => c.id);
  }

  const report = await evaluateEmployeesInObserveMode({
    companyIds,
    operationType,
  });

  return NextResponse.json({
    ...report,
    hardEnforcementActive: false,
    note: "FM-1A operates strictly in STAGE 1 (OBSERVE) mode. Compliance gaps are reported for HR/FM readiness without blocking deployments.",
  });
}
