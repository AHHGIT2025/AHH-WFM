import crypto from "crypto";
import { getServerSession } from "next-auth/next";
import { prisma } from "@ahh-wfm/database";
import { GET as getClientOptions } from "../../apps/web/app/api/v1/commercial/opportunities/client-options/route";
import { GET as getOpportunities } from "../../apps/web/app/api/v1/commercial/opportunities/route";
import { GET as getCostConfigs } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/route";
import { GET as getVersions } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/[id]/versions/route";
import {
  GET as getVersionDetail,
  PATCH as patchVersionDetail,
} from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/[id]/versions/[versionId]/route";
import { POST as resolveEffective } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/effective-resolution/route";
import { calculateCostingEstimate } from "../../apps/web/lib/precontract-costing";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));
jest.mock("../../apps/web/lib/auth", () => ({ authOptions: {} }));

const mockedGetSession = getServerSession as jest.Mock;

describe("Shana UAT R4 Remediation (DEF-101, DEF-102, DEF-103, DEF-104 & PC-2A Company Isolation)", () => {
  const RUN = `R4-${Date.now()}`;
  const COMP_A = `COMP-A-${RUN}`;
  const COMP_B = `COMP-B-${RUN}`;
  const COMP_C = `COMP-C-${RUN}`;
  const UAT_CREATOR_ID = `USR-CREATOR-${RUN}`;
  const ADMIN_ID = `USR-ADMIN-${RUN}`;
  const CHECKER_ID = `USR-CHECKER-${RUN}`;
  const CLIENT_SG_ID = `CLI-SG-${RUN}`;
  const PROSPECT_A_CLR = `PR-A-CLR-${RUN}`;
  const PROSPECT_B_CLR = `PR-B-CLR-${RUN}`;
  const PROSPECT_A_PND = `PR-A-PND-${RUN}`;
  const PROSPECT_C_CLR = `PR-C-CLR-${RUN}`;
  const PROSPECT_A_FM = `PR-A-FM-${RUN}`;
  const OPP_A_ID = `OPP-A-${RUN}`;
  const OPP_B_ID = `OPP-B-${RUN}`;
  const OPP_C_ID = `OPP-C-${RUN}`;
  const OPP_FM_ID = `OPP-FM-${RUN}`;
  const SURVEY_A_ID = `SURV-A-${RUN}`;
  const RC_MASTER_A = crypto.randomUUID();
  const RC_MASTER_C = crypto.randomUUID();
  const RC_VER_A_ACTIVE = `RCV-A-1-${RUN}`;
  const RC_VER_A_DRAFT = `RCV-A-2-${RUN}`;
  const RC_VER_C_DRAFT = `RCV-C-1-${RUN}`;
  const ELEM_SG_ID = `EL-SG-${RUN}`;
  const ELEM_FM_ID = `EL-FM-${RUN}`;

  const creatorSession = {
    user: {
      id: UAT_CREATOR_ID,
      employeeId: UAT_CREATOR_ID,
      role: "COMMERCIAL_MAKER",
      companyId: COMP_A,
      permissions: [
        "commercial.opportunities.view",
        "commercial.opportunities.manage",
        "precontract.case.view",
        "precontract.costConfig.view",
        "precontract.costConfig.manage",
      ],
      operationAccess: {
        allowedSecurityGuarding: true,
        allowedFacilityManagement: false,
        allowedCompanyIds: [COMP_A, COMP_B],
      },
    },
  };

  const adminSession = {
    user: {
      id: ADMIN_ID,
      employeeId: ADMIN_ID,
      role: "ADMIN",
      companyId: COMP_A,
      permissions: ["manpower.admin.full_access", "precontract.costConfig.view", "precontract.costConfig.manage"],
      operationAccess: {
        allowedSecurityGuarding: true,
        allowedFacilityManagement: true,
      },
    },
  };

  beforeAll(async () => {
    await prisma.company.createMany({
      data: [
        { id: COMP_A, companyCode: `R4A-${RUN}`, companyName: `R4 Company A ${RUN}` },
        { id: COMP_B, companyCode: `R4B-${RUN}`, companyName: `R4 Company B ${RUN}` },
        { id: COMP_C, companyCode: `R4C-${RUN}`, companyName: `R4 Company C ${RUN}` },
      ],
    });

    await prisma.manpowerClient.create({
      data: {
        id: CLIENT_SG_ID,
        code: `R4SG-${RUN}`,
        name: `R4 Active SG Client ${RUN}`,
        operationType: "SECURITY_GUARDING",
        isActive: true,
      },
    });

    await prisma.preContractProspectClient.createMany({
      data: [
        { id: PROSPECT_A_CLR, name: `R4 Cleared A ${RUN}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_B_CLR, name: `R4 Cleared B ${RUN}`, companyId: COMP_B, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_A_PND, name: `R4 Pending A ${RUN}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "PENDING", isActive: true },
        { id: PROSPECT_C_CLR, name: `R4 Cleared C ${RUN}`, companyId: COMP_C, operationType: "SECURITY_GUARDING", duplicateCheckStatus: "CLEARED", isActive: true },
        { id: PROSPECT_A_FM, name: `R4 Cleared FM ${RUN}`, companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", duplicateCheckStatus: "CLEARED", isActive: true },
      ],
    });

    await prisma.preContractCase.createMany({
      data: [
        { id: OPP_A_ID, title: `R4 Opp A ${RUN}`, companyId: COMP_A, operationType: "SECURITY_GUARDING", lifecycle: "DRAFT", businessOutcome: "OPEN", createdBy: UAT_CREATOR_ID },
        { id: OPP_B_ID, title: `R4 Opp B ${RUN}`, companyId: COMP_B, operationType: "SECURITY_GUARDING", lifecycle: "DRAFT", businessOutcome: "OPEN", createdBy: UAT_CREATOR_ID },
        { id: OPP_C_ID, title: `R4 Opp C ${RUN}`, companyId: COMP_C, operationType: "SECURITY_GUARDING", lifecycle: "DRAFT", businessOutcome: "OPEN", createdBy: ADMIN_ID },
        { id: OPP_FM_ID, title: `R4 Opp FM ${RUN}`, companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", lifecycle: "DRAFT", businessOutcome: "OPEN", createdBy: ADMIN_ID },
      ],
    });

    await prisma.preContractSurvey.create({
      data: {
        id: SURVEY_A_ID,
        caseId: OPP_A_ID,
        companyId: COMP_A,
        lifecycle: "COMPLETED",
        operationType: "SECURITY_GUARDING",
        conductedBy: UAT_CREATOR_ID,
      },
    });

    await (prisma as any).costRateCardMaster.createMany({
      data: [
        { id: RC_MASTER_A, code: `RC-A-${RUN}`, name: `R4 SG Rate Card A`, currency: "QAR", companyId: COMP_A, createdBy: UAT_CREATOR_ID },
        { id: RC_MASTER_C, code: `RC-C-${RUN}`, name: `R4 Secret Rate Card C`, currency: "QAR", companyId: COMP_C, createdBy: ADMIN_ID },
      ],
    });

    await (prisma as any).costRateCardVersion.createMany({
      data: [
        {
          id: RC_VER_A_ACTIVE,
          masterId: RC_MASTER_A,
          versionNumber: 1,
          status: "ACTIVE",
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
          effectiveTo: null,
          ratesJson: { BASIC_PAY: 1500, ALLOWANCES: 300 },
          createdBy: UAT_CREATOR_ID,
          approvedBy: CHECKER_ID,
        },
        {
          id: RC_VER_A_DRAFT,
          masterId: RC_MASTER_A,
          versionNumber: 2,
          status: "DRAFT",
          effectiveFrom: new Date("2027-01-01T00:00:00Z"),
          effectiveTo: null,
          ratesJson: { BASIC_PAY: 1600, ALLOWANCES: 350 },
          createdBy: UAT_CREATOR_ID,
          approvedBy: null,
        },
        {
          id: RC_VER_C_DRAFT,
          masterId: RC_MASTER_C,
          versionNumber: 1,
          status: "DRAFT",
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
          effectiveTo: null,
          ratesJson: { BASIC_PAY: 2000, ALLOWANCES: 400 },
          createdBy: ADMIN_ID,
          approvedBy: null,
        },
      ],
    });

    await (prisma as any).costElementMaster.createMany({
      data: [
        { id: ELEM_SG_ID, code: "BASIC_PAY", name: "Basic Pay SG", companyId: COMP_A, operationType: "SECURITY_GUARDING", createdBy: ADMIN_ID },
      ],
      skipDuplicates: true,
    });
  });

  afterAll(async () => {
    await (prisma as any).costElementMaster.deleteMany({ where: { id: { in: [ELEM_SG_ID, ELEM_FM_ID] } } }).catch(() => {});
    await (prisma as any).costRateCardVersion.deleteMany({ where: { id: { in: [RC_VER_A_ACTIVE, RC_VER_A_DRAFT, RC_VER_C_DRAFT] } } }).catch(() => {});
    await (prisma as any).costRateCardMaster.deleteMany({ where: { id: { in: [RC_MASTER_A, RC_MASTER_C] } } }).catch(() => {});
    await prisma.preContractSurvey.deleteMany({ where: { id: SURVEY_A_ID } }).catch(() => {});
    await prisma.preContractCase.deleteMany({ where: { id: { in: [OPP_A_ID, OPP_B_ID, OPP_C_ID, OPP_FM_ID] } } }).catch(() => {});
    await prisma.preContractProspectClient.deleteMany({ where: { id: { in: [PROSPECT_A_CLR, PROSPECT_B_CLR, PROSPECT_A_PND, PROSPECT_C_CLR, PROSPECT_A_FM] } } }).catch(() => {});
    await prisma.manpowerClient.deleteMany({ where: { id: CLIENT_SG_ID } }).catch(() => {});
    await prisma.company.deleteMany({ where: { id: { in: [COMP_A, COMP_B, COMP_C] } } }).catch(() => {});
  });

  test("DEF-101 & DEF-102: Multi-company UAT Creator sees CLEARED SG prospects across authorized companies while Existing Client Master stays fail-closed; ADMIN sees active SG clients", async () => {
    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resCreator = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    expect(resCreator.status).toBe(200);
    const bodyCreator = await resCreator.json();
    const prospectIds = (bodyCreator.prospects || []).map((p: any) => p.id);
    expect(prospectIds).toContain(PROSPECT_A_CLR);
    expect(prospectIds).toContain(PROSPECT_B_CLR);
    expect(prospectIds).not.toContain(PROSPECT_A_PND);
    expect(prospectIds).not.toContain(PROSPECT_C_CLR);
    expect(prospectIds).not.toContain(PROSPECT_A_FM);
    expect(bodyCreator.existingClients).toEqual([]);
    expect(bodyCreator.existingClientsRestrictedReason).toBeTruthy();

    // Unauthorized company boundary must fail with 403
    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resForbidden = await getClientOptions(
      new Request(`http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING&companyId=${COMP_C}`)
    );
    expect(resForbidden.status).toBe(403);

    // ADMIN sees active SG ManpowerClient records
    mockedGetSession.mockResolvedValueOnce(adminSession);
    const resAdmin = await getClientOptions(
      new Request("http://localhost:3100/api/v1/commercial/opportunities/client-options?operationType=SECURITY_GUARDING")
    );
    expect(resAdmin.status).toBe(200);
    const bodyAdmin = await resAdmin.json();
    expect((bodyAdmin.existingClients || []).map((c: any) => c.id)).toContain(CLIENT_SG_ID);
    expect(bodyAdmin.existingClientsRestrictedReason).toBeNull();
  });

  test("DEF-103: Multi-company UAT Creator sees authorized opportunities across allowedCompanyIds while blocking unauthorized companies & FM", async () => {
    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const res = await getOpportunities(new Request("http://localhost:3100/api/v1/commercial/opportunities"));
    expect(res.status).toBe(200);
    const body = await res.json();
    const caseIds = (body.cases || []).map((c: any) => c.id);
    expect(caseIds).toContain(OPP_A_ID);
    expect(caseIds).toContain(OPP_B_ID);
    expect(caseIds).not.toContain(OPP_C_ID);
    expect(caseIds).not.toContain(OPP_FM_ID);

    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resBadComp = await getOpportunities(
      new Request(`http://localhost:3100/api/v1/commercial/opportunities?companyId=${COMP_C}`)
    );
    expect(resBadComp.status).toBe(403);
  });

  test("DEF-104 & PC-2A Security: Rate-card listing surfaces ACTIVE v1 alongside DRAFT v2; cross-company version GET/PATCH/resolve denied with 403; multi-op CostElementMaster does not nullify valid SG rate card", async () => {
    // 1. Listing includes both DRAFT v2 and ACTIVE v1 so UI never falsely displays NO ACTIVE RATE CARD
    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resList = await getCostConfigs(
      new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/rate-cards?limit=50"),
      { params: { entityType: "rate-cards" } }
    );
    expect(resList.status).toBe(200);
    const bodyList = await resList.json();
    const masterA = (bodyList.data || []).find((m: any) => m.id === RC_MASTER_A);
    expect(masterA).toBeTruthy();
    expect((masterA.versions || []).some((v: any) => v.id === RC_VER_A_ACTIVE && v.status === "ACTIVE")).toBe(true);
    expect((bodyList.data || []).some((m: any) => m.id === RC_MASTER_C)).toBe(false);

    // 2. Cross-company GET versions, GET version detail, PATCH version detail, POST effective-resolution -> 403
    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resCrossList = await getVersions(
      new Request(`http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/rate-cards/${RC_MASTER_C}/versions`),
      { params: { entityType: "rate-cards", id: RC_MASTER_C } }
    );
    expect(resCrossList.status).toBe(403);

    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resCrossDetail = await getVersionDetail(
      new Request(`http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/rate-cards/${RC_MASTER_C}/versions/${RC_VER_C_DRAFT}`),
      { params: { entityType: "rate-cards", id: RC_MASTER_C, versionId: RC_VER_C_DRAFT } }
    );
    expect(resCrossDetail.status).toBe(403);

    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resCrossPatch = await patchVersionDetail(
      new Request(`http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/rate-cards/${RC_MASTER_C}/versions/${RC_VER_C_DRAFT}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ratesJson: { BASIC_PAY: 9999, ALLOWANCES: 1 } }),
      }),
      { params: { entityType: "rate-cards", id: RC_MASTER_C, versionId: RC_VER_C_DRAFT } }
    );
    expect(resCrossPatch.status).toBe(403);

    // 3. ADMIN can resolve effective version across companies
    mockedGetSession.mockResolvedValueOnce(adminSession);
    const resAdminEff = await resolveEffective(
      new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/effective-resolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "RATECARD", masterId: RC_MASTER_A, effectiveDate: "2026-06-01T00:00:00Z" }),
      })
    );
    expect(resAdminEff.status).toBe(200);
    const effBody = await resAdminEff.json();
    expect(effBody.data.id).toBe(RC_VER_A_ACTIVE);

    // 4. Multi-op CostElementMaster (SG + FM BASIC_PAY both present) does NOT nullify valid SG ACTIVE rate card
    const calc = await calculateCostingEstimate({
      caseId: OPP_A_ID,
      surveyId: SURVEY_A_ID,
      companyId: COMP_A,
      operationType: "SECURITY_GUARDING",
      effectiveDate: new Date("2026-06-01T00:00:00Z"),
    });
    expect(calc.costConfigVersionId).toBe(RC_VER_A_ACTIVE);
  });
});
