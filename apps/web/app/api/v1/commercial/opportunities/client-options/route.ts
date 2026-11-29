import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { checkApiAuth } from "@/lib/api-guards";
import { hasPermission, isAdminUser } from "@/lib/permissions";

/**
 * Narrowly scoped, read-only Commercial Client Options endpoint for Direct Intake
 * client linking (Existing Client Masters + Verified Prospects).
 *
 * Security guarantees:
 * - Does NOT require broad manpower administration permissions.
 * - Strictly enforces Commercial Opportunity authorization, company isolation,
 *   and SECURITY_GUARDING / FACILITY_MANAGEMENT operation-scope isolation.
 * - ManpowerClient does not yet carry a companyId column in the physical schema:
 *   therefore, company-restricted users fail closed — returning ONLY active
 *   ManpowerClient records already authoritatively associated with their own
 *   company's PreContractCase or matched PreContractProspectClient records
 *   (and never clients owned by another company). Cross-company authorized users
 *   (ADMIN / SUPER_ADMIN / commercial.commandCenter.crossCompany) see all active
 *   operation-matching ManpowerClients.
 * - Verified Prospects strictly require duplicateCheckStatus === "CLEARED"
 *   (both PENDING and MATCH_FOUND are excluded from Verified Prospect selection).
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

  let authorizedCompanyIds: string[] | null = null;
  let prospectCompanyFilter: any = undefined;
  if (!canCrossCompany) {
    if (sessionCompanyId) {
      if (requestedCompanyId && requestedCompanyId !== sessionCompanyId) {
        return NextResponse.json(
          { error: "Forbidden: Company boundary violation." },
          { status: 403 }
        );
      }
      authorizedCompanyIds = [sessionCompanyId];
      prospectCompanyFilter = sessionCompanyId;
    } else if (allowedCompanyIds.length > 0) {
      if (requestedCompanyId && !allowedCompanyIds.includes(requestedCompanyId)) {
        return NextResponse.json(
          { error: "Forbidden: Company boundary violation." },
          { status: 403 }
        );
      }
      authorizedCompanyIds = requestedCompanyId ? [requestedCompanyId] : allowedCompanyIds;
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
    // 1. Existing Clients: fail closed for company-restricted users because ManpowerClient has no companyId column
    let existingClients: Array<{ id: string; code: string; name: string; operationType: string; isActive: boolean }> = [];
    let existingClientsRestrictedReason: string | null = null;

    if (canCrossCompany) {
      existingClients = await prisma.manpowerClient.findMany({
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
      });
    } else if (authorizedCompanyIds && authorizedCompanyIds.length > 0) {
      // Only expose ManpowerClients already authoritatively associated with the user's company
      // (and exclude any client associated with a different company)
      const [ownCases, ownMatchedProspects, otherCompanyCases] = await Promise.all([
        prisma.preContractCase.findMany({
          where: {
            companyId: { in: authorizedCompanyIds },
            operationType: rawOpType,
            existingClientId: { not: null },
          },
          select: { existingClientId: true },
        }),
        prisma.preContractProspectClient.findMany({
          where: {
            companyId: { in: authorizedCompanyIds },
            matchedClientMasterId: { not: null },
            OR: [{ operationType: rawOpType }, { operationType: null }],
          },
          select: { matchedClientMasterId: true },
        }),
        prisma.preContractCase.findMany({
          where: {
            companyId: { notIn: authorizedCompanyIds, not: null },
            existingClientId: { not: null },
          },
          select: { existingClientId: true },
        }),
      ]);

      const otherCompanyClientIds = new Set(
        otherCompanyCases
          .map((c) => c.existingClientId)
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      );

      const permittedClientIds = Array.from(
        new Set([
          ...ownCases.map((c) => c.existingClientId),
          ...ownMatchedProspects.map((p) => p.matchedClientMasterId),
        ])
      ).filter(
        (id): id is string =>
          typeof id === "string" && id.trim().length > 0 && !otherCompanyClientIds.has(id)
      );

      if (permittedClientIds.length > 0) {
        existingClients = await prisma.manpowerClient.findMany({
          where: {
            id: { in: permittedClientIds },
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
        });
      }

      if (existingClients.length === 0) {
        existingClientsRestrictedReason =
          "Existing Client Master records do not yet carry direct company ownership; no active clients are currently mapped to your company in this scope. Select a Verified Prospect or contact an Administrator for Client Master association.";
      }
    }

    // 2. Verified Prospects: strictly require isActive = true AND duplicateCheckStatus === "CLEARED"
    const [prospects, pendingProspectCount, duplicateMatchCount] = await Promise.all([
      prisma.preContractProspectClient.findMany({
        where: {
          isActive: true,
          duplicateCheckStatus: "CLEARED",
          ...(prospectCompanyFilter ? { companyId: prospectCompanyFilter } : {}),
          OR: [{ operationType: rawOpType }, { operationType: null }],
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
      prisma.preContractProspectClient.count({
        where: {
          isActive: true,
          duplicateCheckStatus: "PENDING",
          ...(prospectCompanyFilter ? { companyId: prospectCompanyFilter } : {}),
          OR: [{ operationType: rawOpType }, { operationType: null }],
        },
      }),
      prisma.preContractProspectClient.count({
        where: {
          isActive: true,
          duplicateCheckStatus: "MATCH_FOUND",
          ...(prospectCompanyFilter ? { companyId: prospectCompanyFilter } : {}),
          OR: [{ operationType: rawOpType }, { operationType: null }],
        },
      }),
    ]);

    return NextResponse.json({
      operationType: rawOpType,
      existingClients,
      existingClientsRestrictedReason,
      prospects,
      pendingProspectCount,
      duplicateMatchCount,
    });
  } catch (error: any) {
    console.error("GET /api/v1/commercial/opportunities/client-options error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load commercial client options." },
      { status: 500 }
    );
  }
}
