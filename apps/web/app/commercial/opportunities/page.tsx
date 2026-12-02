"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Card, Badge, Button, Input } from "@ahh-wfm/ui/src";
import { canSubmitOpportunity, canApproveOpportunity } from "../../../lib/opportunity-workflow-helpers";
import { normalizeClientListResponse } from "../../../lib/client-list-normalizer";
import { hasPermission, isAdminUser } from "../../../lib/permissions";
import CommercialActivityFeedPanel from "../../../components/commercial/CommercialActivityFeedPanel";

interface CompanyOption {
  id: string;
  companyCode?: string;
  companyName?: string;
  name?: string;
  isActive?: boolean;
}

interface ProspectClient {
  id: string;
  name: string;
  crNumber: string | null;
  companyId?: string | null;
}

interface OpportunityCase {
  id: string;
  title: string;
  companyId: string | null;
  operationType: string | null;
  businessOutcome: string | null;
  lifecycle: "DRAFT" | "IN_WORKFLOW" | "COMPLETED" | "CANCELLED";
  prospectClientId: string | null;
  prospectClient: ProspectClient | null;
  existingClientId?: string | null;
  existingClient?: { id: string; name: string } | null;
  clientDisplayName?: string;
  createdBy: string;
  createdAt: string;
  surveys: Array<{ id: string; lifecycle: string }>;
}

export default function OpportunitiesPage() {
  const { data: session } = useSession();
  const user = session?.user as any;

  const [cases, setCases] = useState<OpportunityCase[]>([]);
  const [prospects, setProspects] = useState<ProspectClient[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & View State
  const [search, setSearch] = useState<string>("");
  const [lifecycleFilter, setLifecycleFilter] = useState<string>("ALL");
  const [viewMode, setViewMode] = useState<"KANBAN" | "TABLE">("KANBAN");

  // Create Opportunity Modal State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [selectedProspectId, setSelectedProspectId] = useState<string>("");
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [companyOptions, setCompanyOptions] = useState<CompanyOption[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState<boolean>(false);
  const [operationType, setOperationType] = useState<string>("SECURITY_GUARDING");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const requiresExplicitCompany = Boolean(
    user &&
      (isAdminUser(user) ||
        hasPermission(user, "manpower.admin.full_access") ||
        hasPermission(user, "commercial.commandCenter.crossCompany"))
  );

  useEffect(() => {
    if (!showCreateModal || !requiresExplicitCompany) return;
    let cancelled = false;
    setCompaniesLoading(true);
    fetch("/api/v1/masters/companies")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load Company Master"))))
      .then((json) => {
        if (cancelled) return;
        const rows: CompanyOption[] = Array.isArray(json)
          ? json
          : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.records)
              ? json.records
              : [];
        setCompanyOptions(rows.filter((c) => c && c.id && c.isActive !== false));
      })
      .catch(() => {
        if (!cancelled) setCompanyOptions([]);
      })
      .finally(() => {
        if (!cancelled) setCompaniesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, requiresExplicitCompany]);

  // Workflow Action & Detail Modal State
  const [selectedCase, setSelectedCase] = useState<OpportunityCase | null>(null);
  const [detailCase, setDetailCase] = useState<OpportunityCase | null>(null);
  const handledDeepLinkRef = useRef<string | null>(null);
  const [linkClientMode, setLinkClientMode] = useState<"PROSPECT" | "EXISTING">("PROSPECT");
  const [linkProspectId, setLinkProspectId] = useState<string>("");
  const [linkExistingClientId, setLinkExistingClientId] = useState<string>("");
  const [existingClients, setExistingClients] = useState<Array<{ id: string; name: string; operationType?: string; isActive?: boolean }>>([]);
  const [existingClientsRestrictedReason, setExistingClientsRestrictedReason] = useState<string | null>(null);
  const [eligibleProspects, setEligibleProspects] = useState<Array<{ id: string; name: string; duplicateCheckStatus?: string }>>([]);
  const [pendingProspectCount, setPendingProspectCount] = useState<number>(0);
  const [clientOptionsLoading, setClientOptionsLoading] = useState<boolean>(false);
  const [clientOptionsError, setClientOptionsError] = useState<string | null>(null);
  const [linkingClient, setLinkingClient] = useState<boolean>(false);
  const [linkClientError, setLinkClientError] = useState<string | null>(null);
  const [linkClientSuccess, setLinkClientSuccess] = useState<string | null>(null);
  const [showWorkflowModal, setShowWorkflowModal] = useState<boolean>(false);
  const [workflowAction, setWorkflowAction] = useState<"SUBMIT" | "APPROVE" | "REJECT" | "RETURN">("SUBMIT");
  const [workflowRemarks, setWorkflowRemarks] = useState<string>("");
  const [workflowExecuting, setWorkflowExecuting] = useState<boolean>(false);
  const [workflowError, setWorkflowError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch cases
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (lifecycleFilter && lifecycleFilter !== "ALL") params.set("lifecycle", lifecycleFilter);

      const [resCases, resProspects] = await Promise.all([
        fetch(`/api/v1/commercial/opportunities?${params.toString()}`),
        fetch(`/api/v1/commercial/crm`)
      ]);

      if (!resCases.ok) throw new Error("Failed to fetch commercial deal opportunities");

      const dataCases = await resCases.json();
      const loadedCases: OpportunityCase[] = dataCases.cases || [];
      setCases(loadedCases);

      if (typeof window !== "undefined") {
        const deepLinkId = new URLSearchParams(window.location.search).get("id");
        if (deepLinkId && handledDeepLinkRef.current !== deepLinkId) {
          handledDeepLinkRef.current = deepLinkId;
          const target = loadedCases.find((c) => c.id === deepLinkId);
          if (target) {
            setDetailCase(target);
          } else {
            setDetailCase(null);
            setError("Requested opportunity record was not found or you do not have permission to view it.");
          }
        }
      }

      if (resProspects.ok) {
        const dataProspects = await resProspects.json();
        setProspects(dataProspects.prospects || []);
      }
    } catch (err: any) {
      setError(err.message || "Error loading commercial deal opportunities");
    } finally {
      setLoading(false);
    }
  }, [search, lifecycleFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!detailCase) return;
    setLinkClientError(null);
    setLinkClientSuccess(null);
    setLinkProspectId(detailCase.prospectClientId || "");
    setLinkExistingClientId(detailCase.existingClientId || "");
    setLinkClientMode(detailCase.existingClientId ? "EXISTING" : "PROSPECT");

    const op = (detailCase.operationType || "SECURITY_GUARDING").toUpperCase();
    const qs = new URLSearchParams({ operationType: op });
    if (detailCase.companyId) qs.set("companyId", detailCase.companyId);

    setClientOptionsLoading(true);
    setClientOptionsError(null);
    fetch(`/api/v1/commercial/opportunities/client-options?${qs.toString()}`)
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) {
          const errJson = await r.json().catch(() => ({}));
          throw new Error(errJson.error || "Access denied: You do not have permission to load client options.");
        }
        if (!r.ok) {
          const errJson = await r.json().catch(() => ({}));
          throw new Error(errJson.error || `Failed to load client options (HTTP ${r.status}).`);
        }
        return r.json();
      })
      .then((json) => {
        const clientsList = normalizeClientListResponse<any>(json);
        setExistingClients(clientsList.filter((c: any) => c && c.isActive !== false));
        setExistingClientsRestrictedReason(
          typeof json?.existingClientsRestrictedReason === "string" ? json.existingClientsRestrictedReason : null
        );
        const prospectsList = Array.isArray(json?.prospects) ? json.prospects : [];
        setEligibleProspects(prospectsList);
        setPendingProspectCount(typeof json?.pendingProspectCount === "number" ? json.pendingProspectCount : 0);
      })
      .catch((err: any) => {
        setExistingClients([]);
        setExistingClientsRestrictedReason(null);
        setEligibleProspects([]);
        setPendingProspectCount(0);
        setClientOptionsError(err.message || "Failed to load client options.");
      })
      .finally(() => {
        setClientOptionsLoading(false);
      });
  }, [detailCase?.id]);

  const handleSaveClientLink = async () => {
    if (!detailCase) return;
    setLinkingClient(true);
    setLinkClientError(null);
    setLinkClientSuccess(null);
    try {
      const payload =
        linkClientMode === "PROSPECT"
          ? { id: detailCase.id, prospectClientId: linkProspectId || null, existingClientId: null }
          : { id: detailCase.id, prospectClientId: null, existingClientId: linkExistingClientId || null };

      if (!payload.prospectClientId && !payload.existingClientId) {
        setLinkClientError("Please select a verified Prospect or an Existing Client Master.");
        setLinkingClient(false);
        return;
      }

      const res = await fetch("/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to link client to opportunity.");
      }

      const updatedCase = json.case;
      if (updatedCase) {
        setDetailCase((prev) => (prev ? { ...prev, ...updatedCase } : updatedCase));
        setCases((prev) => prev.map((c) => (c.id === updatedCase.id ? { ...c, ...updatedCase } : c)));
      }
      setLinkClientSuccess("Client linked successfully. Opportunity, Costing, and Proposal views updated.");
    } catch (err: any) {
      setLinkClientError(err.message || "Failed to link client.");
    } finally {
      setLinkingClient(false);
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    if (requiresExplicitCompany && !selectedCompanyId) {
      setCreateError("Please select an owning Company before creating an opportunity.");
      return;
    }

    setSubmitting(true);
    setCreateError(null);
    try {
      const payload: Record<string, any> = {
        title: newTitle.trim(),
        prospectClientId: selectedProspectId || null,
        operationType,
      };
      if (requiresExplicitCompany) {
        payload.companyId = selectedCompanyId;
      } else if (user?.companyId) {
        payload.companyId = user.companyId;
      }

      const res = await fetch("/api/v1/commercial/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to create opportunity");
      }

      setNewTitle("");
      setSelectedProspectId("");
      setSelectedCompanyId("");
      setCreateError(null);
      setShowCreateModal(false);
      fetchData();
    } catch (err: any) {
      setCreateError(err.message || "Failed to create opportunity");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;

    setWorkflowExecuting(true);
    setWorkflowError(null);
    try {
      const res = await fetch(`/api/v1/commercial/opportunities/${selectedCase.id}/workflow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: workflowAction,
          remarks: workflowRemarks
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to execute workflow action");
      }

      setShowWorkflowModal(false);
      setSelectedCase(null);
      setDetailCase(null);
      setWorkflowRemarks("");
      setWorkflowError(null);
      fetchData();
    } catch (err: any) {
      setWorkflowError(err.message || "Failed to execute workflow action");
    } finally {
      setWorkflowExecuting(false);
    }
  };

  const openWorkflowModal = (c: OpportunityCase, action: "SUBMIT" | "APPROVE" | "REJECT" | "RETURN") => {
    setSelectedCase(c);
    setWorkflowAction(action);
    setWorkflowRemarks("");
    setWorkflowError(null);
    setWorkflowExecuting(false);
    setShowWorkflowModal(true);
  };

  const getLifecycleBadge = (lifecycle: string) => {
    switch (lifecycle) {
      case "DRAFT":
        return <Badge variant="neutral" className="bg-surface-container-high text-on-surface-variant">DRAFT</Badge>;
      case "IN_WORKFLOW":
        return <Badge variant="warning" className="bg-status-warning/10 text-status-warning border-status-warning/30 font-bold">IN WORKFLOW</Badge>;
      case "COMPLETED":
        return <Badge variant="success" className="bg-status-success/10 text-status-success border-status-success/30 font-bold">COMPLETED (WON)</Badge>;
      case "CANCELLED":
        return <Badge variant="error" className="bg-status-error/10 text-status-error border-status-error/30">CANCELLED</Badge>;
      default:
        return <Badge variant="neutral">{lifecycle}</Badge>;
    }
  };

  const pipelineStages: Array<{ key: "DRAFT" | "IN_WORKFLOW" | "COMPLETED" | "CANCELLED"; label: string; color: string }> = [
    { key: "DRAFT", label: "Intake & Draft Deals", color: "border-on-surface-variant/30 text-on-surface-variant" },
    { key: "IN_WORKFLOW", label: "Workflow Approval", color: "border-status-warning text-status-warning" },
    { key: "COMPLETED", label: "Won / Approved", color: "border-status-success text-status-success" },
    { key: "CANCELLED", label: "Closed / Lost", color: "border-status-error text-status-error" }
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-1">
            <Link href="/commercial/dashboard" className="hover:underline flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px]">space_dashboard</span>
              Commercial Workspace
            </Link>
            <span>/</span>
            <span className="text-on-surface font-semibold">Opportunities</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">lightbulb</span>
              Commercial Deal Opportunities & Pipeline
            </h1>
            <Badge variant="secondary" className="bg-secondary/10 text-secondary border-secondary/30">
              Milestone CL-1
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-surface-container-high rounded-lg p-0.5 border border-outline-variant">
            <button
              onClick={() => setViewMode("KANBAN")}
              className={`px-3 py-1 text-xs font-bold rounded-md transition-colors flex items-center gap-1 ${
                viewMode === "KANBAN" ? "bg-surface-container-lowest text-secondary shadow-sm" : "text-on-surface-variant"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">view_kanban</span>
              Kanban
            </button>
            <button
              onClick={() => setViewMode("TABLE")}
              className={`px-3 py-1 text-xs font-bold rounded-md transition-colors flex items-center gap-1 ${
                viewMode === "TABLE" ? "bg-surface-container-lowest text-secondary shadow-sm" : "text-on-surface-variant"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">table_chart</span>
              Table
            </button>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">add_circle</span>
            New Commercial Deal
          </Button>

          <Link href="/commercial/surveys">
            <Button variant="secondary" size="sm" className="inline-flex items-center gap-1 text-xs">
              <span>Site Surveys</span>
              <span className="material-symbols-outlined text-[16px]">assignment</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 border-l-4 border-l-secondary bg-surface-container-low space-y-1">
          <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">Total Pipeline Deals</span>
          <div className="text-2xl font-extrabold text-on-surface">{cases.length}</div>
          <p className="text-[11px] text-on-surface-variant">Active commercial opportunities</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-status-warning bg-surface-container-low space-y-1">
          <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">In Workflow</span>
          <div className="text-2xl font-extrabold text-status-warning">
            {cases.filter((c) => c.lifecycle === "IN_WORKFLOW").length}
          </div>
          <p className="text-[11px] text-on-surface-variant">Under governance approval</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-status-success bg-surface-container-low space-y-1">
          <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">Approved / Won</span>
          <div className="text-2xl font-extrabold text-status-success">
            {cases.filter((c) => c.lifecycle === "COMPLETED").length}
          </div>
          <p className="text-[11px] text-on-surface-variant">Ready for Site Survey & Costing</p>
        </Card>

        <Card className="p-4 border-l-4 border-l-status-error bg-surface-container-low space-y-1">
          <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">Closed / Lost</span>
          <div className="text-2xl font-extrabold text-status-error">
            {cases.filter((c) => c.lifecycle === "CANCELLED").length}
          </div>
          <p className="text-[11px] text-on-surface-variant">Cancelled deal opportunities</p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="bg-surface-container-low p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Search Deals</label>
            <Input
              type="text"
              placeholder="Search by deal title or client name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Lifecycle Stage</label>
            <select
              value={lifecycleFilter}
              onChange={(e) => setLifecycleFilter(e.target.value)}
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-on-surface focus:outline-none"
            >
              <option value="ALL">All Pipeline Stages</option>
              <option value="DRAFT">Draft</option>
              <option value="IN_WORKFLOW">In Workflow</option>
              <option value="COMPLETED">Completed (Won)</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>
      </Card>

      {error && (
        <Card className="bg-status-error/10 border border-status-error/30 p-3 text-xs text-status-error">
          {error}
        </Card>
      )}

      {/* Mode 1: Interactive Kanban Board */}
      {viewMode === "KANBAN" && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {pipelineStages.map((stage) => {
            const stageCases = cases.filter((c) => c.lifecycle === stage.key);

            return (
              <div key={stage.key} className="space-y-3">
                <div className={`p-3 rounded-lg border-l-4 bg-surface-container-low flex items-center justify-between ${stage.color}`}>
                  <span className="text-xs font-bold uppercase tracking-wider">{stage.label}</span>
                  <Badge variant="secondary" className="bg-surface-container-high text-on-surface font-extrabold">
                    {stageCases.length}
                  </Badge>
                </div>

                <div className="space-y-3 min-h-[400px]">
                  {stageCases.length === 0 ? (
                    <Card className="p-4 text-center bg-surface-container-low text-on-surface-variant text-xs italic">
                      No deals in this stage.
                    </Card>
                  ) : (
                    stageCases.map((c) => (
                      <Card key={c.id} className="p-4 bg-surface-container-low hover:border-secondary transition-colors space-y-3 shadow-sm">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-on-surface">{c.title}</h4>
                          {getLifecycleBadge(c.lifecycle)}
                        </div>

                        <div className="text-[11px] text-on-surface-variant space-y-1">
                          <div><span className="font-semibold text-on-surface">Client:</span> {c.clientDisplayName || c.prospectClient?.name || c.existingClient?.name || "Client not linked"}</div>
                          <div><span className="font-semibold text-on-surface">Scope:</span> {c.operationType || "SECURITY_GUARDING"}</div>
                          <div><span className="font-semibold text-on-surface">Created By:</span> {c.createdBy}</div>
                        </div>

                        {/* Stage Actions */}
                        <div className="pt-2 border-t border-outline-variant/30 flex items-center justify-between gap-1 text-xs">
                          {c.lifecycle === "DRAFT" && canSubmitOpportunity(user, c) && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => openWorkflowModal(c, "SUBMIT")}
                              className="w-full text-xs"
                            >
                              Submit to Workflow
                            </Button>
                          )}

                          {c.lifecycle === "IN_WORKFLOW" && canApproveOpportunity(user, c) && (
                            <div className="grid grid-cols-2 gap-1 w-full">
                              <Button
                                variant="success"
                                size="sm"
                                onClick={() => openWorkflowModal(c, "APPROVE")}
                                className="text-[11px]"
                              >
                                Approve
                              </Button>
                              <Button
                                variant="error"
                                size="sm"
                                onClick={() => openWorkflowModal(c, "REJECT")}
                                className="text-[11px]"
                              >
                                Reject
                              </Button>
                            </div>
                          )}

                          {c.lifecycle === "COMPLETED" && (
                            <div className="grid grid-cols-2 gap-1 w-full">
                              <Link href="/commercial/costing" className="w-full">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="w-full text-[11px] inline-flex items-center justify-center gap-1"
                                >
                                  <span>Costing</span>
                                </Button>
                              </Link>
                              <Link href="/commercial/quotations" className="w-full">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  className="w-full text-[11px] inline-flex items-center justify-center gap-1"
                                >
                                  <span>Proposal</span>
                                  <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                                </Button>
                              </Link>
                            </div>
                          )}
                        </div>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mode 2: Table View */}
      {viewMode === "TABLE" && (
        <Card className="p-0 overflow-hidden bg-surface-container-low">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-high text-on-surface-variant border-b border-outline-variant font-bold">
                  <th className="py-2.5 px-3">Opportunity Title</th>
                  <th className="py-2.5 px-3">Prospect Client</th>
                  <th className="py-2.5 px-3">Operation Scope</th>
                  <th className="py-2.5 px-3">Stage</th>
                  <th className="py-2.5 px-3">Created By</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30 text-on-surface">
                {cases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-6 text-on-surface-variant">No commercial deal opportunities found.</td>
                  </tr>
                ) : (
                  cases.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-container-lowest/50 transition-colors">
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setDetailCase(c)}
                          className="text-left font-semibold text-on-surface hover:text-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-1 rounded-sm transition-colors cursor-pointer"
                        >
                          {c.title}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-medium">{c.clientDisplayName || c.prospectClient?.name || c.existingClient?.name || "Client not linked"}</td>
                      <td className="py-2.5 px-3">{c.operationType || "SECURITY_GUARDING"}</td>
                      <td className="py-2.5 px-3">{getLifecycleBadge(c.lifecycle)}</td>
                      <td className="py-2.5 px-3">{c.createdBy}</td>
                      <td className="py-2.5 px-3 text-right">
                        {c.lifecycle === "DRAFT" && canSubmitOpportunity(user, c) && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => openWorkflowModal(c, "SUBMIT")}
                            className="text-xs"
                          >
                            Submit Workflow
                          </Button>
                        )}
                        {c.lifecycle === "IN_WORKFLOW" && canApproveOpportunity(user, c) && (
                          <Button
                            variant="success"
                            size="sm"
                            onClick={() => openWorkflowModal(c, "APPROVE")}
                            className="text-xs"
                          >
                            Review & Approve
                          </Button>
                        )}
                        {c.lifecycle === "COMPLETED" && (
                          <Link href="/commercial/quotations">
                            <Button variant="secondary" size="sm" className="text-xs">
                              Create Proposal
                            </Button>
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Opportunity Deals Activity Feed */}
      <CommercialActivityFeedPanel title="Opportunity Deals Activity Feed" />

      {/* New Opportunity Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md bg-surface-container-lowest p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">add_circle</span>
                New Commercial Opportunity Deal
              </h3>
              <button onClick={() => { setShowCreateModal(false); setCreateError(null); setSubmitting(false); }} className="text-on-surface-variant hover:text-on-surface" aria-label="Close create opportunity modal">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {createError && (
              <div role="alert" className="p-3 rounded-lg bg-status-error/10 border border-status-error text-status-error text-xs font-medium">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateCase} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Deal Title *</label>
                <Input
                  type="text"
                  required
                  placeholder="e.g. Lusail Marina Soft Services & Security 2026"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="text-xs"
                />
              </div>

              {requiresExplicitCompany && (
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Owning Company *</label>
                  <select
                    aria-label="Owning Company"
                    required
                    value={selectedCompanyId}
                    onChange={(e) => {
                      setSelectedCompanyId(e.target.value);
                      setSelectedProspectId("");
                      setCreateError(null);
                    }}
                    disabled={companiesLoading}
                    className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-on-surface focus:outline-none"
                  >
                    <option value="">
                      {companiesLoading ? "Loading companies..." : "-- Select Owning Company (Required) --"}
                    </option>
                    {companyOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyCode ? `${c.companyCode} — ${c.companyName || c.name || c.id}` : c.companyName || c.name || c.id}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Select Prospective Client</label>
                <select
                  value={selectedProspectId}
                  onChange={(e) => setSelectedProspectId(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-on-surface focus:outline-none"
                >
                  <option value="">-- Direct Intake (No Prospect Linked) --</option>
                  {prospects
                    .filter((p) => !requiresExplicitCompany || !selectedCompanyId || p.companyId === selectedCompanyId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.crNumber ? `(${p.crNumber})` : ""}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Operation Scope</label>
                <select
                  value={operationType}
                  onChange={(e) => setOperationType(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-1.5 text-xs text-on-surface focus:outline-none"
                >
                  <option value="SECURITY_GUARDING">Security Guarding</option>
                  <option value="FACILITY_MANAGEMENT">Facility Management</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant">
                <Button variant="ghost" size="sm" type="button" onClick={() => { setShowCreateModal(false); setCreateError(null); setSubmitting(false); }}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={submitting || (requiresExplicitCompany && !selectedCompanyId)}>
                  {submitting ? "Creating..." : "Create Deal Opportunity"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Opportunity Detail Modal (Deep Link / Direct Inspection) */}
      {detailCase && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg bg-surface-container-lowest p-6 space-y-4 shadow-xl" role="dialog" aria-label="Opportunity Details">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant pb-3">
              <div>
                <div className="text-[10px] font-mono text-on-surface-variant uppercase">
                  CASE-{detailCase.id.substring(0, 8).toUpperCase()}
                </div>
                <h3 className="text-base font-bold text-on-surface">{detailCase.title}</h3>
              </div>
              <div className="flex items-center gap-2">
                {getLifecycleBadge(detailCase.lifecycle)}
                <button
                  onClick={() => setDetailCase(null)}
                  className="text-on-surface-variant hover:text-on-surface"
                  aria-label="Close opportunity detail modal"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-surface-container-low p-3 rounded-lg border border-outline-variant/40">
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Client</div>
                <div className="font-semibold text-on-surface">{detailCase.clientDisplayName || detailCase.prospectClient?.name || detailCase.existingClient?.name || "Client not linked"}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Operation Scope</div>
                <div className="font-semibold text-on-surface">{detailCase.operationType || "SECURITY_GUARDING"}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Business Outcome</div>
                <div className="font-semibold text-on-surface">{detailCase.businessOutcome || "IN_PROGRESS"}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Created By</div>
                <div className="font-semibold text-on-surface">{detailCase.createdBy}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Site Surveys</div>
                <div className="font-semibold text-on-surface">{detailCase.surveys?.length || 0}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-on-surface-variant uppercase">Created At</div>
                <div className="font-semibold text-on-surface">{new Date(detailCase.createdAt).toLocaleDateString()}</div>
              </div>
            </div>

            {/* Direct Intake Client Association Control */}
            <div className="p-3 rounded-lg border border-outline-variant/60 bg-surface-container-low space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-on-surface-variant">
                  Link Client (Direct Intake Resolution)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setLinkClientMode("PROSPECT")}
                    className={`px-2 py-0.5 text-[11px] rounded font-semibold ${
                      linkClientMode === "PROSPECT"
                        ? "bg-primary text-white"
                        : "bg-surface-container-high text-on-surface-variant"
                    }`}
                  >
                    Verified Prospect
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkClientMode("EXISTING")}
                    className={`px-2 py-0.5 text-[11px] rounded font-semibold ${
                      linkClientMode === "EXISTING"
                        ? "bg-primary text-white"
                        : "bg-surface-container-high text-on-surface-variant"
                    }`}
                  >
                    Existing Client
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {linkClientMode === "PROSPECT" ? (
                  <select
                    aria-label="Select Verified Prospect"
                    value={linkProspectId}
                    disabled={clientOptionsLoading}
                    onChange={(e) => setLinkProspectId(e.target.value)}
                    className="flex-1 text-xs bg-surface-container-lowest border border-outline-variant rounded-md px-2.5 py-1.5 text-on-surface"
                  >
                    <option value="">
                      {clientOptionsLoading
                        ? "Loading eligible prospects..."
                        : eligibleProspects.length === 0
                        ? "-- No authorized eligible prospects available --"
                        : "-- Select Eligible Prospect --"}
                    </option>
                    {eligibleProspects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Verified)
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="Select Existing Client Master"
                    value={linkExistingClientId}
                    disabled={clientOptionsLoading}
                    onChange={(e) => setLinkExistingClientId(e.target.value)}
                    className="flex-1 text-xs bg-surface-container-lowest border border-outline-variant rounded-md px-2.5 py-1.5 text-on-surface"
                  >
                    <option value="">
                      {clientOptionsLoading
                        ? "Loading authorized clients..."
                        : existingClients.length === 0
                        ? "-- No authorized active clients available --"
                        : "-- Select Existing Client Master --"}
                    </option>
                    {existingClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}

                <Button
                  size="sm"
                  variant="primary"
                  disabled={linkingClient || clientOptionsLoading}
                  onClick={handleSaveClientLink}
                  className="text-xs whitespace-nowrap"
                >
                  {linkingClient ? "Saving..." : "Save Client Link"}
                </Button>
              </div>

              {linkClientMode === "EXISTING" && !clientOptionsLoading && existingClientsRestrictedReason && (
                <div className="text-[11px] text-status-warning font-medium">{existingClientsRestrictedReason}</div>
              )}
              {linkClientMode === "PROSPECT" && !clientOptionsLoading && eligibleProspects.length === 0 && (
                <div className="text-[11px] text-on-surface-variant bg-surface-container border border-outline-variant/50 rounded-md px-2.5 py-2">
                  Only active prospects assigned to your authorized company and operational scope with CRM duplicate verification status <strong>CLEARED</strong> can be linked here. Records that are PENDING, flagged as MATCH_FOUND, inactive, or missing company ownership are excluded.
                </div>
              )}
              {linkClientMode === "PROSPECT" && !clientOptionsLoading && eligibleProspects.length === 0 && pendingProspectCount > 0 && (
                <div className="text-[11px] text-status-warning font-medium">
                  {pendingProspectCount} prospect(s) in your scope are still PENDING duplicate verification in CRM and cannot be linked as Verified Prospects until cleared.
                </div>
              )}
              {clientOptionsError && (
                <div className="text-[11px] text-status-error font-medium">{clientOptionsError}</div>
              )}
              {linkClientError && (
                <div className="text-[11px] text-status-error font-medium">{linkClientError}</div>
              )}
              {linkClientSuccess && (
                <div className="text-[11px] text-status-success font-medium">{linkClientSuccess}</div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-outline-variant">
              {detailCase.lifecycle === "DRAFT" && canSubmitOpportunity(user, detailCase) && (
                <Button variant="primary" size="sm" onClick={() => openWorkflowModal(detailCase, "SUBMIT")} className="text-xs">
                  Submit to Workflow
                </Button>
              )}
              {detailCase.lifecycle === "IN_WORKFLOW" && canApproveOpportunity(user, detailCase) && (
                <>
                  <Button variant="success" size="sm" onClick={() => openWorkflowModal(detailCase, "APPROVE")} className="text-xs">
                    Approve
                  </Button>
                  <Button variant="warning" size="sm" onClick={() => openWorkflowModal(detailCase, "RETURN")} className="text-xs">
                    Return
                  </Button>
                  <Button variant="error" size="sm" onClick={() => openWorkflowModal(detailCase, "REJECT")} className="text-xs">
                    Reject
                  </Button>
                </>
              )}
              {detailCase.lifecycle === "COMPLETED" && (
                <>
                  <Link href="/commercial/surveys">
                    <Button variant="secondary" size="sm" className="text-xs">Site Surveys</Button>
                  </Link>
                  <Link href="/commercial/costing">
                    <Button variant="primary" size="sm" className="text-xs">Costing</Button>
                  </Link>
                </>
              )}
              <Button variant="ghost" size="sm" onClick={() => setDetailCase(null)} className="text-xs">
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Workflow Action Modal */}
      {showWorkflowModal && selectedCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md bg-surface-container-lowest p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">flowsheet</span>
                Execute Workflow Action: {workflowAction}
              </h3>
              <button onClick={() => { setShowWorkflowModal(false); setWorkflowError(null); setWorkflowExecuting(false); }} className="text-on-surface-variant hover:text-on-surface" aria-label="Close workflow modal">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {workflowError && (
              <div role="alert" className="p-3 rounded-lg bg-status-error/10 border border-status-error text-status-error text-xs font-medium">
                {workflowError}
              </div>
            )}

            <div className="text-xs space-y-1">
              <div><span className="font-semibold">Deal Title:</span> {selectedCase.title}</div>
              <div><span className="font-semibold">Current Stage:</span> {selectedCase.lifecycle}</div>
            </div>

            <form onSubmit={handleExecuteWorkflow} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Approval / Escalate Remarks</label>
                <Input
                  type="text"
                  placeholder="Enter evaluation remarks or justification..."
                  value={workflowRemarks}
                  onChange={(e) => setWorkflowRemarks(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant">
                <Button variant="ghost" size="sm" type="button" onClick={() => { setShowWorkflowModal(false); setWorkflowError(null); setWorkflowExecuting(false); }}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={workflowExecuting}>
                  {workflowExecuting ? "Processing..." : `Confirm ${workflowAction}`}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
