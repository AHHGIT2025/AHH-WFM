import fs from "fs/promises";
import os from "os";
import path from "path";
import { prisma } from "@ahh-wfm/database";
import { getServerSession } from "next-auth/next";
import {
  GET as getPolicies,
  POST as postPolicy,
} from "../../apps/web/app/api/v1/compliance/policies/route";
import {
  GET as getDocumentTypes,
  POST as postDocumentType,
} from "../../apps/web/app/api/v1/compliance/document-types/route";
import {
  GET as getRules,
  POST as postRule,
} from "../../apps/web/app/api/v1/compliance/rules/route";
import {
  GET as getEmployeeDocuments,
  POST as postEmployeeDocument,
} from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/route";
import { PATCH as patchEmployeeDocument } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/[docId]/route";
import { GET as downloadEmployeeDocument } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/[docId]/download/route";
import { POST as postVerificationAction } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/verification/[action]/route";
import { GET as getVerificationQueue } from "../../apps/web/app/api/v1/compliance/verification/queue/route";
import { GET as getObserveSummary } from "../../apps/web/app/api/v1/compliance/observe-summary/route";
import { handleEmployeeIdentityUpdateForVerification } from "../../apps/web/lib/compliance-verification-service";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

const mockedGetSession = getServerSession as jest.Mock;

function mockSession(user: any) {
  mockedGetSession.mockResolvedValue({ user });
}

describe("Phase FM-1A — Employee Compliance Foundation (7-State Verification, Strict SoD, Secure Storage, PII Masking & OBSERVE Mode)", () => {
  const RUN_ID = `FM1A-${Date.now()}`;
  const COMP_A = `COMP-${RUN_ID}-A`;
  const COMP_B = `COMP-${RUN_ID}-B`;
  const EMP_FM_1 = `EMP-${RUN_ID}-FM1`;
  const EMP_FM_LEGACY = `EMP-${RUN_ID}-LEGACY`;
  const EMP_HR_MAKER = `EMP-${RUN_ID}-MAKER`;
  const EMP_VERIFIER = `EMP-${RUN_ID}-CHECKER`;
  const EMP_SUPER_ADMIN = `EMP-${RUN_ID}-SA`;
  const EMP_COMP_B = `EMP-${RUN_ID}-COMPB`;
  const EMP_SG_ONLY = `EMP-${RUN_ID}-SGONLY`;

  let tempStorageRoot = "";
  let qidDocTypeId = "";
  let fbDocTypeId = "";
  let uploadedQidDocId = "";

  const hrMakerUser = {
    id: EMP_HR_MAKER,
    employeeId: EMP_HR_MAKER,
    name: "Synthetic HR Maker",
    email: `maker.${RUN_ID}@ahh-test.local`,
    role: "FM_HR_OFFICER",
    companyId: COMP_A,
    permissions: [
      "compliance.catalog.view",
      "compliance.catalog.manage",
      "compliance.rules.view",
      "compliance.rules.manage",
      "compliance.documents.view",
      "compliance.documents.upload",
      "compliance.verification.submit",
      "compliance.audit.view",
    ],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const verifierUser = {
    id: EMP_VERIFIER,
    employeeId: EMP_VERIFIER,
    name: "Synthetic Verification Officer",
    email: `checker.${RUN_ID}@ahh-test.local`,
    role: "FM_VERIFIER",
    companyId: COMP_A,
    permissions: [
      "compliance.catalog.view",
      "compliance.documents.view",
      "compliance.documents.verify",
      "compliance.verification.review",
      "compliance.verification.approve",
      "compliance.verification.reject",
      "compliance.audit.view",
      "employee.identity.viewSensitive",
    ],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const superAdminMakerUser = {
    id: EMP_HR_MAKER, // Same identity as HR maker to prove ZERO SUPER_ADMIN SoD bypass
    employeeId: EMP_HR_MAKER,
    name: "Synthetic SuperAdmin Maker",
    email: `maker.${RUN_ID}@ahh-test.local`,
    role: "SUPER_ADMIN",
    companyId: COMP_A,
    permissions: ["*"],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: true },
  };

  const compBUser = {
    id: EMP_COMP_B,
    employeeId: EMP_COMP_B,
    name: "Synthetic Comp B User",
    email: `compb.${RUN_ID}@ahh-test.local`,
    role: "FM_VERIFIER",
    companyId: COMP_B,
    permissions: [
      "compliance.catalog.view",
      "compliance.documents.view",
      "compliance.verification.review",
    ],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const sgOnlyUser = {
    id: EMP_SG_ONLY,
    employeeId: EMP_SG_ONLY,
    name: "Synthetic SG Officer",
    email: `sg.${RUN_ID}@ahh-test.local`,
    role: "SECURITY_SUPERVISOR",
    companyId: COMP_A,
    permissions: [
      "compliance.catalog.view",
      "compliance.documents.view",
      "compliance.verification.review",
    ],
    operationAccess: { allowedFacilityManagement: false, allowedSecurityGuarding: true },
  };

  beforeAll(async () => {
    tempStorageRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ahh-fm1a-storage-"));
    process.env.COMPLIANCE_STORAGE_ROOT = tempStorageRoot;

    await prisma.company.createMany({
      data: [
        { id: COMP_A, companyCode: `CA-${RUN_ID}`, companyName: `Synthetic FM Co A ${RUN_ID}` },
        { id: COMP_B, companyCode: `CB-${RUN_ID}`, companyName: `Synthetic FM Co B ${RUN_ID}` },
      ],
    });

    const futureDate = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
    await prisma.employee.createMany({
      data: [
        {
          id: EMP_FM_1,
          name: "Synthetic FM Cleaner One",
          department: "FM Ops",
          companyId: COMP_A,
          role: "EMPLOYEE",
          status: "Offline",
          email: `fm1.${RUN_ID}@ahh-test.local`,
          operationType: "FACILITY_MANAGEMENT",
          qidNumber: "29012349876",
          qidExpiryDate: futureDate,
          verificationStatus: "REGISTERED",
        },
        {
          id: EMP_FM_LEGACY,
          name: "Synthetic Legacy No-QID Employee",
          department: "FM Ops",
          companyId: COMP_A,
          role: "EMPLOYEE",
          status: "Offline",
          email: `legacy.${RUN_ID}@ahh-test.local`,
          operationType: "FACILITY_MANAGEMENT",
          qidNumber: null,
          qidExpiryDate: null,
          verificationStatus: "REGISTERED",
        },
        {
          id: EMP_HR_MAKER,
          name: "Synthetic HR Maker",
          department: "HR",
          companyId: COMP_A,
          role: "SUPERVISOR",
          status: "Offline",
          email: `maker.${RUN_ID}@ahh-test.local`,
          operationType: "FACILITY_MANAGEMENT",
        },
        {
          id: EMP_VERIFIER,
          name: "Synthetic Verification Officer",
          department: "Compliance",
          companyId: COMP_A,
          role: "SUPERVISOR",
          status: "Offline",
          email: `checker.${RUN_ID}@ahh-test.local`,
          operationType: "FACILITY_MANAGEMENT",
        },
        {
          id: EMP_SUPER_ADMIN,
          name: "Synthetic Super Admin",
          department: "IT",
          companyId: COMP_A,
          role: "SUPER_ADMIN",
          status: "Offline",
          email: `sa.${RUN_ID}@ahh-test.local`,
          operationType: "FACILITY_MANAGEMENT",
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.employeeVerificationHistory.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.employeeComplianceDocument.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceRequirementRule.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceDocumentTypeMaster.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceEnforcementPolicy.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.employee.deleteMany({
      where: {
        id: { in: [EMP_FM_1, EMP_FM_LEGACY, EMP_HR_MAKER, EMP_VERIFIER, EMP_SUPER_ADMIN] },
      },
    });
    await prisma.company.deleteMany({ where: { id: { in: [COMP_A, COMP_B] } } });
    if (tempStorageRoot) {
      await fs.rm(tempStorageRoot, { recursive: true, force: true });
    }
    delete process.env.COMPLIANCE_STORAGE_ROOT;
  });

  it("1. OBSERVE policy defaults to OBSERVE and blocks PILOT/ENFORCE in FM-1A (403)", async () => {
    mockSession(hrMakerUser);

    const okRes = await postPolicy(
      new Request("http://localhost/api/v1/compliance/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          stage: "OBSERVE",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.stage).toBe("OBSERVE");

    const blockedRes = await postPolicy(
      new Request("http://localhost/api/v1/compliance/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          stage: "ENFORCE",
        }),
      })
    );
    expect(blockedRes.status).toBe(403);
    const blockedBody = await blockedRes.json();
    expect(blockedBody.code).toBe("STAGE_NOT_AUTHORIZED_IN_FM1A");

    const getRes = await getPolicies(
      new Request(`http://localhost/api/v1/compliance/policies?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.defaultStage).toBe("OBSERVE");
    expect(getBody.fm1aHardEnforcementLocked).toBe(true);
  });

  it("2. Creates configurable Document Catalogue & Rules with fail-closed company/client/SG-FM isolation", async () => {
    mockSession(hrMakerUser);

    // Missing companyId rejected (400)
    const noCompRes = await postDocumentType(
      new Request("http://localhost/api/v1/compliance/document-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "QID", name: "Qatar ID", category: "IDENTITY" }),
      })
    );
    expect(noCompRes.status).toBe(400);

    // Create QID and F&B document types
    const qidRes = await postDocumentType(
      new Request("http://localhost/api/v1/compliance/document-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          code: "QID",
          name: "Qatar ID",
          category: "IDENTITY",
          isMandatoryLegal: true,
        }),
      })
    );
    expect(qidRes.status).toBe(201);
    qidDocTypeId = (await qidRes.json()).id;

    const fbRes = await postDocumentType(
      new Request("http://localhost/api/v1/compliance/document-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          code: "FB_HYGIENE",
          name: "F&B Hygiene Certificate",
          category: "FOOD_SAFETY",
          issuingAuthority: "Configurable Qatar Food Safety Authority",
        }),
      })
    );
    expect(fbRes.status).toBe(201);
    fbDocTypeId = (await fbRes.json()).id;

    // Company-restricted user trying to attach ManpowerClient fails closed (403, zero DG-2 dependency)
    const clientRuleRes = await postRule(
      new Request("http://localhost/api/v1/compliance/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          documentTypeId: fbDocTypeId,
          scopeType: "CLIENT",
          clientId: "ANY-CLIENT-ID",
        }),
      })
    );
    expect(clientRuleRes.status).toBe(403);

    // Valid company-scoped FM rule succeeds
    const validRuleRes = await postRule(
      new Request("http://localhost/api/v1/compliance/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: COMP_A,
          operationType: "FACILITY_MANAGEMENT",
          documentTypeId: fbDocTypeId,
          scopeType: "OPERATION_TYPE",
          enforcementMode: "HARD_BLOCK",
        }),
      })
    );
    expect(validRuleRes.status).toBe(201);

    // SG-only user denied FM catalog & rules (403)
    mockSession(sgOnlyUser);
    const sgDenied = await getDocumentTypes(
      new Request(`http://localhost/api/v1/compliance/document-types?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(sgDenied.status).toBe(403);

    // Comp B user denied Comp A catalog (403)
    mockSession(compBUser);
    const compBDenied = await getRules(
      new Request(`http://localhost/api/v1/compliance/rules?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(compBDenied.status).toBe(403);
  });

  it("3. Rejects spoofed magic-byte uploads, accepts valid synthetic PDF outside public/, enforces PII masking & download auth", async () => {
    mockSession(hrMakerUser);

    // Fake HTML disguised as PDF -> 415 MAGIC_BYTE_MISMATCH
    const fakeForm = new FormData();
    fakeForm.append("documentTypeId", qidDocTypeId);
    fakeForm.append("expiryDate", "2028-12-31");
    fakeForm.append(
      "file",
      new File([Buffer.from("<html><script>alert(1)</script></html>")], "fake.pdf", {
        type: "application/pdf",
      })
    );
    const fakeRes = await postEmployeeDocument(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents`, {
        method: "POST",
        body: fakeForm,
      }),
      { params: { employeeId: EMP_FM_1 } }
    );
    expect(fakeRes.status).toBe(415);
    expect((await fakeRes.json()).code).toBe("MAGIC_BYTE_MISMATCH");

    // Valid synthetic PDF magic bytes (%PDF-1.4)
    const validForm = new FormData();
    validForm.append("documentTypeId", qidDocTypeId);
    validForm.append("documentNumber", "29012349876");
    validForm.append("expiryDate", "2028-12-31");
    validForm.append(
      "file",
      new File([Buffer.from("%PDF-1.4\n%Synthetic FM-1A Test PDF\n%%EOF")], "synthetic-qid.pdf", {
        type: "application/pdf",
      })
    );
    const validRes = await postEmployeeDocument(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents`, {
        method: "POST",
        body: validForm,
      }),
      { params: { employeeId: EMP_FM_1 } }
    );
    expect(validRes.status).toBe(201);
    const uploaded = await validRes.json();
    uploadedQidDocId = uploaded.id;
    expect(uploaded.fileSha256).toHaveLength(64);
    // HR Maker lacks employee.identity.viewSensitive -> masked
    expect(uploaded.documentNumber).toBe("*******9876");

    // Verify GET masks QID for HR Maker, unmasks for Verifier with employee.identity.viewSensitive
    const makerGet = await getEmployeeDocuments(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents`),
      { params: { employeeId: EMP_FM_1 } }
    );
    expect(makerGet.status).toBe(200);
    expect((await makerGet.json()).employee.qidNumber).toBe("*******9876");

    mockSession(verifierUser);
    const verifierGet = await getEmployeeDocuments(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents`),
      { params: { employeeId: EMP_FM_1 } }
    );
    expect(verifierGet.status).toBe(200);
    expect((await verifierGet.json()).employee.qidNumber).toBe("29012349876");

    // Authenticated download returns nosniff + no-store
    const dlRes = await downloadEmployeeDocument(
      new Request(
        `http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents/${uploadedQidDocId}/download`
      ),
      { params: { employeeId: EMP_FM_1, docId: uploadedQidDocId } }
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(dlRes.headers.get("Cache-Control")).toContain("no-store");

    // Cross-company download denied (403)
    mockSession(compBUser);
    const compBDl = await downloadEmployeeDocument(
      new Request(
        `http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents/${uploadedQidDocId}/download`
      ),
      { params: { employeeId: EMP_FM_1, docId: uploadedQidDocId } }
    );
    expect(compBDl.status).toBe(403);
  });

  it("4. Enforces 7-state verification, QID-before-VERIFIED, strict SoD (zero SUPER_ADMIN bypass), and non-resetting HR sync", async () => {
    // HR Maker submits EMP_FM_1 -> PENDING_VERIFICATION
    mockSession(hrMakerUser);
    const subRes = await postVerificationAction(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/verification/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: "Initial HR submission" }),
      }),
      { params: { employeeId: EMP_FM_1, action: "submit" } }
    );
    expect(subRes.status).toBe(200);
    expect((await subRes.json()).verificationStatus).toBe("PENDING_VERIFICATION");

    // SUPER_ADMIN with same identity as HR Maker CANNOT bypass SoD to start-review or verify doc (403 SOD_VIOLATION)
    mockSession(superAdminMakerUser);
    const saDocSelfVerify = await patchEmployeeDocument(
      new Request(
        `http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents/${uploadedQidDocId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "VERIFY" }),
        }
      ),
      { params: { employeeId: EMP_FM_1, docId: uploadedQidDocId } }
    );
    expect(saDocSelfVerify.status).toBe(403);
    expect((await saDocSelfVerify.json()).code).toBe("SOD_VIOLATION");

    const saSelfStart = await postVerificationAction(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/verification/start-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: { employeeId: EMP_FM_1, action: "start-review" } }
    );
    expect(saSelfStart.status).toBe(403);
    expect((await saSelfStart.json()).code).toBe("SOD_VIOLATION");

    // Independent Verifier starts review -> UNDER_REVIEW
    mockSession(verifierUser);
    const queueRes = await getVerificationQueue(
      new Request(`http://localhost/api/v1/compliance/verification/queue?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(queueRes.status).toBe(200);
    const queueBody = await queueRes.json();
    expect(queueBody.items.some((i: any) => i.employeeId === EMP_FM_1)).toBe(true);

    const startRes = await postVerificationAction(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/verification/start-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: { employeeId: EMP_FM_1, action: "start-review" } }
    );
    expect(startRes.status).toBe(200);
    expect((await startRes.json()).verificationStatus).toBe("UNDER_REVIEW");

    // Attempt to VERIFY before QID document itself is VERIFIED -> 422 QID_EVIDENCE_REQUIRED
    const prematureVerify = await postVerificationAction(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/verification/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: { employeeId: EMP_FM_1, action: "verify" } }
    );
    expect(prematureVerify.status).toBe(422);
    expect((await prematureVerify.json()).code).toBe("QID_EVIDENCE_REQUIRED");

    // Independent Verifier verifies the QID document -> VERIFIED
    const verifyDocRes = await patchEmployeeDocument(
      new Request(
        `http://localhost/api/v1/compliance/employees/${EMP_FM_1}/documents/${uploadedQidDocId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "VERIFY", remarks: "QID verified" }),
        }
      ),
      { params: { employeeId: EMP_FM_1, docId: uploadedQidDocId } }
    );
    expect(verifyDocRes.status).toBe(200);

    // Independent Verifier approves employee verification -> VERIFIED
    const verifyEmpRes = await postVerificationAction(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FM_1}/verification/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: "All baseline docs verified" }),
      }),
      { params: { employeeId: EMP_FM_1, action: "verify" } }
    );
    expect(verifyEmpRes.status).toBe(200);
    expect((await verifyEmpRes.json()).verificationStatus).toBe("VERIFIED");

    // HR/SAP non-resetting sync: non-identity update preserves VERIFIED (never resets to REGISTERED)
    const noopSync = await handleEmployeeIdentityUpdateForVerification({
      employeeId: EMP_FM_1,
      previous: {
        companyId: COMP_A,
        operationType: "FACILITY_MANAGEMENT",
        verificationStatus: "VERIFIED",
        qidNumber: "29012349876",
      },
      next: { qidNumber: "29012349876" },
      actorId: EMP_HR_MAKER,
      source: "HR_SAP_SYNC",
    });
    expect(noopSync.transitionedTo).toBeNull();
    const stillVerified = await prisma.employee.findUnique({ where: { id: EMP_FM_1 } });
    expect(stillVerified?.verificationStatus).toBe("VERIFIED");

    // Material QID change on VERIFIED employee -> REQUIRES_REVERIFICATION (NEVER REGISTERED)
    const materialSync = await handleEmployeeIdentityUpdateForVerification({
      employeeId: EMP_FM_1,
      previous: {
        companyId: COMP_A,
        operationType: "FACILITY_MANAGEMENT",
        verificationStatus: "VERIFIED",
        qidNumber: "29012349876",
      },
      next: { qidNumber: "29099999999" },
      actorId: EMP_HR_MAKER,
      source: "HR_SAP_SYNC",
    });
    expect(materialSync.transitionedTo).toBe("REQUIRES_REVERIFICATION");
    const afterMaterial = await prisma.employee.findUnique({ where: { id: EMP_FM_1 } });
    expect(afterMaterial?.verificationStatus).toBe("REQUIRES_REVERIFICATION");
  });

  it("5. OBSERVE summary reports legacy NULL-QID gaps without blocking deployments", async () => {
    mockSession(hrMakerUser);
    const res = await getObserveSummary(
      new Request(`http://localhost/api/v1/compliance/observe-summary?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stage).toBe("OBSERVE");
    expect(body.hardEnforcementActive).toBe(false);
    const legacyRow = body.employees.find((e: any) => e.employeeId === EMP_FM_LEGACY);
    expect(legacyRow).toBeDefined();
    expect(legacyRow.verificationStatus).toBe("REGISTERED");
    expect(legacyRow.wouldBlockInEnforce).toBe(true);
    expect(legacyRow.gaps.some((g: any) => g.code === "QID_MISSING")).toBe(true);
  });
});
