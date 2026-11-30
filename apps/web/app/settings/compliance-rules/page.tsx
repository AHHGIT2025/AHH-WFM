"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Badge, Button, Card, Input } from "@ahh-wfm/ui/src";

export default function ComplianceRulesSettingsPage() {
  const [tab, setTab] = useState<"catalog" | "rules" | "observe">("catalog");
  const [docTypes, setDocTypes] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [observeSummary, setObserveSummary] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Quick-add document type form
  const [companyId, setCompanyId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("IDENTITY");
  const [issuingAuthority, setIssuingAuthority] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dtRes, rRes, obsRes] = await Promise.all([
        fetch("/api/v1/compliance/document-types?operationType=FACILITY_MANAGEMENT"),
        fetch("/api/v1/compliance/rules?operationType=FACILITY_MANAGEMENT"),
        fetch("/api/v1/compliance/observe-summary?operationType=FACILITY_MANAGEMENT"),
      ]);
      if (dtRes.ok) setDocTypes((await dtRes.json()).documentTypes || []);
      if (rRes.ok) setRules((await rRes.json()).rules || []);
      if (obsRes.ok) setObserveSummary(await obsRes.json());
    } catch (e: any) {
      setError(e?.message || "Failed to load compliance settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateDocType = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch("/api/v1/compliance/document-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          operationType: "FACILITY_MANAGEMENT",
          code,
          name,
          category,
          issuingAuthority: issuingAuthority || null,
          isMandatoryLegal: code.trim().toUpperCase() === "QID",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to create document type");
      setCode("");
      setName("");
      setIssuingAuthority("");
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Failed to create document type");
    }
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-on-surface">Compliance Rules & Document Catalogue</h1>
          <p className="text-xs text-on-surface-variant">
            Configure QID, F&B, COSH, Hospitality, and Client/Site compliance requirements (FM-1A · STAGE 1 OBSERVE)
          </p>
        </div>
        <Badge variant="info">STAGE 1 · OBSERVE (Hard Blocking Locked)</Badge>
      </div>

      {error && (
        <Card className="p-3 border border-status-error/30 bg-status-error/10 text-xs text-status-error">
          {error}
        </Card>
      )}

      <div className="flex items-center gap-2 border-b border-outline-variant">
        {(["catalog", "rules", "observe"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-bold border-b-2 uppercase ${
              tab === t
                ? "border-primary text-primary"
                : "border-transparent text-on-surface-variant"
            }`}
          >
            {t === "catalog"
              ? `Document Catalogue (${docTypes.length})`
              : t === "rules"
                ? `Requirement Matrix (${rules.length})`
                : "OBSERVE Readiness Summary"}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-xs text-on-surface-variant">Loading compliance configuration...</div>
      ) : tab === "catalog" ? (
        <div className="space-y-4">
          <Card className="p-4">
            <h3 className="text-xs font-bold uppercase text-primary mb-3">Add Document Type</h3>
            <form onSubmit={handleCreateDocType} className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <Input
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                placeholder="Company ID (e.g. COMP-001)"
                required
              />
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Code (QID, FB_HYGIENE, COSH_CERT)"
                required
              />
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Document Name"
                required
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 rounded-md border border-outline-variant px-3 bg-surface text-xs"
              >
                <option value="IDENTITY">IDENTITY</option>
                <option value="FOOD_SAFETY">FOOD_SAFETY</option>
                <option value="HSE_COSH">HSE_COSH</option>
                <option value="HOSPITALITY">HOSPITALITY</option>
                <option value="OTHER">OTHER</option>
              </select>
              <Button type="submit" variant="primary" size="sm">
                Add Type
              </Button>
            </form>
          </Card>

          <Card className="p-4 overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Issuing Authority</th>
                  <th className="py-2 pr-3">Legal Mandatory</th>
                </tr>
              </thead>
              <tbody>
                {docTypes.map((dt) => (
                  <tr key={dt.id} className="border-b border-outline-variant/50">
                    <td className="py-2 pr-3 font-mono font-semibold">{dt.code}</td>
                    <td className="py-2 pr-3">{dt.name}</td>
                    <td className="py-2 pr-3">{dt.category}</td>
                    <td className="py-2 pr-3">{dt.issuingAuthority || "Configurable"}</td>
                    <td className="py-2 pr-3">
                      <Badge variant={dt.isMandatoryLegal ? "error" : "neutral"}>
                        {dt.isMandatoryLegal ? "Mandatory" : "Rule-Scoped"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      ) : tab === "rules" ? (
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant">
                <th className="py-2 pr-3">Document</th>
                <th className="py-2 pr-3">Scope</th>
                <th className="py-2 pr-3">Category / Role / Site</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className="border-b border-outline-variant/50">
                  <td className="py-2 pr-3 font-medium">{r.documentType?.name}</td>
                  <td className="py-2 pr-3">{r.scopeType}</td>
                  <td className="py-2 pr-3">
                    {r.manpowerCategory?.name || r.designation || r.site?.name || r.sectorCode || "All"}
                  </td>
                  <td className="py-2 pr-3">{r.enforcementMode}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={r.isActive ? "success" : "neutral"}>
                      {r.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap gap-3 text-xs">
            <Badge variant="info">Stage: {observeSummary?.stage || "OBSERVE"}</Badge>
            <Badge variant="neutral">Evaluated: {observeSummary?.evaluatedCount || 0}</Badge>
            <Badge variant="success">Compliant: {observeSummary?.compliantCount || 0}</Badge>
            <Badge variant="warning">With Gaps: {observeSummary?.withGapsCount || 0}</Badge>
            <Badge variant="error">
              Would Block in ENFORCE: {observeSummary?.wouldBlockInEnforceCount || 0}
            </Badge>
          </div>
          <p className="text-xs text-on-surface-variant">
            {observeSummary?.note ||
              "STAGE 1 OBSERVE reports compliance readiness gaps without blocking scheduling or publishing."}
          </p>
        </Card>
      )}
    </div>
  );
}
