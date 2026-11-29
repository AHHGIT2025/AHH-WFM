import { prisma } from "@ahh-wfm/database";
import { NextRequest } from "next/server";
import { getServerSession } from "next-auth/next";
import { GET as getClientOptions } from "../../apps/web/app/api/v1/commercial/opportunities/client-options/route";
import { POST as postOpportunity } from "../../apps/web/app/api/v1/commercial/opportunities/route";
import {
  GET as getActivities,
  POST as postActivity,
} from "../../apps/web/app/api/v1/commercial/activities/route";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

const mockedGetSession = getServerSession as jest.Mock;
const mockSession = (user: any) => mockedGetSession.mockResolvedValue(user ? { user } : null);

describe("Shana UAT Run 3 Remediation — PV-01..04 Prospect Verification & N2 Activity Form Metadata", () => {
  const RUN_ID = `RUN3-${Date.now()}`;
  const COMP_A = `COMP-${RUN_ID}-A`;
  const COMP_B = `COMP-${RUN_ID}-B`;

  const PROSPECT_CLEARED_A_SG = `PR-${RUN_ID}-CLR-A-SG`;
  const PROSPECT_PENDING_A_SG = `PR-${RUN_ID}-PND-A-SG`;
  const PROSPECT_MATCH_A_SG = `PR-${RUN_ID}-MTC-A-SG`;
  const PROSPECT_CLEARED_B_SG = `PR-${RUN_ID}-CLR-B-SG`;
  const PROSPECT_CLEARED_A_FM = `PR-${RUN_ID}-CLR-A-FM`;
  const PROSPECT_NULL_COMP = `PR-${RUN_ID}-NULLCOMP`;
  const CASE_A_SG = `CASE-${RUN_ID}-A-SG`;

  const sgMakerCompA = {
    id: `USR-${RUN_ID}-SGA`,
    email: `sga.${RUN_ID}@test.local`,
    name: "Synthetic SG Maker A",
    role: "COMMERCIAL_MAKER",
    companyId: COMP_A,
    permissions: [
      "precontract.case.view",
      "precontract.case.manage",
      "commercial.activity.view",
      "commercial.activity.manage",
    ],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: false },
  };

  const adminUser = {
    id: `USR-${RUN_ID}-ADM`,
    email: `adm.${RUN_ID}@test.local`,
    name: "Synthetic Admin",
    role: "ADMIN",
    companyId: COMP_A,
    permissions: ["*"],
    operationAccess: { allowedSecurityGuarding: true, allowedFacilityManagement: true },
  };

  beforeAll(async () => {
    await prisma.company.createMany({
      data: [
        { id: COMP_A, companyCode: `R3A-${RUN_ID}`, companyName: `Run3 Co A ${RUN_ID}` },
        { id: COMP_B, companyCode: `R3B-${RUN_ID}`, companyName: `Run3 Co B ${RUN_ID}` },
      ],
    });

    await prisma.preContractProspectClient.createMany({
      data: [
        { id: PROSPECT_CLEARED_A_SG, name: `Syn Cleared A SG ${RUN_ID}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_PENDING_A_SG, name: `Syn Pending A SG ${RUN_ID}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "PENDING", isActive: true },
        { id: PROSPECT_MATCH_A_SG, name: `Syn MatchFound A SG ${RUN_ID}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "MATCH_FOUND", isActive: true },
        { id: PROSPECT_CLEARED_B_SG, name: `Syn Cleared B SG ${RUN_ID}`, companyId: COMP_B, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_CLEARED_A_FM, name: `Syn Cleared A FM ${RUN_ID}`, companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_NULL_COMP, name: `Syn Historical NullComp ${RUN_ID}`, companyId: null, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
      ],
    });

    await prisma.preContractCase.create({
      data: {
        id: CASE_A_SG,
        title: `Synthetic SG Opportunity ${RUN_ID}`,
        companyId: COMP_A,
        operationType: "SECURITY_GUARDING",
        lifecycle: "DRAFT",
        businessOutcome: "OPEN",
        createdBy: sgMakerCompA.id,
        prospectClientId: PROSPECT_CLEARED_A_SG,
      },
    });
  });

  afterAll(async () => {
    await prisma.commercialActivity.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.preContractCase.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.preContractProspectClient.deleteMany({
      where: {
        id: {
          in: [
            PROSPECT_CLEARED_A_SG,
            PROSPECT_PENDING_A_SG,
            PROSPECT_MATCH_A_SG,
            PROSPECT_CLEARED_B_SG,
            PROSPECT_CLEARED_A_FM,
            PROSPECT_NULL_COMP,
          ],
        },
      },
    });
    await prisma.company.deleteMany({ where: { id: { in: [COMP_A, COMP_B] } } });
  });

  it("PV-01..04: CLEARED company-assigned prospect is selectable; PENDING, MATCH_FOUND, wrong-company, wrong-operation & NULL-company prospects are excluded", async () => {
    mockSession(sgMakerCompA);
    const res = await getClientOptions(
      new Request(`http://localhost/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING&companyId=${COMP_A}`)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const ids = (body.prospects || []).map((p: any) => p.id);

    expect(ids).toContain(PROSPECT_CLEARED_A_SG);
    expect(ids).not.toContain(PROSPECT_PENDING_A_SG);
    expect(ids).not.toContain(PROSPECT_MATCH_A_SG);
    expect(ids).not.toContain(PROSPECT_CLEARED_B_SG);
    expect(ids).not.toContain(PROSPECT_CLEARED_A_FM);
    expect(ids).not.toContain(PROSPECT_NULL_COMP);
    expect(body.pendingProspectCount).toBeGreaterThanOrEqual(1);
    expect(body.duplicateMatchCount).toBeGreaterThanOrEqual(1);

    // Admin querying explicit COMP_A also excludes historical NULL-company prospect (proving PV-01..04 is DATA + EXPECTED RBAC)
    mockSession(adminUser);
    const adminRes = await getClientOptions(
      new Request(`http://localhost/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING&companyId=${COMP_A}`)
    );
    expect(adminRes.status).toBe(200);
    const adminIds = ((await adminRes.json()).prospects || []).map((p: any) => p.id);
    expect(adminIds).toContain(PROSPECT_CLEARED_A_SG);
    expect(adminIds).not.toContain(PROSPECT_NULL_COMP);
  });

  it("PV-01..04: Denies wrong-company and wrong-operation requests (403) and blocks direct API bypass for PENDING/MATCH_FOUND/cross-company/cross-op prospects", async () => {
    mockSession(sgMakerCompA);

    // Wrong company -> 403
    const wrongComp = await getClientOptions(
      new Request(`http://localhost/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING&companyId=${COMP_B}`)
    );
    expect(wrongComp.status).toBe(403);

    // Wrong SG/FM operation -> 403
    const wrongOp = await getClientOptions(
      new Request(`http://localhost/api/v1/commercial/opportunities/client-options?operationType=FACILITY_MANAGEMENT&companyId=${COMP_A}`)
    );
    expect(wrongOp.status).toBe(403);

    // Direct API bypass attempts on POST /api/v1/commercial/opportunities
    for (const [label, prospectId, expectedStatuses] of [
      ["PENDING", PROSPECT_PENDING_A_SG, [400, 403]],
      ["MATCH_FOUND", PROSPECT_MATCH_A_SG, [400, 403]],
      ["CROSS_COMPANY", PROSPECT_CLEARED_B_SG, [400, 403]],
      ["CROSS_OP", PROSPECT_CLEARED_A_FM, [400, 403]],
    ] as const) {
      const bypassRes = await postOpportunity(
        new Request("http://localhost/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Bypass ${label} ${RUN_ID}`,
            companyId: COMP_A,
            operationType: "SECURITY_GUARDING",
            prospectClientId: prospectId,
          }),
        })
      );
      expect(expectedStatuses).toContain(bypassRes.status);
    }
  });

  it("N2: Logs EMAIL (direction, externalProvider, externalItemId, preContractCaseId) & CALL (direction, phoneNumber, preContractCaseId) and fails closed on unauthorized Existing Client", async () => {
    mockSession(sgMakerCompA);

    // EMAIL with all N2 fields
    const emailRes = await postActivity(
      new NextRequest("http://localhost/api/v1/commercial/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityType: "EMAIL",
          subject: `T1-001 Email ${RUN_ID}`,
          notes: "Follow-up sent with manual Outlook reference",
          direction: "OUTBOUND",
          externalProvider: "OUTLOOK",
          externalItemId: `OUTLOOK-ITEM-${RUN_ID}`,
          preContractCaseId: CASE_A_SG,
          operationType: "SECURITY_GUARDING",
        }),
      })
    );
    expect(emailRes.status).toBe(200);
    const emailBody = await emailRes.json();
    expect(emailBody.activity.direction).toBe("OUTBOUND");
    expect(emailBody.activity.externalProvider).toBe("OUTLOOK");
    expect(emailBody.activity.externalItemId).toBe(`OUTLOOK-ITEM-${RUN_ID}`);
    expect(emailBody.activity.preContractCaseId).toBe(CASE_A_SG);

    // CALL with client relationship (preContractCaseId)
    const callRes = await postActivity(
      new NextRequest("http://localhost/api/v1/commercial/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityType: "CALL",
          subject: `T1-002 Call ${RUN_ID}`,
          direction: "INBOUND",
          phoneNumber: "+974 4400 1234",
          preContractCaseId: CASE_A_SG,
          operationType: "SECURITY_GUARDING",
        }),
      })
    );
    expect(callRes.status).toBe(200);
    expect((await callRes.json()).activity.preContractCaseId).toBe(CASE_A_SG);

    // Verify feed returns metadata intact
    const feedRes = await getActivities(
      new NextRequest(`http://localhost/api/v1/commercial/activities?feedMode=true&preContractCaseId=${CASE_A_SG}`)
    );
    expect(feedRes.status).toBe(200);
    const feedBody = await feedRes.json();
    const emailItem = (feedBody.feed || []).find((f: any) => f.title === `T1-001 Email ${RUN_ID}`);
    expect(emailItem).toBeDefined();
    expect(emailItem.metadata.direction).toBe("OUTBOUND");
    expect(emailItem.metadata.externalProvider).toBe("OUTLOOK");
    expect(emailItem.metadata.externalItemId).toBe(`OUTLOOK-ITEM-${RUN_ID}`);

    // Fail-closed Existing Client guard on POST /activities for company-restricted user -> 403
    const unauthClientRes = await postActivity(
      new NextRequest("http://localhost/api/v1/commercial/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityType: "EMAIL",
          subject: `Unauth Client Link ${RUN_ID}`,
          prospectClientId: "ANY-EXISTING-CLIENT-ID",
          operationType: "SECURITY_GUARDING",
        }),
      })
    );
    expect(unauthClientRes.status).toBe(403);
  });
});
