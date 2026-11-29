import { prisma, Prisma } from "@ahh-wfm/database";
import { mockDb } from "@ahh-wfm/mock-data";
import { NextRequest } from "next/server";
import { getServerSession } from "next-auth/next";
import { GET as getClientOptions } from "../../apps/web/app/api/v1/commercial/opportunities/client-options/route";
import {
  GET as getOpportunities,
  POST as postOpportunity,
  PATCH as patchOpportunity,
} from "../../apps/web/app/api/v1/commercial/opportunities/route";
import { POST as postProposalIssue } from "../../apps/web/app/api/v1/commercial/proposals/[id]/issue/route";
import { normalizeClientListResponse } from "../../apps/web/lib/commercial-client-resolution";

const Decimal = Prisma.Decimal;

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

    // Company-restricted SG Maker -> existingClients MUST fail closed ([]) even though opp8 references sgCompAClientId!
    setSession(uatCreatorSg);
    const sgRes = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    const sgBody = await sgRes.json();
    expect(sgRes.status).toBe(200);

    const clientIds = (sgBody.existingClients as any[]).map((c) => c.id);
    expect(clientIds).toEqual([]);
    expect(sgBody.existingClientsRestrictedReason).toMatch(/ManpowerClient\.companyId/i);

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

    // ADMIN (cross-company) sees all active SG clients including unowned & COMP_B, never inactive or FM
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

    // FM restricted user -> existingClients fails closed ([]), sees FM CLEARED prospect, SG blocked (403)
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
    expect(fmBody.existingClients).toEqual([]);
    expect((fmBody.prospects as any[]).map((p) => p.id)).toContain(fmProspectId);
    expect((fmBody.prospects as any[]).map((p) => p.id)).not.toContain(sgClearedProspectId);
  });

  test("2b. All 4 Endpoints Fail-Closed Parity: restricted user cannot bypass dropdown via direct POST, PATCH, or Proposal Issue with existingClientId (zero client-name disclosure)", async () => {
    // 1. Direct POST with existingClientId by restricted user -> 403, no client name leaked
    setSession(uatCreatorSg);
    const postBypassRes = await postOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Bypass Attempt ${RUN_ID}`,
          operationType: "SECURITY_GUARDING",
          existingClientId: sgCompAClientId,
        }),
      })
    );
    const postBypassBody = await postBypassRes.json();
    expect(postBypassRes.status).toBe(403);
    expect(postBypassBody.error).not.toContain(`SG CompA Client ${RUN_ID}`);

    // 2. Direct PATCH with existingClientId by restricted user -> 403, no client name leaked
    const patchBypassRes = await patchOpportunity(
      new Request("http://localhost:3100/api/v1/commercial/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: opp9Id, existingClientId: sgCompAClientId }),
      })
    );
    const patchBypassBody = await patchBypassRes.json();
    expect(patchBypassRes.status).toBe(403);
    expect(patchBypassBody.error).not.toContain(`SG CompA Client ${RUN_ID}`);

    // 3. External Proposal Issue on opp8 (which has existingClientId) by restricted user -> 403, no client name leaked
    const tempSurvey = await prisma.preContractSurvey.create({
      data: { caseId: opp8Id, lifecycle: "COMPLETED" },
    });
    const tempEst = await prisma.preContractCostEstimate.create({
      data: {
        caseId: opp8Id,
        surveyId: tempSurvey.id,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        currentVersionNumber: 1,
        status: "APPROVED",
        createdBy: uatCreatorSg.id,
        versions: {
          create: {
            versionNumber: 1,
            status: "APPROVED",
            totalDirectCost: new Decimal(8000),
            totalIndirectCost: new Decimal(0),
            totalCost: new Decimal(8000),
            sellingPrice: new Decimal(10000),
            pricingBasis: "MARGIN",
            targetMarginPercentage: new Decimal(20),
            createdBy: uatCreatorSg.id,
          },
        },
      },
      include: { versions: true },
    });
    const tempProp = await prisma.preContractProposal.create({
      data: {
        caseId: opp8Id,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        proposalCode: `P11-${RUN_ID.slice(-6)}`,
        status: "APPROVED_INTERNAL",
        currentVersionNumber: 1,
        createdBy: uatCreatorSg.id,
        versions: {
          create: {
            versionNumber: 1,
            title: "Existing Client Issue Test",
            status: "APPROVED_INTERNAL",
            costEstimateId: tempEst.id,
            costEstimateVersionId: tempEst.versions[0].id,
            sellingPrice: new Decimal(10000),
            currency: "QAR",
            createdBy: uatCreatorSg.id,
          },
        },
      },
    });

    try {
      setSession({
        ...uatCreatorSg,
        permissions: [...uatCreatorSg.permissions, "precontract.proposal.issue"],
      });
      const issueBypassRes = await postProposalIssue(
        new NextRequest(`http://localhost:3100/api/v1/commercial/proposals/${tempProp.id}/issue`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ recipientEmail: "client@example.com" }),
        }),
        { params: { id: tempProp.id } }
      );
      const issueBypassBody = await issueBypassRes.json();
      expect(issueBypassRes.status).toBe(403);
      expect(issueBypassBody.error).not.toContain(`SG CompA Client ${RUN_ID}`);

      // Cross-company ADMIN CAN link an authorized active SG existingClientId via PATCH (and FM existingClientId is still blocked 403!)
      setSession(adminUser);
      const adminFmRes = await patchOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: opp9Id, existingClientId: fmCompAClientId }),
        })
      );
      expect(adminFmRes.status).toBe(403);

      const adminOkRes = await patchOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: opp9Id, existingClientId: sgCompAClientId }),
        })
      );
      expect(adminOkRes.status).toBe(200);

      // Reset opp9Id back to unlinked for subsequent prospect tests
      await prisma.preContractCase.update({ where: { id: opp9Id }, data: { existingClientId: null } });
    } finally {
      await prisma.preContractProposalVersion.deleteMany({ where: { proposalId: tempProp.id } });
      await prisma.preContractProposal.deleteMany({ where: { id: tempProp.id } });
      await prisma.preContractCostEstimateVersion.deleteMany({ where: { estimateId: tempEst.id } });
      await prisma.preContractCostEstimate.deleteMany({ where: { id: tempEst.id } });
      await prisma.preContractSurvey.deleteMany({ where: { id: tempSurvey.id } });
    }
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
