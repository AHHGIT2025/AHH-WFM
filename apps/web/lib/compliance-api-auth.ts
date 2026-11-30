import { NextResponse } from "next/server";
import {
  checkApiAuth,
  canAccessCompany,
  resolveAuthorizedCompanyFilter,
} from "@/lib/api-guards";
import { hasPermission, isAdminUser } from "@/lib/permissions";

export function isOperationAllowedForUser(
  user: any,
  operationType: string
): boolean {
  if (!user) return false;
  if (isAdminUser(user)) return true;

  const roleUpper = String(user.role || "").trim().toUpperCase().replace(/\s+/g, "_");
  const op = String(operationType || "").trim().toUpperCase();
  const opAccess = user.operationAccess;
  const isOpArray = Array.isArray(opAccess);

  if (op === "FACILITY_MANAGEMENT") {
    if (roleUpper.startsWith("SECURITY_")) return false;
    if (isOpArray) return opAccess.includes("ALL") || opAccess.includes("FACILITY_MANAGEMENT");
    if (opAccess && opAccess.allowedFacilityManagement === false) return false;
    return true;
  }

  if (op === "SECURITY_GUARDING") {
    if (roleUpper.startsWith("FM_")) return false;
    if (isOpArray) return opAccess.includes("ALL") || opAccess.includes("SECURITY_GUARDING");
    if (opAccess && opAccess.allowedSecurityGuarding === false) return false;
    return true;
  }

  if (op === "ALL") {
    return (
      isOperationAllowedForUser(user, "FACILITY_MANAGEMENT") &&
      isOperationAllowedForUser(user, "SECURITY_GUARDING")
    );
  }

  return false;
}

export function canViewSensitiveIdentity(user: any): boolean {
  if (!user) return false;
  return hasPermission(user, "employee.identity.viewSensitive");
}

export async function requireComplianceAuth(options: {
  permission: string;
  operationType?: string | null;
  companyId?: string | null;
  requireCompanyOnWrite?: boolean;
}) {
  const auth = await checkApiAuth();
  if (auth.error) return { error: auth.error as NextResponse, user: null };

  const user = auth.session?.user as any;
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), user: null };
  }

  if (!isAdminUser(user) && !hasPermission(user, options.permission)) {
    return {
      error: NextResponse.json(
        { error: `Forbidden: Missing required permission ${options.permission}` },
        { status: 403 }
      ),
      user: null,
    };
  }

  if (options.operationType && !isOperationAllowedForUser(user, options.operationType)) {
    return {
      error: NextResponse.json(
        { error: `Forbidden: Cross-operation access denied for ${options.operationType}` },
        { status: 403 }
      ),
      user: null,
    };
  }

  if (options.requireCompanyOnWrite) {
    if (!options.companyId || options.companyId.trim() === "") {
      return {
        error: NextResponse.json(
          { error: "companyId is required for all FM-1A compliance records" },
          { status: 400 }
        ),
        user: null,
      };
    }
    if (!canAccessCompany(user, options.companyId, { requireCompanyContext: true })) {
      return {
        error: NextResponse.json(
          { error: "Forbidden: Cross-company access denied" },
          { status: 403 }
        ),
        user: null,
      };
    }
  } else if (options.companyId !== undefined && options.companyId !== null) {
    if (!canAccessCompany(user, options.companyId, { requireCompanyContext: true })) {
      return {
        error: NextResponse.json(
          { error: "Forbidden: Cross-company access denied" },
          { status: 403 }
        ),
        user: null,
      };
    }
  }

  return { error: null, user };
}

export function resolveComplianceListCompanyFilter(user: any, requestedCompanyId?: string | null) {
  return resolveAuthorizedCompanyFilter(user, requestedCompanyId, {
    requireCompanyContext: true,
  });
}
