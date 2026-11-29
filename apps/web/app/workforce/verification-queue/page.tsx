"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Badge, Button, Card, Input } from "@ahh-wfm/ui/src";

export default function EmployeeVerificationQueuePage() {
  const [activeTab, setActiveTab] = useState<"queue" | "expiring">("queue");
  const [queueItems, setQueueItems] = useState<any[]>([]);
  const [expiringData, setExpiringData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remarksByEmployee, setRemarksByEmployee] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, eRes] = await Promise.all([
        fetch("/api/v1/compliance/verification/queue?operationType=FACILITY_MANAGEMENT"),
        fetch("/api/v1/compliance/expiring?operationType=FACILITY_MANAGEMENT"),
      ]);
      if (qRes.ok) {
        const qJson = await qRes.json();
        setQueueItems(qJson.items || []);
      } else {
        const b = await qRes.json().catch(() => ({}));
        setError(b.error || "Unable to load verification queue");
      }
      if (eRes.ok) {
        setExpiringData(await eRes.json());
      }
    } catch (e: any) {
      setError(e?.message || "Failed to load compliance queue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runAction = async (
    employeeId: string,
    action: "start-review" | "verify" | "return" | "reject"
  ) => {
    setBusyId(employeeId);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/compliance/employees/${encodeURIComponent(employeeId)}/verification/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ remarks: remarksByEmployee[employeeId] || "" }),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Action '${action}' failed`);
      await loadAll();
    } catch (e: any) {
      setError(e?.message || "Verification action failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-on-surface">Employee Verification Queue</h1>
          <p className="text-xs text-on-surface-variant">
            FM-1A Maker/Checker Compliance Verification (7-State Workflow · Strict SoD · STAGE 1 OBSERVE)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info">STAGE 1 · OBSERVE</Badge>
          <Button variant="secondary" size="sm" onClick={loadAll}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Card className="p-3 border border-status-error/30 bg-status-error/10 text-xs text-status-error">
          {error}
        </Card>
      )}

      <div className="flex items-center gap-2 border-b border-outline-variant">
        <button
          onClick={() => setActiveTab("queue")}
          className={`px-4 py-2 text-xs font-bold border-b-2 ${
            activeTab === "queue"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-variant"
          }`}
        >
          Verification Queue ({queueItems.length})
        </button>
        <button
          onClick={() => setActiveTab("expiring")}
          className={`px-4 py-2 text-xs font-bold border-b-2 ${
            activeTab === "expiring"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-variant"
          }`}
        >
          Expiring & Expired Documents ({expiringData?.items?.length || 0})
        </button>
      </div>

      {loading ? (
        <div className="text-xs text-on-surface-variant">Loading verification queue...</div>
      ) : activeTab === "queue" ? (
        <div className="space-y-3">
          {queueItems.length === 0 ? (
            <Card className="p-6 text-xs text-on-surface-variant">
              No employees are currently awaiting verification.
            </Card>
          ) : (
            queueItems.map((item) => (
              <Card key={item.employeeId} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-on-surface">
                      {item.name}{" "}
                      <span className="text-xs font-mono text-on-surface-variant">
                        ({item.employeeId})
                      </span>
                    </div>
                    <div className="text-xs text-on-surface-variant">
                      QID: <span className="font-mono">{item.qidNumber || "Missing"}</span>
                      {item.qidExpiryDate && ` · Exp: ${String(item.qidExpiryDate).slice(0, 10)}`}
                      {" · "}Docs: {item.verifiedDocumentCount}/{item.documentCount} verified
                    </div>
                  </div>
                  <Badge variant={item.verificationStatus === "UNDER_REVIEW" ? "workflow" : "pending"}>
                    {item.verificationStatus}
                  </Badge>
                </div>

                {item.sodSelfBlocked && (
                  <div className="text-xs text-status-warning font-medium">
                    Maker/Checker SoD: You cannot review or verify your own submission or record.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={remarksByEmployee[item.employeeId] || ""}
                    onChange={(e) =>
                      setRemarksByEmployee((prev) => ({
                        ...prev,
                        [item.employeeId]: e.target.value,
                      }))
                    }
                    placeholder="Verification / rejection / return remarks..."
                    className="max-w-md text-xs"
                  />
                  {item.verificationStatus === "PENDING_VERIFICATION" && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={item.sodSelfBlocked || busyId === item.employeeId}
                      onClick={() => runAction(item.employeeId, "start-review")}
                    >
                      Claim / Start Review
                    </Button>
                  )}
                  {item.verificationStatus === "UNDER_REVIEW" && (
                    <Button
                      variant="success"
                      size="sm"
                      disabled={item.sodSelfBlocked || busyId === item.employeeId}
                      onClick={() => runAction(item.employeeId, "verify")}
                    >
                      Approve & Verify
                    </Button>
                  )}
                  <Button
                    variant="warning"
                    size="sm"
                    disabled={item.sodSelfBlocked || busyId === item.employeeId}
                    onClick={() => runAction(item.employeeId, "return")}
                  >
                    Return
                  </Button>
                  <Button
                    variant="error"
                    size="sm"
                    disabled={item.sodSelfBlocked || busyId === item.employeeId}
                    onClick={() => runAction(item.employeeId, "reject")}
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      ) : (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="error">Expired: {expiringData?.buckets?.EXPIRED || 0}</Badge>
            <Badge variant="warning">Expiring ≤ 7d: {expiringData?.buckets?.EXPIRING_7D || 0}</Badge>
            <Badge variant="pending">Expiring ≤ 30d: {expiringData?.buckets?.EXPIRING_30D || 0}</Badge>
            <Badge variant="success">Valid: {expiringData?.buckets?.VALID || 0}</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Document</th>
                  <th className="py-2 pr-3">Expiry Date</th>
                  <th className="py-2 pr-3">Bucket</th>
                </tr>
              </thead>
              <tbody>
                {(expiringData?.items || []).map((row: any) => (
                  <tr key={row.id} className="border-b border-outline-variant/50">
                    <td className="py-2 pr-3 font-medium">{row.employeeName}</td>
                    <td className="py-2 pr-3">{row.documentType?.name}</td>
                    <td className="py-2 pr-3">{String(row.expiryDate).slice(0, 10)}</td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          row.bucket === "EXPIRED"
                            ? "error"
                            : row.bucket === "VALID"
                              ? "success"
                              : "warning"
                        }
                      >
                        {row.bucket}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
