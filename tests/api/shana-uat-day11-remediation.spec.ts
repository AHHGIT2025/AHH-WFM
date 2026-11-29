import { prisma } from "@ahh-wfm/database";
import { mockDb } from "@ahh-wfm/mock-data";
import { getServerSession } from "next-auth/next";
import { GET as getClientOptions } from "../../apps/web/app/api/v1/commercial/opportunities/client-options/route";
import {
  GET as getOpportunities,
  PATCH as patchOpportunity,
} from "../../apps/web/app/api/v1/commercial/opportunities/route";
import { normalizeClientListResponse } from "../../apps/web/lib/commercial-client-resolution";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

describe("Shana UAT Run 3 Day 11 Remediation — Fail-Closed Client Company Isolation, Verified Prospect Enforcement & OPP8/OPP9 Visibility", () => {
  const RUN_ID = `DAY11-${Date.now()}`;
  const COMP_A = `COMP-${RUN_ID}-A`;
  const COMP_B = `COMP-${RUN_ID}-B`;

  // Commercial UAT Creator with NO manpower.security.view or manpower.admin.full_access
  const uatCreatorSg = {
    id: `USR-${RUN_ID}-CREATOR`,
    email: `creator.${RUN_ID}@ahh-uat.local`,
    name: "UAT Creator SG",
    role: "COMMERCIAL_MAKER",
    companyId: COMP_A,
    permissions: ["precontract.case.view", "precontract.case.manage"],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: false },
  };

  const uatApproverSg = {
    id: `USR-${RUN_ID}-APPROVER`,
    email: `approver.${RUN_ID}@ahh-uat.local`,
    name: "UAT Approver SG",
    role: "COMMERCIAL_CHECKER",
    companyId: COMP_A,
    permissions: ["precontract.case.view", "precontract.workflow.approve"],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: false },
  };

  const fmUser = {
    id: `USR-${RUN_ID}-FM`,
    email: `fm.${RUN_ID}@ahh-uat.local`,
    name: "FM Commercial Officer",
    role: "COMMERCIAL_MAKER",
    companyId: COMP_A,
    permissions: ["precontract.case.view", "precontract.case.manage"],
    operationAccess: { allowedSecurityGuarding: false, allowedFacilityManagement: true },
  };

  const adminUser = {
    id: `USR-${RUN_ID}-ADMIN`,
    email: `admin.${RUN_ID}@ahh-uat.local`,
    name: "Admin User",
    role: "ADMIN",
    companyId: COMP_A,
    permissions: ["manpower.admin.full_access", "precontract.case.view", "precontract.case.manage"],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: true },
  };

  const noPermUser = {
    id: `USR-${RUN_ID}-NOPERM`,
    email: `noperm.${RUN_ID}@ahh-uat.local`,
    name: "Basic Employee",
    role: "EMPLOYEE",
    companyId: COMP_A,
    permissions: [],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: false },
  };

  let sgCompAClientId = "";
  let sgCompBClientId = "";
  let sgUnownedClientId = "";
  let sgInactiveClientId = "";
  let fmCompAClientId = "";

  let sgClearedProspectId = "";
  let sgPendingProspectId = "";
  let sgMatchFoundProspectId = "";
  let sgInactiveProspectId = "";
  let fmProspectId = "";
  let otherCompProspectId = "";

  let opp8Id = "";
  let opp9Id = "";
  let fmCompAOppId = "";
  let otherCompOppId = "";
  let nullCompOppId = "";

  function setSession(user: any) {
    (getServerSession as jest.Mock).mockResolvedValue(user ? { user } : null);
  }

  beforeEach(() => {
    jest.spyOn(mockDb, "getUserRoleAssignments").mockResolvedValue([] as any);
    jest.spyOn(mockDb, "getEmployees").mockImplementation(async () => {
      const s = await (getServerSession as jest.Mock)();
      if (!s || !s.user || !s.user.id) return [];
      return [
        {
          id: s.user.id,
          name: s.user.name || s.user.id,
          email: s.user.email || `${s.user.id}@ahh.com`,
          role: s.user.role || "EMPLOYEE",
          companyId: s.user.companyId ?? null,
          departmentId: null,
          isActive: true,
          employmentStatus: "ACTIVE",
          isLoginEnabled: true,
          isLocked: false,
          webAccessEnabled: true,
          mobileAccessEnabled: true,
        },
      ] as any;
    });
  });

  beforeAll(async () => {
    await prisma.company.createMany({
      data: [
        { id: COMP_A, companyCode: `C11A-${RUN_ID.slice(-5)}`, companyName: "Day11 Comp A" },
        { id: COMP_B, companyCode: `C11B-${RUN_ID.slice(-5)}`, companyName: "Day11 Comp B" },
      ],
      skipDuplicates: true,
    });

    const cSgA = await prisma.manpowerClient.create({
      data: { code: `D11-SGA-${RUN_ID.slice(-5)}`, name: `SG CompA Client ${RUN_ID}`, operationType: "SECURITY_GUARDING", isActive: true },
    });
    sgCompAClientId = cSgA.id;

    const cSgB = await prisma.manpowerClient.create({
      data: { code: `D11-SGB-${RUN_ID.slice(-5)}`, name: `SG CompB Client ${RUN_ID}`, operationType: "SECURITY_GUARDING", isActive: true },
    });
    sgCompBClientId = cSgB.id;

    const cSgUnowned = await prisma.manpowerClient.create({
      data: { code: `D11-SGU-${RUN_ID.slice(-5)}`, name: `SG Unowned Client ${RUN_ID}`, operationType: "SECURITY_GUARDING", isActive: true },
    });
    sgUnownedClientId = cSgUnowned.id;

    const cSgInactive = await prisma.manpowerClient.create({
      data: { code: `D11-SGI-${RUN_ID.slice(-5)}`, name: `SG Inactive Client ${RUN_ID}`, operationType: "SECURITY_GUARDING", isActive: false },
    });
    sgInactiveClientId = cSgInactive.id;

    const cFmA = await prisma.manpowerClient.create({
      data: { code: `D11-FMA-${RUN_ID.slice(-5)}`, name: `FM CompA Client ${RUN_ID}`, operationType: "FACILITY_MANAGEMENT", isActive: true },
    });
    fmCompAClientId = cFmA.id;

    const pSgCleared = await prisma.preContractProspectClient.create({
      data: {
        name: `SG Verified Prospect ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        duplicateCheckStatus: "CLEARED",
        isActive: true,
      },
    });
    sgClearedProspectId = pSgCleared.id;

    const pSgPending = await prisma.preContractProspectClient.create({
      data: {
        name: `SG Pending Prospect ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        duplicateCheckStatus: "PENDING",
        isActive: true,
      },
    });
    sgPendingProspectId = pSgPending.id;

    const pSgMatch = await prisma.preContractProspectClient.create({
      data: {
        name: `SG Duplicate Match Prospect ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        duplicateCheckStatus: "MATCH_FOUND",
        isActive: true,
      },
    });
    sgMatchFoundProspectId = pSgMatch.id;

    const pSgInactive = await prisma.preContractProspectClient.create({
      data: {
        name: `SG Inactive Prospect ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        duplicateCheckStatus: "CLEARED",
        isActive: false,
      },
    });
    sgInactiveProspectId = pSgInactive.id;

    const pFm = await prisma.preContractProspectClient.create({
      data: {
        name: `FM Prospect ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "FACILITY_MANAGEMENT",
        duplicateCheckStatus: "CLEARED",
        isActive: true,
      },
    });
    fmProspectId = pFm.id;

    const pOtherComp = await prisma.preContractProspectClient.create({
      data: {
        name: `Comp B SG Prospect ${RUN_ID}`,
        companyId: COMP_B,
        operationType: "SECURITY_GUARDING",
        duplicateCheckStatus: "CLEARED",
        isActive: true,
      },
    });
    otherCompProspectId = pOtherComp.id;

    // Seed OPP8 (COMP_A SG linked to sgCompAClientId), OPP9 (COMP_A SG unlinked), FM COMP_A opp, COMP_B opp, NULL-company opp
    const o8 = await prisma.preContractCase.create({
      data: {
        title: `UAT-SG-OPP8-${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        existingClientId: sgCompAClientId,
        lifecycle: "COMPLETED",
        createdBy: uatCreatorSg.id,
      },
    });
    opp8Id = o8.id;

    const o9 = await prisma.preContractCase.create({
      data: {
        title: `UAT-SG-OPP9-${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        lifecycle: "DRAFT",
        createdBy: uatCreatorSg.id,
      },
    });
    opp9Id = o9.id;

    const oFmA = await prisma.preContractCase.create({
      data: {
        title: `FM-COMPA-OPP-${RUN_ID}`,
        companyId: COMP_A,
        operationType: "FACILITY_MANAGEMENT",
        existingClientId: fmCompAClientId,
        lifecycle: "DRAFT",
        createdBy: fmUser.id,
      },
    });
    fmCompAOppId = oFmA.id;

    const oOther = await prisma.preContractCase.create({
      data: {
        title: `OTHER-COMP-OPP-${RUN_ID}`,
        companyId: COMP_B,
        operationType: "SECURITY_GUARDING",
        existingClientId: sgCompBClientId,
        lifecycle: "DRAFT",
        createdBy: uatCreatorSg.id,
      },
    });
    otherCompOppId = oOther.id;

    const oNull = await prisma.preContractCase.create({
      data: {
        title: `NULL-COMP-OPP-${RUN_ID}`,
        companyId: null,
        operationType: "SECURITY_GUARDING",
        lifecycle: "DRAFT",
        createdBy: uatCreatorSg.id,
      },
    });
    nullCompOppId = oNull.id;
  });

  afterAll(async () => {
    await prisma.userActivityLog.deleteMany({ where: { entityId: { in: [opp8Id, opp9Id] } } });
    await prisma.preContractCase.deleteMany({
      where: { id: { in: [opp8Id, opp9Id, fmCompAOppId, otherCompOppId, nullCompOppId] } },
    });
    await prisma.preContractProspectClient.deleteMany({
      where: {
        id: {
          in: [
            sgClearedProspectId,
            sgPendingProspectId,
            sgMatchFoundProspectId,
            sgInactiveProspectId,
            fmProspectId,
            otherCompProspectId,
          ],
        },
      },
    });
    await prisma.manpowerClient.deleteMany({
      where: { id: { in: [sgCompAClientId, sgCompBClientId, sgUnownedClientId, sgInactiveClientId, fmCompAClientId] } },
    });
    await prisma.company.deleteMany({ where: { id: { in: [COMP_A, COMP_B] } } });
  });

  test("1. normalizeClientListResponse handles bare array, wrapped objects, and invalid payloads", () => {
    expect(normalizeClientListResponse([{ id: "1", name: "Bare Client" }])).toHaveLength(1);
    expect(normalizeClientListResponse({ clients: [{ id: "2" }] })).toHaveLength(1);
    expect(normalizeClientListResponse({ existingClients: [{ id: "3" }] })).toHaveLength(1);
    expect(normalizeClientListResponse({ data: [{ id: "4" }] })).toHaveLength(1);
    expect(normalizeClientListResponse(null)).toEqual([]);
    expect(normalizeClientListResponse({ error: "Forbidden" })).toEqual([]);
  });

  test("2. Check 1 & 2 Client Options API: fail-closed company isolation on Existing Clients, SG/FM separation, and CLEARED-only Verified Prospects", async () => {
    // Unauthorized user -> 403
    setSession(noPermUser);
    const noPermRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    expect(noPermRes.status).toBe(403);

    // Company-restricted SG Maker -> sees ONLY COMP_A-associated SG active client; NEVER COMP_B, unowned, inactive, or FM clients
    setSession(uatCreatorSg);
    const sgRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    const sgBody = await sgRes.json();
    expect(sgRes.status).toBe(200);

    const clientIds = (sgBody.existingClients as any[]).map((c) => c.id);
    expect(clientIds).toContain(sgCompAClientId);
    expect(clientIds).not.toContain(sgCompBClientId);
    expect(clientIds).not.toContain(sgUnownedClientId);
    expect(clientIds).not.toContain(sgInactiveClientId);
    expect(clientIds).not.toContain(fmCompAClientId);

    // Verified Prospects: ONLY CLEARED in COMP_A SG; PENDING and MATCH_FOUND excluded and counted
    const prospectIds = (sgBody.prospects as any[]).map((p) => p.id);
    expect(prospectIds).toContain(sgClearedProspectId);
    expect(prospectIds).not.toContain(sgPendingProspectId);
    expect(prospectIds).not.toContain(sgMatchFoundProspectId);
    expect(prospectIds).not.toContain(sgInactiveProspectId);
    expect(prospectIds).not.toContain(fmProspectId);
    expect(prospectIds).not.toContain(otherCompProspectId);
    expect(sgBody.pendingProspectCount).toBeGreaterThanOrEqual(1);
    expect(sgBody.duplicateMatchCount).toBeGreaterThanOrEqual(1);

    // Cross-operation & cross-company blocked (403)
    const sgAskFmRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=FACILITY_MANAGEMENT")
    );
    expect(sgAskFmRes.status).toBe(403);

    const sgAskCompBRes = await getClientOptions(
      new Request(`http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING&companyId=${COMP_B}`)
    );
    expect(sgAskCompBRes.status).toBe(403);

    // ADMIN (cross-company) sees all active SG clients including unowned & COMP_B
    setSession(adminUser);
    const adminSgRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    const adminClientIds = ((await adminSgRes.json()).existingClients as any[]).map((c) => c.id);
    expect(adminClientIds).toContain(sgCompAClientId);
    expect(adminClientIds).toContain(sgCompBClientId);
    expect(adminClientIds).toContain(sgUnownedClientId);
    expect(adminClientIds).not.toContain(sgInactiveClientId);
    expect(adminClientIds).not.toContain(fmCompAClientId);

    // FM user requesting FM -> sees ONLY COMP_A FM client & FM CLEARED prospect; SG blocked (403)
    setSession(fmUser);
    const fmAskSgRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    expect(fmAskSgRes.status).toBe(403);

    const fmRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=FACILITY_MANAGEMENT")
    );
    const fmBody = await fmRes.json();
    expect(fmRes.status).toBe(200);
    expect((fmBody.existingClients as any[]).map((c) => c.id)).toContain(fmCompAClientId);
    expect((fmBody.existingClients as any[]).map((c) => c.id)).not.toContain(sgCompAClientId);
    expect((fmBody.prospects as any[]).map((p) => p.id)).toContain(fmProspectId);
    expect((fmBody.prospects as any[]).map((p) => p.id)).not.toContain(sgClearedProspectId);
  });

  test("3. Check 2 Prospect Link Guard: rejects PENDING, MATCH_FOUND, inactive, and FM-scope prospects; allows CLEARED SG prospect with audit log", async () => {
    setSession(uatCreatorSg);

    const pendingRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, prospectClientId: sgPendingProspectId }),
      })
    );
    expect(pendingRes.status).toBe(400);

    const matchFoundRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, prospectClientId: sgMatchFoundProspectId }),
      })
    );
    expect(matchFoundRes.status).toBe(400);

    const inactiveRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, prospectClientId: sgInactiveProspectId }),
      })
    );
    expect(inactiveRes.status).toBe(400);

    const fmProspectRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, prospectClientId: fmProspectId }),
      })
    );
    expect(fmProspectRes.status).toBe(403);

    const validRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, prospectClientId: sgClearedProspectId }),
      })
    );
    const validBody = await validRes.json();
    expect(validRes.status).toBe(200);
    expect(validBody.case.clientDisplayName).toBe(`SG Verified Prospect ${RUN_ID}`);

    const audit = await prisma.userActivityLog.findMany({
      where: { entityId: opp9Id, action: "OPPORTUNITY_CLIENT_LINKED" },
    });
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  test("4. P3 OPP8 & OPP9 Visibility: UAT Creator and UAT Approver see both OPP8 & OPP9 in authorized company/scope, while staying isolated from other/null company records", async () => {
    setSession(uatCreatorSg);
    const creatorRes = await getOpportunities(new Request("http://localhost:3100/api/v1/commercial/opportunities"));
    const creatorIds = ((await creatorRes.json()).cases as any[]).map((c) => c.id);
    expect(creatorIds).toContain(opp8Id);
    expect(creatorIds).toContain(opp9Id);
    expect(creatorIds).not.toContain(otherCompOppId);
    expect(creatorIds).not.toContain(nullCompOppId);

    setSession(uatApproverSg);
    const approverRes = await getOpportunities(new Request("http://localhost:3100/api/v1/commercial/opportunities"));
    const approverIds = ((await approverRes.json()).cases as any[]).map((c) => c.id);
    expect(approverIds).toContain(opp8Id);
    expect(approverIds).toContain(opp9Id);
    expect(approverIds).not.toContain(otherCompOppId);
    expect(approverIds).not.toContain(nullCompOppId);

    setSession(adminUser);
    const adminRes = await getOpportunities(new Request("http://localhost:3100/api/v1/commercial/opportunities"));
    const adminIds = ((await adminRes.json()).cases as any[]).map((c) => c.id);
    expect(adminIds).toContain(opp8Id);
    expect(adminIds).toContain(opp9Id);
    expect(adminIds).toContain(otherCompOppId);
    expect(adminIds).toContain(nullCompOppId);
  });
});
