"use client";

import React, { useState, useEffect } from "react";
import { Employee, Department } from "@ahh-wfm/types";
import { Card, Badge, Input, Button, Modal } from "@ahh-wfm/ui/src";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { canViewWorkforceDirectory } from "@/lib/permissions";
import { EmployeeDetailModal } from "@/components/workforce/EmployeeDetailModal";

const countriesList = [
  "Qatar",
  "India",
  "Nepal",
  "Bangladesh",
  "Sri Lanka",
  "Philippines",
  "Pakistan",
  "Egypt",
  "Jordan",
  "Syria",
  "Lebanon",
  "Yemen",
  "Sudan",
  "Kenya",
  "Uganda",
  "Ghana",
  "Nigeria",
  "Indonesia",
  "Morocco",
  "Tunisia"
];

function formatCompanyLabel(company: any) {
  if (!company) return "Unnamed Company";
  const code = company.code || company.companyCode || "";
  const name = company.name || company.companyName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Company";
}

function formatDepartmentLabel(department: any) {
  if (!department) return "Unnamed Department";
  const code = department.code || department.departmentCode || "";
  const name = department.name || department.departmentName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Department";
}

function formatCostCenterLabel(costCenter: any) {
  if (!costCenter) return "Unnamed Cost Center";
  const code = costCenter.code || costCenter.costCenterCode || costCenter.costCode || "";
  const name = costCenter.name || costCenter.costCenterName || costCenter.label || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Cost Center";
}

function formatLocationLabel(location: any) {
  if (!location) return "Unnamed Location";
  const code = location.code || location.locationCode || "";
  const name = location.name || location.locationName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Location";
}

function formatDesignationLabel(designation: any) {
  if (!designation) return "Unnamed Designation";
  const code = designation.code || designation.designationCode || "";
  const name = designation.name || designation.designationName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Designation";
}

function formatProjectLabel(project: any) {
  if (!project) return "Unnamed Project";
  const code = project.code || project.projectCode || "";
  const name = project.name || project.projectName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Project";
}

function formatProjectSiteLabel(site: any) {
  if (!site) return "Unnamed Site";
  const code = site.code || site.siteCode || "";
  const name = site.name || site.siteName || "";
  if (code && name) return `${code} — ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unnamed Site";
}

// ── Safe employee category normalizer ──────────────────────────────────────
// Returns "BLUE_COLLAR", "WHITE_COLLAR", or "" (never throws).
function normalizeEmployeeCategory(emp: any): string {
  const raw =
    emp?.employeeCategory ||
    emp?.workerCategory ||
    emp?.employeeType ||
    emp?.category ||
    "";
  const v = String(raw).toUpperCase().replace(/[\s-]/g, "_");
  if (v.includes("BLUE")) return "BLUE_COLLAR";
  if (v.includes("WHITE")) return "WHITE_COLLAR";
  return "";
}

// ── Safe active-status helper ──────────────────────────────────────────────
// Uses only employment/status fields – never login/access fields.
function isEmployeeActive(emp: any): boolean {
  if (emp?.isActive === false) return false;
  const status = String(
    emp?.employmentStatus || emp?.status || ""
  ).toUpperCase();
  if (
    status === "TERMINATED" ||
    status === "INACTIVE" ||
    status === "DEACTIVATED" ||
    status === "RESIGNED" ||
    status === "CANCELLED"
  ) return false;
  return true;
}

// ── Defensive response-shape unwrapper ────────────────────────────────────
function unwrapArray(result: any): any[] {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.employees)) return result.employees;
  if (Array.isArray(result?.items)) return result.items;
  return [];
}


export default function WorkforcePage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [employmentStatusFilter, setEmploymentStatusFilter] = useState("all");
  const [dutyStatusFilter, setDutyStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"tile" | "list">("tile");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ahh-wfm-workforce-directory-view");
      if (saved === "list" || saved === "tile") {
        setViewMode(saved);
      }
    } catch (e) {
      // Ignore localStorage access errors
    }
  }, []);

  const handleViewModeChange = (mode: "tile" | "list") => {
    setViewMode(mode);
    try {
      localStorage.setItem("ahh-wfm-workforce-directory-view", mode);
    } catch (e) {
      // Ignore localStorage write errors
    }
  };

  // Modals state
  const [isAddEmpOpen, setIsAddEmpOpen] = useState(false);
  const [isEditEmpOpen, setIsEditEmpOpen] = useState(false);
  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);

  // Forms state
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [newDeptName, setNewDeptName] = useState("");
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editingDeptName, setEditingDeptName] = useState("");

  // Employee Form fields
  const [empId, setEmpId] = useState("");
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empProfilePhotoUrl, setEmpProfilePhotoUrl] = useState("");
  const [empProfilePhotoUpdatedAt, setEmpProfilePhotoUpdatedAt] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empRole, setEmpRole] = useState("EMPLOYEE");
  const [empDeptId, setEmpDeptId] = useState("");
  const [empShiftId, setEmpShiftId] = useState("GEN-001");
  const [empPassword, setEmpPassword] = useState("");
  const [empEmploymentStatus, setEmpEmploymentStatus] = useState("ACTIVE");
  const [empDutyStatus, setEmpDutyStatus] = useState("OFF_DUTY");
  const [empEmployeeCategory, setEmpEmployeeCategory] = useState("WHITE_COLLAR");

  // Blue Collar & Project states
  const [empPositionCategoryId, setEmpPositionCategoryId] = useState("");
  const [empDefaultProjectId, setEmpDefaultProjectId] = useState("");
  const [empDefaultSiteId, setEmpDefaultSiteId] = useState("");
  const [projects, setProjects] = useState<any[]>([]);
  const [positionCategories, setPositionCategories] = useState<any[]>([]);
  const [allSites, setAllSites] = useState<any[]>([]);
  const [designations, setDesignations] = useState<any[]>([]);
  const [trades, setTrades] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [empCompanyId, setEmpCompanyId] = useState("");
  const [empQidNumber, setEmpQidNumber] = useState("");
  const [empQidExpiryDate, setEmpQidExpiryDate] = useState("");
  const [empPassportNumber, setEmpPassportNumber] = useState("");
  const [empPassportExpiryDate, setEmpPassportExpiryDate] = useState("");
  const [empPassportIssueDate, setEmpPassportIssueDate] = useState("");
  const [empPassportIssuingCountry, setEmpPassportIssuingCountry] = useState("");
  const [empDateOfJoining, setEmpDateOfJoining] = useState("");
  const [empSponsor, setEmpSponsor] = useState("");
  const [sponsorMode, setSponsorMode] = useState<"select" | "manual">("select");
  const [countryMode, setCountryMode] = useState<"select" | "manual">("select");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [addTab, setAddTab] = useState("basic");
  const [prevCompanyId, setPrevCompanyId] = useState("");
  const [locations, setLocations] = useState<any[]>([]);
  const [allowedPunchLocations, setAllowedPunchLocations] = useState<any[]>([]);
  const [empDefaultPunchLocationId, setEmpDefaultPunchLocationId] = useState("");
  const [empAllowMultiplePunchLocations, setEmpAllowMultiplePunchLocations] = useState(false);
  const [empAllowOfficePunch, setEmpAllowOfficePunch] = useState(true);
  const [empAllowProjectSitePunch, setEmpAllowProjectSitePunch] = useState(true);
  const [empAllowOnCallPunch, setEmpAllowOnCallPunch] = useState(false);
  const [empAllowOutOfZonePunch, setEmpAllowOutOfZonePunch] = useState(false);
  const [empRequireOutOfZoneReview, setEmpRequireOutOfZoneReview] = useState(true);
  const [empGeofenceRadiusOverrideMeters, setEmpGeofenceRadiusOverrideMeters] = useState("");
  const [empAllowedPunchLocationAssignments, setEmpAllowedPunchLocationAssignments] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<any[]>([]);

  const [empDesignationId, setEmpDesignationId] = useState("");
  const [empTradeClassificationId, setEmpTradeClassificationId] = useState("");
  const [empGrade, setEmpGrade] = useState("G1");
  const [empCostCenterId, setEmpCostCenterId] = useState("");
  const [empDefaultLocationId, setEmpDefaultLocationId] = useState("");
  const [empIsRelieverEligible, setEmpIsRelieverEligible] = useState(false);
  const [empIsStandbyEligible, setEmpIsStandbyEligible] = useState(false);
  const [empImmediateSupervisorId, setEmpImmediateSupervisorId] = useState("");
  const [empReportingManagerId, setEmpReportingManagerId] = useState("");
  const [empProjectSupervisorId, setEmpProjectSupervisorId] = useState("");
  const [empSiteSupervisorId, setEmpSiteSupervisorId] = useState("");
  const [empIsSupervisor, setEmpIsSupervisor] = useState(false);
  const [empSupervisorScopeType, setEmpSupervisorScopeType] = useState("DIRECT_REPORTS");

  // Account & Auth states
  const [empUsername, setEmpUsername] = useState("");
  const [empAuthMode, setEmpAuthMode] = useState("LOCAL");
  const [empIsLoginEnabled, setEmpIsLoginEnabled] = useState(true);
  const [empIsLocked, setEmpIsLocked] = useState(false);
  const [empMustChangePassword, setEmpMustChangePassword] = useState(false);
  const [empFailedLoginAttempts, setEmpFailedLoginAttempts] = useState(0);
  const [empLastLoginAt, setEmpLastLoginAt] = useState<string | null>(null);
  const [empPasswordUpdatedAt, setEmpPasswordUpdatedAt] = useState<string | null>(null);

  // Modal Tabs State
  const [editTab, setEditTab] = useState("basic");
  
  // v0.18.4 States
  const [empWebAccessEnabled, setEmpWebAccessEnabled] = useState(true);
  const [empMobileAccessEnabled, setEmpMobileAccessEnabled] = useState(true);
  const [empUsernameStrategy, setEmpUsernameStrategy] = useState<"EMPLOYEE_CODE" | "EMAIL" | "MANUAL">("EMAIL");
  const [empConfirmPassword, setEmpConfirmPassword] = useState("");

  const [leaveBalances, setLeaveBalances] = useState<any[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<any[]>([]);

  const [isAddBalanceOpen, setIsAddBalanceOpen] = useState(false);
  const [isEditBalanceOpen, setIsEditBalanceOpen] = useState(false);
  const [selectedBalance, setSelectedBalance] = useState<any | null>(null);

  const [balLeaveTypeId, setBalLeaveTypeId] = useState("");
  const [balYear, setBalYear] = useState(new Date().getFullYear());
  const [balAllocatedDays, setBalAllocatedDays] = useState(0);
  const [balCarriedForwardDays, setBalCarriedForwardDays] = useState(0);
  const [balAdjustmentDays, setBalAdjustmentDays] = useState(0);
  const [balUsedDays, setBalUsedDays] = useState(0);
  const [balPendingDays, setBalPendingDays] = useState(0);
  const [balRemarks, setBalRemarks] = useState("");
  const [balError, setBalError] = useState("");
  
  // Reset Password Modal State
  const [isResetPasswordOpen, setIsResetPasswordOpen] = useState(false);
  const [resetTempPassword, setResetTempPassword] = useState("");
  const [resetForceChange, setResetForceChange] = useState(true);
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null);
  const [formSites, setFormSites] = useState<any[]>([]);
  const [deployments, setDeployments] = useState<any[]>([]);

  // Main dashboard filter states
  const [projectFilter, setProjectFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("all");
  const [positionCategoryFilter, setPositionCategoryFilter] = useState("all");
  const [filterSites, setFilterSites] = useState<any[]>([]);

  // Bulk Upload states
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [complianceModalEmp, setComplianceModalEmp] = useState<any | null>(null);
  const [bulkPreviewData, setBulkPreviewData] = useState<any>(null);
  const [bulkUploadError, setBulkUploadError] = useState("");
  const [updateExisting, setUpdateExisting] = useState(false);
  const [importing, setImporting] = useState(false);

  // Validation errors state
  const [validationError, setValidationError] = useState<string | null>(null);

  const { data: session, status } = useSession();
  const sessionRole = (session?.user as any)?.role;
  const isSessionAdminOrHR = sessionRole === "ADMIN" || sessionRole === "HR" || sessionRole === "HR_MANAGER";

  const [isAdmin, setIsAdmin] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [employeeToDelete, setEmployeeToDelete] = useState<string | null>(null);

  const user = session?.user as any;
  const loggedInRole = user?.role?.toUpperCase().replace(/\s+/g, "_") || "";
  const isStrictAdmin = loggedInRole === "ADMIN" || loggedInRole === "SUPER_ADMIN";
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [isEditLoading, setIsEditLoading] = useState(false);

  const showAdminTabs = isSessionAdminOrHR || isAdmin;

  const formatSupervisorLabel = (emp: any) => {
    let designationName = "";
    if (emp.designation?.name) {
      designationName = emp.designation.name;
    } else if (emp.designationId) {
      const des = designations.find(d => d.id === emp.designationId);
      designationName = des ? (des.name || des.designationName || "") : "";
    }
    return designationName 
      ? `${emp.id} — ${emp.name} — ${designationName}` 
      : `${emp.id} — ${emp.name}`;
  };

  const getFilteredSupervisors = (currentEmployeeId?: string) => {
    return employees.filter(emp => {
      const isEmpActive = emp.isActive !== false && emp.employmentStatus === "ACTIVE";
      if (!isEmpActive) return false;

      if (currentEmployeeId && emp.id === currentEmployeeId) return false;

      if (empCompanyId && emp.companyId && emp.companyId !== empCompanyId) {
        return false;
      }

      return true;
    });
  };

  const handleCompanyChange = (newCompanyId: string) => {
    setEmpCompanyId(newCompanyId);
    if (!newCompanyId) return;

    const clearedFields: string[] = [];

    // Check Department
    if (empDeptId) {
      const dept = departments.find(d => d.id === empDeptId);
      if (dept && dept.companyId && dept.companyId !== newCompanyId) {
        setEmpDeptId("");
        clearedFields.push("Department");
      }
    }

    // Check Cost Center
    if (empCostCenterId) {
      const cc = costCenters.find(c => c.id === empCostCenterId);
      if (cc && cc.companyId && cc.companyId !== newCompanyId) {
        setEmpCostCenterId("");
        clearedFields.push("Cost Center");
      }
    }

    // Check Default Location
    if (empDefaultLocationId) {
      const loc = locations.find(l => l.id === empDefaultLocationId);
      if (loc && loc.companyId && loc.companyId !== newCompanyId) {
        setEmpDefaultLocationId("");
        clearedFields.push("Location");
      }
    }

    // Check Default Project
    if (empDefaultProjectId) {
      const proj = projects.find(p => p.id === empDefaultProjectId);
      if (proj && proj.companyId && proj.companyId !== newCompanyId) {
        setEmpDefaultProjectId("");
        setEmpDefaultSiteId("");
        clearedFields.push("Project & Site");
      }
    } else if (empDefaultSiteId) {
      // Check Site
      const site = allSites.find(s => s.id === empDefaultSiteId);
      if (site && site.companyId && site.companyId !== newCompanyId) {
        setEmpDefaultSiteId("");
        clearedFields.push("Site");
      }
    }

    if (clearedFields.length > 0) {
      const msg = `Company changed. The following mismatched selections were cleared: ${clearedFields.join(", ")}.`;
      setValidationError(msg);
      setTimeout(() => {
        setValidationError(prev => prev === msg ? null : prev);
      }, 5000);
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setDeptFilter("all");
    setEmploymentStatusFilter("all");
    setDutyStatusFilter("all");
    setCategoryFilter("all");
    setPositionCategoryFilter("all");
    setProjectFilter("all");
    setSiteFilter("all");
    setCompanyFilter("all");
    fetchDb();
  };

  const fetchDeployments = async () => {
    try {
      const todayStr = new Date().toISOString().split("T")[0];
      const res = await fetch(`/api/v1/deployments?date=${todayStr}`);
      if (res.ok) {
        setDeployments(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  
  useEffect(() => {
    fetch('/api/v1/employees/me')
      .then(res => {
        if (res.ok) {
          res.json().then(data => {
            const role = data.role?.toUpperCase();
            setIsAdmin(role === 'ADMIN' || role === 'HR' || role === 'HR_MANAGER');
            setProfileLoadFailed(false);
          });
        } else {
          setProfileLoadFailed(true);
        }
      })
      .catch(() => {
        setProfileLoadFailed(true);
      });
  }, []);

  const fetchDb = async () => {
    try {
      const [empRes, deptRes, projRes, catRes, desRes, trdRes, locRes, ccRes, aplRes, compRes, ltRes] = await Promise.all([
        fetch("/api/v1/employees"),
        fetch("/api/v1/departments"),
        fetch("/api/v1/projects"),
        fetch("/api/v1/blue-collar/position-categories"),
        fetch("/api/v1/masters/designations"),
        fetch("/api/v1/masters/trade-classifications"),
        fetch("/api/v1/masters/locations"),
        fetch("/api/v1/masters/cost-centers"),
        fetch("/api/v1/attendance/allowed-locations"),
        fetch("/api/v1/masters/companies"),
        fetch("/api/v1/masters/leave-types")
      ]);

      // Defensive parse: handle array / {data:[]} / {employees:[]} / {items:[]}
      if (empRes.ok) {
        const empJson = await empRes.json();
        const empList = unwrapArray(empJson);
        setEmployees(empList);
      } else {
        console.warn("[Workforce] /api/v1/employees returned", empRes.status, empRes.statusText);
      }

      if (deptRes.ok) {
        const deptJson = await deptRes.json();
        setDepartments(unwrapArray(deptJson));
      }
      if (projRes.ok) {
        const projJson = await projRes.json();
        setProjects(unwrapArray(projJson));
      }
      if (catRes.ok) {
        const catJson = await catRes.json();
        setPositionCategories(unwrapArray(catJson));
      }
      if (desRes && desRes.ok) setDesignations(unwrapArray(await desRes.json()));
      if (trdRes && trdRes.ok) setTrades(unwrapArray(await trdRes.json()));
      if (locRes && locRes.ok) setLocations(unwrapArray(await locRes.json()));
      if (ccRes && ccRes.ok) setCostCenters(unwrapArray(await ccRes.json()));
      if (aplRes && aplRes.ok) setAllowedPunchLocations(unwrapArray(await aplRes.json()));
      if (compRes && compRes.ok) setCompanies(unwrapArray(await compRes.json()));
      if (ltRes && ltRes.ok) setLeaveTypes(unwrapArray(await ltRes.json()));
      await fetchDeployments();
    } catch (e) {
      console.error("[Workforce] fetchDb error:", e);
    }
  };

  useEffect(() => {
    fetchDb();
  }, []);

  useEffect(() => {
    if (!selectedEmp) {
      if (empEmployeeCategory === "BLUE_COLLAR") {
        setEmpUsernameStrategy("EMPLOYEE_CODE");
      } else {
        setEmpUsernameStrategy("EMAIL");
      }
    }
  }, [empEmployeeCategory, selectedEmp]);

  useEffect(() => {
    if (empDefaultProjectId) {
      fetch(`/api/v1/projects/${empDefaultProjectId}/sites`)
        .then(res => res.ok ? res.json() : [])
        .then(data => setFormSites(data))
        .catch(() => setFormSites([]));
    } else {
      setFormSites([]);
    }
  }, [empDefaultProjectId]);

  useEffect(() => {
    if (projectFilter !== "all") {
      fetch(`/api/v1/projects/${projectFilter}/sites`)
        .then(res => res.ok ? res.json() : [])
        .then(data => setFilterSites(data))
        .catch(() => setFilterSites([]));
    } else {
      setFilterSites([]);
      setSiteFilter("all");
    }
  }, [projectFilter]);

  useEffect(() => {
    if (projects.length > 0) {
      Promise.all(
        projects.map(p =>
          fetch(`/api/v1/projects/${p.id}/sites`)
            .then(res => res.ok ? res.json() : [])
            .catch(() => [])
        )
      ).then(results => {
        const merged = results.flat();
        setAllSites(merged);
      });
    }
  }, [projects]);

  useEffect(() => {
    if (empCompanyId && prevCompanyId && empCompanyId !== prevCompanyId) {
      let clearedAny = false;
      let msgParts = [];
      if (empDeptId) {
        const dept = departments.find(d => d.id === empDeptId);
        if (dept && dept.companyId && dept.companyId !== empCompanyId) {
          setEmpDeptId("");
          clearedAny = true;
          msgParts.push("Department");
        }
      }
      if (empCostCenterId) {
        const cc = costCenters.find(c => c.id === empCostCenterId);
        if (cc && cc.companyId && cc.companyId !== empCompanyId) {
          setEmpCostCenterId("");
          clearedAny = true;
          msgParts.push("Cost Center");
        }
      }
      if (empDefaultLocationId) {
        const loc = locations.find(l => l.id === empDefaultLocationId);
        if (loc && loc.companyId && loc.companyId !== empCompanyId) {
          setEmpDefaultLocationId("");
          clearedAny = true;
          msgParts.push("Location");
        }
      }
      if (empDefaultProjectId) {
        const proj = projects.find(p => p.id === empDefaultProjectId);
        if (proj && proj.companyId && proj.companyId !== empCompanyId) {
          setEmpDefaultProjectId("");
          setEmpDefaultSiteId("");
          clearedAny = true;
          msgParts.push("Project & Site");
        }
      }
      if (clearedAny) {
        setValidationError(`Company changed. Cleared mismatched fields: ${msgParts.join(", ")}`);
        setTimeout(() => setValidationError(null), 5000);
      }
    }
    setPrevCompanyId(empCompanyId);
  }, [empCompanyId, departments, costCenters, locations, projects]);

  // Employee form validation helper
  const validateEmployeeForm = (email: string, name: string, role: string, id: string, isEdit = false): boolean => {
    if (!isEdit && (!id || id.trim() === "")) {
      setValidationError("Employee ID is required");
      return false;
    }
    if (!isEdit && empEmploymentStatus === "ACTIVE" && (!empCompanyId || empCompanyId.trim() === "")) {
      setValidationError("Company is required");
      return false;
    }
    if (empQidExpiryDate && empDateOfJoining) {
      if (new Date(empQidExpiryDate) < new Date(empDateOfJoining)) {
        setValidationError("Qatar ID expiry date cannot be before date of joining");
        return false;
      }
    }
    if (empPassportExpiryDate && empPassportIssueDate) {
      if (new Date(empPassportExpiryDate) < new Date(empPassportIssueDate)) {
        setValidationError("Passport expiry date cannot be before issue date");
        return false;
      }
    }
    if (!name || name.trim() === "") {
      setValidationError("Employee name is required");
      return false;
    }
    if (!email || email.trim() === "") {
      setValidationError("Email is required");
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setValidationError("Invalid email format (e.g. name@domain.com)");
      return false;
    }
    if (!role || role.trim() === "") {
      setValidationError("Role is required");
      return false;
    }
    if (empEmployeeCategory === "WHITE_COLLAR") {
      if (!empDesignationId) {
        setValidationError("Designation is required for White Collar employees");
        return false;
      }
      if (!empDefaultLocationId) {
        setValidationError("Default Location is required for White Collar employees");
        return false;
      }
    }
    if (empEmployeeCategory === "BLUE_COLLAR") {
      if (!empGrade) {
        setValidationError("Grade is required for Blue Collar employees");
        return false;
      }
    }
    setValidationError(null);
    return true;
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateEmployeeForm(empEmail, empName, empRole, empId)) return;

    if (empAuthMode !== "SSO" && empPassword) {
      if (empPassword !== empConfirmPassword) {
        setValidationError("Passwords do not match");
        return;
      }
      if (empPassword.length < 8) {
        setValidationError("Password must be at least 8 characters long");
        return;
      }
    }

    try {
      const res = await fetch("/api/v1/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: empId,
          name: empName,
          email: empEmail,
          phone: empPhone || undefined,
          role: empRole,
          departmentId: empDeptId || undefined,
          shiftId: empShiftId || undefined,
          usernameStrategy: empUsernameStrategy,
          username: empUsernameStrategy === "EMPLOYEE_CODE" ? empId : empUsernameStrategy === "EMAIL" ? empEmail : empUsername,
          webAccessEnabled: empWebAccessEnabled,
          mobileAccessEnabled: empMobileAccessEnabled,
          authMode: empAuthMode,
          isLoginEnabled: empIsLoginEnabled,
          defaultPassword: empPassword || undefined,
          mustChangePasswordOnFirstLogin: empMustChangePassword,
          employmentStatus: empEmploymentStatus,
          dutyStatus: empDutyStatus,
          employeeCategory: empEmployeeCategory,
          positionCategoryId: empEmployeeCategory === "BLUE_COLLAR" ? (empPositionCategoryId || undefined) : undefined,
          defaultProjectId: empEmployeeCategory === "BLUE_COLLAR" ? (empDefaultProjectId || undefined) : undefined,
          defaultSiteId: empEmployeeCategory === "BLUE_COLLAR" ? (empDefaultSiteId || undefined) : undefined,
          designationId: empDesignationId || undefined,
          tradeClassificationId: empTradeClassificationId || undefined,
          grade: empEmployeeCategory === "BLUE_COLLAR" ? (empGrade || undefined) : undefined,
          costCenterId: empCostCenterId || undefined,
          defaultLocationId: empDefaultLocationId || undefined,
          isRelieverEligible: empIsRelieverEligible,
          isStandbyEligible: empIsStandbyEligible,
          immediateSupervisorId: empImmediateSupervisorId || null,
          reportingManagerId: empReportingManagerId || null,
          projectSupervisorId: empProjectSupervisorId || null,
          siteSupervisorId: empSiteSupervisorId || null,
          isSupervisor: empIsSupervisor,
          supervisorScopeType: empSupervisorScopeType,
          companyId: empCompanyId || undefined,
          qidNumber: empQidNumber ? empQidNumber.trim() : undefined,
          qidExpiryDate: empQidExpiryDate || undefined,
          passportNumber: empPassportNumber ? empPassportNumber.trim().toUpperCase() : undefined,
          passportExpiryDate: empPassportExpiryDate || undefined,
          passportIssueDate: empPassportIssueDate || undefined,
          passportIssuingCountry: empPassportIssuingCountry ? empPassportIssuingCountry.trim() : undefined,
          dateOfJoining: empDateOfJoining || undefined,
          sponsor: empSponsor ? empSponsor.trim() : undefined,
        })
      });

      if (res.ok) {
        setIsAddEmpOpen(false);
        // Reset fields
        setEmpId("");
        setEmpName("");
        setEmpEmail("");
        setEmpPhone("");
        setEmpRole("EMPLOYEE");
        setEmpDeptId("");
        setEmpShiftId("GEN-001");
        setEmpPassword("");
        setEmpEmploymentStatus("ACTIVE");
        setEmpDutyStatus("OFF_DUTY");
        setEmpEmployeeCategory("WHITE_COLLAR");
        setEmpPositionCategoryId("");
        setEmpDefaultProjectId("");
        setEmpDefaultSiteId("");
        setEmpDesignationId("");
        setEmpTradeClassificationId("");
        setEmpCostCenterId("");
        setEmpDefaultLocationId("");
        setEmpIsRelieverEligible(false);
        setEmpImmediateSupervisorId("");
        setEmpReportingManagerId("");
        setEmpProjectSupervisorId("");
        setEmpSiteSupervisorId("");
        setEmpIsSupervisor(false);
        setEmpSupervisorScopeType("DIRECT_REPORTS");
        setEmpIsStandbyEligible(false);
        setEmpDefaultPunchLocationId("");
        setEmpAllowMultiplePunchLocations(false);
        setEmpAllowOfficePunch(true);
        setEmpAllowProjectSitePunch(true);
        setEmpAllowOnCallPunch(false);
        setEmpAllowOutOfZonePunch(false);
        setEmpRequireOutOfZoneReview(true);
        setEmpGeofenceRadiusOverrideMeters("");
        setEmpAllowedPunchLocationAssignments([]);
        setEmpCompanyId("");
        setEmpQidNumber("");
        setEmpQidExpiryDate("");
        setEmpPassportNumber("");
        setEmpPassportExpiryDate("");
        setEmpPassportIssueDate("");
        setEmpPassportIssuingCountry("");
        setEmpDateOfJoining("");
        setEmpSponsor("");
        setSponsorMode("select");
        setCountryMode("select");
        setAddTab("basic");
        fetchDb();
      } else {
        const err = await res.json();
        setValidationError(err.error || "Failed to create employee");
      }
    } catch (e) {
      setValidationError("Network or server connection failed");
    }
  };

  const handleEditEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) return;
    if (!validateEmployeeForm(empEmail, empName, empRole, selectedEmp.id, true)) return;

    if (empAuthMode !== "SSO" && empPassword) {
      if (empPassword !== empConfirmPassword) {
        setValidationError("Passwords do not match");
        return;
      }
      if (empPassword.length < 8) {
        setValidationError("Password must be at least 8 characters long");
        return;
      }
    }

    try {
      const res = await fetch(`/api/v1/employees/${selectedEmp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: empName,
          email: empEmail,
          phone: empPhone || null,
          role: empRole,
          departmentId: empDeptId || null,
          shiftId: empShiftId || null,
          employmentStatus: empEmploymentStatus,
          dutyStatus: empDutyStatus,
          employeeCategory: empEmployeeCategory,
          positionCategoryId: empEmployeeCategory === "BLUE_COLLAR" ? (empPositionCategoryId || null) : null,
          defaultProjectId: empEmployeeCategory === "BLUE_COLLAR" ? (empDefaultProjectId || null) : null,
          defaultSiteId: empEmployeeCategory === "BLUE_COLLAR" ? (empDefaultSiteId || null) : null,
          designationId: empDesignationId || null,
          tradeClassificationId: empTradeClassificationId || null,
          grade: empEmployeeCategory === "BLUE_COLLAR" ? (empGrade || null) : null,
          costCenterId: empCostCenterId || null,
          defaultLocationId: empDefaultLocationId || null,
          isRelieverEligible: empIsRelieverEligible,
          isStandbyEligible: empIsStandbyEligible,
          immediateSupervisorId: empImmediateSupervisorId || null,
          reportingManagerId: empReportingManagerId || null,
          projectSupervisorId: empProjectSupervisorId || null,
          siteSupervisorId: empSiteSupervisorId || null,
          isSupervisor: empIsSupervisor,
          supervisorScopeType: empSupervisorScopeType,
          usernameStrategy: empUsernameStrategy,
          username: empUsernameStrategy === "EMPLOYEE_CODE" ? selectedEmp.id : empUsernameStrategy === "EMAIL" ? empEmail : empUsername,
          webAccessEnabled: empWebAccessEnabled,
          mobileAccessEnabled: empMobileAccessEnabled,
          authMode: empAuthMode,
          isLoginEnabled: empIsLoginEnabled,
          mustChangePassword: empMustChangePassword,
          defaultPassword: empPassword || undefined,
          confirmDefaultPassword: empConfirmPassword || undefined,
          mustChangePasswordOnFirstLogin: empMustChangePassword,
          companyId: empCompanyId || null,
          qidNumber: empQidNumber ? empQidNumber.trim() : null,
          qidExpiryDate: empQidExpiryDate || null,
          passportNumber: empPassportNumber ? empPassportNumber.trim().toUpperCase() : null,
          passportExpiryDate: empPassportExpiryDate || null,
          passportIssueDate: empPassportIssueDate || null,
          passportIssuingCountry: empPassportIssuingCountry ? empPassportIssuingCountry.trim() : null,
          dateOfJoining: empDateOfJoining || null,
          sponsor: empSponsor ? empSponsor.trim() : null
        })
      });

      // Patch the punch policy
      await fetch(`/api/v1/employees/${selectedEmp.id}/punch-policy`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultPunchLocationId: empDefaultPunchLocationId || null,
          allowMultiplePunchLocations: empAllowMultiplePunchLocations,
          allowOfficePunch: empAllowOfficePunch,
          allowProjectSitePunch: empAllowProjectSitePunch,
          allowOnCallPunch: empAllowOnCallPunch,
          allowOutOfZonePunch: empAllowOutOfZonePunch,
          requireOutOfZoneReview: empRequireOutOfZoneReview,
          geofenceRadiusOverrideMeters: empGeofenceRadiusOverrideMeters || null
        })
      });

      if (res.ok) {
        setIsEditEmpOpen(false);
        setSelectedEmp(null);
        setEmpPositionCategoryId("");
        setEmpDefaultProjectId("");
        setEmpDefaultSiteId("");
        setEmpDesignationId("");
        setEmpTradeClassificationId("");
        setEmpCostCenterId("");
        setEmpDefaultLocationId("");
        setEmpIsRelieverEligible(false);
        setEmpIsStandbyEligible(false);
        fetchDb();
      } else {
        const err = await res.json();
        setValidationError(err.error || "Failed to update employee");
      }
    } catch (e) {
      setValidationError("Network or server connection failed");
    }
  };

  
  const handleLockAccount = async (id: string, lock: boolean) => {
    try {
      const res = await fetch(`/api/v1/admin/user-accounts/${id}/${lock ? 'lock' : 'unlock'}`, { method: "POST" });
      if (res.ok) {
        setEmpIsLocked(lock);
        const updated = await res.json();
        const failedAttempts = updated.employee?.failedLoginAttempts ?? updated.user?.failedLoginAttempts;
        if (failedAttempts !== undefined) {
           setEmpFailedLoginAttempts(failedAttempts);
        }
      } else {
        const err = await res.json();
        alert(err.error || "Failed to update account lock status");
      }
    } catch (e) {
      alert("Network error");
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) return;
    try {
      const res = await fetch(`/api/v1/admin/user-accounts/${selectedEmp.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tempPassword: resetTempPassword || undefined, forceChange: resetForceChange })
      });
      if (res.ok) {
        const data = await res.json();
        setGeneratedPassword(data.tempPassword);
        setEmpMustChangePassword(true);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to reset password");
      }
    } catch (e) {
      alert("Network error");
    }
  };
  
  const generateRandomPassword = () => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let pass = "";
    for (let i = 0; i < 12; i++) pass += chars[Math.floor(Math.random() * chars.length)];
    setResetTempPassword(pass);
  };

  const handleDeactivate = async (id: string) => {
    if (!confirm("Are you sure you want to deactivate this employee? This will restrict scheduling, integrations exports, and clock-ins.")) return;

    try {
      const res = await fetch(`/api/v1/employees/${id}`, {
        method: "DELETE"
      });
      if (res.ok) {
        setIsEditEmpOpen(false);
        setSelectedEmp(null);
        fetchDb();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to deactivate employee");
      }
    } catch (e) {
      alert("Failed to deactivate employee due to network connection issues");
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirmText !== "DELETE" || !employeeToDelete) return;
    try {
      const res = await fetch(`/api/v1/employees/${employeeToDelete}`, {
        method: "DELETE"
      });
      if (res.ok) {
        setIsDeleteModalOpen(false);
        setEmployeeToDelete(null);
        setDeleteConfirmText("");
        setIsEditEmpOpen(false);
        setSelectedEmp(null);
        fetchDb();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to delete employee");
      }
    } catch (e) {
      alert("Failed to delete employee");
    }
  };

  const handleActivate = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/employees/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employmentStatus: "ACTIVE" })
      });
      if (res.ok) {
        setIsEditEmpOpen(false);
        setSelectedEmp(null);
        fetchDb();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to activate employee");
      }
    } catch (e) {
      alert("Failed to activate employee");
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName || newDeptName.trim() === "") return;

    try {
      const res = await fetch("/api/v1/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newDeptName })
      });

      if (res.ok) {
        setNewDeptName("");
        fetchDb();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to create department");
      }
    } catch (e) {
      alert("Connection failed");
    }
  };

  const handleRenameDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDeptId || !editingDeptName || editingDeptName.trim() === "") return;

    try {
      const res = await fetch(`/api/v1/departments/${editingDeptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editingDeptName })
      });

      if (res.ok) {
        setEditingDeptId(null);
        setEditingDeptName("");
        fetchDb();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to rename department");
      }
    } catch (e) {
      alert("Connection failed");
    }
  };

  const populateEmpForm = (emp: any) => {
    setEmpName(emp.name || "");
    setEmpEmail(emp.email || "");
    setEmpProfilePhotoUrl(emp.profilePhotoUrl || "");
    setEmpProfilePhotoUpdatedAt(emp.profilePhotoUpdatedAt || "");
    setEmpPhone(emp.phone || "");
    setEmpRole(emp.role || "EMPLOYEE");
    setEmpDeptId(emp.departmentId || "");
    setEmpShiftId(emp.shiftId || "GEN-001");
    setEmpEmploymentStatus(emp.employmentStatus || (emp.isActive !== false ? "ACTIVE" : "INACTIVE"));
    setEmpDutyStatus(emp.dutyStatus || "OFF_DUTY");
    setEmpEmployeeCategory(emp.employeeCategory || "WHITE_COLLAR");
    setEmpPositionCategoryId((emp as any).positionCategoryId || "");
    setEmpDefaultProjectId((emp as any).defaultProjectId || "");
    setEmpDefaultSiteId((emp as any).defaultSiteId || "");
    setEmpDesignationId((emp as any).designationId || "");
    setEmpTradeClassificationId((emp as any).tradeClassificationId || "");
    setEmpGrade((emp as any).grade || (emp as any).displayGrade || "G1");
    setEmpCostCenterId((emp as any).costCenterId || "");
    setEmpDefaultLocationId((emp as any).defaultLocationId || "");
    setEmpIsRelieverEligible(!!(emp as any).isRelieverEligible);
    setEmpImmediateSupervisorId((emp as any).immediateSupervisorId || "");
    setEmpReportingManagerId((emp as any).reportingManagerId || "");
    setEmpProjectSupervisorId((emp as any).projectSupervisorId || "");
    setEmpSiteSupervisorId((emp as any).siteSupervisorId || "");
    setEmpIsSupervisor(!!(emp as any).isSupervisor);
    setEmpSupervisorScopeType((emp as any).supervisorScopeType || "DIRECT_REPORTS");
    setEmpCompanyId(emp.companyId || "");
    setEmpQidNumber(emp.qidNumber || "");
    setEmpQidExpiryDate(emp.qidExpiryDate ? new Date(emp.qidExpiryDate).toISOString().split("T")[0] : "");
    setEmpPassportNumber(emp.passportNumber || "");
    setEmpPassportExpiryDate(emp.passportExpiryDate ? new Date(emp.passportExpiryDate).toISOString().split("T")[0] : "");
    setEmpPassportIssueDate(emp.passportIssueDate ? new Date(emp.passportIssueDate).toISOString().split("T")[0] : "");
    setEmpPassportIssuingCountry(emp.passportIssuingCountry || "");
    if (emp.passportIssuingCountry && !countriesList.includes(emp.passportIssuingCountry)) {
      setCountryMode("manual");
    } else {
      setCountryMode("select");
    }
    setEmpDateOfJoining(emp.dateOfJoining ? new Date(emp.dateOfJoining).toISOString().split("T")[0] : "");
    setEmpSponsor(emp.sponsor || "");
    const matchesCompany = companies.some(c => (c.name || c.companyName || "").toLowerCase() === (emp.sponsor || "").toLowerCase());
    if (emp.sponsor && !matchesCompany) {
      setSponsorMode("manual");
    } else {
      setSponsorMode("select");
    }
    setEmpIsStandbyEligible(!!(emp as any).isStandbyEligible);
    setEmpDefaultPunchLocationId((emp as any).defaultPunchLocationId || "");
    setEmpAllowMultiplePunchLocations(!!(emp as any).allowMultiplePunchLocations);
    setEmpAllowOfficePunch((emp as any).allowOfficePunch !== false);
    setEmpAllowProjectSitePunch((emp as any).allowProjectSitePunch !== false);
    setEmpAllowOnCallPunch(!!(emp as any).allowOnCallPunch);
    setEmpAllowOutOfZonePunch(!!(emp as any).allowOutOfZonePunch);
    setEmpRequireOutOfZoneReview((emp as any).requireOutOfZoneReview !== false);
    setEmpGeofenceRadiusOverrideMeters((emp as any).geofenceRadiusOverrideMeters?.toString() || "");

    setEmpUsername((emp as any).username || "");
    setEmpAuthMode((emp as any).authMode || "LOCAL");
    setEmpIsLoginEnabled((emp as any).isLoginEnabled !== false);
    setEmpIsLocked(!!(emp as any).isLocked);
    setEmpMustChangePassword(!!(emp as any).mustChangePassword);
    setEmpFailedLoginAttempts((emp as any).failedLoginAttempts || 0);
    setEmpLastLoginAt((emp as any).lastLoginAt ? new Date((emp as any).lastLoginAt).toLocaleString() : null);
    setEmpPasswordUpdatedAt((emp as any).passwordUpdatedAt ? new Date((emp as any).passwordUpdatedAt).toLocaleString() : null);

    setEmpWebAccessEnabled((emp as any).webAccessEnabled !== false);
    setEmpMobileAccessEnabled((emp as any).mobileAccessEnabled !== false);
    const strategy = (emp as any).usernameStrategy || "MANUAL";
    setEmpUsernameStrategy(strategy as any);
  };

  const openEditModal = async (emp: Employee) => {
    setValidationError(null);
    setSelectedEmp(emp);
    populateEmpForm(emp); // Hydrate immediately with local fallback
    setEditTab("basic");
    setIsEditEmpOpen(true);
    setIsEditLoading(true);

    try {
      const [empRes, aplRes, balRes] = await Promise.all([
        fetch(`/api/v1/employees/${emp.id}`),
        fetch(`/api/v1/employees/${emp.id}/allowed-locations`),
        fetch(`/api/v1/employees/${emp.id}/leave-balances`)
      ]);

      if (empRes.ok) {
        const freshEmp = await empRes.json();
        if (freshEmp && freshEmp.id) {
          setSelectedEmp(freshEmp);
          populateEmpForm(freshEmp); // Hydrate with fresh DB data
        }
      } else {
        console.warn(`[Workforce] Failed to fetch latest employee details for ${emp.id}:`, empRes.statusText);
      }

      if (aplRes.ok) {
        setEmpAllowedPunchLocationAssignments(await aplRes.json());
      } else {
        setEmpAllowedPunchLocationAssignments([]);
      }
      if (balRes.ok) {
        setLeaveBalances(await balRes.json());
      } else {
        setLeaveBalances([]);
      }
    } catch (e) {
      console.error("[Workforce] Error hydrating employee edit modal:", e);
      setEmpAllowedPunchLocationAssignments([]);
      setLeaveBalances([]);
    } finally {
      setIsEditLoading(false);
    }
  };

  // CSV parsing & upload preview
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFile(file);
    setBulkUploadError("");

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      try {
        const res = await fetch("/api/v1/employees/bulk-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            csvText: text,
            fileName: file.name,
            updateExisting
          })
        });
        if (res.ok) {
          setBulkPreviewData(await res.json());
        } else {
          const err = await res.json();
          setBulkUploadError(err.error || "Failed to generate CSV upload preview.");
        }
      } catch (err) {
        setBulkUploadError("Connection failed generating CSV preview.");
      }
    };
    reader.readAsText(file);
  };

  const handleImportBulk = async () => {
    if (!bulkPreviewData || !bulkPreviewData.previewRows) return;
    setImporting(true);
    setBulkUploadError("");

    const validRows = bulkPreviewData.previewRows.filter((r: any) => r.isValid).map((r: any) => r.data);

    if (validRows.length === 0) {
      setBulkUploadError("No valid rows found to import.");
      setImporting(false);
      return;
    }

    try {
      const res = await fetch("/api/v1/employees/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validRows,
          fileName: bulkPreviewData.fileName,
          updateExisting
        })
      });

      if (res.ok) {
        setIsBulkUploadOpen(false);
        setBulkPreviewData(null);
        setBulkFile(null);
        fetchDb();
      } else {
        const err = await res.json();
        setBulkUploadError(err.error || "Failed to import rows.");
      }
    } catch (e) {
      setBulkUploadError("Network connection error during import.");
    } finally {
      setImporting(false);
    }
  };

  // ── Filter logic (legacy-safe) ───────────────────────────────────────────
  const filtered = employees.filter((emp) => {
    // Search: name / id / email / username / phone
    const name     = (emp.name     || "").toLowerCase();
    const eid      = (emp.id       || "").toLowerCase();
    const email    = (emp.email    || "").toLowerCase();
    const username = (emp.username || "").toLowerCase();
    const phone    = (emp.phone    || "").toLowerCase();
    const q        = search.toLowerCase();
    const matchesSearch = !q || name.includes(q) || eid.includes(q) || email.includes(q) || username.includes(q) || phone.includes(q);

    // Department / Company
    const matchesDept    = deptFilter    === "all" || emp.departmentId === deptFilter;
    const matchesCompany = companyFilter === "all" || emp.companyId    === companyFilter;

    // Employee Category – safe normalization, never excludes on missing
    const empCat = normalizeEmployeeCategory(emp);
    const matchesCategory =
      categoryFilter === "all" ||
      empCat === categoryFilter ||
      (!empCat && categoryFilter === "all"); // employees without category still visible in "all"

    // Trade / Position category (Blue-Collar extra filter)
    const matchesPositionCategory =
      positionCategoryFilter === "all" ||
      (emp as any).positionCategoryId === positionCategoryFilter;

    // Project / Site
    const empDeployments = deployments.filter(d => d.employeeId === emp.id);
    const matchesProject =
      projectFilter === "all" ||
      (emp as any).defaultProjectId === projectFilter ||
      empDeployments.some(d => d.projectId === projectFilter);
    const matchesSite =
      siteFilter === "all" ||
      (emp as any).defaultSiteId === siteFilter ||
      empDeployments.some(d => d.siteId === siteFilter);

    // Employment status – safe, never uses login/access fields
    const active = isEmployeeActive(emp);
    const matchesEmploymentStatus =
      employmentStatusFilter === "all" ||
      (employmentStatusFilter === "ACTIVE"   && active) ||
      (employmentStatusFilter === "INACTIVE" && !active);

    // Duty status
    const matchesDutyStatus =
      dutyStatusFilter === "all" ||
      emp.dutyStatus === dutyStatusFilter;

    return (
      matchesSearch &&
      matchesDept &&
      matchesCategory &&
      matchesPositionCategory &&
      matchesProject &&
      matchesSite &&
      matchesEmploymentStatus &&
      matchesDutyStatus &&
      matchesCompany
    );
  });

  if (status !== "loading" && session?.user && !canViewWorkforceDirectory(session.user as any)) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="text-center max-w-md p-6 bg-status-error/10 border border-status-error/20 rounded-2xl">
          <span className="material-symbols-outlined text-status-error text-5xl">gpp_bad</span>
          <h2 className="text-lg font-bold text-primary mt-2">Access Denied</h2>
          <p className="text-xs text-on-surface-variant mt-1">
            You do not have permission to access Workforce Directory.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-primary">Workforce Directory</h1>
          <p className="text-sm text-on-surface-variant">List of all registered field engineers, inspectors, and logistics staff</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {/* Dual View Toggle */}
          <div className="flex items-center bg-surface-container-low border border-outline-variant rounded-lg p-0.5" role="group" aria-label="View toggle">
            <button
              type="button"
              onClick={() => handleViewModeChange("tile")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                viewMode === "tile"
                  ? "bg-primary text-white shadow-sm"
                  : "text-on-surface-variant hover:text-primary hover:bg-surface"
              }`}
              title="Tile View"
              aria-label="Tile View"
              aria-pressed={viewMode === "tile"}
            >
              <span className="material-symbols-outlined text-[18px]">grid_view</span>
              <span>Tiles</span>
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange("list")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                viewMode === "list"
                  ? "bg-primary text-white shadow-sm"
                  : "text-on-surface-variant hover:text-primary hover:bg-surface"
              }`}
              title="List View"
              aria-label="List View"
              aria-pressed={viewMode === "list"}
            >
              <span className="material-symbols-outlined text-[18px]">format_list_bulleted</span>
              <span>List</span>
            </button>
          </div>

          <Link href="/workforce/verification-queue">
            <Button
              variant="workflow"
              className="font-bold flex items-center gap-1.5 text-xs"
            >
              <span className="material-symbols-outlined text-[18px] w-4 h-4">verified_user</span>
              <span>Verification Queue</span>
            </Button>
          </Link>
          <Button
            variant="secondary"
            onClick={() => {
              setIsBulkUploadOpen(true);
              setBulkFile(null);
              setBulkPreviewData(null);
              setBulkUploadError("");
            }}
            className="font-bold flex items-center gap-1.5 text-xs bg-surface border border-outline-variant"
          >
            <span className="material-symbols-outlined text-[18px] w-4 h-4 text-primary">upload_file</span>
            <span>Bulk Upload</span>
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setNewDeptName("");
              setEditingDeptId(null);
              setIsDeptModalOpen(true);
            }}
            className="font-bold flex items-center gap-1.5 text-xs"
          >
            <span className="material-symbols-outlined text-[18px] w-4 h-4 text-white">domain</span>
            <span>Departments</span>
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setValidationError(null);
              setEmpId("");
              setEmpName("");
              setEmpEmail("");
              setEmpPhone("");
              setEmpRole("EMPLOYEE");
              setEmpDeptId("");
              setEmpShiftId("GEN-001");
              setEmpPassword("");
              setEmpConfirmPassword("");
              setEmpEmploymentStatus("ACTIVE");
              setEmpDutyStatus("OFF_DUTY");
              setEmpEmployeeCategory("WHITE_COLLAR");
              setEmpUsernameStrategy("EMAIL");
              setEmpUsername("");
              setEmpWebAccessEnabled(true);
              setEmpMobileAccessEnabled(true);
              setCountryMode("select");
              setAddTab("basic");
              setIsAddEmpOpen(true);
            }}
            className="font-bold flex items-center gap-1.5 text-xs"
          >
            <span className="material-symbols-outlined text-[18px] w-4 h-4 text-white">person_add</span>
            <span>Add Employee</span>
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 flex flex-col md:flex-row items-center gap-4">
        <div className="relative flex-1 w-full">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">search</span>
          <input
            className="pl-10 pr-4 py-2 border border-outline-variant rounded-lg bg-surface text-sm w-full focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
            placeholder="Search by name, ID or email..."
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2 w-full md:w-auto">
          <select
            className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
          >
            <option value="all">All Companies</option>
            {companies.map((comp) => (
              <option key={comp.id} value={comp.id}>
                {formatCompanyLabel(comp)}
              </option>
            ))}
          </select>
          <select
            className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="all">All Departments</option>
            {departments.filter(d => companyFilter === "all" || d.companyId === companyFilter).map((dept) => (
              <option key={dept.id} value={dept.id}>
                {formatDepartmentLabel(dept)}
              </option>
            ))}
          </select>
          <select
            className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
            value={employmentStatusFilter}
            onChange={(e) => setEmploymentStatusFilter(e.target.value)}
          >
            <option value="all">All Employment Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Deactivated</option>
          </select>
          <select
            className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
            value={dutyStatusFilter}
            onChange={(e) => setDutyStatusFilter(e.target.value)}
          >
            <option value="all">All Duty Statuses</option>
            <option value="OFF_DUTY">Offline</option>
            <option value="ON_DUTY">On Duty</option>
            <option value="ON_BREAK">On Break</option>
            <option value="ON_LEAVE">On Leave</option>
          </select>
          <select
            className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All Categories</option>
            <option value="WHITE_COLLAR">White Collar</option>
            <option value="BLUE_COLLAR">Blue Collar</option>
          </select>
          {categoryFilter === "BLUE_COLLAR" && (
            <>
              <select
                className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
                value={positionCategoryFilter}
                onChange={(e) => setPositionCategoryFilter(e.target.value)}
              >
                <option value="all">All Trades</option>
                {positionCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
              <select
                className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
              >
                <option value="all">All Projects</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>{formatProjectLabel(proj)}</option>
                ))}
              </select>
              <select
                className="bg-surface border border-outline-variant text-sm rounded-lg py-2 px-4 focus:ring-2 focus:ring-primary/20 focus:border-primary w-full sm:w-48 outline-none"
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                disabled={projectFilter === "all"}
              >
                <option value="all">All Sites</option>
                {filterSites.map((site) => (
                  <option key={site.id} value={site.id}>{formatProjectSiteLabel(site)}</option>
                ))}
              </select>
            </>
          )}
          <Button 
            variant="secondary" 
            onClick={handleResetFilters}
            className="flex items-center gap-1.5 text-xs bg-surface border border-outline-variant"
          >
            <span className="material-symbols-outlined text-[16px] text-on-surface-variant">filter_alt_off</span>
            Reset Filters
          </Button>
        </div>
      </Card>

      {/* Employee Grid */}
      {employees.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <span className="material-symbols-outlined text-[48px] text-on-surface-variant/40 mb-4">group_off</span>
          <p className="text-lg font-bold text-on-surface-variant">No employee data loaded</p>
          <p className="text-sm text-on-surface-variant/60 mt-1">Check the employee API or mock database connection.</p>
          <Button variant="secondary" onClick={fetchDb} className="mt-4 text-xs">Retry</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <span className="material-symbols-outlined text-[48px] text-on-surface-variant/40 mb-4">filter_alt_off</span>
          <p className="text-lg font-bold text-on-surface-variant">No employees match the selected filters</p>
          <p className="text-sm text-on-surface-variant/60 mt-1">Try adjusting or resetting your filters.</p>
          <Button variant="secondary" onClick={handleResetFilters} className="mt-4 text-xs">Reset Filters</Button>
        </div>
      ) : viewMode === "tile" ? (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((emp) => {
          const isEmpActive = isEmployeeActive(emp);
          const empDept = departments.find(d => d.id === emp.departmentId)?.name || emp.department || "N/A";
          const defaultProject = projects.find(p => p.id === (emp as any).defaultProjectId);
          const defaultSite = allSites.find(s => s.id === (emp as any).defaultSiteId);
          const tradeCategory = positionCategories.find(c => c.id === (emp as any).positionCategoryId);
          const empDeployments = deployments.filter(d => d.employeeId === emp.id);

          return (
            <Card key={emp.id} className={`flex flex-col justify-between ${!isEmpActive ? "opacity-60 bg-surface-container-low" : ""}`}>
              <div className="flex justify-between items-start gap-4">
                <div className="flex gap-3">
                  <div className="w-10 h-10 rounded-full bg-secondary-container/10 flex items-center justify-center overflow-hidden font-bold text-primary border border-secondary-container/20 shrink-0">
                    {emp.profilePhotoUrl ? (
                      <img src={`${emp.profilePhotoUrl}?v=${emp.profilePhotoUpdatedAt || ''}`} alt={emp.name} className="w-full h-full object-cover" />
                    ) : (
                      emp.name.split(" ").map((n) => n[0]).join("")
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-primary text-sm">{emp.name}</h3>
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">{emp.role}</p>
                    <div className="mt-1">
                      <span className="px-1.5 py-0.5 rounded text-[8px] font-black bg-secondary/10 text-secondary uppercase">
                        {normalizeEmployeeCategory(emp) === "BLUE_COLLAR" ? "Blue Collar" : normalizeEmployeeCategory(emp) === "WHITE_COLLAR" ? "White Collar" : "Unassigned"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <Badge variant={isEmpActive ? "success" : "neutral"}>
                    {isEmpActive ? "Active" : "Deactivated"}
                  </Badge>
                  {isEmpActive && (
                    <Badge
                      variant={
                        emp.status === "On Duty" || emp.dutyStatus === "ON_DUTY"
                          ? "success"
                          : emp.status === "On Break" || emp.dutyStatus === "ON_BREAK"
                          ? "warning"
                          : emp.status === "On Leave" || emp.dutyStatus === "ON_LEAVE"
                          ? "pending"
                          : emp.status === "Suspended" || emp.dutyStatus === "SUSPENDED"
                          ? "error"
                          : "neutral"
                      }
                    >
                      {emp.dutyStatus === "ON_DUTY" ? "On Duty" :
                       emp.dutyStatus === "OFF_DUTY" ? "Offline" :
                       emp.dutyStatus === "ON_BREAK" ? "On Break" :
                       emp.dutyStatus === "ON_LEAVE" ? "On Leave" :
                       emp.dutyStatus === "SUSPENDED" ? "Suspended" :
                       emp.status || "Offline"}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-border-subtle grid grid-cols-2 gap-y-2 gap-x-4 text-[11px] text-on-surface-variant">
                <div>
                  <p className="opacity-60 font-semibold uppercase">ID</p>
                  <p className="font-mono text-xs mt-0.5 text-primary font-bold">{emp.id}</p>
                </div>
                <div>
                  <p className="opacity-60 font-semibold uppercase">Company</p>
                  {(() => {
                    const comp = companies.find(c => c.id === emp.companyId);
                    return comp ? (
                      <p className="font-bold text-primary mt-0.5">{comp.companyCode} — {comp.companyName}</p>
                    ) : (
                      <p className="font-bold text-status-error bg-status-error/10 px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1 mt-0.5">
                        ⚠️ Company missing
                      </p>
                    );
                  })()}
                </div>
                <div>
                  <p className="opacity-60 font-semibold uppercase">Department</p>
                  <p className="font-bold text-primary mt-0.5">{empDept}</p>
                </div>
                {emp.employeeCategory === "BLUE_COLLAR" && (
                  <>
                    <div>
                      <p className="opacity-60 font-semibold uppercase">Trade/Position</p>
                      <p className="font-bold text-primary mt-0.5">{tradeCategory?.name || "N/A"}</p>
                    </div>
                    <div>
                      <p className="opacity-60 font-semibold uppercase">Default Site</p>
                      <p className="font-bold text-primary mt-0.5 text-ellipsis overflow-hidden whitespace-nowrap" title={defaultSite ? `${defaultProject?.projectName || ""} - ${defaultSite?.siteName || ""}` : ""}>
                        {defaultSite ? `${defaultProject?.projectCode || ""}: ${defaultSite.siteName}` : "N/A"}
                      </p>
                    </div>
                    {empDeployments.length > 0 && (
                      <div className="col-span-2 bg-secondary/5 border border-secondary/15 rounded-lg p-2.5 mt-1">
                        <p className="text-[9px] opacity-70 font-bold uppercase tracking-wider text-secondary flex items-center gap-1">
                          <span className="material-symbols-outlined text-[12px]">assignment_ind</span>
                          <span>Today's Deployments</span>
                        </p>
                        {empDeployments.map((d, idx) => {
                          const proj = projects.find(p => p.id === d.projectId);
                          const site = allSites.find(s => s.id === d.siteId);
                          return (
                            <p key={idx} className="font-bold text-primary text-[10px] mt-1">
                              • {proj?.projectName || "Proj"}: {site?.siteName || "Site"} ({d.startTime} - {d.endTime})
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
                <div className="col-span-2">
                  <p className="opacity-60 font-semibold uppercase">Email</p>
                  <p className="font-medium text-primary mt-0.5 break-all">{emp.email}</p>
                </div>
                {emp.phone && (
                  <div className="col-span-2">
                    <p className="opacity-60 font-semibold uppercase">Phone</p>
                    <p className="font-medium text-primary mt-0.5">{emp.phone}</p>
                  </div>
                )}
              </div>

              <div className="mt-6 flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1 font-bold text-xs py-1.5"
                  onClick={() => { openEditModal(emp); }}
                >
                  Edit Profile
                </Button>
                <Button
                  variant="workflow"
                  className="font-bold text-xs py-1.5 px-3"
                  onClick={() => { setComplianceModalEmp(emp); }}
                >
                  Compliance
                </Button>
                {!isEmpActive ? (
                  (isStrictAdmin || isSessionAdminOrHR) && (
                    <Button
                      variant="success"
                      className="font-bold text-xs py-1.5 px-3"
                      onClick={() => handleActivate(emp.id)}
                    >
                      Activate
                    </Button>
                  )
                ) : (
                  isStrictAdmin && (
                    <Button
                      variant="ghost"
                      className="text-status-error hover:bg-red-50 font-bold text-xs py-1.5 px-3 border border-outline-variant"
                      onClick={() => {
                        setEmployeeToDelete(emp.id);
                        setDeleteConfirmText("");
                        setIsDeleteModalOpen(true);
                      }}
                    >
                      Delete Employee
                    </Button>
                  )
                )}
              </div>
            </Card>
          );
        })}
      </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-low border-b border-border-subtle">
                <tr>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Employee</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Employee ID</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Category</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Company</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Department</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Trade / Position</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Default Site</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Employment Status</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Duty Status</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant">Contact</th>
                  <th className="px-4 py-3 font-bold text-on-surface-variant text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filtered.map((emp) => {
                  const isEmpActive = isEmployeeActive(emp);
                  const empDept = departments.find(d => d.id === emp.departmentId)?.name || emp.department || "N/A";
                  const defaultProject = projects.find(p => p.id === (emp as any).defaultProjectId);
                  const defaultSite = allSites.find(s => s.id === (emp as any).defaultSiteId);
                  const tradeCategory = positionCategories.find(c => c.id === (emp as any).positionCategoryId);
                  const category = normalizeEmployeeCategory(emp);
                  const comp = companies.find(c => c.id === emp.companyId);

                  return (
                    <tr key={emp.id} className={`hover:bg-surface-container-lowest transition-colors ${!isEmpActive ? "opacity-60 bg-surface-container-low" : ""}`}>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-secondary-container/10 flex items-center justify-center overflow-hidden font-bold text-primary border border-secondary-container/20 shrink-0 text-xs">
                            {emp.profilePhotoUrl ? (
                              <img src={`${emp.profilePhotoUrl}?v=${emp.profilePhotoUpdatedAt || ''}`} alt={emp.name} className="w-full h-full object-cover" />
                            ) : (
                              emp.name.split(" ").map((n) => n[0]).join("")
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-primary text-sm">{emp.name}</div>
                            <div className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">{emp.role}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="font-mono text-xs text-primary font-bold">{emp.id}</span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded text-[10px] font-black bg-secondary/10 text-secondary uppercase">
                          {category === "BLUE_COLLAR" ? "Blue Collar" : category === "WHITE_COLLAR" ? "White Collar" : "Unassigned"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {comp ? (
                          <div className="text-xs font-bold text-primary">
                            {comp.companyCode} — {comp.companyName}
                          </div>
                        ) : (
                          <span className="font-bold text-status-error bg-status-error/10 px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1">
                            ⚠️ Company missing
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="text-xs font-bold text-primary">{empDept}</span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="text-xs font-medium text-primary">
                          {tradeCategory?.name || (emp as any).tradeClassification?.name || (emp as any).designation?.name || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap max-w-[180px] truncate" title={defaultSite ? `${defaultProject?.projectName || ""} - ${defaultSite?.siteName || ""}` : ""}>
                        <span className="text-xs text-on-surface-variant font-medium">
                          {defaultSite ? `${defaultProject?.projectCode || ""}: ${defaultSite.siteName}` : "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <Badge variant={isEmpActive ? "success" : "neutral"}>
                          {isEmpActive ? "Active" : "Deactivated"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isEmpActive ? (
                          <Badge
                            variant={
                              emp.status === "On Duty" || emp.dutyStatus === "ON_DUTY"
                                ? "success"
                                : emp.status === "On Break" || emp.dutyStatus === "ON_BREAK"
                                ? "warning"
                                : emp.status === "On Leave" || emp.dutyStatus === "ON_LEAVE"
                                ? "pending"
                                : emp.status === "Suspended" || emp.dutyStatus === "SUSPENDED"
                                ? "error"
                                : "neutral"
                            }
                          >
                            {emp.dutyStatus === "ON_DUTY" ? "On Duty" :
                             emp.dutyStatus === "OFF_DUTY" ? "Offline" :
                             emp.dutyStatus === "ON_BREAK" ? "On Break" :
                             emp.dutyStatus === "ON_LEAVE" ? "On Leave" :
                             emp.dutyStatus === "SUSPENDED" ? "Suspended" :
                             emp.status || "Offline"}
                          </Badge>
                        ) : (
                          <span className="text-xs text-on-surface-variant opacity-50">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-xs text-primary font-medium">{emp.email || "—"}</div>
                        {emp.phone && <div className="text-[11px] text-on-surface-variant">{emp.phone}</div>}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            className="font-bold text-xs py-1 px-2.5"
                            onClick={() => { openEditModal(emp); }}
                          >
                            Edit Profile
                          </Button>
                          <Button
                            variant="workflow"
                            className="font-bold text-xs py-1 px-2.5"
                            onClick={() => { setComplianceModalEmp(emp); }}
                          >
                            Compliance
                          </Button>
                          {!isEmpActive ? (
                            (isStrictAdmin || isSessionAdminOrHR) && (
                              <Button
                                variant="success"
                                className="font-bold text-xs py-1 px-2.5"
                                onClick={() => handleActivate(emp.id)}
                              >
                                Activate
                              </Button>
                            )
                          ) : (
                            isStrictAdmin && (
                              <Button
                                variant="ghost"
                                className="text-status-error hover:bg-red-50 font-bold text-xs py-1 px-2.5 border border-outline-variant"
                                onClick={() => {
                                  setEmployeeToDelete(emp.id);
                                  setDeleteConfirmText("");
                                  setIsDeleteModalOpen(true);
                                }}
                              >
                                Delete Employee
                              </Button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Delete Confirmation Modal */}
      <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} title="Confirm Employee Deletion">
        <div className="space-y-4 text-xs font-semibold p-1">
          <div className="p-3.5 bg-status-error/10 border border-status-error/20 text-status-error rounded-xl space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold">
              <span className="material-symbols-outlined text-lg">warning</span>
              <span>CRITICAL SECURITY NOTICE</span>
            </div>
            <p className="leading-relaxed text-[11px]">
              Deleting this employee will remove/disable the employee from active workforce usage, login access, manpower directories, future deployments, and active assignments. Historical records may be retained for audit and reporting.
            </p>
          </div>

          <div className="space-y-1.5 text-[11px]">
            <p className="text-[10px] uppercase font-bold text-outline-variant">Please confirm the following:</p>
            <ul className="list-disc list-inside space-y-1 text-on-surface-variant font-medium">
              <li>Linked user login account will be disabled.</li>
              <li>Active coordinator assignments will be deactivated.</li>
              <li>Future shift assignments and deployments will be removed.</li>
              <li>Historical transaction history will be preserved.</li>
            </ul>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-outline-variant">
              To proceed, please type <span className="text-status-error font-extrabold select-all">DELETE</span> below:
            </label>
            <Input
              placeholder="Type DELETE to confirm"
              value={deleteConfirmText}
              onChange={(e: any) => setDeleteConfirmText(e.target.value)}
              className="text-xs font-mono font-bold uppercase"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4 mt-6">
            <Button variant="secondary" type="button" onClick={() => setIsDeleteModalOpen(false)}>Cancel</Button>
            <Button
              variant="error"
              type="button"
              disabled={deleteConfirmText !== "DELETE"}
              onClick={handleConfirmDelete}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>

      {/* Bulk Upload Modal */}
      <Modal isOpen={isBulkUploadOpen} onClose={() => setIsBulkUploadOpen(false)} title="Bulk Upload Employees Gateway">
        <div className="space-y-4 text-xs font-medium">
          <div className="p-4 bg-surface-container-low border border-border-subtle rounded-xl flex justify-between items-center">
            <div>
              <p className="font-bold text-primary">Download Template</p>
              <p className="text-[10px] text-outline-variant">Standard schema fields layout rules template file.</p>
            </div>
            <Link
              href="/api/v1/employees/bulk-template"
              className="bg-primary text-white hover:bg-primary/95 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[16px]">download</span> Download CSV
            </Link>
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-outline-variant">Upload CSV Data File</label>
            <input
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              className="w-full bg-surface-container-low border border-border-subtle rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="updateExisting"
              checked={updateExisting}
              onChange={(e) => setUpdateExisting(e.target.checked)}
              className="w-4 h-4 rounded text-primary focus:ring-0"
            />
            <label htmlFor="updateExisting" className="text-xs text-primary font-bold cursor-pointer select-none">
              Update existing employee records if IDs match
            </label>
          </div>

          {bulkUploadError && (
            <div className="p-3 bg-status-error/15 text-status-error font-bold rounded-lg border border-status-error/35">
              {bulkUploadError}
            </div>
          )}

          {bulkPreviewData && (
            <div className="space-y-3">
              <div className="flex gap-4 border-y border-border-subtle py-2 text-[10px] font-bold text-outline-variant justify-around text-center">
                <div>
                  <p>Total Rows</p>
                  <p className="text-lg font-black text-primary">{bulkPreviewData.totalRows}</p>
                </div>
                <div>
                  <p className="text-status-success">Valid rows</p>
                  <p className="text-lg font-black text-status-success">{bulkPreviewData.validRows}</p>
                </div>
                <div>
                  <p className="text-status-error">Invalid rows</p>
                  <p className="text-lg font-black text-status-error">{bulkPreviewData.invalidRows}</p>
                </div>
              </div>

              {bulkPreviewData.previewRows && (
                <div className="max-h-[30vh] overflow-y-auto space-y-2 pr-1 border border-border-subtle/50 rounded-xl p-3 bg-surface-container-lowest">
                  <p className="text-[10px] font-bold text-outline-variant uppercase">Row Preview Statuses:</p>
                  {bulkPreviewData.previewRows.map((row: any) => (
                    <div key={row.rowNum} className={`p-2.5 rounded-lg border text-[11px] ${row.isValid ? 'bg-status-success/5 border-status-success/15' : 'bg-status-error/5 border-status-error/15'}`}>
                      <div className="flex justify-between items-center font-bold">
                        <span className="text-primary">Row {row.rowNum}: {row.data.fullName || "N/A"} ({row.data.employeeId || "NO ID"})</span>
                        <Badge variant={row.isValid ? "success" : "error"}>{row.isValid ? "Valid" : "Invalid"}</Badge>
                      </div>
                      {row.errors.length > 0 && (
                        <div className="mt-1 text-[10px] text-status-error font-bold list-disc list-inside">
                          {row.errors.map((err: string, i: number) => (
                            <p key={i}>• {err}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
                <Button variant="secondary" onClick={() => setBulkPreviewData(null)}>Clear</Button>
                <Button onClick={handleImportBulk} disabled={importing || bulkPreviewData.validRows === 0}>
                  {importing ? "Importing..." : `Import ${bulkPreviewData.validRows} Valid Rows`}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Add Employee Modal */}
      <Modal isOpen={isAddEmpOpen} onClose={() => setIsAddEmpOpen(false)} title="Register New Employee" size="6xl">
        <form onSubmit={handleAddEmployee} className="space-y-4">
          {validationError && (
            <div className="p-3 bg-status-error/10 border border-status-error/20 text-status-error text-xs font-semibold rounded-lg">
              {validationError}
            </div>
          )}

          <div className="flex border-b border-outline-variant/30 mb-4 overflow-x-auto no-scrollbar">
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'basic' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('basic')}>Basic Info</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'assignment' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('assignment')}>Work Assignment</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'identity' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('identity')}>Identity Documents</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'punch' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('punch')}>Punch Settings</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'supervisor' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('supervisor')}>Supervisor & Reporting</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'account' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('account')}>Account Access</button>
            <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${addTab === 'leave-balances' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setAddTab('leave-balances')}>Leave Balances</button>
          </div>

          {/* BASIC INFO TAB */}
          {addTab === 'basic' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Employee ID *"
                  placeholder="e.g. AA-1002"
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  required
                />
                <Input
                  label="Full Name *"
                  placeholder="e.g. Ahmed Al-Mansoori"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Email Address *"
                  type="email"
                  placeholder="e.g. ahmed@alhattab.qa"
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  required
                />
                <Input
                  label="Phone Number"
                  placeholder="e.g. +974 5555 4433"
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Worker Category</label>
                  <select
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    value={empEmployeeCategory}
                    onChange={(e) => setEmpEmployeeCategory(e.target.value)}
                  >
                    <option value="WHITE_COLLAR">White Collar (Staff)</option>
                    <option value="BLUE_COLLAR">Blue Collar (Laborer)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Role</label>
                  <select
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value)}
                  >
                    <option value="EMPLOYEE">EMPLOYEE (Mobile App)</option>
                    <option value="SUPERVISOR">SUPERVISOR (Web Admin)</option>
                    <option value="ADMIN">ADMIN (Full Control)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Employment Status</label>
                  <select
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    value={empEmploymentStatus}
                    onChange={(e) => setEmpEmploymentStatus(e.target.value)}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">DEACTIVATED</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Duty Status</label>
                  <select
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    value={empDutyStatus}
                    onChange={(e) => setEmpDutyStatus(e.target.value)}
                  >
                    <option value="OFF_DUTY">Offline</option>
                    <option value="ON_DUTY">On Duty</option>
                    <option value="ON_BREAK">On Break</option>
                    <option value="ON_LEAVE">On Leave</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* WORK ASSIGNMENT TAB */}
          {addTab === 'assignment' && (
            <div className="space-y-4">
              <div className="p-4 bg-surface-container border border-outline-variant/30 rounded-xl space-y-3">
                <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Company & Department</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Company *</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empCompanyId}
                      onChange={(e) => handleCompanyChange(e.target.value)}
                      required={empEmploymentStatus === 'ACTIVE'}
                    >
                      <option value="">Select Company</option>
                      {companies.map((c) => (
                        <option key={c.id} value={c.id}>{formatCompanyLabel(c)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Department</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empDeptId}
                      onChange={(e) => setEmpDeptId(e.target.value)}
                    >
                      <option value="">Select Department (Optional)</option>
                      {departments.filter(d => !empCompanyId || !d.companyId || d.companyId === empCompanyId).map((d) => (
                        <option key={d.id} value={d.id}>{formatDepartmentLabel(d)}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Default Shift</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empShiftId}
                      onChange={(e) => setEmpShiftId(e.target.value)}
                    >
                      <option value="GEN-001">General Shift (9 AM - 6 PM)</option>
                      <option value="MOR-102">Morning Shift (6 AM - 2 PM)</option>
                      <option value="AFT-103">Afternoon Shift (2 PM - 10 PM)</option>
                      <option value="NGT-201">Night Shift (10 PM - 6 AM)</option>
                    </select>
                  </div>
                  {empEmployeeCategory === "WHITE_COLLAR" && (
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Designation *</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empDesignationId}
                        onChange={(e) => setEmpDesignationId(e.target.value)}
                      >
                        <option value="">Select Designation</option>
                        {designations.map((d) => (
                          <option key={d.id} value={d.id}>{formatDesignationLabel(d)}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {empEmployeeCategory === "BLUE_COLLAR" && (
                <div className="p-4 bg-secondary/5 border border-secondary/10 rounded-xl space-y-3">
                  <p className="text-[10px] font-bold text-secondary uppercase tracking-wider">Blue Collar Core Settings</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Trade / Position Category *</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empPositionCategoryId}
                        onChange={(e) => setEmpPositionCategoryId(e.target.value)}
                        required
                      >
                        <option value="">Select Trade/Position Category</option>
                        {positionCategories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Grade *</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empGrade}
                        onChange={(e) => setEmpGrade(e.target.value)}
                        required
                      >
                        <option value="">Select Grade</option>
                        <option value="G1">G1</option>
                        <option value="G2">G2</option>
                        <option value="G3">G3</option>
                        <option value="G4">G4</option>
                        <option value="G5">G5</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Project</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empDefaultProjectId}
                        onChange={(e) => setEmpDefaultProjectId(e.target.value)}
                      >
                        <option value="">Select Project</option>
                        {projects.filter(p => !empCompanyId || p.companyId === empCompanyId).map((p) => (
                          <option key={p.id} value={p.id}>{formatProjectLabel(p)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Site</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empDefaultSiteId}
                        onChange={(e) => setEmpDefaultSiteId(e.target.value)}
                        disabled={!empDefaultProjectId}
                      >
                        <option value="">Select Site</option>
                        {formSites.map((s) => (
                          <option key={s.id} value={s.id}>{formatProjectSiteLabel(s)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-4 bg-primary/5 border border-primary/10 rounded-xl space-y-3">
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Location & Allocation Settings</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                      Default Location {empEmployeeCategory === "WHITE_COLLAR" ? "*" : "(Optional)"}
                    </label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empDefaultLocationId}
                      onChange={(e) => setEmpDefaultLocationId(e.target.value)}
                      required={empEmploymentStatus === 'ACTIVE' && empEmployeeCategory === 'WHITE_COLLAR'}
                    >
                      <option value="">Select Location</option>
                      {locations.filter(l => !empCompanyId || !l.companyId || l.companyId === empCompanyId).length === 0 ? (
                        <option value="" disabled>No locations found for selected company</option>
                      ) : (
                        locations.filter(l => !empCompanyId || !l.companyId || l.companyId === empCompanyId).map((l) => (
                          <option key={l.id} value={l.id}>{formatLocationLabel(l)}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Cost Center</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empCostCenterId}
                      onChange={(e) => setEmpCostCenterId(e.target.value)}
                    >
                      <option value="">Select Cost Center</option>
                      {costCenters.filter(cc => !empCompanyId || !cc.companyId || cc.companyId === empCompanyId).length === 0 ? (
                        <option value="" disabled>No cost centers found for selected company</option>
                      ) : (
                        costCenters.filter(cc => !empCompanyId || !cc.companyId || cc.companyId === empCompanyId).map((cc) => (
                          <option key={cc.id} value={cc.id}>{formatCostCenterLabel(cc)}</option>
                        ))
                      )}
                    </select>
                  </div>
                </div>
                <div className="flex gap-6 pt-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empIsRelieverEligible}
                      onChange={(e) => setEmpIsRelieverEligible(e.target.checked)}
                      className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                    />
                    Eligible as Reliever / Cover
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empIsStandbyEligible}
                      onChange={(e) => setEmpIsStandbyEligible(e.target.checked)}
                      className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                    />
                    Standby Pool Operative
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* IDENTITY DOCUMENTS TAB */}
          {addTab === 'identity' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Qatar ID Number"
                  value={empQidNumber}
                  onChange={(e) => setEmpQidNumber(e.target.value)}
                  placeholder="e.g. 28232400123"
                />
                <Input
                  label="Qatar ID Expiry Date"
                  type="date"
                  value={empQidExpiryDate}
                  onChange={(e) => setEmpQidExpiryDate(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Passport Number"
                  value={empPassportNumber}
                  onChange={(e) => setEmpPassportNumber(e.target.value)}
                  placeholder="e.g. EP123456"
                />
                {countryMode === "select" ? (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Passport Issue Country</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empPassportIssuingCountry}
                      onChange={(e) => {
                        if (e.target.value === "manual") {
                          setCountryMode("manual");
                          setEmpPassportIssuingCountry("");
                        } else {
                          setEmpPassportIssuingCountry(e.target.value);
                        }
                      }}
                    >
                      <option value="">Select Country</option>
                      {countriesList.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                      <option value="manual">Other / Manual Entry</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1 relative">
                    <Input
                      label="Passport Issue Country"
                      value={empPassportIssuingCountry}
                      onChange={(e) => setEmpPassportIssuingCountry(e.target.value)}
                      placeholder="Enter country name"
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-8 text-[10px] font-bold text-primary hover:underline"
                      onClick={() => {
                        setCountryMode("select");
                        setEmpPassportIssuingCountry("");
                      }}
                    >
                      Use Dropdown
                    </button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Passport Issue Date"
                  type="date"
                  value={empPassportIssueDate}
                  onChange={(e) => setEmpPassportIssueDate(e.target.value)}
                />
                <Input
                  label="Passport Expiry Date"
                  type="date"
                  value={empPassportExpiryDate}
                  onChange={(e) => setEmpPassportExpiryDate(e.target.value)}
                />
              </div>
               <div className="grid grid-cols-2 gap-4">
                {sponsorMode === "select" ? (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Sponsor</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empSponsor}
                      onChange={(e) => {
                        if (e.target.value === "manual") {
                          setSponsorMode("manual");
                          setEmpSponsor("");
                        } else {
                          setEmpSponsor(e.target.value);
                        }
                      }}
                    >
                      <option value="">Select Sponsor</option>
                      {companies.map(c => {
                        const code = c.code || c.companyCode || "";
                        const name = c.name || c.companyName || "";
                        return (
                          <option key={c.id} value={name}>
                            {code ? `${code} — ${name}` : name}
                          </option>
                        );
                      })}
                      <option value="manual">Other / Manual Sponsor</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1 relative">
                    <Input
                      label="Sponsor"
                      value={empSponsor}
                      onChange={(e) => setEmpSponsor(e.target.value)}
                      placeholder="Enter custom sponsor name"
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-8 text-[10px] font-bold text-primary hover:underline"
                      onClick={() => {
                        setSponsorMode("select");
                        setEmpSponsor("");
                      }}
                    >
                      Use Dropdown
                    </button>
                  </div>
                )}
                <Input
                  label="Date of Joining"
                  type="date"
                  value={empDateOfJoining}
                  onChange={(e) => setEmpDateOfJoining(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* PUNCH SETTINGS TAB */}
          {addTab === 'punch' && (
            <div className="space-y-4">
              <div className="p-4 bg-tertiary/5 border border-tertiary/10 rounded-xl space-y-4">
                <p className="text-[10px] font-bold text-tertiary uppercase tracking-wider">Mobile Punch-in Settings</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Mobile Punch Location</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empDefaultPunchLocationId}
                      onChange={(e) => setEmpDefaultPunchLocationId(e.target.value)}
                    >
                      <option value="">-- Let System Decide Automatically --</option>
                      {allowedPunchLocations.length === 0 ? (
                        <option value="" disabled>No punch locations configured. Please create punch locations in Master Data first.</option>
                      ) : (
                        allowedPunchLocations.map((l) => (
                          <option key={l.id} value={l.id}>{l.name} ({l.locationType})</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Geofence Radius Override (m)</label>
                    <input
                      type="number"
                      placeholder="e.g. 500"
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empGeofenceRadiusOverrideMeters}
                      onChange={(e) => setEmpGeofenceRadiusOverrideMeters(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border-subtle">
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowMultiplePunchLocations} onChange={(e) => setEmpAllowMultiplePunchLocations(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Multiple Locations</label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOfficePunch} onChange={(e) => setEmpAllowOfficePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Office Punch</label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowProjectSitePunch} onChange={(e) => setEmpAllowProjectSitePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Project Site Punch</label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOnCallPunch} onChange={(e) => setEmpAllowOnCallPunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow On-Call Location Punch</label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOutOfZonePunch} onChange={(e) => setEmpAllowOutOfZonePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Out of Zone Punch</label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empRequireOutOfZoneReview} onChange={(e) => setEmpRequireOutOfZoneReview(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" disabled={!empAllowOutOfZonePunch}/> Flag Out of Zone for Review</label>
                </div>
              </div>
            </div>
          )}

          {/* SUPERVISOR & REPORTING TAB */}
          {addTab === 'supervisor' && (
            <div className="space-y-4">
              <div className="p-4 bg-primary/5 border border-primary/10 rounded-xl space-y-4">
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Hierarchy Assignment</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Immediate Supervisor</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empImmediateSupervisorId}
                      onChange={(e) => setEmpImmediateSupervisorId(e.target.value)}
                    >
                      <option value="">Select Supervisor</option>
                      {getFilteredSupervisors().map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Reporting Manager</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empReportingManagerId}
                      onChange={(e) => setEmpReportingManagerId(e.target.value)}
                    >
                      <option value="">Select Manager</option>
                      {getFilteredSupervisors().map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                    </select>
                  </div>
                </div>
                {empEmployeeCategory === 'BLUE_COLLAR' && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Project Supervisor</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empProjectSupervisorId}
                        onChange={(e) => setEmpProjectSupervisorId(e.target.value)}
                      >
                        <option value="">Select Project Supervisor</option>
                        {getFilteredSupervisors().map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Site Supervisor</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empSiteSupervisorId}
                        onChange={(e) => setEmpSiteSupervisorId(e.target.value)}
                      >
                        <option value="">Select Site Supervisor</option>
                        {getFilteredSupervisors().map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 bg-tertiary/5 border border-tertiary/10 rounded-xl space-y-4">
                <p className="text-[10px] font-bold text-tertiary uppercase tracking-wider">Supervisor Scope</p>
                <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={empIsSupervisor}
                    onChange={(e) => setEmpIsSupervisor(e.target.checked)}
                    className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                  />
                  Employee is a Supervisor
                </label>
                {empIsSupervisor && (
                  <div className="space-y-1 pt-2">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Supervisor Scope Type</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empSupervisorScopeType}
                      onChange={(e) => setEmpSupervisorScopeType(e.target.value)}
                    >
                      <option value="DIRECT_REPORTS">Direct Reports Only</option>
                      <option value="DEPARTMENT">Department-Wide</option>
                      <option value="PROJECT">Project-Wide</option>
                      <option value="SITE">Site-Wide</option>
                      <option value="COMPANY">Company-Wide</option>
                      <option value="CUSTOM">Custom Scope</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ACCOUNT ACCESS TAB */}
          {addTab === 'account' && (
            <div className="space-y-4">
              <div className="p-4 bg-surface-container-lowest border border-outline-variant/50 rounded-xl space-y-4">
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Access Permissions</p>
                <div className="flex gap-6">
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empWebAccessEnabled}
                      onChange={(e) => setEmpWebAccessEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                    />
                    Allow Web Application Access
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empMobileAccessEnabled}
                      onChange={(e) => setEmpMobileAccessEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                    />
                    Allow Mobile Application Access
                  </label>
                </div>
              </div>

              <div className="p-4 bg-surface-container-lowest border border-outline-variant/50 rounded-xl space-y-4">
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Account Settings</p>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Username Generation</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empUsernameStrategy}
                      onChange={(e) => setEmpUsernameStrategy(e.target.value as any)}
                    >
                      <option value="EMPLOYEE_CODE">Auto (Employee Code)</option>
                      <option value="EMAIL">Auto (Email)</option>
                      <option value="MANUAL">Manual Entry</option>
                    </select>
                    <p className="text-[10px] text-on-surface-variant/70 leading-normal mt-1">
                      💡 Blue Collar uses Employee ID as username. White Collar uses Email.
                    </p>
                  </div>
                  
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Username Preview / Input</label>
                    {empUsernameStrategy !== "MANUAL" ? (
                      <div className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-xs font-mono text-on-surface-variant/80 select-all select-none">
                        {empEmployeeCategory === "BLUE_COLLAR" 
                          ? (empId || "(Enter Employee Code in Basic Info)") 
                          : (empEmail || "(Enter Email in Basic Info)")}
                      </div>
                    ) : (
                      <Input
                        value={empUsername}
                        onChange={(e) => setEmpUsername(e.target.value)}
                        placeholder="e.g. ahmed.mansoori"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Auth Mode</label>
                    <select
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      value={empAuthMode}
                      onChange={(e) => setEmpAuthMode(e.target.value)}
                    >
                      <option value="LOCAL">Local Only</option>
                      <option value="SSO">SSO Only</option>
                      <option value="LOCAL_AND_SSO">Local & SSO</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-6 pt-6">
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={empIsLoginEnabled}
                        onChange={(e) => setEmpIsLoginEnabled(e.target.checked)}
                        className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                      />
                      Login Enabled
                    </label>
                  </div>
                </div>

                {empAuthMode !== "SSO" && (
                  <div className="grid grid-cols-2 gap-4 border-t border-outline-variant/30 pt-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Default Password</label>
                      <div className="flex gap-2">
                        <Input
                          type="text"
                          placeholder="Optional (Default: Password123!)"
                          value={empPassword}
                          onChange={(e) => setEmpPassword(e.target.value)}
                          className="flex-1 font-mono animate-fade-in"
                        />
                        <Button
                          variant="secondary"
                          type="button"
                          onClick={() => {
                            const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
                            let pass = "";
                            for (let i = 0; i < 12; i++) pass += chars[Math.floor(Math.random() * chars.length)];
                            setEmpPassword(pass);
                            setEmpConfirmPassword(pass);
                            setEmpMustChangePassword(true);
                          }}
                        >
                          Generate
                        </Button>
                      </div>
                    </div>
                    <div className="flex items-center gap-6 pt-6">
                      <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                        <input
                          type="checkbox"
                          checked={empMustChangePassword}
                          onChange={(e) => setEmpMustChangePassword(e.target.checked)}
                          className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                        />
                        Force Password Change on First Login
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LEAVE BALANCES TAB */}
          {addTab === 'leave-balances' && (
            <div className="py-12 text-center bg-surface border border-outline-variant/30 rounded-2xl">
              <span className="material-symbols-outlined text-[48px] text-on-surface-variant/40 mb-2">flight_takeoff</span>
              <p className="text-sm font-semibold text-on-surface">Leave Balances Tab</p>
              <p className="text-xs text-on-surface-variant mt-1">Please save this new employee profile first to configure leave balances.</p>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4 mt-6">
            <Button variant="secondary" type="button" onClick={() => setIsAddEmpOpen(false)}>Cancel</Button>
            <Button type="submit">Register Employee</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Employee Modal */}
      <Modal isOpen={isEditEmpOpen} onClose={() => setIsEditEmpOpen(false)} title="Edit Employee Profile" size="6xl">
        {selectedEmp ? (
          <form onSubmit={handleEditEmployee} className="space-y-4">
            {validationError && (
              <div className="p-3 bg-status-error/10 border border-status-error/20 text-status-error text-xs font-semibold rounded-lg">
                {validationError}
              </div>
            )}

            {isEditLoading && (
              <div className="p-3 bg-primary/10 border border-primary/20 text-primary text-xs font-semibold rounded-lg flex items-center gap-2">
                <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-primary border-t-transparent"></div>
                Syncing latest profile details from database...
              </div>
            )}

            {profileLoadFailed && isSessionAdminOrHR && (
              <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 text-yellow-600 text-xs font-semibold rounded-lg flex items-center gap-2">
                <span className="material-symbols-outlined text-sm">warning</span>
                Could not load current employee profile, using session permissions.
              </div>
            )}
            
            <div className="flex border-b border-outline-variant/30 mb-4 overflow-x-auto no-scrollbar">
              <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'basic' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('basic')}>Basic Info</button>
              <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'assignment' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('assignment')}>Work Assignment</button>
              <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'identity' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('identity')}>Identity Documents</button>
              <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'punch' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('punch')}>Punch Settings</button>
              <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'supervisor' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('supervisor')}>Supervisor & Reporting</button>
              {showAdminTabs && (
                <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'account' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('account')}>Login & Account Access</button>
              )}
              {showAdminTabs && (
                <button type="button" className={`px-4 py-2 text-xs font-bold border-b-2 whitespace-nowrap ${editTab === 'leave-balances' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`} onClick={() => setEditTab('leave-balances')}>Leave Balances</button>
              )}
            </div>

            {/* BASIC INFO TAB */}
            {editTab === 'basic' && (
              <div className="space-y-4">
                {/* Profile Photo Upload Section */}
                <div className="p-4 bg-surface-container-low border border-outline-variant/30 rounded-2xl flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-secondary-container/20 overflow-hidden border border-outline-variant flex items-center justify-center shrink-0 relative group">
                    {empProfilePhotoUrl ? (
                      <img src={`${empProfilePhotoUrl}?v=${empProfilePhotoUpdatedAt}`} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xl font-bold text-primary">
                        {empName.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)}
                      </span>
                    )}
                    {uploadingPhoto && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center backdrop-blur-sm">
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-on-surface">Employee Profile Photo</p>
                    <p className="text-[10px] text-on-surface-variant">PNG, JPG, or WebP up to 5MB.</p>
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        type="button"
                        className="h-7 px-3 text-[10px] font-bold py-0"
                        disabled={uploadingPhoto}
                        onClick={() => {
                          const fileInput = document.getElementById("editProfilePhotoInput") as HTMLInputElement;
                          fileInput?.click();
                        }}
                      >
                        Change Photo
                      </Button>
                      <input
                        type="file"
                        id="editProfilePhotoInput"
                        className="hidden"
                        accept="image/jpeg, image/png, image/webp, image/jpg"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;

                          if (file.size > 5 * 1024 * 1024) {
                            setPhotoError("File must be smaller than 5MB");
                            return;
                          }
                          const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
                          if (!allowedTypes.includes(file.type)) {
                            setPhotoError("Invalid file type. Only JPG, PNG, and WebP are allowed.");
                            return;
                          }

                          setUploadingPhoto(true);
                          setPhotoError("");

                          const formData = new FormData();
                          formData.append("file", file);

                          try {
                            const res = await fetch(`/api/v1/employees/${selectedEmp.id}/profile-photo`, {
                              method: "POST",
                              body: formData,
                            });

                            const result = await res.json();
                            if (!res.ok) {
                              throw new Error(result.error || "Upload failed");
                            }

                            // Update local states
                            setEmpProfilePhotoUrl(result.profilePhotoUrl);
                            setEmpProfilePhotoUpdatedAt(result.profilePhotoUpdatedAt);

                            // Trigger global custom events to sync layout shell
                            window.dispatchEvent(new Event("profile-updated"));

                            // Refresh directory list
                            fetchDb();
                          } catch (err: any) {
                            setPhotoError(err.message || "Failed to upload photo");
                          } finally {
                            setUploadingPhoto(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </div>
                    {photoError && (
                      <p className="text-[10px] text-status-error font-medium">{photoError}</p>
                    )}
                  </div>
                </div>

                <Input label="Employee ID (Read-only)" value={selectedEmp.id} disabled />
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Full Name" value={empName} onChange={(e) => setEmpName(e.target.value)} required />
                  <Input label="Email Address" type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} required />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Phone Number" value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Duty Status</label>
                    <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDutyStatus} onChange={(e) => setEmpDutyStatus(e.target.value)}>
                      <option value="OFF_DUTY">Offline</option>
                      <option value="ON_DUTY">On Duty</option>
                      <option value="ON_BREAK">On Break</option>
                      <option value="ON_LEAVE">On Leave</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Worker Category</label>
                    <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empEmployeeCategory} onChange={(e) => setEmpEmployeeCategory(e.target.value)}>
                      <option value="WHITE_COLLAR">White Collar (Staff)</option>
                      <option value="BLUE_COLLAR">Blue Collar (Laborer)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Employment Status</label>
                    <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empEmploymentStatus} onChange={(e) => setEmpEmploymentStatus(e.target.value)}>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="INACTIVE">DEACTIVATED</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* WORK ASSIGNMENT TAB */}
            {editTab === 'assignment' && (
              <div className="space-y-4">
                <div className="p-4 bg-surface-container border border-outline-variant/30 rounded-xl space-y-3">
                  <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Company & Department</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Company *</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empCompanyId}
                        onChange={(e) => handleCompanyChange(e.target.value)}
                        required={empEmploymentStatus === 'ACTIVE'}
                      >
                        <option value="">Select Company</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>{formatCompanyLabel(c)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Department</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDeptId} onChange={(e) => setEmpDeptId(e.target.value)}>
                        <option value="">Select Department (Optional)</option>
                        {departments.filter(d => !empCompanyId || !d.companyId || d.companyId === empCompanyId).map((d) => <option key={d.id} value={d.id}>{formatDepartmentLabel(d)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Role</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empRole} onChange={(e) => setEmpRole(e.target.value)}>
                        <option value="EMPLOYEE">EMPLOYEE</option>
                        <option value="SUPERVISOR">SUPERVISOR</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Default Shift</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empShiftId} onChange={(e) => setEmpShiftId(e.target.value)}>
                        <option value="GEN-001">General Shift (9 AM - 6 PM)</option>
                        <option value="MOR-102">Morning Shift (6 AM - 2 PM)</option>
                        <option value="AFT-103">Afternoon Shift (2 PM - 10 PM)</option>
                        <option value="NGT-201">Night Shift (10 PM - 6 AM)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {empEmployeeCategory === "WHITE_COLLAR" && (
                  <div className="p-4 bg-surface-container border border-outline-variant/30 rounded-xl space-y-3">
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">General Designation</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Designation *</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDesignationId} onChange={(e) => setEmpDesignationId(e.target.value)}>
                          <option value="">Select Designation</option>
                          {designations.map((d) => <option key={d.id} value={d.id}>{formatDesignationLabel(d)}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
  
                {empEmployeeCategory === "BLUE_COLLAR" && (
                  <div className="p-4 bg-secondary/5 border border-secondary/10 rounded-xl space-y-3">
                    <p className="text-[10px] font-bold text-secondary uppercase tracking-wider">Blue Collar Core Settings</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Trade / Position Category *</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empPositionCategoryId} onChange={(e) => setEmpPositionCategoryId(e.target.value)} required>
                          <option value="">Select Trade/Position Category</option>
                          {positionCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Grade *</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empGrade} onChange={(e) => setEmpGrade(e.target.value)} required>
                          <option value="">Select Grade</option>
                          <option value="G1">G1</option>
                          <option value="G2">G2</option>
                          <option value="G3">G3</option>
                          <option value="G4">G4</option>
                          <option value="G5">G5</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Project</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDefaultProjectId} onChange={(e) => setEmpDefaultProjectId(e.target.value)}>
                          <option value="">Select Project</option>
                          {projects.filter(p => !empCompanyId || p.companyId === empCompanyId).map((p) => <option key={p.id} value={p.id}>{formatProjectLabel(p)}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Site</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDefaultSiteId} onChange={(e) => setEmpDefaultSiteId(e.target.value)} disabled={!empDefaultProjectId}>
                          <option value="">Select Site</option>
                          {formSites.map((s) => <option key={s.id} value={s.id}>{formatProjectSiteLabel(s)}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
                <div className="p-4 bg-primary/5 border border-primary/10 rounded-xl space-y-3">
                  <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Location & Allocation Settings</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                        Default Location {empEmployeeCategory === "WHITE_COLLAR" ? "*" : "(Optional)"}
                      </label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDefaultLocationId} onChange={(e) => setEmpDefaultLocationId(e.target.value)} required={empEmploymentStatus === 'ACTIVE' && empEmployeeCategory === 'WHITE_COLLAR'}>
                        <option value="">Select Location</option>
                        {locations.filter(l => !empCompanyId || !l.companyId || l.companyId === empCompanyId).length === 0 ? (
                          <option value="" disabled>No locations found for selected company</option>
                        ) : (
                          locations.filter(l => !empCompanyId || !l.companyId || l.companyId === empCompanyId).map((l) => (
                            <option key={l.id} value={l.id}>{formatLocationLabel(l)}</option>
                          ))
                        )}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Cost Center</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empCostCenterId} onChange={(e) => setEmpCostCenterId(e.target.value)}>
                        <option value="">Select Cost Center</option>
                        {costCenters.filter(cc => !empCompanyId || !cc.companyId || cc.companyId === empCompanyId).length === 0 ? (
                          <option value="" disabled>No cost centers found for selected company</option>
                        ) : (
                          costCenters.filter(cc => !empCompanyId || !cc.companyId || cc.companyId === empCompanyId).map((cc) => (
                            <option key={cc.id} value={cc.id}>{formatCostCenterLabel(cc)}</option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                  <div className="flex gap-6 pt-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer">
                      <input type="checkbox" checked={empIsRelieverEligible} onChange={(e) => setEmpIsRelieverEligible(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0" />
                      Eligible as Reliever / Cover
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer">
                      <input type="checkbox" checked={empIsStandbyEligible} onChange={(e) => setEmpIsStandbyEligible(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0" />
                      Standby Pool Operative
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* IDENTITY DOCUMENTS TAB */}
            {editTab === 'identity' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Qatar ID Number" value={empQidNumber} onChange={(e) => setEmpQidNumber(e.target.value)} placeholder="e.g. 28232400123" />
                  <Input label="Qatar ID Expiry Date" type="date" value={empQidExpiryDate} onChange={(e) => setEmpQidExpiryDate(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Passport Number" value={empPassportNumber} onChange={(e) => setEmpPassportNumber(e.target.value)} placeholder="e.g. EP123456" />
                  {countryMode === "select" ? (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Passport Issue Country</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empPassportIssuingCountry}
                        onChange={(e) => {
                          if (e.target.value === "manual") {
                            setCountryMode("manual");
                            setEmpPassportIssuingCountry("");
                          } else {
                            setEmpPassportIssuingCountry(e.target.value);
                          }
                        }}
                      >
                        <option value="">Select Country</option>
                        {countriesList.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                        <option value="manual">Other / Manual Entry</option>
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-1 relative">
                      <Input
                        label="Passport Issue Country"
                        value={empPassportIssuingCountry}
                        onChange={(e) => setEmpPassportIssuingCountry(e.target.value)}
                        placeholder="Enter country name"
                      />
                      <button
                        type="button"
                        className="absolute right-2 top-8 text-[10px] font-bold text-primary hover:underline"
                        onClick={() => {
                          setCountryMode("select");
                          setEmpPassportIssuingCountry("");
                        }}
                      >
                        Use Dropdown
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Passport Issue Date" type="date" value={empPassportIssueDate} onChange={(e) => setEmpPassportIssueDate(e.target.value)} />
                  <Input label="Passport Expiry Date" type="date" value={empPassportExpiryDate} onChange={(e) => setEmpPassportExpiryDate(e.target.value)} />
                </div>
                 <div className="grid grid-cols-2 gap-4">
                  {sponsorMode === "select" ? (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Sponsor</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empSponsor}
                        onChange={(e) => {
                          if (e.target.value === "manual") {
                            setSponsorMode("manual");
                            setEmpSponsor("");
                          } else {
                            setEmpSponsor(e.target.value);
                          }
                        }}
                      >
                        <option value="">Select Sponsor</option>
                        {companies.map(c => {
                          const code = c.code || c.companyCode || "";
                          const name = c.name || c.companyName || "";
                          return (
                            <option key={c.id} value={name}>
                              {code ? `${code} — ${name}` : name}
                            </option>
                          );
                        })}
                        <option value="manual">Other / Manual Sponsor</option>
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-1 relative">
                      <Input
                        label="Sponsor"
                        value={empSponsor}
                        onChange={(e) => setEmpSponsor(e.target.value)}
                        placeholder="Enter custom sponsor name"
                      />
                      <button
                        type="button"
                        className="absolute right-2 top-8 text-[10px] font-bold text-primary hover:underline"
                        onClick={() => {
                          setSponsorMode("select");
                          setEmpSponsor("");
                        }}
                      >
                        Use Dropdown
                      </button>
                    </div>
                  )}
                  <Input label="Date of Joining" type="date" value={empDateOfJoining} onChange={(e) => setEmpDateOfJoining(e.target.value)} />
                </div>
              </div>
            )}

            {/* PUNCH SETTINGS TAB */}
            {editTab === 'punch' && (
              <div className="space-y-4">
                <div className="p-4 bg-tertiary/5 border border-tertiary/10 rounded-xl space-y-4">
                  <p className="text-[10px] font-bold text-tertiary uppercase tracking-wider">Mobile Punch-in Settings</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Default Mobile Punch Location</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empDefaultPunchLocationId} onChange={(e) => setEmpDefaultPunchLocationId(e.target.value)}>
                        <option value="">-- Let System Decide Automatically --</option>
                        {allowedPunchLocations.length === 0 ? (
                          <option value="" disabled>No punch locations configured. Please create punch locations in Master Data first.</option>
                        ) : (
                          allowedPunchLocations.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.locationType})</option>)
                        )}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Geofence Radius Override (m)</label>
                      <input type="number" placeholder="e.g. 500" className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empGeofenceRadiusOverrideMeters} onChange={(e) => setEmpGeofenceRadiusOverrideMeters(e.target.value)} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border-subtle">
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowMultiplePunchLocations} onChange={(e) => setEmpAllowMultiplePunchLocations(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Multiple Locations</label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOfficePunch} onChange={(e) => setEmpAllowOfficePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Office Punch</label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowProjectSitePunch} onChange={(e) => setEmpAllowProjectSitePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Project Site Punch</label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOnCallPunch} onChange={(e) => setEmpAllowOnCallPunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow On-Call Location Punch</label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empAllowOutOfZonePunch} onChange={(e) => setEmpAllowOutOfZonePunch(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" /> Allow Out of Zone Punch</label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer"><input type="checkbox" checked={empRequireOutOfZoneReview} onChange={(e) => setEmpRequireOutOfZoneReview(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" disabled={!empAllowOutOfZonePunch}/> Flag Out of Zone for Review</label>
                  </div>
                </div>

                <div className="p-4 bg-primary/5 border border-primary/10 rounded-xl space-y-3 mt-4">
                  <p className="text-[10px] font-bold text-primary uppercase tracking-wider font-mono">Additional Punch Locations Management</p>
                  {allowedPunchLocations.length === 0 ? (
                    <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 text-yellow-600 text-xs font-semibold rounded-lg flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm">warning</span>
                      <span>No punch locations configured. Please create punch locations in Master Data first.</span>
                    </div>
                  ) : empAllowMultiplePunchLocations && (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Additional Allowed Locations</label>
                      <div className="flex gap-2 mb-2 flex-wrap">
                        {empAllowedPunchLocationAssignments.map((a: any) => (
                          <div key={a.id} className="flex items-center gap-2 bg-primary/10 text-primary text-xs px-2 py-1 rounded-full">
                            <span>{a.allowedPunchLocation?.name}</span>
                            <button 
                              type="button" 
                              onClick={async () => {
                                const res = await fetch(`/api/v1/employees/${selectedEmp?.id}/allowed-locations?assignmentId=${a.id}`, { method: "DELETE" });
                                if (res.ok) {
                                  setEmpAllowedPunchLocationAssignments(prev => prev.filter(x => x.id !== a.id));
                                }
                              }}
                              className="text-primary hover:text-red-500 font-bold"
                            >
                              &times;
                            </button>
                          </div>
                        ))}
                      </div>
                      
                      <div className="flex gap-2">
                         <select
                          className="flex-1 bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                          id="newAllowedLocationSelect"
                        >
                          <option value="">Add Allowed Location...</option>
                          {allowedPunchLocations.filter(l => !empAllowedPunchLocationAssignments.some((a: any) => a.allowedPunchLocationId === l.id) && l.id !== empDefaultPunchLocationId).map((l) => (
                            <option key={l.id} value={l.id}>{l.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            const sel = document.getElementById("newAllowedLocationSelect") as HTMLSelectElement;
                            if (!sel || !sel.value) return;
                            const res = await fetch(`/api/v1/employees/${selectedEmp?.id}/allowed-locations`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ allowedPunchLocationId: sel.value })
                            });
                            if (res.ok) {
                              const assignment = await res.json();
                              setEmpAllowedPunchLocationAssignments(prev => [...prev, assignment]);
                              sel.value = "";
                            }
                          }}
                          className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SUPERVISOR & REPORTING TAB */}
            {editTab === 'supervisor' && (
              <div className="space-y-4">
                <div className="p-4 bg-primary/5 border border-primary/10 rounded-xl space-y-4">
                  <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Hierarchy Assignment</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Immediate Supervisor</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empImmediateSupervisorId} onChange={(e) => setEmpImmediateSupervisorId(e.target.value)}>
                        <option value="">Clear Supervisor</option>
                        {getFilteredSupervisors(selectedEmp.id).map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Reporting Manager</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empReportingManagerId} onChange={(e) => setEmpReportingManagerId(e.target.value)}>
                        <option value="">Clear Manager</option>
                        {getFilteredSupervisors(selectedEmp.id).map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                      </select>
                    </div>
                  </div>
                  {empEmployeeCategory === 'BLUE_COLLAR' && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Project Supervisor</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empProjectSupervisorId} onChange={(e) => setEmpProjectSupervisorId(e.target.value)}>
                          <option value="">Clear Project Supervisor</option>
                          {getFilteredSupervisors(selectedEmp.id).map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Site Supervisor</label>
                        <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empSiteSupervisorId} onChange={(e) => setEmpSiteSupervisorId(e.target.value)}>
                          <option value="">Clear Site Supervisor</option>
                          {getFilteredSupervisors(selectedEmp.id).map(e => <option key={e.id} value={e.id}>{formatSupervisorLabel(e)}</option>)}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 bg-tertiary/5 border border-tertiary/10 rounded-xl space-y-4">
                  <p className="text-[10px] font-bold text-tertiary uppercase tracking-wider">Supervisor Scope</p>
                  <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                    <input type="checkbox" checked={empIsSupervisor} onChange={(e) => setEmpIsSupervisor(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0" />
                    Employee is a Supervisor
                  </label>
                  {empIsSupervisor && (
                    <div className="space-y-1 pt-2">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Supervisor Scope Type</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empSupervisorScopeType} onChange={(e) => setEmpSupervisorScopeType(e.target.value)}>
                        <option value="DIRECT_REPORTS">Direct Reports Only</option>
                        <option value="DEPARTMENT">Department-Wide</option>
                        <option value="PROJECT">Project-Wide</option>
                        <option value="SITE">Site-Wide</option>
                        <option value="COMPANY">Company-Wide</option>
                        <option value="CUSTOM">Custom Scope</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* LOGIN & ACCOUNT ACCESS TAB */}
            {editTab === 'account' && showAdminTabs && (
              <div className="space-y-4">
                <div className="p-4 bg-surface-container-lowest border border-outline-variant/50 rounded-xl space-y-4">
                  <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Access Permissions</p>
                  <div className="flex gap-6">
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={empWebAccessEnabled}
                        onChange={(e) => setEmpWebAccessEnabled(e.target.checked)}
                        className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                      />
                      Allow Web Application Access
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={empMobileAccessEnabled}
                        onChange={(e) => setEmpMobileAccessEnabled(e.target.checked)}
                        className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0"
                      />
                      Allow Mobile Application Access
                    </label>
                  </div>
                </div>

                <div className="p-4 bg-surface-container-lowest border border-outline-variant/50 rounded-xl space-y-4">
                  <div className="flex justify-between items-start">
                    <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Account Settings</p>
                    {empIsLocked && <Badge variant="error">ACCOUNT LOCKED</Badge>}
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Username Generation</label>
                      <select
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        value={empUsernameStrategy}
                        onChange={(e) => setEmpUsernameStrategy(e.target.value as any)}
                      >
                        <option value="EMPLOYEE_CODE">Auto (Employee Code)</option>
                        <option value="EMAIL">Auto (Email)</option>
                        <option value="MANUAL">Manual Entry</option>
                      </select>
                      <p className="text-[10px] text-on-surface-variant/70 leading-normal mt-1">
                        💡 Blue Collar uses Employee ID as username. White Collar uses Email.
                      </p>
                    </div>
                    
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Username Preview / Input</label>
                      {empUsernameStrategy !== "MANUAL" ? (
                        <div className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-xs font-mono text-on-surface-variant/80 select-all select-none">
                          {empEmployeeCategory === "BLUE_COLLAR" 
                            ? (selectedEmp.id) 
                            : (empEmail || "(Enter Email in Basic Info)")}
                        </div>
                      ) : (
                        <Input
                          value={empUsername}
                          onChange={(e) => setEmpUsername(e.target.value)}
                          placeholder="e.g. john.doe"
                        />
                      )}
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Auth Mode</label>
                      <select className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-2.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" value={empAuthMode} onChange={(e) => setEmpAuthMode(e.target.value)}>
                        <option value="LOCAL">Local Only</option>
                        <option value="SSO">SSO Only</option>
                        <option value="LOCAL_AND_SSO">Local & SSO</option>
                      </select>
                    </div>
                    <div className="flex gap-6 pt-6">
                      <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                        <input type="checkbox" checked={empIsLoginEnabled} onChange={(e) => setEmpIsLoginEnabled(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0" />
                        Login Enabled
                      </label>
                      {empAuthMode !== "SSO" && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                          <input type="checkbox" checked={empMustChangePassword} onChange={(e) => setEmpMustChangePassword(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary focus:ring-0" />
                          Must Change Password
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="p-3 bg-surface-container-low rounded-lg border border-border-subtle">
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase">Failed Logins</p>
                    <p className="text-lg font-black text-on-surface mt-1">{empFailedLoginAttempts}</p>
                  </div>
                  <div className="p-3 bg-surface-container-low rounded-lg border border-border-subtle">
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase">Last Login</p>
                    <p className="text-sm font-semibold text-on-surface mt-1">{empLastLoginAt || 'Never'}</p>
                  </div>
                  <div className="p-3 bg-surface-container-low rounded-lg border border-border-subtle">
                    <p className="text-[10px] font-bold text-on-surface-variant uppercase">Password Updated</p>
                    <p className="text-sm font-semibold text-on-surface mt-1">{empPasswordUpdatedAt || 'Never'}</p>
                  </div>
                </div>

                <div className="flex gap-2 pt-4 border-t border-border-subtle">
                  {empAuthMode !== "SSO" && (
                    <Button variant="secondary" type="button" onClick={() => setIsResetPasswordOpen(true)}>Reset Password</Button>
                  )}
                  {empIsLocked ? (
                    <Button variant="success" type="button" onClick={() => handleLockAccount(selectedEmp.id, false)}>Unlock Account</Button>
                  ) : (
                    <Button variant="error" type="button" onClick={() => handleLockAccount(selectedEmp.id, true)}>Lock Account</Button>
                  )}
                </div>
              </div>
            )}

            {/* LEAVE BALANCES TAB */}
            {editTab === 'leave-balances' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center bg-surface-container-low p-4 rounded-xl border border-border-subtle">
                  <div>
                    <h3 className="text-xs font-bold text-on-surface">Leave Balances for Year {new Date().getFullYear()}</h3>
                    <p className="text-[10px] text-on-surface-variant mt-0.5">Manage annual allotments, adjustments, and carry forward days.</p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => {
                      setBalLeaveTypeId("");
                      setBalYear(new Date().getFullYear());
                      setBalAllocatedDays(0);
                      setBalCarriedForwardDays(0);
                      setBalAdjustmentDays(0);
                      setBalUsedDays(0);
                      setBalPendingDays(0);
                      setBalRemarks("");
                      setBalError("");
                      setIsAddBalanceOpen(true);
                    }}
                  >
                    + Setup Leave Balance
                  </Button>
                </div>

                {leaveBalances.length === 0 ? (
                  <div className="py-12 text-center bg-surface border border-outline-variant/30 rounded-2xl">
                    <span className="material-symbols-outlined text-[40px] text-on-surface-variant/40 mb-2">flight_takeoff</span>
                    <p className="text-xs font-semibold text-on-surface">No Leave Balances Configured</p>
                    <p className="text-[10px] text-on-surface-variant mt-1">Configure leave types and available days for this employee.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-outline-variant/30 rounded-xl bg-surface">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-surface-container-low text-on-surface-variant font-bold border-b border-outline-variant/30">
                          <th className="p-3">Leave Type</th>
                          <th className="p-3 text-center">Year</th>
                          <th className="p-3 text-right">Allocated</th>
                          <th className="p-3 text-right">Carried Fwd</th>
                          <th className="p-3 text-right">Adjustment</th>
                          <th className="p-3 text-right">Used</th>
                          <th className="p-3 text-right">Pending</th>
                          <th className="p-3 text-right font-black text-primary">Available</th>
                          <th className="p-3">Remarks</th>
                          <th className="p-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaveBalances.map((bal) => {
                          const available = bal.availableDays !== undefined
                            ? bal.availableDays
                            : (Number(bal.allocatedDays || 0) + Number(bal.carriedForwardDays || 0) + Number(bal.adjustmentDays || 0) - Number(bal.usedDays || 0) - Number(bal.pendingDays || 0));
                          
                          return (
                            <tr key={bal.id} className="border-b border-outline-variant/20 hover:bg-surface-container-lowest">
                              <td className="p-3 font-semibold">{bal.leaveType?.name || bal.leaveTypeId}</td>
                              <td className="p-3 text-center font-mono">{bal.year}</td>
                              <td className="p-3 text-right font-mono">{bal.allocatedDays}</td>
                              <td className="p-3 text-right font-mono">{bal.carriedForwardDays || 0}</td>
                              <td className="p-3 text-right font-mono">{bal.adjustmentDays || 0}</td>
                              <td className="p-3 text-right font-mono">{bal.usedDays || 0}</td>
                              <td className="p-3 text-right font-mono">{bal.pendingDays || 0}</td>
                              <td className="p-3 text-right font-mono font-black text-primary bg-primary/5">{available}</td>
                              <td className="p-3 max-w-[150px] truncate text-on-surface-variant" title={bal.remarks}>{bal.remarks || "-"}</td>
                              <td className="p-3 text-center">
                                <div className="flex justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedBalance(bal);
                                      setBalLeaveTypeId(bal.leaveTypeId);
                                      setBalYear(bal.year);
                                      setBalAllocatedDays(bal.allocatedDays);
                                      setBalCarriedForwardDays(bal.carriedForwardDays || 0);
                                      setBalAdjustmentDays(bal.adjustmentDays || 0);
                                      setBalUsedDays(bal.usedDays || 0);
                                      setBalPendingDays(bal.pendingDays || 0);
                                      setBalRemarks(bal.remarks || "");
                                      setBalError("");
                                      setIsEditBalanceOpen(true);
                                    }}
                                    className="p-1 rounded text-primary hover:bg-primary/10 transition-colors"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (confirm(`Are you sure you want to delete the ${bal.leaveType?.name || "leave"} balance for ${bal.year}?`)) {
                                        try {
                                          const deleteRes = await fetch(`/api/v1/employees/${selectedEmp.id}/leave-balances/${bal.id}`, {
                                            method: "DELETE"
                                          });
                                          if (deleteRes.ok) {
                                            // Refresh balances
                                            const freshRes = await fetch(`/api/v1/employees/${selectedEmp.id}/leave-balances`);
                                            if (freshRes.ok) setLeaveBalances(await freshRes.json());
                                          }
                                        } catch (err) {
                                          console.error("Failed to delete balance", err);
                                        }
                                      }
                                    }}
                                    className="p-1 rounded text-status-error hover:bg-status-error/10 transition-colors"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">delete</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-between items-center border-t border-border-subtle pt-4 mt-6">
              {selectedEmp.isActive !== false ? (
                isStrictAdmin ? (
                  <Button
                    variant="error"
                    type="button"
                    onClick={() => {
                      setIsEditEmpOpen(false);
                      setEmployeeToDelete(selectedEmp.id);
                      setDeleteConfirmText("");
                      setIsDeleteModalOpen(true);
                    }}
                  >
                    Delete Employee
                  </Button>
                ) : null
              ) : (
                (isStrictAdmin || isSessionAdminOrHR) ? (
                  <Button variant="success" type="button" onClick={() => handleActivate(selectedEmp.id)}>Activate</Button>
                ) : null
              )}
              <div className="flex gap-2">
                <Button variant="secondary" type="button" onClick={() => setIsEditEmpOpen(false)}>Cancel</Button>
                <Button type="submit">Save Changes</Button>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Reset Password Modal */}
      <Modal isOpen={isResetPasswordOpen} onClose={() => { setIsResetPasswordOpen(false); setGeneratedPassword(null); setResetTempPassword(""); }} title="Reset Account Password">
        <div className="space-y-4">
          <p className="text-xs text-on-surface-variant">
            Resetting password for <span className="font-bold text-on-surface">{selectedEmp?.name}</span> ({selectedEmp?.id}).
          </p>
          
          {generatedPassword ? (
            <div className="p-4 bg-status-success/10 border border-status-success/20 rounded-xl space-y-3">
              <p className="text-xs font-bold text-status-success">Password reset successfully!</p>
              <div className="flex items-center gap-2">
                <input type="text" readOnly value={generatedPassword} className="flex-1 bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm font-mono" />
                <Button variant="secondary" onClick={() => navigator.clipboard.writeText(generatedPassword)}>Copy</Button>
              </div>
              <p className="text-[10px] text-on-surface-variant">This password will only be shown once. Please provide it to the employee securely.</p>
            </div>
          ) : (
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Temporary Password</label>
                <div className="flex gap-2">
                  <Input value={resetTempPassword} onChange={(e) => setResetTempPassword(e.target.value)} placeholder="Type password or generate" className="flex-1 font-mono" />
                  <Button variant="secondary" type="button" onClick={generateRandomPassword}>Generate</Button>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer mt-2">
                <input type="checkbox" checked={resetForceChange} onChange={(e) => setResetForceChange(e.target.checked)} className="w-4 h-4 rounded border-outline-variant text-primary" />
                Force password change on next login
              </label>
              <div className="flex justify-end gap-2 pt-4 border-t border-border-subtle">
                <Button variant="secondary" type="button" onClick={() => setIsResetPasswordOpen(false)}>Cancel</Button>
                <Button type="submit" variant="primary">Confirm Reset</Button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      {/* Department Management Modal */}
      <Modal isOpen={isDeptModalOpen} onClose={() => setIsDeptModalOpen(false)} title="Manage Departments">
        <div className="space-y-6">
          {/* Create Form */}
          <form onSubmit={handleCreateDept} className="flex gap-2 items-end">
            <div className="flex-1">
              <Input
                label="New Department Name"
                placeholder="e.g. Logistics"
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="shrink-0 h-[38px] font-bold text-xs py-1 px-4">
              Add
            </Button>
          </form>

          {/* Department List */}
          <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
            <h4 className="text-xs font-bold text-primary uppercase tracking-wider border-b pb-1.5">Registered Departments</h4>
            {departments.map((dept) => (
              <div key={dept.id} className="flex items-center justify-between p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-lg text-xs font-semibold">
                {editingDeptId === dept.id ? (
                  <form onSubmit={handleRenameDept} className="flex gap-2 items-center flex-1">
                    <input
                      className="flex-1 bg-surface border border-outline-variant rounded px-2 py-1 outline-none text-xs"
                      value={editingDeptName}
                      onChange={(e) => setEditingDeptName(e.target.value)}
                      required
                    />
                    <Button type="submit" size="sm" className="font-bold text-[10px] py-1 px-2.5">
                      Save
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="font-bold text-[10px] py-1 px-2.5"
                      onClick={() => setEditingDeptId(null)}
                    >
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="text-primary font-bold">{dept.name}</span>
                    <button
                      className="text-secondary hover:underline font-bold text-[11px]"
                      onClick={() => {
                        setEditingDeptId(dept.id);
                        setEditingDeptName(dept.name);
                      }}
                    >
                      Rename
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end border-t border-border-subtle pt-4">
            <Button variant="secondary" onClick={() => setIsDeptModalOpen(false)}>Close</Button>
          </div>
        </div>
      </Modal>

      {/* Setup Leave Balance Modal */}
      <Modal isOpen={isAddBalanceOpen} onClose={() => setIsAddBalanceOpen(false)} title="Setup Leave Balance">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBalError("");
            try {
              const res = await fetch(`/api/v1/employees/${selectedEmp?.id}/leave-balances`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  leaveTypeId: balLeaveTypeId,
                  year: Number(balYear),
                  allocatedDays: Number(balAllocatedDays),
                  carriedForwardDays: Number(balCarriedForwardDays),
                  adjustmentDays: Number(balAdjustmentDays),
                  remarks: balRemarks,
                }),
              });
              if (res.ok) {
                setIsAddBalanceOpen(false);
                // Refresh leave balances list
                const freshRes = await fetch(`/api/v1/employees/${selectedEmp?.id}/leave-balances`);
                if (freshRes.ok) setLeaveBalances(await freshRes.json());
              } else {
                const err = await res.json();
                setBalError(err.error || "Failed to create leave balance");
              }
            } catch (err) {
              setBalError("Network error. Please try again.");
            }
          }}
          className="space-y-4"
        >
          {balError && (
            <div className="p-3 bg-status-error/10 border border-status-error/20 text-status-error text-xs font-semibold rounded-lg">
              {balError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Leave Type *</label>
              <select
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                value={balLeaveTypeId}
                onChange={(e) => setBalLeaveTypeId(e.target.value)}
                required
              >
                <option value="">Select Leave Type</option>
                {leaveTypes.filter(t => t.isActive).map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Year *</label>
              <input
                type="number"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balYear}
                onChange={(e) => setBalYear(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Allocated Days *</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balAllocatedDays}
                onChange={(e) => setBalAllocatedDays(Number(e.target.value))}
                required
                min="0"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Carried Forward</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balCarriedForwardDays}
                onChange={(e) => setBalCarriedForwardDays(Number(e.target.value))}
                min="0"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Adjustment Days</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balAdjustmentDays}
                onChange={(e) => setBalAdjustmentDays(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Remarks</label>
            <textarea
              className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              rows={2}
              value={balRemarks}
              onChange={(e) => setBalRemarks(e.target.value)}
              placeholder="Allotment details, carried forward approvals, adjustments reason..."
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <Button variant="secondary" type="button" onClick={() => setIsAddBalanceOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Balance</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Leave Balance Modal */}
      <Modal isOpen={isEditBalanceOpen} onClose={() => setIsEditBalanceOpen(false)} title="Modify Leave Balance">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBalError("");
            try {
              const res = await fetch(`/api/v1/employees/${selectedEmp?.id}/leave-balances/${selectedBalance?.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  leaveTypeId: balLeaveTypeId,
                  year: Number(balYear),
                  allocatedDays: Number(balAllocatedDays),
                  carriedForwardDays: Number(balCarriedForwardDays),
                  adjustmentDays: Number(balAdjustmentDays),
                  remarks: balRemarks,
                }),
              });
              if (res.ok) {
                setIsEditBalanceOpen(false);
                // Refresh leave balances list
                const freshRes = await fetch(`/api/v1/employees/${selectedEmp?.id}/leave-balances`);
                if (freshRes.ok) setLeaveBalances(await freshRes.json());
              } else {
                const err = await res.json();
                setBalError(err.error || "Failed to update leave balance");
              }
            } catch (err) {
              setBalError("Network error. Please try again.");
            }
          }}
          className="space-y-4"
        >
          {balError && (
            <div className="p-3 bg-status-error/10 border border-status-error/20 text-status-error text-xs font-semibold rounded-lg">
              {balError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Leave Type *</label>
              <select
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                value={balLeaveTypeId}
                onChange={(e) => setBalLeaveTypeId(e.target.value)}
                required
                disabled
              >
                <option value="">Select Leave Type</option>
                {leaveTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Year *</label>
              <input
                type="number"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balYear}
                onChange={(e) => setBalYear(Number(e.target.value))}
                required
                disabled
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Allocated Days *</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balAllocatedDays}
                onChange={(e) => setBalAllocatedDays(Number(e.target.value))}
                required
                min="0"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Carried Forward</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balCarriedForwardDays}
                onChange={(e) => setBalCarriedForwardDays(Number(e.target.value))}
                min="0"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">Adjustment Days</label>
              <input
                type="number"
                step="any"
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none"
                value={balAdjustmentDays}
                onChange={(e) => setBalAdjustmentDays(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">Remarks</label>
            <textarea
              className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              rows={2}
              value={balRemarks}
              onChange={(e) => setBalRemarks(e.target.value)}
              placeholder="Allotment details, carried forward approvals, adjustments reason..."
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <Button variant="secondary" type="button" onClick={() => setIsEditBalanceOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* FM-1A Employee Compliance & Details Modal */}
      <EmployeeDetailModal
        employeeId={complianceModalEmp?.id || null}
        isOpen={Boolean(complianceModalEmp)}
        onClose={() => setComplianceModalEmp(null)}
        initialData={complianceModalEmp}
        businessScope={
          (complianceModalEmp as any)?.operationType === "FACILITY_MANAGEMENT"
            ? "facility-management"
            : "security-guarding"
        }
        initialTab="compliance"
      />
    </div>
  );
}
