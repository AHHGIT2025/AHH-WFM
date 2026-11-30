import { NextResponse } from "next/server";
import { mockDb, isDbConnected, readDb, writeDb } from "@ahh-wfm/mock-data";
import { checkApiAuth, canAccessCompany } from "@/lib/api-guards";
import { canAccessEmployeeRecord, canViewWorkforceDirectory, hasPermission, isAdminUser } from "@/lib/permissions";
import { prisma } from "@ahh-wfm/database";
import { handleEmployeeIdentityUpdateForVerification } from "@/lib/compliance-verification-service";

function normalizeEmployee(emp: any) {
  if (!emp) return emp;
  const copy = { ...emp };
  copy.employeeCode = emp.id;

  // Normalize Company
  if (emp.company) {
    copy.company = {
      id: emp.company.id,
      code: emp.company.companyCode,
      name: emp.company.companyName,
      companyCode: emp.company.companyCode,
      companyName: emp.company.companyName
    };
  } else if (emp.companyId) {
    copy.company = { id: emp.companyId, code: "", name: "" };
  } else {
    copy.company = null;
  }

  // Normalize Department (map departmentRef to department)
  if (emp.departmentRef) {
    copy.department = {
      id: emp.departmentRef.id,
      code: "",
      name: emp.departmentRef.name
    };
  } else if (emp.departmentId) {
    copy.department = { id: emp.departmentId, code: "", name: "" };
  } else {
    copy.department = null;
  }

  // Normalize Cost Center (map costCenterRef to costCenter)
  if (emp.costCenterRef) {
    copy.costCenter = {
      id: emp.costCenterRef.id,
      code: emp.costCenterRef.costCenterCode,
      name: emp.costCenterRef.costCenterName
    };
  } else if (emp.costCenterId) {
    copy.costCenter = { id: emp.costCenterId, code: "", name: "" };
  } else {
    copy.costCenter = null;
  }

  // Normalize Default Location
  if (emp.defaultLocation) {
    copy.defaultLocation = {
      id: emp.defaultLocation.id,
      code: emp.defaultLocation.locationCode,
      name: emp.defaultLocation.locationName
    };
  } else if (emp.defaultLocationId) {
    copy.defaultLocation = { id: emp.defaultLocationId, code: "", name: "" };
  } else {
    copy.defaultLocation = null;
  }

  // Normalize Designation
  if (emp.designation) {
    copy.designation = {
      id: emp.designation.id,
      code: emp.designation.code,
      name: emp.designation.name
    };
  } else if (emp.designationId) {
    copy.designation = { id: emp.designationId, code: "", name: "" };
  } else {
    copy.designation = null;
  }

  return copy;
}

interface RouteParams {
  params: {
    id: string;
  };
}

function canViewIdentity(user: any): boolean {
  if (!user) return false;
  const role = user.role?.toUpperCase();
  if (role === "ADMIN" || role === "SUPER_ADMIN" || role === "HR" || role === "HR_MANAGER") return true;
  try {
    return hasPermission(user, "employee.identity.viewSensitive");
  } catch (e) {
    return false;
  }
}

function maskNumber(num: string | null | undefined): string | null {
  if (!num) return null;
  const clean = num.trim();
  if (clean.length <= 4) return clean;
  return "*".repeat(clean.length - 4) + clean.substring(clean.length - 4);
}
function resolveEmployee(paramsId: string, authSession: any, employees: any[]) {
  if (paramsId === "me") {
    const userId = (authSession?.user as any)?.id;
    let employee = userId ? employees.find(e => e.id === userId) : null;
    if (!employee && authSession?.user?.email) {
      const email = authSession.user.email;
      employee = employees.find(e => e.email.toLowerCase() === email.toLowerCase());
    }
    if (!employee) {
      return { error: "Employee profile not linked to logged-in account", status: 404 };
    }
    return { employee, targetId: employee.id };
  } else {
    const employee = employees.find(e => e.id === paramsId);
    if (!employee) {
      return { error: "Employee not found", status: 404 };
    }
    return { employee, targetId: employee.id };
  }
}

export async function GET(request: Request, { params }: RouteParams) {
  const auth = await checkApiAuth();
  if (auth.error) return auth.error;

  const user = auth.session?.user as any;
  const isSelfLookup = params.id === "me" || params.id === user.id;
  if (!isSelfLookup && !isAdminUser(user) && !canViewWorkforceDirectory(user) && !hasPermission(user, "employees.view")) {
    return NextResponse.json({ error: "Forbidden: Insufficient permissions" }, { status: 403 });
  }

  try {
    const employees = await mockDb.getEmployees();
    const resolution = resolveEmployee(params.id, auth.session, employees);
    if ("error" in resolution) {
      return NextResponse.json({ error: resolution.error }, { status: resolution.status });
    }
    const { employee } = resolution;

    if (!isSelfLookup && !isAdminUser(user) && (!canAccessEmployeeRecord(user, employee) || (employee.companyId && !canAccessCompany(user, employee.companyId)))) {
      return NextResponse.json({ error: "Forbidden: Cross-company or cross-operation record access denied" }, { status: 403 });
    }

    const normalized = normalizeEmployee(employee);
    delete (normalized as any).passwordHash;
    if (!canViewIdentity(auth.session?.user)) {
      if (normalized.qidNumber) normalized.qidNumber = maskNumber(normalized.qidNumber) as any;
      if (normalized.passportNumber) normalized.passportNumber = maskNumber(normalized.passportNumber) as any;
    }

    return NextResponse.json(normalized);
  } catch (e) {
    return NextResponse.json({ error: "Failed to fetch employee" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await checkApiAuth();
  if (auth.error) return auth.error;

  const user = auth.session?.user as any;
  if (!isAdminUser(user) && !hasPermission(user, "employees.edit")) {
    return NextResponse.json({ error: "Forbidden: Requires employees.edit permission" }, { status: 403 });
  }

  try {
    const payload = await request.json();
    const { 
      name, email, role, departmentId, status, phone, shiftId, 
      employmentStatus, dutyStatus, employeeCategory,
      positionCategoryId, defaultProjectId, defaultSiteId,
      designationId, tradeClassificationId, grade, costCenterId, defaultLocationId, officeLocationId,
      isRelieverEligible, isStandbyEligible,
      immediateSupervisorId, reportingManagerId, projectSupervisorId, siteSupervisorId,
      isSupervisor, supervisorScopeType,
      username, authMode, ssoProvider, ssoSubject, isLoginEnabled, mustChangePassword, isLocked,
      webAccessEnabled, mobileAccessEnabled, usernameStrategy,
      defaultPassword, confirmDefaultPassword, mustChangePasswordOnFirstLogin,
      profilePhotoUrl,
      companyId, qidNumber, qidExpiryDate, passportNumber, passportExpiryDate, passportIssueDate, passportIssuingCountry, dateOfJoining, sponsor
    } = payload;

    // Validation checks
    if (name !== undefined && name.trim() === "") {
      return NextResponse.json({ error: "Employee name is required" }, { status: 400 });
    }

    const employees = await mockDb.getEmployees();
    const resolution = resolveEmployee(params.id, auth.session, employees);
    if ("error" in resolution) {
      return NextResponse.json({ error: resolution.error }, { status: resolution.status });
    }
    const { employee: currentEmp, targetId } = resolution;

    if (!isAdminUser(user) && currentEmp.companyId && !canAccessCompany(user, currentEmp.companyId)) {
      return NextResponse.json({ error: "Forbidden: Cross-company access denied" }, { status: 403 });
    }

    const callerRole = (user.role || "").trim().toUpperCase().replace(/\s+/g, "_");
    const targetRole = (currentEmp.role || "").trim().toUpperCase().replace(/\s+/g, "_");
    const nextRole = role !== undefined ? String(role).trim().toUpperCase().replace(/\s+/g, "_") : targetRole;
    const isRoleChanged = role !== undefined && nextRole !== targetRole;
    const isPasswordProvided =
      (defaultPassword !== undefined && String(defaultPassword).trim() !== "") ||
      (confirmDefaultPassword !== undefined && String(confirmDefaultPassword).trim() !== "");
    const isAuthChanged =
      (authMode !== undefined && authMode !== (currentEmp.authMode || "LOCAL")) ||
      (ssoProvider !== undefined && (ssoProvider || null) !== (currentEmp.ssoProvider || null)) ||
      (ssoSubject !== undefined && (ssoSubject || null) !== (currentEmp.ssoSubject || null)) ||
      (isLoginEnabled !== undefined && Boolean(isLoginEnabled) !== Boolean(currentEmp.isLoginEnabled ?? true)) ||
      (isLocked !== undefined && Boolean(isLocked) !== Boolean(currentEmp.isLocked ?? false)) ||
      (mustChangePassword !== undefined && Boolean(mustChangePassword) !== Boolean(currentEmp.mustChangePassword ?? false)) ||
      (mustChangePasswordOnFirstLogin !== undefined &&
        Boolean(mustChangePasswordOnFirstLogin) !== Boolean((currentEmp as any).mustChangePasswordOnFirstLogin ?? false)) ||
      (webAccessEnabled !== undefined && Boolean(webAccessEnabled) !== Boolean(currentEmp.webAccessEnabled ?? true)) ||
      (mobileAccessEnabled !== undefined && Boolean(mobileAccessEnabled) !== Boolean(currentEmp.mobileAccessEnabled ?? true)) ||
      (username !== undefined && (username || "").trim() !== (currentEmp.username || "").trim());

    // Enforce users.manage and role hierarchy for account/security/role mutations
    if (isRoleChanged || isPasswordProvided || isAuthChanged) {
      if (!isAdminUser(user) && !hasPermission(user, "users.manage")) {
        return NextResponse.json(
          { error: "Forbidden: Modifying user account credentials, login flags, or roles requires users.manage permission" },
          { status: 403 }
        );
      }
    }

    if (targetRole === "SUPER_ADMIN" && callerRole !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only SUPER_ADMIN can modify a SUPER_ADMIN account" },
        { status: 403 }
      );
    }

    if (targetRole === "ADMIN" && callerRole !== "SUPER_ADMIN" && callerRole !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only ADMIN or SUPER_ADMIN can modify an ADMIN account" },
        { status: 403 }
      );
    }

    if (targetId === user.id && isRoleChanged) {
      return NextResponse.json(
        { error: "Forbidden: Users cannot modify their own role" },
        { status: 403 }
      );
    }

    if (isRoleChanged && (nextRole === "SUPER_ADMIN" || nextRole === "ADMIN") && callerRole !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only SUPER_ADMIN can assign SUPER_ADMIN or ADMIN role" },
        { status: 403 }
      );
    }

    if (targetRole === "SUPER_ADMIN") {
      if (
        (role !== undefined && nextRole !== "SUPER_ADMIN") ||
        isLoginEnabled === false ||
        isLocked === true ||
        employmentStatus === "INACTIVE" ||
        employmentStatus === "DELETED"
      ) {
        return NextResponse.json(
          { error: "Forbidden: SUPER_ADMIN account cannot be demoted, locked, or deactivated" },
          { status: 403 }
        );
      }
    }

    if (email !== undefined) {
      if (email.trim() === "") {
        return NextResponse.json({ error: "Email is required" }, { status: 400 });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
      }

      if (employees.some(e => e.id !== targetId && e.email.toLowerCase() === email.trim().toLowerCase())) {
        return NextResponse.json({ error: "Employee email already exists" }, { status: 409 });
      }
    }
    if (role !== undefined && role.trim() === "") {
      return NextResponse.json({ error: "Role is required" }, { status: 400 });
    }
    if (username !== undefined && username !== null && username.trim() !== "") {
      if (employees.some(e => e.id !== targetId && e.username && e.username.toLowerCase() === username.trim().toLowerCase())) {
        return NextResponse.json({ error: "Username already exists" }, { status: 409 });
      }
    }
    if (profilePhotoUrl !== undefined && !isAdminUser(user)) {
      return NextResponse.json({ error: "Only admins can update profile photo from Web UI" }, { status: 403 });
    }

    // Prevent duplicate QID / Passport
    if (qidNumber !== undefined && qidNumber !== null && qidNumber.trim() !== "") {
      if (employees.some(e => e.id !== targetId && e.qidNumber && e.qidNumber.trim() === qidNumber.trim())) {
        return NextResponse.json({ error: "Qatar ID number already exists" }, { status: 409 });
      }
    }
    if (passportNumber !== undefined && passportNumber !== null && passportNumber.trim() !== "") {
      if (employees.some(e => e.id !== targetId && e.passportNumber && e.passportNumber.trim().toUpperCase() === passportNumber.trim().toUpperCase())) {
        return NextResponse.json({ error: "Passport number already exists" }, { status: 409 });
      }
    }

    // New business validation: Company & Default Location required for active employees
    const targetStatus = employmentStatus !== undefined ? employmentStatus : currentEmp.employmentStatus;
    const targetCompanyId = companyId !== undefined ? companyId : currentEmp.companyId;
    const targetDefaultLocationId = defaultLocationId !== undefined ? defaultLocationId : currentEmp.defaultLocationId;
    const targetCategory = employeeCategory !== undefined ? employeeCategory : currentEmp.employeeCategory;

    if (targetStatus === "ACTIVE") {
      if (!targetCompanyId || targetCompanyId.trim() === "") {
        return NextResponse.json({ error: "Company is required." }, { status: 400 });
      }
      if (targetCategory === "WHITE_COLLAR") {
        if (!targetDefaultLocationId || targetDefaultLocationId.trim() === "") {
          return NextResponse.json({ error: "Default Location is required for White Collar employees." }, { status: 400 });
        }
      }
    }

    const targetDesignationId = designationId !== undefined ? designationId : currentEmp.designationId;
    const targetGrade = grade !== undefined ? grade : currentEmp.grade;

    if (targetCategory === "WHITE_COLLAR") {
      if (!targetDesignationId || (typeof targetDesignationId === "string" && targetDesignationId.trim() === "")) {
        return NextResponse.json({ error: "Designation is required for White Collar employees." }, { status: 400 });
      }
    } else if (targetCategory === "BLUE_COLLAR") {
      if (!targetGrade || (typeof targetGrade === "string" && targetGrade.trim() === "")) {
        return NextResponse.json({ error: "Grade is required for Blue Collar employees." }, { status: 400 });
      }
    }

    // Date validations
    const resolvedJoining = dateOfJoining !== undefined ? dateOfJoining : currentEmp.dateOfJoining;
    const resolvedQidExpiry = qidExpiryDate !== undefined ? qidExpiryDate : currentEmp.qidExpiryDate;
    const resolvedPassportIssue = passportIssueDate !== undefined ? passportIssueDate : currentEmp.passportIssueDate;
    const resolvedPassportExpiry = passportExpiryDate !== undefined ? passportExpiryDate : currentEmp.passportExpiryDate;

    if (resolvedQidExpiry && resolvedJoining) {
      if (new Date(resolvedQidExpiry) < new Date(resolvedJoining)) {
        return NextResponse.json({ error: "Qatar ID expiry date cannot be before date of joining" }, { status: 400 });
      }
    }
    if (resolvedPassportExpiry && resolvedPassportIssue) {
      if (new Date(resolvedPassportExpiry) < new Date(resolvedPassportIssue)) {
        return NextResponse.json({ error: "Passport expiry date cannot be before issue date" }, { status: 400 });
      }
    }

    if (resolvedPassportIssue && new Date(resolvedPassportIssue) > new Date()) {
      return NextResponse.json({ error: "Passport issue date cannot be in the future" }, { status: 400 });
    }

    const resolvedPassportNumber = passportNumber !== undefined ? passportNumber : currentEmp.passportNumber;
    const resolvedPassportIssuingCountry = passportIssuingCountry !== undefined ? passportIssuingCountry : currentEmp.passportIssuingCountry;

    if (resolvedPassportNumber && resolvedPassportNumber.trim() !== "" && (!resolvedPassportIssuingCountry || resolvedPassportIssuingCountry.trim() === "")) {
      return NextResponse.json({ error: "Passport issue country is required when passport number is provided" }, { status: 400 });
    }

    const updated = await mockDb.updateEmployee(targetId, {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(email !== undefined ? { email: email.trim().toLowerCase() } : {}),
      ...(role !== undefined ? { role: role.trim() } : {}),
      ...(departmentId !== undefined ? { departmentId: departmentId || null } : {}),
      ...(status !== undefined ? { status: status.trim() } : {}),
      ...(phone !== undefined ? { phone: phone ? phone.trim() : null } : {}),
      ...(shiftId !== undefined ? { shiftId: shiftId || null } : {}),
      ...(employmentStatus !== undefined ? { employmentStatus, isActive: employmentStatus === "ACTIVE" } : {}),
      ...(dutyStatus !== undefined ? { dutyStatus, status: dutyStatus } : {}),
      ...(employeeCategory !== undefined ? { employeeCategory } : {}),
      ...(positionCategoryId !== undefined ? { positionCategoryId: positionCategoryId || null } : {}),
      ...(defaultProjectId !== undefined ? { defaultProjectId: defaultProjectId || null } : {}),
      ...(defaultSiteId !== undefined ? { defaultSiteId: defaultSiteId || null } : {}),
      ...(designationId !== undefined ? { designationId: designationId || null } : {}),
      ...(tradeClassificationId !== undefined ? { tradeClassificationId: tradeClassificationId || null } : {}),
      ...(costCenterId !== undefined ? { costCenterId: costCenterId || null } : {}),
      ...(defaultLocationId !== undefined ? { defaultLocationId: defaultLocationId || null } : {}),
      ...(officeLocationId !== undefined ? { officeLocationId: officeLocationId || null } : {}),
      ...(isRelieverEligible !== undefined ? { isRelieverEligible } : {}),
      ...(isStandbyEligible !== undefined ? { isStandbyEligible } : {}),
      ...(immediateSupervisorId !== undefined ? { immediateSupervisorId: immediateSupervisorId || null } : {}),
      ...(reportingManagerId !== undefined ? { reportingManagerId: reportingManagerId || null } : {}),
      ...(projectSupervisorId !== undefined ? { projectSupervisorId: projectSupervisorId || null } : {}),
      ...(siteSupervisorId !== undefined ? { siteSupervisorId: siteSupervisorId || null } : {}),
      ...(isSupervisor !== undefined ? { isSupervisor } : {}),
      ...(supervisorScopeType !== undefined ? { supervisorScopeType } : {}),
      ...(username !== undefined ? { username: username ? username.trim() : null } : {}),
      ...(authMode !== undefined ? { authMode } : {}),
      ...(ssoProvider !== undefined ? { ssoProvider: ssoProvider || null } : {}),
      ...(ssoSubject !== undefined ? { ssoSubject: ssoSubject || null } : {}),
      ...(isLoginEnabled !== undefined ? { isLoginEnabled } : {}),
      ...(mustChangePassword !== undefined ? { mustChangePassword } : {}),
      ...(isLocked !== undefined ? { isLocked } : {}),
      ...(webAccessEnabled !== undefined ? { webAccessEnabled } : {}),
      ...(mobileAccessEnabled !== undefined ? { mobileAccessEnabled } : {}),
      ...(usernameStrategy !== undefined ? { usernameStrategy } : {}),
      ...(defaultPassword !== undefined ? { defaultPassword } : {}),
      ...(confirmDefaultPassword !== undefined ? { confirmDefaultPassword } : {}),
      ...(mustChangePasswordOnFirstLogin !== undefined ? { mustChangePasswordOnFirstLogin } : {}),
      ...(profilePhotoUrl !== undefined ? { profilePhotoUrl: profilePhotoUrl ? profilePhotoUrl.trim() : null } : {}),
      
      // New company & identity fields
      ...(grade !== undefined ? { grade: grade ? grade.trim() : null } : {}),
      ...(companyId !== undefined ? { companyId: companyId || null } : {}),
      ...(qidNumber !== undefined ? { qidNumber: qidNumber ? qidNumber.trim() : null } : {}),
      ...(qidExpiryDate !== undefined ? { qidExpiryDate: qidExpiryDate ? new Date(qidExpiryDate) : null } : {}),
      ...(passportNumber !== undefined ? { passportNumber: passportNumber ? passportNumber.trim().toUpperCase() : null } : {}),
      ...(passportExpiryDate !== undefined ? { passportExpiryDate: passportExpiryDate ? new Date(passportExpiryDate) : null } : {}),
      ...(passportIssueDate !== undefined ? { passportIssueDate: passportIssueDate ? new Date(passportIssueDate) : null } : {}),
      ...(passportIssuingCountry !== undefined ? { passportIssuingCountry: passportIssuingCountry ? passportIssuingCountry.trim() : null } : {}),
      ...(dateOfJoining !== undefined ? { dateOfJoining: dateOfJoining ? new Date(dateOfJoining) : null } : {}),
      ...(sponsor !== undefined ? { sponsor: sponsor ? sponsor.trim() : null } : {})
    } as any);

    if (!updated) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    // FM-1A: Non-resetting HR identity update guard — never resets VERIFIED to REGISTERED;
    // material identity mutations on VERIFIED employees transition to REQUIRES_REVERIFICATION or EXPIRED with audit.
    try {
      await handleEmployeeIdentityUpdateForVerification({
        employeeId: targetId,
        previous: {
          companyId: (currentEmp as any).companyId,
          operationType: (currentEmp as any).operationType,
          verificationStatus: (currentEmp as any).verificationStatus,
          qidNumber: (currentEmp as any).qidNumber,
          qidExpiryDate: (currentEmp as any).qidExpiryDate
            ? new Date((currentEmp as any).qidExpiryDate)
            : null,
        },
        next: {
          qidNumber: qidNumber !== undefined ? (qidNumber ? String(qidNumber).trim() : null) : undefined,
          qidExpiryDate:
            qidExpiryDate !== undefined
              ? qidExpiryDate
                ? new Date(qidExpiryDate)
                : null
              : undefined,
          operationType: payload.operationType !== undefined ? payload.operationType : undefined,
        },
        actorId: user?.employeeId || user?.id || null,
        actorName: user?.name || null,
        actorRole: user?.role || null,
        source: "EMPLOYEE_PATCH",
      });
    } catch (verifSyncErr) {
      console.warn("[PATCH /api/v1/employees] Verification identity sync check skipped:", verifSyncErr);
    }

    const employeesList = await mockDb.getEmployees();
    const resolvedEmp = employeesList.find(e => e.id === targetId) || updated;
    const normalized = normalizeEmployee(resolvedEmp);
    delete (normalized as any).passwordHash;
    if (!canViewIdentity(auth.session?.user)) {
      if (normalized.qidNumber) normalized.qidNumber = maskNumber(normalized.qidNumber) as any;
      if (normalized.passportNumber) normalized.passportNumber = maskNumber(normalized.passportNumber) as any;
    }

    return NextResponse.json(normalized);
  } catch (e: any) {
    console.error(`[PATCH /api/v1/employees/${params.id}] Failed to update employee:`, e);
    const msg = e.message || "Failed to update employee";
    const status = (msg.includes("exists") || msg.includes("duplicate")) ? 409 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await checkApiAuth();
  if (auth.error) return auth.error;

  const user = auth.session?.user as any;

  // Strict check: Only Admin & Super Admin are allowed to delete employees
  if (!isAdminUser(user)) {
    return NextResponse.json({ error: "Only Admin and Super Admin can delete employees." }, { status: 403 });
  }

  const deletedBy = user?.id || "admin-system";

  try {
    const employees = await mockDb.getEmployees();
    const resolution = resolveEmployee(params.id, auth.session, employees);
    if ("error" in resolution) {
      return NextResponse.json({ error: resolution.error }, { status: resolution.status });
    }
    const { employee: targetEmp, targetId } = resolution;

    if (targetId === user.id) {
      return NextResponse.json({ error: "Forbidden: Cannot delete your own account." }, { status: 403 });
    }

    const callerRole = (user.role || "").trim().toUpperCase().replace(/\s+/g, "_");
    const targetRole = (targetEmp.role || "").trim().toUpperCase().replace(/\s+/g, "_");

    if (targetRole === "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: SUPER_ADMIN account cannot be deleted." }, { status: 403 });
    }
    if (targetRole === "ADMIN" && callerRole !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only SUPER_ADMIN can delete an ADMIN account." }, { status: 403 });
    }

    const deactivatedAt = new Date();
    const deactivatedAtStr = deactivatedAt.toISOString();

    let resultEmployee: any = null;

    if (isDbConnected()) {
      // 1. Deactivate employee record & disable access
      resultEmployee = await prisma.employee.update({
        where: { id: targetId },
        data: {
          isActive: false,
          employmentStatus: "INACTIVE",
          status: "Offline",
          dutyStatus: "OFF_DUTY",
          deactivatedAt,
          isLoginEnabled: false,
          webAccessEnabled: false,
          mobileAccessEnabled: false
        }
      });

      // 2. Deactivate coordinator assignments
      await prisma.securityProjectCoordinatorAssignment.updateMany({
        where: { coordinatorEmployeeId: targetId, isActive: true },
        data: { isActive: false, endDate: deactivatedAt }
      });

      // 3. Remove future shift assignments (date >= today)
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      await prisma.shiftAssignment.deleteMany({
        where: { employeeId: targetId, date: { gte: today } }
      });

      // 4. Remove future deployment and reliever assignments
      const futureDeployments = await prisma.manpowerDeployment.findMany({
        where: { date: { gte: today } },
        select: { id: true }
      });
      const futureDepIds = futureDeployments.map(d => d.id);
      if (futureDepIds.length > 0) {
        await prisma.manpowerDeploymentAssignment.deleteMany({
          where: { employeeId: targetId, deploymentId: { in: futureDepIds } }
        });
        await prisma.manpowerRelieverAssignment.deleteMany({
          where: {
            relieverEmployeeId: targetId,
            originalAssignment: {
              deploymentId: { in: futureDepIds }
            }
          }
        });
      }

      // 5. Create user activity log
      await prisma.userActivityLog.create({
        data: {
          id: `LOG-${Date.now()}`,
          userId: deletedBy,
          action: "EMPLOYEE_DELETE",
          entityType: "EMPLOYEE",
          entityId: targetId,
          afterJson: JSON.stringify({
            employeeId: targetId,
            deletedBy,
            deletedAt: deactivatedAtStr,
            status: "INACTIVE",
            affectedModules: "Employee deactivation, Login disabled, Coordinator assignments deactivated, Future shift/deployment assignments cancelled"
          }),
          ipAddress: "127.0.0.1",
          userAgent: "API Call"
        }
      });
    } else {
      const db = readDb();
      const empIdx = db.employees.findIndex((e: any) => e.id === targetId);
      if (empIdx === -1) {
        return NextResponse.json({ error: "Employee not found" }, { status: 404 });
      }

      const emp = db.employees[empIdx];
      emp.isActive = false;
      emp.employmentStatus = "INACTIVE";
      emp.status = "Offline";
      emp.dutyStatus = "OFF_DUTY";
      emp.deactivatedAt = deactivatedAtStr;
      emp.isLoginEnabled = false;
      emp.webAccessEnabled = false;
      emp.mobileAccessEnabled = false;
      resultEmployee = emp;

      // 2. Deactivate coordinator assignments
      db.securityProjectCoordinatorAssignments = (db.securityProjectCoordinatorAssignments || []).map((x: any) => {
        if (x.coordinatorEmployeeId === targetId && x.isActive !== false) {
          return { ...x, isActive: false, endDate: deactivatedAtStr };
        }
        return x;
      });

      const todayStr = deactivatedAtStr.split("T")[0];

      // 3. Remove future shift assignments
      db.shiftAssignments = (db.shiftAssignments || []).filter((s: any) => 
        !(s.employeeId === targetId && s.date >= todayStr)
      );

      // 4. Remove future deployment and reliever assignments
      const futureDeployments = (db.manpowerDeployments || []).filter((d: any) => d.date >= todayStr);
      const futureDepIds = futureDeployments.map((d: any) => d.id);
      if (futureDepIds.length > 0) {
        db.manpowerDeploymentAssignments = (db.manpowerDeploymentAssignments || []).filter((a: any) => 
          !(a.employeeId === targetId && futureDepIds.includes(a.deploymentId))
        );
        
        // Remove reliever assignments
        const futureRelieverAssignments = (db.manpowerRelieverAssignments || []).filter((r: any) => {
          if (r.relieverEmployeeId !== targetId) return false;
          const orig = (db.manpowerDeploymentAssignments || []).find((a: any) => a.id === r.originalAssignmentId);
          if (!orig) return false;
          return futureDepIds.includes(orig.deploymentId);
        });
        const futureRelieverIds = futureRelieverAssignments.map((r: any) => r.id);
        db.manpowerRelieverAssignments = (db.manpowerRelieverAssignments || []).filter((r: any) => !futureRelieverIds.includes(r.id));
      }

      // 5. Create user activity log
      const newLog = {
        id: `LOG-${Date.now()}`,
        userId: deletedBy,
        action: "EMPLOYEE_DELETE",
        entityType: "EMPLOYEE",
        entityId: targetId,
        afterJson: JSON.stringify({
          employeeId: targetId,
          deletedBy,
          deletedAt: deactivatedAtStr,
          status: "INACTIVE",
          affectedModules: "Employee deactivation, Login disabled, Coordinator assignments deactivated, Future shift/deployment assignments cancelled"
        }),
        createdAt: deactivatedAtStr,
        ipAddress: "127.0.0.1",
        userAgent: "API Call"
      };
      db.userActivityLogs = db.userActivityLogs || [];
      db.userActivityLogs.push(newLog);

      writeDb(db);
    }

    const copy = { ...resultEmployee };
    delete (copy as any).passwordHash;
    return NextResponse.json({ message: "Employee deleted successfully", employee: copy });
  } catch (e: any) {
    console.error("Employee delete failed:", e);
    return NextResponse.json({ error: "Failed to delete employee: " + e.message }, { status: 500 });
  }
}
