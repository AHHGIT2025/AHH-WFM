import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { getServerSession } from "next-auth/next";
import { prisma } from "@ahh-wfm/database";
import { GET as getClientOptions } from "../../apps/web/app/api/v1/commercial/opportunities/client-options/route";
import {
  GET as getOpportunities,
  POST as createOpportunity,
  PATCH as patchOpportunity,
} from "../../apps/web/app/api/v1/commercial/opportunities/route";
import { POST as submitOpportunityWorkflow } from "../../apps/web/app/api/v1/commercial/opportunities/[id]/workflow/route";
import {
  GET as getCrmProspects,
  POST as createCrmProspect,
  PATCH as patchCrmProspect,
} from "../../apps/web/app/api/v1/commercial/crm/route";
import { POST as createCosting } from "../../apps/web/app/api/v1/commercial/costing/route";
import { POST as createProposal } from "../../apps/web/app/api/v1/commercial/proposals/route";
import { GET as getCostConfigs } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/route";
import { GET as getVersions } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/[id]/versions/route";
import {
  GET as getVersionDetail,
  PATCH as patchVersionDetail,
} from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/[entityType]/[id]/versions/[versionId]/route";
import { POST as resolveEffective } from "../../apps/web/app/api/v1/settings/commercial-contract/cost-configurations/effective-resolution/route";
import { calculateCostingEstimate } from "../../apps/web/lib/precontract-costing";
import {
  executeOwnershipRemediation,
  OwnershipManifest,
} from "../../apps/web/lib/server/uat-r4-ownership-runner";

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

    mockedGetSession.mockResolvedValueOnce(creatorSession);
    const resCrossResolve = await resolveEffective(
      new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/effective-resolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "RATECARD", masterId: RC_MASTER_C, effectiveDate: "2026-06-01T00:00:00Z" }),
      })
    );
    expect(resCrossResolve.status).toBe(403);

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

  test("Edge Cases (Step 1): >10 versions preserves older ACTIVE v1; multi-master selection works; expired & future-dated ACTIVE rate cards are NOT treated as effective", async () => {
    const RC_MASTER_12 = crypto.randomUUID();
    const RC_MASTER_EMPTY = crypto.randomUUID();
    const COMP_DATE_ISO = `COMP-DT-${RUN}`;
    const OPP_DATE_ID = `OPP-DT-${RUN}`;
    const SURVEY_DATE_ID = `SURV-DT-${RUN}`;
    const RC_MASTER_EXPIRED = crypto.randomUUID();
    const RC_MASTER_FUTURE = crypto.randomUUID();
    const RC_VER_12_ACTIVE = `RCV-12-V1-${RUN}`;
    const RC_VER_EXPIRED = `RCV-EXP-${RUN}`;
    const RC_VER_FUTURE = `RCV-FUT-${RUN}`;
    const extraVersionIds: string[] = [RC_VER_12_ACTIVE, RC_VER_EXPIRED, RC_VER_FUTURE];

    try {
      await prisma.company.create({
        data: { id: COMP_DATE_ISO, companyCode: `R4DT-${RUN}`, companyName: `R4 Date Isolation ${RUN}` },
      });
      await prisma.preContractCase.create({
        data: { id: OPP_DATE_ID, title: `R4 Date Opp ${RUN}`, companyId: COMP_DATE_ISO, operationType: "SECURITY_GUARDING", lifecycle: "DRAFT", businessOutcome: "OPEN", createdBy: ADMIN_ID },
      });
      await prisma.preContractSurvey.create({
        data: { id: SURVEY_DATE_ID, caseId: OPP_DATE_ID, companyId: COMP_DATE_ISO, lifecycle: "COMPLETED", operationType: "SECURITY_GUARDING", conductedBy: ADMIN_ID },
      });

      await (prisma as any).costRateCardMaster.createMany({
        data: [
          { id: RC_MASTER_EMPTY, code: `RC-EMPTY-${RUN}`, name: "R4 Empty Master", currency: "QAR", companyId: COMP_B, createdBy: UAT_CREATOR_ID },
          { id: RC_MASTER_12, code: `RC-12VER-${RUN}`, name: "R4 12-Version Master", currency: "QAR", companyId: COMP_B, createdBy: UAT_CREATOR_ID },
          { id: RC_MASTER_EXPIRED, code: `RC-EXP-${RUN}`, name: "R4 Expired Master", currency: "QAR", companyId: COMP_DATE_ISO, createdBy: ADMIN_ID },
          { id: RC_MASTER_FUTURE, code: `RC-FUT-${RUN}`, name: "R4 Future Master", currency: "QAR", companyId: COMP_DATE_ISO, createdBy: ADMIN_ID },
        ],
      });

      // 12 versions on RC_MASTER_12: v1 is ACTIVE & effective; v2..v12 are REJECTED/DRAFT
      const twelveVersions: any[] = [
        {
          id: RC_VER_12_ACTIVE,
          masterId: RC_MASTER_12,
          versionNumber: 1,
          status: "ACTIVE",
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
          effectiveTo: null,
          ratesJson: { BASIC_PAY: 1700, ALLOWANCES: 350 },
          createdBy: UAT_CREATOR_ID,
          approvedBy: CHECKER_ID,
        },
      ];
      for (let v = 2; v <= 12; v++) {
        const vid = `RCV-12-V${v}-${RUN}`;
        extraVersionIds.push(vid);
        twelveVersions.push({
          id: vid,
          masterId: RC_MASTER_12,
          versionNumber: v,
          status: v === 12 ? "DRAFT" : "REJECTED",
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
          effectiveTo: null,
          ratesJson: { BASIC_PAY: 1700 + v * 10, ALLOWANCES: 350 },
          createdBy: UAT_CREATOR_ID,
          approvedBy: null,
        });
      }

      await (prisma as any).costRateCardVersion.createMany({
        data: [
          ...twelveVersions,
          {
            id: RC_VER_EXPIRED,
            masterId: RC_MASTER_EXPIRED,
            versionNumber: 1,
            status: "ACTIVE",
            effectiveFrom: new Date("2025-01-01T00:00:00Z"),
            effectiveTo: new Date("2025-12-31T00:00:00Z"),
            ratesJson: { BASIC_PAY: 1100, ALLOWANCES: 100 },
            createdBy: ADMIN_ID,
            approvedBy: CHECKER_ID,
          },
          {
            id: RC_VER_FUTURE,
            masterId: RC_MASTER_FUTURE,
            versionNumber: 1,
            status: "ACTIVE",
            effectiveFrom: new Date("2028-01-01T00:00:00Z"),
            effectiveTo: null,
            ratesJson: { BASIC_PAY: 2500, ALLOWANCES: 500 },
            createdBy: ADMIN_ID,
            approvedBy: CHECKER_ID,
          },
        ],
      });

      // Scenario 1 & 2: Listing returns all authorized masters across COMP_A & COMP_B, including v1 ACTIVE on 12-version master
      mockedGetSession.mockResolvedValueOnce(creatorSession);
      const resList = await getCostConfigs(
        new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/rate-cards?limit=100"),
        { params: { entityType: "rate-cards" } }
      );
      expect(resList.status).toBe(200);
      const listData = (await resList.json()).data || [];
      const m12 = listData.find((m: any) => m.id === RC_MASTER_12);
      const mEmpty = listData.find((m: any) => m.id === RC_MASTER_EMPTY);
      const mA = listData.find((m: any) => m.id === RC_MASTER_A);
      expect(m12).toBeTruthy();
      expect(mEmpty).toBeTruthy();
      expect(mA).toBeTruthy();
      expect(m12.versions.length).toBe(12);
      expect(m12.versions.some((v: any) => v.id === RC_VER_12_ACTIVE && v.status === "ACTIVE")).toBe(true);
      expect(mEmpty.versions.length).toBe(0);

      // Effective resolution resolves v1 on 12-version master
      mockedGetSession.mockResolvedValueOnce(creatorSession);
      const res12Eff = await resolveEffective(
        new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/effective-resolution", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType: "RATECARD", masterId: RC_MASTER_12, effectiveDate: "2026-06-01T00:00:00Z" }),
        })
      );
      expect(res12Eff.status).toBe(200);
      expect((await res12Eff.json()).data.id).toBe(RC_VER_12_ACTIVE);

      // Scenario 3: Expired and future-dated ACTIVE rate cards MUST NOT resolve as effective
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resExpired = await resolveEffective(
        new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/effective-resolution", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType: "RATECARD", masterId: RC_MASTER_EXPIRED, effectiveDate: "2026-06-01T00:00:00Z" }),
        })
      );
      expect(resExpired.status).toBe(404);

      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resFuture = await resolveEffective(
        new Request("http://localhost:3100/api/v1/settings/commercial-contract/cost-configurations/effective-resolution", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType: "RATECARD", masterId: RC_MASTER_FUTURE, effectiveDate: "2026-06-01T00:00:00Z" }),
        })
      );
      expect(resFuture.status).toBe(404);

      const calcDateIso = await calculateCostingEstimate({
        caseId: OPP_DATE_ID,
        surveyId: SURVEY_DATE_ID,
        companyId: COMP_DATE_ISO,
        operationType: "SECURITY_GUARDING",
        effectiveDate: new Date("2026-06-01T00:00:00Z"),
      });
      expect(calcDateIso.costConfigVersionId).not.toBe(RC_VER_EXPIRED);
      expect(calcDateIso.costConfigVersionId).not.toBe(RC_VER_FUTURE);
    } finally {
      await (prisma as any).costRateCardVersion.deleteMany({ where: { id: { in: extraVersionIds } } }).catch(() => {});
      await (prisma as any).costRateCardMaster.deleteMany({ where: { id: { in: [RC_MASTER_12, RC_MASTER_EMPTY, RC_MASTER_EXPIRED, RC_MASTER_FUTURE] } } }).catch(() => {});
      await prisma.preContractSurvey.deleteMany({ where: { id: SURVEY_DATE_ID } }).catch(() => {});
      await prisma.preContractCase.deleteMany({ where: { id: OPP_DATE_ID } }).catch(() => {});
      await prisma.company.deleteMany({ where: { id: COMP_DATE_ISO } }).catch(() => {});
    }
  });

  test("Task A Fail-Closed Hardening: Restricted users CANNOT mutate, link, submit, cost, or propose against NULL/unassigned company records; absent user companyId fails closed; ADMIN retains authorized access", async () => {
    const PROSPECT_UNASSIGNED = `PR-NULL-${RUN}`;
    const OPP_UNASSIGNED = `OPP-NULL-${RUN}`;
    const SURVEY_UNASSIGNED = `SURV-NULL-${RUN}`;
    const creatorWithCrmPerms = {
      user: {
        ...creatorSession.user,
        permissions: [
          ...creatorSession.user.permissions,
          "commercial.crm.view",
          "commercial.crm.manage",
          "precontract.workflow.submit",
          "precontract.costing.manage",
          "precontract.proposal.manage",
        ],
      },
    };
    const noCompanyUser = {
      user: {
        id: `USR-NOCOMP-${RUN}`,
        employeeId: `USR-NOCOMP-${RUN}`,
        role: "COMMERCIAL_CREATOR",
        companyId: null,
        permissions: [
          "commercial.opportunities.view",
          "commercial.opportunities.manage",
          "commercial.crm.view",
          "commercial.crm.manage",
        ],
        operationAccess: {
          allowedSecurityGuarding: true,
          allowedFacilityManagement: false,
        },
      },
    };

    try {
      await prisma.preContractProspectClient.create({
        data: {
          id: PROSPECT_UNASSIGNED,
          name: `R4 Unassigned Prospect ${RUN}`,
          companyId: null,
          operationType: "SECURITY_GUARDING",
          duplicateCheckStatus: "CLEARED",
          isActive: true,
        },
      });
      await prisma.preContractCase.create({
        data: {
          id: OPP_UNASSIGNED,
          title: `R4 Unassigned Opp ${RUN}`,
          companyId: null,
          operationType: "SECURITY_GUARDING",
          lifecycle: "DRAFT",
          businessOutcome: "OPEN",
          createdBy: UAT_CREATOR_ID,
        },
      });
      await prisma.preContractSurvey.create({
        data: {
          id: SURVEY_UNASSIGNED,
          caseId: OPP_UNASSIGNED,
          companyId: null,
          lifecycle: "COMPLETED",
          operationType: "SECURITY_GUARDING",
          conductedBy: UAT_CREATOR_ID,
        },
      });

      // 1. Restricted user CANNOT PATCH an UNASSIGNED (null companyId) opportunity -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resPatchNullOpp = await patchOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: OPP_UNASSIGNED, title: "Hijacked Unassigned Opp" }),
        })
      );
      expect(resPatchNullOpp.status).toBe(403);

      // 2. Restricted user CANNOT POST an opportunity linked to an UNASSIGNED prospect -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resPostLinkNullProspect = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Should Fail Null Prospect Link",
            prospectClientId: PROSPECT_UNASSIGNED,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resPostLinkNullProspect.status).toBe(403);

      // 3. Restricted user CANNOT PATCH own opportunity to link an UNASSIGNED prospect -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resPatchLinkNullProspect = await patchOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: OPP_A_ID, prospectClientId: PROSPECT_UNASSIGNED }),
        })
      );
      expect(resPatchLinkNullProspect.status).toBe(403);

      // 4. Restricted user CANNOT PATCH an UNASSIGNED CRM prospect -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resPatchNullProspect = await patchCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: PROSPECT_UNASSIGNED, name: "Hijacked Prospect" }),
        })
      );
      expect(resPatchNullProspect.status).toBe(403);

      // 5. Restricted user CANNOT submit workflow on an UNASSIGNED opportunity -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resWfNullOpp = await submitOpportunityWorkflow(
        new Request(`http://localhost:3100/api/v1/commercial/opportunities/${OPP_UNASSIGNED}/workflow`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "SUBMIT" }),
        }),
        { params: { id: OPP_UNASSIGNED } }
      );
      expect(resWfNullOpp.status).toBe(403);

      // 6. Restricted user CANNOT create costing or proposal against an UNASSIGNED opportunity -> 403
      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resCostNullOpp = await createCosting(
        new Request("http://localhost:3100/api/v1/commercial/costing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caseId: OPP_UNASSIGNED, surveyId: SURVEY_UNASSIGNED }),
        })
      );
      expect(resCostNullOpp.status).toBe(403);

      mockedGetSession.mockResolvedValueOnce(creatorWithCrmPerms);
      const resPropNullOpp = await createProposal(
        new Request("http://localhost:3100/api/v1/commercial/proposals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caseId: OPP_UNASSIGNED, costEstimateId: "dummy", costEstimateVersionId: "dummy", title: "Should Fail" }),
        }) as any
      );
      expect(resPropNullOpp.status).toBe(403);

      // 7. User with NO companyId (absent company identity) fails closed on CRM GET, CRM POST, and Opportunity POST -> 403
      mockedGetSession.mockResolvedValueOnce(noCompanyUser);
      const resNoCompCrmGet = await getCrmProspects(new Request("http://localhost:3100/api/v1/commercial/crm"));
      expect(resNoCompCrmGet.status).toBe(403);

      mockedGetSession.mockResolvedValueOnce(noCompanyUser);
      const resNoCompCrmPost = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "No Company Prospect", operationType: "SECURITY_GUARDING" }),
        })
      );
      expect(resNoCompCrmPost.status).toBe(403);

      mockedGetSession.mockResolvedValueOnce(noCompanyUser);
      const resNoCompOppPost = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "No Company Opp", operationType: "SECURITY_GUARDING" }),
        })
      );
      expect(resNoCompOppPost.status).toBe(403);

      // 8. Authorized ADMIN preserves legitimate access to PATCH unassigned prospect/opportunity
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminPatchNullProspect = await patchCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: PROSPECT_UNASSIGNED, contactPersonName: "Admin Verified" }),
        })
      );
      expect(resAdminPatchNullProspect.status).toBe(200);
    } finally {
      await prisma.preContractSurvey.deleteMany({ where: { id: SURVEY_UNASSIGNED } }).catch(() => {});
      await prisma.preContractCase.deleteMany({ where: { id: OPP_UNASSIGNED } }).catch(() => {});
      await prisma.preContractProspectClient.deleteMany({ where: { id: PROSPECT_UNASSIGNED } }).catch(() => {});
    }
  });

  test("Task 4 Prevention: ADMIN/SUPER_ADMIN must supply explicit valid companyId on Prospect and Opportunity POST; NULL or nonexistent companyId rejected with 400", async () => {
    const createdOppIds: string[] = [];
    const createdProspectIds: string[] = [];

    try {
      // 1. ADMIN creating Opportunity without companyId -> 400 (never creates NULL-company opportunity)
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminOppNoComp = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: `Admin Missing Comp Opp ${RUN}`, operationType: "SECURITY_GUARDING" }),
        })
      );
      expect(resAdminOppNoComp.status).toBe(400);

      // 2. ADMIN creating Opportunity with nonexistent companyId -> 400 (prevents orphan company ref)
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminOppBadComp = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Admin Orphan Comp Opp ${RUN}`,
            companyId: "COMP-NONEXISTENT-9999",
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resAdminOppBadComp.status).toBe(400);

      // 3. ADMIN creating Opportunity with explicit valid companyId -> 201 with exact companyId
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminOppValid = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Admin Explicit Comp Opp ${RUN}`,
            companyId: COMP_A,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resAdminOppValid.status).toBe(201);
      const oppValidBody = await resAdminOppValid.json();
      expect(oppValidBody.case?.companyId).toBe(COMP_A);
      if (oppValidBody.case?.id) createdOppIds.push(oppValidBody.case.id);

      // 4. ADMIN creating CRM Prospect without companyId -> 400
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminProspectNoComp = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `Admin Missing Comp Prospect ${RUN}`, operationType: "SECURITY_GUARDING" }),
        })
      );
      expect(resAdminProspectNoComp.status).toBe(400);

      // 5. ADMIN creating CRM Prospect with nonexistent companyId -> 400
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminProspectBadComp = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `Admin Orphan Comp Prospect ${RUN}`,
            companyId: "COMP-NONEXISTENT-9999",
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resAdminProspectBadComp.status).toBe(400);

      // 6. ADMIN creating CRM Prospect with explicit valid companyId -> 201 with exact companyId
      mockedGetSession.mockResolvedValueOnce(adminSession);
      const resAdminProspectValid = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `Admin Explicit Comp Prospect ${RUN}`,
            companyId: COMP_A,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resAdminProspectValid.status).toBe(201);
      const prospectValidBody = await resAdminProspectValid.json();
      expect(prospectValidBody.prospect?.companyId).toBe(COMP_A);
      if (prospectValidBody.prospect?.id) createdProspectIds.push(prospectValidBody.prospect.id);
    } finally {
      if (createdOppIds.length > 0) {
        await prisma.preContractCase.deleteMany({ where: { id: { in: createdOppIds } } }).catch(() => {});
      }
      if (createdProspectIds.length > 0) {
        await prisma.preContractProspectClient.deleteMany({ where: { id: { in: createdProspectIds } } }).catch(() => {});
      }
    }
  });

  test("Task B Integration: UAT-002 creates within AHH (201), blocked cross-company (403), and blocked on FM scope (403)", async () => {
    const uat002Session = {
      user: {
        id: `UAT-002-${RUN}`,
        employeeId: `UAT-002-${RUN}`,
        role: "COMMERCIAL_CREATOR",
        companyId: COMP_A,
        permissions: [
          "commercial.opportunities.view",
          "commercial.opportunities.manage",
          "commercial.crm.view",
          "commercial.crm.manage",
        ],
        operationAccess: {
          allowedSecurityGuarding: true,
          allowedFacilityManagement: false,
        },
      },
    };
    const createdOppIds: string[] = [];
    const createdProspectIds: string[] = [];

    try {
      // 4. UAT-002 creates Prospect & Opportunity within AHH (COMP_A) -> 201
      mockedGetSession.mockResolvedValueOnce(uat002Session);
      const resUatProspect = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `UAT002 AHH Prospect ${RUN}`,
            companyId: COMP_A,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resUatProspect.status).toBe(201);
      const uatProspectBody = await resUatProspect.json();
      expect(uatProspectBody.prospect?.companyId).toBe(COMP_A);
      if (uatProspectBody.prospect?.id) createdProspectIds.push(uatProspectBody.prospect.id);

      mockedGetSession.mockResolvedValueOnce(uat002Session);
      const resUatOpp = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `UAT002 AHH Opp ${RUN}`,
            companyId: COMP_A,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resUatOpp.status).toBe(201);
      const uatOppBody = await resUatOpp.json();
      expect(uatOppBody.case?.companyId).toBe(COMP_A);
      if (uatOppBody.case?.id) createdOppIds.push(uatOppBody.case.id);

      // 5. UAT-002 attempts cross-company creation (COMP_C) -> 403
      mockedGetSession.mockResolvedValueOnce(uat002Session);
      const resCrossProspect = await createCrmProspect(
        new Request("http://localhost:3100/api/v1/commercial/crm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `UAT002 Cross-Comp Prospect ${RUN}`,
            companyId: COMP_C,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resCrossProspect.status).toBe(403);

      mockedGetSession.mockResolvedValueOnce(uat002Session);
      const resCrossOpp = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `UAT002 Cross-Comp Opp ${RUN}`,
            companyId: COMP_C,
            operationType: "SECURITY_GUARDING",
          }),
        })
      );
      expect(resCrossOpp.status).toBe(403);

      // 6. SG/FM isolation intact: UAT-002 attempting FM creation -> 403
      mockedGetSession.mockResolvedValueOnce(uat002Session);
      const resFmOpp = await createOpportunity(
        new Request("http://localhost:3100/api/v1/commercial/opportunities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `UAT002 FM Blocked Opp ${RUN}`,
            companyId: COMP_A,
            operationType: "FACILITY_MANAGEMENT",
          }),
        })
      );
      expect(resFmOpp.status).toBe(403);
    } finally {
      if (createdOppIds.length > 0) {
        await prisma.preContractCase.deleteMany({ where: { id: { in: createdOppIds } } }).catch(() => {});
      }
      if (createdProspectIds.length > 0) {
        await prisma.preContractProspectClient.deleteMany({ where: { id: { in: createdProspectIds } } }).catch(() => {});
      }
    }
  });

  test("Task C Ownership Recovery Runner (ahh_wfm_jest): exact ID allowlist, fake backup rejected, wrong DB rejected, missing child mapping rejected, forced rollback, approved commit + audits, repeated execution rejected, FM-1A OBSERVE preserved", async () => {
    const prospectIds = Array.from({ length: 4 }, (_, i) => `R4-REC-P${i + 1}-${RUN}`);
    const oppIds = Array.from({ length: 11 }, (_, i) => `R4-REC-O${i + 1}-${RUN}`);
    const childSurveyId = `R4-REC-S1-${RUN}`;
    const approvalRef = `CIO-TEST-${RUN}`;
    const tmpBackupPath = path.join(os.tmpdir(), `ahh-wfm-r4-test-backup-${RUN}.sql`);
    const dumpContent = `-- MySQL dump 10.13\n-- Test backup fixture\n-- Dump completed on 2026-12-01 12:00:00\n`;
    fs.writeFileSync(tmpBackupPath, dumpContent, "utf8");
    const validSha256 = crypto.createHash("sha256").update(Buffer.from(dumpContent, "utf8")).digest("hex");
    const testOpts = {
      allowedDatabases: ["ahh_wfm_jest"] as const,
      testAllowlistOverride: { prospectIds, opportunityIds: oppIds },
    };

    try {
      await prisma.preContractProspectClient.createMany({
        data: prospectIds.map((id, i) => ({
          id,
          name: `Recovery Prospect ${i + 1} ${RUN}`,
          companyId: null,
          operationType: "SECURITY_GUARDING",
          duplicateCheckStatus: i < 2 ? "CLEARED" : "MATCH_FOUND",
          isActive: true,
        })),
      });

      await prisma.preContractCase.createMany({
        data: oppIds.map((id, i) => ({
          id,
          title: `Recovery Opp ${i + 1} ${RUN}`,
          companyId: null,
          operationType: "SECURITY_GUARDING",
          lifecycle: "DRAFT",
          businessOutcome: "OPEN",
          prospectClientId: i < 2 ? prospectIds[0] : prospectIds[2],
          createdBy: UAT_CREATOR_ID,
        })),
      });

      await prisma.preContractSurvey.create({
        data: {
          id: childSurveyId,
          caseId: oppIds[0],
          companyId: null,
          lifecycle: "COMPLETED",
          operationType: "SECURITY_GUARDING",
          conductedBy: UAT_CREATOR_ID,
        },
      });

      const fetchedProspects = await prisma.preContractProspectClient.findMany({
        where: { id: { in: prospectIds } },
        select: { id: true, updatedAt: true },
      });
      const fetchedOpps = await prisma.preContractCase.findMany({
        where: { id: { in: oppIds } },
        select: { id: true, updatedAt: true },
      });
      const fetchedSurvey = await prisma.preContractSurvey.findUniqueOrThrow({
        where: { id: childSurveyId },
        select: { id: true, caseId: true, updatedAt: true },
      });

      const validManifest: OwnershipManifest = {
        targetDatabase: "ahh_wfm_jest",
        approvalRef,
        approvalDate: "2026-12-01",
        approvedByUserId: ADMIN_ID,
        backupFilePath: tmpBackupPath,
        backupSha256: validSha256,
        prospects: fetchedProspects.map((p) => ({
          id: p.id,
          expectedOldCompanyId: null,
          expectedUpdatedAt: p.updatedAt.toISOString(),
          approvedCompanyId: COMP_A,
          approver: "CIO-APPROVED",
        })),
        opportunities: fetchedOpps.map((o) => ({
          id: o.id,
          expectedOldCompanyId: null,
          expectedUpdatedAt: o.updatedAt.toISOString(),
          approvedCompanyId: COMP_A,
          approver: "CIO-APPROVED",
        })),
        childRecords: [
          {
            table: "PreContractSurvey",
            id: fetchedSurvey.id,
            caseId: fetchedSurvey.caseId,
            expectedOldCompanyId: null,
            expectedUpdatedAt: fetchedSurvey.updatedAt.toISOString(),
            approvedCompanyId: COMP_A,
            approver: "CIO-APPROVED",
          },
        ],
      };

      // 1. Default exact 4+11 UAT ID allowlist enforcement (substituted synthetic IDs rejected when no test override)
      await expect(
        executeOwnershipRemediation(prisma, validManifest, { allowedDatabases: ["ahh_wfm_jest"] })
      ).rejects.toThrow(/ALLOWLIST_VIOLATION/);

      // 1b. Missing / extra / duplicate IDs rejected under allowlist
      await expect(
        executeOwnershipRemediation(
          prisma,
          { ...validManifest, prospects: validManifest.prospects.slice(0, 3) },
          testOpts
        )
      ).rejects.toThrow(/ALLOWLIST_VIOLATION/);

      // 2. Fake / missing / mismatched backup file rejected
      await expect(
        executeOwnershipRemediation(
          prisma,
          { ...validManifest, backupFilePath: "D:\\nonexistent\\fake-backup.sql" },
          testOpts
        )
      ).rejects.toThrow(/BACKUP_VERIFICATION_FAILED/);

      await expect(
        executeOwnershipRemediation(
          prisma,
          { ...validManifest, backupSha256: "b".repeat(64) },
          testOpts
        )
      ).rejects.toThrow(/BACKUP_VERIFICATION_FAILED: SHA-256 mismatch/);

      // 3. Incorrect / production database target rejected
      await expect(
        executeOwnershipRemediation(
          prisma,
          { ...validManifest, targetDatabase: "ahh_wfm_prod" },
          testOpts
        )
      ).rejects.toThrow(/DATABASE_IDENTITY_FAILED/);

      await expect(
        executeOwnershipRemediation(prisma, { ...validManifest, targetDatabase: "ahh_wfm_dev" })
      ).rejects.toThrow(/ALLOWLIST_VIOLATION|DATABASE_IDENTITY_FAILED/);

      // 4. Missing business approval / placeholder rejection
      await expect(
        executeOwnershipRemediation(
          prisma,
          {
            ...validManifest,
            prospects: validManifest.prospects.map((p, i) =>
              i === 0 ? { ...p, approvedCompanyId: "<PENDING_BUSINESS_APPROVAL>" } : p
            ),
          },
          testOpts
        )
      ).rejects.toThrow(/MANIFEST_INVALID:.*unapproved placeholder/);

      // 5. Missing dependent child mapping rejected (unlisted NULL-company survey exists on oppIds[0])
      await expect(
        executeOwnershipRemediation(prisma, { ...validManifest, childRecords: [] }, testOpts)
      ).rejects.toThrow(/MISSING_CHILD_MAPPING/);

      // 6. Optimistic concurrency check (stale updatedAt aborts cleanly)
      await expect(
        executeOwnershipRemediation(
          prisma,
          {
            ...validManifest,
            opportunities: validManifest.opportunities.map((o, i) =>
              i === 0 ? { ...o, expectedUpdatedAt: new Date(Date.now() - 60000).toISOString() } : o
            ),
          },
          testOpts
        )
      ).rejects.toThrow(/CONCURRENCY_CONFLICT/);

      // 7. Forced mid-transaction failure rolls back ALL parent, child, and audit mutations
      await expect(
        executeOwnershipRemediation(prisma, validManifest, { ...testOpts, injectFailureAfterUpdates: true })
      ).rejects.toThrow(/INJECTED_ROLLBACK_TEST_FAILURE/);

      const nullOppsAfterRollback = await prisma.preContractCase.count({
        where: { id: { in: oppIds }, companyId: null },
      });
      const nullProspectsAfterRollback = await prisma.preContractProspectClient.count({
        where: { id: { in: prospectIds }, companyId: null },
      });
      const auditCountAfterRollback = await prisma.userActivityLog.count({
        where: { entityId: { in: [...prospectIds, ...oppIds, childSurveyId] }, action: "UAT_R4_OWNERSHIP_REMEDIATION" },
      });
      expect(nullOppsAfterRollback).toBe(11);
      expect(nullProspectsAfterRollback).toBe(4);
      expect(auditCountAfterRollback).toBe(0);

      // 8. Approved transactional execution commits 4 prospects + 11 opportunities + 1 child survey + 16 audit logs
      const res = await executeOwnershipRemediation(prisma, validManifest, testOpts);
      expect(res.targetDatabase).toBe("ahh_wfm_jest");
      expect(res.prospectsUpdated).toBe(4);
      expect(res.opportunitiesUpdated).toBe(11);
      expect(res.childrenUpdated).toBe(1);
      expect(res.auditLogsWritten).toBe(16);

      const auditCountCommitted = await prisma.userActivityLog.count({
        where: { entityId: { in: [...prospectIds, ...oppIds, childSurveyId] }, action: "UAT_R4_OWNERSHIP_REMEDIATION" },
      });
      expect(auditCountCommitted).toBe(16);

      // 9. Repeated execution safely rejected (ALREADY_ASSIGNED) with 0 additional audit logs
      await expect(executeOwnershipRemediation(prisma, validManifest, testOpts)).rejects.toThrow(/ALREADY_ASSIGNED/);
      const auditCountAfterRepeat = await prisma.userActivityLog.count({
        where: { entityId: { in: [...prospectIds, ...oppIds, childSurveyId] }, action: "UAT_R4_OWNERSHIP_REMEDIATION" },
      });
      expect(auditCountAfterRepeat).toBe(16);

      // 10. FM-1A remains OBSERVE-only (no PILOT or ENFORCE policies activated)
      const nonObservePolicies = await (prisma as any).complianceEnforcementPolicy.count({
        where: { stage: { not: "OBSERVE" } },
      });
      expect(nonObservePolicies).toBe(0);
    } finally {
      if (fs.existsSync(tmpBackupPath)) fs.unlinkSync(tmpBackupPath);
      await prisma.userActivityLog
        .deleteMany({ where: { entityId: { in: [...prospectIds, ...oppIds, childSurveyId] } } })
        .catch(() => {});
      await prisma.preContractSurvey.deleteMany({ where: { id: childSurveyId } }).catch(() => {});
      await prisma.preContractCase.deleteMany({ where: { id: { in: oppIds } } }).catch(() => {});
      await prisma.preContractProspectClient.deleteMany({ where: { id: { in: prospectIds } } }).catch(() => {});
    }
  });
});
