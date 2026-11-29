import { prisma } from "@ahh-wfm/database";
import { hasPermission, isAdminUser } from "./permissions";
export { normalizeClientListResponse } from "./client-list-normalizer";

export const UNLINKED_CLIENT_LABEL = "Client not linked";

export const EXISTING_CLIENT_OWNERSHIP_RESTRICTED_REASON =
  "Existing Client Master records do not yet carry authoritative company ownership (ManpowerClient.companyId is not modeled). Direct Existing Client Master selection and linking are restricted to cross-company authorized administrators until company ownership is formally migrated. Use a Verified (CLEARED) Prospect in your company scope.";

/**
 * Authoritative shared check for whether a user may read, select, link, or externally issue
 * against a ManpowerClient (Existing Client Master) record.
 *
 * Security rule (fail closed):
 * - ManpowerClient has no companyId column; legacy references in PreContractCase or
 *   PreContractProspectClient are NOT trustworthy company-ownership proofs.
 * - Therefore, only cross-company authorized users (ADMIN, SUPER_ADMIN,
 *   manpower.admin.full_access, commercial.commandCenter.crossCompany) are authorized
 *   for Existing Client Master access until direct company ownership is modeled.
 */
export function canAccessExistingClientMaster(user: any): boolean {
  return (
    isAdminUser(user) ||
    hasPermission(user, "manpower.admin.full_access") ||
    hasPermission(user, "commercial.commandCenter.crossCompany")
  );
}

/**
 * Shared fail-closed validator used identically by:
 * - POST /api/v1/commercial/opportunities
 * - PATCH /api/v1/commercial/opportunities
 * - POST /api/v1/commercial/proposals/[id]/issue
 *
 * Never discloses unauthorized client names or metadata in error messages.
 */
export async function authorizeExistingClientAccess(params: {
  user: any;
  existingClientId: string;
  expectedOperationType?: string | null;
}): Promise<
  | { ok: true; client: { id: string; name: string; operationType: string; isActive: boolean } }
  | { ok: false; status: number; error: string }
> {
  const { user, existingClientId, expectedOperationType } = params;

  // 1. Fail closed BEFORE querying client details so restricted users never learn client existence/names
  if (!canAccessExistingClientMaster(user)) {
    return {
      ok: false,
      status: 403,
      error: `Forbidden: ${EXISTING_CLIENT_OWNERSHIP_RESTRICTED_REASON}`,
    };
  }

  const cleanId = existingClientId.trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: "Invalid Existing Client Master identifier." };
  }

  const client = await prisma.manpowerClient.findUnique({
    where: { id: cleanId },
    select: { id: true, name: true, operationType: true, isActive: true },
  });

  if (!client) {
    return { ok: false, status: 400, error: "Selected Existing Client Master is not available." };
  }
  if (!client.isActive) {
    return { ok: false, status: 400, error: "Selected Existing Client Master is inactive." };
  }
  if (expectedOperationType && client.operationType !== expectedOperationType) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: Selected Existing Client Master does not match the opportunity operational scope.",
    };
  }

  return { ok: true, client };
}

export interface ResolvedCommercialClient {
  id: string | null;
  name: string | null;
  type: "PROSPECT" | "EXISTING" | "UNLINKED";
  isLinked: boolean;
}

export function resolveCommercialClientFields(
  caseRecord: {
    prospectClientId?: string | null;
    prospectClient?: { id?: string; name?: string | null } | null;
    existingClientId?: string | null;
    existingClient?: { id?: string; name?: string | null; operationType?: string | null; isActive?: boolean } | null;
  } | null | undefined
): {
  resolvedClient: ResolvedCommercialClient;
  clientDisplayName: string;
} {
  if (!caseRecord) {
    return {
      resolvedClient: { id: null, name: null, type: "UNLINKED", isLinked: false },
      clientDisplayName: UNLINKED_CLIENT_LABEL,
    };
  }

  if (caseRecord.prospectClient?.name) {
    return {
      resolvedClient: {
        id: caseRecord.prospectClient.id || caseRecord.prospectClientId || null,
        name: caseRecord.prospectClient.name,
        type: "PROSPECT",
        isLinked: true,
      },
      clientDisplayName: caseRecord.prospectClient.name,
    };
  }

  if (caseRecord.existingClient?.name) {
    return {
      resolvedClient: {
        id: caseRecord.existingClient.id || caseRecord.existingClientId || null,
        name: caseRecord.existingClient.name,
        type: "EXISTING",
        isLinked: true,
      },
      clientDisplayName: caseRecord.existingClient.name,
    };
  }

  return {
    resolvedClient: { id: null, name: null, type: "UNLINKED", isLinked: false },
    clientDisplayName: UNLINKED_CLIENT_LABEL,
  };
}

/**
 * Batch-resolves ManpowerClient records for PreContractCase.existingClientId (zero N+1 queries)
 * and attaches `existingClient`, `resolvedClient`, and `clientDisplayName`.
 */
export async function enrichCasesWithClientInfo<T extends Record<string, any>>(
  cases: T[]
): Promise<Array<T & { existingClient: any; resolvedClient: ResolvedCommercialClient; clientDisplayName: string }>> {
  if (!Array.isArray(cases) || cases.length === 0) return [];

  const existingIds = Array.from(
    new Set(
      cases
        .map((c) => c?.existingClientId)
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    )
  );

  const clientById = new Map<string, { id: string; name: string; operationType: string; isActive: boolean }>();
  if (existingIds.length > 0) {
    const clients = await prisma.manpowerClient.findMany({
      where: { id: { in: existingIds } },
      select: { id: true, name: true, operationType: true, isActive: true },
    });
    for (const c of clients) {
      clientById.set(c.id, c);
    }
  }

  return cases.map((c) => {
    const existingClient = c?.existingClientId ? clientById.get(c.existingClientId) || null : null;
    const { resolvedClient, clientDisplayName } = resolveCommercialClientFields({
      ...c,
      existingClient,
    });
    return {
      ...c,
      existingClient,
      resolvedClient,
      clientDisplayName,
    };
  });
}

export async function enrichCaseWithClientInfo<T extends Record<string, any> | null | undefined>(
  caseRecord: T
): Promise<any> {
  if (!caseRecord) return caseRecord;
  const [enriched] = await enrichCasesWithClientInfo([caseRecord]);
  return enriched;
}
