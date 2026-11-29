import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { checkApiAuth } from "@/lib/api-guards";
import { hasPermission, isAdminUser } from "@/lib/permissions";

/**
 * Narrowly scoped, read-only Commercial Client Options endpoint for Direct Intake
 * client linking (Existing Client Masters + eligible Verified Prospects).
 *
 * Security guarantees:
 * - Does NOT require broad manpower administration permissions.
 * - Strictly enforces Commercial Opportunity authorization, company isolation,
 *   and SECURITY_GUARDING / FACILITY_MANAGEMENT operation-scope isolation.
 * - Excludes inactive records and duplicate-flagged prospects (MATCH_FOUND).
 */
export async function GET(request: Request) {
  const auth = await checkApiAuth();
  if (auth.error) return auth.error;

  const user = auth.session?.user as any;

  const isAuthorized =
    isAdminUser(user) ||
    hasPermission(user, "precontract.case.view") ||
    hasPermission(user, "precontract.case.manage") ||
    hasPermission(user, "commercial.opportunities.view") ||
    hasPermission(user, "commercial.opportunities.manage") ||
    hasPermission(user, "precontract.costing.view") ||
    hasPermission(user, "manpower.admin.full_access");

  if (!isAuthorized) {
    return NextResponse.json(
      { error: "Forbidden: You do not have permission to load commercial client options." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawOpType = searchParams.get("operationType")?.toUpperCase().trim() || "SECURITY_GUARDING";
  const requestedCompanyId = searchParams.get("companyId")?.trim() || null;

  if (rawOpType !== "SECURITY_GUARDING" && rawOpType !== "FACILITY_MANAGEMENT") {
    return NextResponse.json(
      { error: "Invalid operationType. Expected SECURITY_GUARDING or FACILITY_MANAGEMENT." },
      { status: 400 }
    );
  }

  // Operation Scope Isolation
  if (!isAdminUser(user) && !hasPermission(user, "manpower.admin.full_access")) {
    const allowedSG = user?.operationAccess?.allowedSecurityGuarding ?? user?.allowedSecurityGuarding ?? true;
    const allowedFM = user?.operationAccess?.allowedFacilityManagement ?? user?.allowedFacilityManagement ?? true;
    if (rawOpType === "SECURITY_GUARDING" && !allowedSG) {
      return NextResponse.json(
        { error: "Forbidden: You do not have access to Security Guarding client options." },
        { status: 403 }
      );
    }
    if (rawOpType === "FACILITY_MANAGEMENT" && !allowedFM) {
      return NextResponse.json(
        { error: "Forbidden: You do not have access to Facility Management client options." },
        { status: 403 }
      );
    }
  }

  // Company Isolation
  const canCrossCompany =
    isAdminUser(user) ||
    hasPermission(user, "manpower.admin.full_access") ||
    hasPermission(user, "commercial.commandCenter.crossCompany");

  const sessionCompanyId =
    typeof user?.companyId === "string" && user.companyId.trim().length > 0 ? user.companyId.trim() : null;
  const allowedCompanyIds = Array.isArray(user?.allowedCompanyIds)
    ? user.allowedCompanyIds.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
    : [];

  let prospectCompanyFilter: any = undefined;
  if (!canCrossCompany) {
    if (sessionCompanyId) {
      if (requestedCompanyId && requestedCompanyId !== sessionCompanyId) {
        return NextResponse.json(
          { error: "Forbidden: Company boundary violation." },
          { status: 403 }
        );
      }
      prospectCompanyFilter = sessionCompanyId;
    } else if (allowedCompanyIds.length > 0) {
      if (requestedCompanyId && !allowedCompanyIds.includes(requestedCompanyId)) {
        return NextResponse.json(
          { error: "Forbidden: Company boundary violation." },
          { status: 403 }
        );
      }
      prospectCompanyFilter = requestedCompanyId || { in: allowedCompanyIds };
    } else {
      return NextResponse.json(
        { error: "Forbidden: Company identity is required to load commercial client options." },
        { status: 403 }
      );
    }
  } else if (requestedCompanyId) {
    prospectCompanyFilter = requestedCompanyId;
  }

  try {
    const [existingClients, prospects] = await Promise.all([
      prisma.manpowerClient.findMany({
        where: {
          operationType: rawOpType,
          isActive: true,
        },
        select: {
          id: true,
          code: true,
          name: true,
          operationType: true,
          isActive: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.preContractProspectClient.findMany({
        where: {
          isActive: true,
          duplicateCheckStatus: { not: "MATCH_FOUND" },
          ...(prospectCompanyFilter ? { companyId: prospectCompanyFilter } : {}),
          OR: [
            { operationType: rawOpType },
            { operationType: null },
          ],
        },
        select: {
          id: true,
          name: true,
          crNumber: true,
          companyId: true,
          operationType: true,
          duplicateCheckStatus: true,
          isActive: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({
      operationType: rawOpType,
      existingClients,
      prospects,
    });
  } catch (error: any) {
    console.error("GET /api/v1/commercial/opportunities/client-options error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load commercial client options." },
      { status: 500 }
    );
  }
}
