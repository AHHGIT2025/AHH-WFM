"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Badge, Button, Card, Input, Modal } from "@ahh-wfm/ui/src";

interface EmployeeComplianceTabProps {
  employeeId: string;
  companyId?: string | null;
  operationType?: string | null;
}

function getStatusVariant(status: string): "success" | "error" | "warning" | "pending" | "info" | "workflow" | "neutral" {
  switch (status) {
    case "VERIFIED":
      return "success";
    case "REJECTED":
    case "EXPIRED":
    case "REVOKED":
      return "error";
    case "REQUIRES_REVERIFICATION":
    case "EXPIRING_SOON":
      return "warning";
    case "UNDER_REVIEW":
      return "workflow";
    case "PENDING_VERIFICATION":
    case "PENDING_REVIEW":
      return "pending";
    default:
      return "neutral";
  }
}

export function EmployeeComplianceTab({
  employeeId,
  companyId,
  operationType = "FACILITY_MANAGEMENT",
}: EmployeeComplianceTabProps) {
  const [data, setData] = useState<any>(null);
  const [docTypes, setDocTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedDocTypeId, setSelectedDocTypeId] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [compRes, dtRes] = await Promise.all([
        fetch(`/api/v1/compliance/employees/${encodeURIComponent(employeeId)}/documents`),
        fetch(
          `/api/v1/compliance/document-types?operationType=${encodeURIComponent(
            operationType || "FACILITY_MANAGEMENT"
          )}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`
        ),
      ]);
      if (!compRes.ok) {
        const body = await compRes.json().catch(() => ({}));
        throw new Error(body.error || "Unable to load compliance records");
      }
      const compJson = await compRes.json();
      setData(compJson);
      if (dtRes.ok) {
        const dtJson = await dtRes.json();
        setDocTypes(dtJson.documentTypes || []);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to load compliance records");
    } finally {
      setLoading(false);
    }
  }, [employeeId, companyId, operationType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitVerification = async () => {
    setActionBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/compliance/employees/${encodeURIComponent(employeeId)}/verification/submit`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Submit failed");
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Failed to submit for verification");
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDocTypeId || !uploadFile) {
      setUploadError("Please select a document type and file (PDF, JPEG, or PNG, max 5 MB).");
      return;
    }
    setActionBusy(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("documentTypeId", selectedDocTypeId);
      fd.append("file", uploadFile);
      if (documentNumber) fd.append("documentNumber", documentNumber);
      if (issuingAuthority) fd.append("issuingAuthority", issuingAuthority);
      if (issueDate) fd.append("issueDate", issueDate);
      if (expiryDate) fd.append("expiryDate", expiryDate);

      const res = await fetch(
        `/api/v1/compliance/employees/${encodeURIComponent(employeeId)}/documents`,
        { method: "POST", body: fd }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Upload failed");

      setUploadOpen(false);
      setSelectedDocTypeId("");
      setDocumentNumber("");
      setIssuingAuthority("");
      setIssueDate("");
      setExpiryDate("");
      setUploadFile(null);
      await loadData();
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload document");
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-xs text-on-surface-variant">Loading employee compliance records...</div>;
  }

  if (error && !data) {
    return (
      <div className="p-6">
        <Card className="p-4 border border-status-error/30 bg-status-error/5 text-xs text-status-error">
          {error}
        </Card>
      </div>
    );
  }

  const emp = data?.employee;
  const status = emp?.verificationStatus || "REGISTERED";
  const canSubmit = ["REGISTERED", "REJECTED", "EXPIRED", "REQUIRES_REVERIFICATION"].includes(status);

  return (
    <div className="space-y-4 p-1">
      {error && (
        <div className="p-3 rounded-lg border border-status-error/30 bg-status-error/10 text-xs text-status-error">
          {error}
        </div>
      )}

      {/* Verification Status Banner */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-on-surface">Verification Status:</span>
            <Badge variant={getStatusVariant(status)}>{status}</Badge>
            <Badge variant="info">STAGE 1 · OBSERVE</Badge>
          </div>
          <div className="text-xs text-on-surface-variant">
            QID: <span className="font-mono font-semibold">{emp?.qidNumber || "Not Provided"}</span>
            {emp?.qidExpiryDate && (
              <span> · Expires: {String(emp.qidExpiryDate).slice(0, 10)}</span>
            )}
          </div>
          {emp?.verificationRemarks && (
            <div className="text-xs text-on-surface-variant">Remarks: {emp.verificationRemarks}</div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setUploadOpen(true)}>
            Upload Document
          </Button>
          <Button
            variant="workflow"
            size="sm"
            disabled={!canSubmit || actionBusy}
            onClick={handleSubmitVerification}
          >
            Submit for Verification
          </Button>
        </div>
      </Card>

      {/* Documents Table */}
      <Card className="p-4 space-y-3">
        <h4 className="text-xs font-bold uppercase text-primary">Compliance Documents</h4>
        {(!data?.documents || data.documents.length === 0) ? (
          <p className="text-xs text-on-surface-variant">No compliance documents uploaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3">Document Type</th>
                  <th className="py-2 pr-3">Number</th>
                  <th className="py-2 pr-3">Expiry</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">File</th>
                </tr>
              </thead>
              <tbody>
                {data.documents.map((doc: any) => (
                  <tr key={doc.id} className="border-b border-outline-variant/50">
                    <td className="py-2 pr-3 font-medium">
                      {doc.documentType?.name || doc.documentTypeId}
                      <span className="ml-1 text-[10px] text-on-surface-variant">
                        ({doc.documentType?.code})
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono">{doc.documentNumber || "—"}</td>
                    <td className="py-2 pr-3">
                      {doc.expiryDate ? String(doc.expiryDate).slice(0, 10) : "N/A"}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge variant={getStatusVariant(doc.status)}>{doc.status}</Badge>
                    </td>
                    <td className="py-2 text-right">
                      <a
                        href={doc.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary font-semibold hover:underline"
                      >
                        Download
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Verification History */}
      <Card className="p-4 space-y-2">
        <h4 className="text-xs font-bold uppercase text-primary">Verification Audit Trail</h4>
        {(!data?.history || data.history.length === 0) ? (
          <p className="text-xs text-on-surface-variant">No verification transitions recorded yet.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {data.history.map((h: any) => (
              <li
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-1.5"
              >
                <div>
                  <span className="font-semibold">{h.action}</span>:{" "}
                  <span>{h.fromStatus || "NONE"}</span> →{" "}
                  <Badge variant={getStatusVariant(h.toStatus)}>{h.toStatus}</Badge>
                  {h.remarks && <span className="ml-2 text-on-surface-variant">({h.remarks})</span>}
                </div>
                <span className="text-[11px] text-on-surface-variant">
                  {h.actedByName || h.actedById || "System"} · {String(h.createdAt).slice(0, 16).replace("T", " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Upload Modal */}
      {uploadOpen && (
        <Modal isOpen={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Compliance Document">
          <form onSubmit={handleUpload} className="space-y-3">
            {uploadError && (
              <div className="p-2.5 rounded border border-status-error/30 bg-status-error/10 text-xs text-status-error">
                {uploadError}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold block mb-1">Document Type *</label>
              <select
                value={selectedDocTypeId}
                onChange={(e) => setSelectedDocTypeId(e.target.value)}
                required
                className="w-full h-9 rounded-md border border-outline-variant px-3 bg-surface text-xs"
              >
                <option value="">Select document type...</option>
                {docTypes.map((dt) => (
                  <option key={dt.id} value={dt.id}>
                    {dt.name} ({dt.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">Document Number</label>
                <Input
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Optional ID / Cert #"
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1">Issuing Authority</label>
                <Input
                  value={issuingAuthority}
                  onChange={(e) => setIssuingAuthority(e.target.value)}
                  placeholder="Configurable issuing body"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">Issue Date</label>
                <Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1">Expiry Date</label>
                <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">File (PDF / JPEG / PNG, max 5 MB) *</label>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                required
                className="w-full text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={actionBusy}>
                {actionBusy ? "Uploading..." : "Upload"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
