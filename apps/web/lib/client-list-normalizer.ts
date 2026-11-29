/**
 * Client-safe normalizer for client list API responses.
 * Handles both bare JSON arrays (e.g. GET /api/v1/manpower/security-guarding/clients)
 * and wrapped payloads ({ existingClients }, { clients }, { data }).
 */
export function normalizeClientListResponse<T = any>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.existingClients)) return obj.existingClients as T[];
    if (Array.isArray(obj.clients)) return obj.clients as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
  }
  return [];
}
