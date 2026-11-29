import fs from "fs/promises";
import os from "os";
import path from "path";
import { prisma } from "@ahh-wfm/database";
import { getServerSession } from "next-auth/next";
import { POST as postPolicy } from "../../apps/web/app/api/v1/compliance/policies/route";
import {
  GET as getDocumentTypes,
  POST as postDocumentType,
} from "../../apps/web/app/api/v1/compliance/document-types/route";
import { POST as postRule } from "../../apps/web/app/api/v1/compliance/rules/route";
import {
  GET as getEmployeeDocuments,
  POST as postEmployeeDocument,
} from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/route";
import { PATCH as patchEmployeeDocument } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/[docId]/route";
import { GET as downloadEmployeeDocument } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/documents/[docId]/download/route";
import { POST as postVerificationAction } from "../../apps/web/app/api/v1/compliance/employees/[employeeId]/verification/[action]/route";
import {
  resolveSafeStoragePath,
  MAX_COMPLIANCE_FILE_SIZE_BYTES,
} from "../../apps/web/lib/compliance-file-storage";
import { handleEmployeeIdentityUpdateForVerification } from "../../apps/web/lib/compliance-verification-service";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

const mockedGetSession = getServerSession as jest.Mock;
const mockSession = (user: any) => mockedGetSession.mockResolvedValue(user ? { user } : null);

describe("FM-1A Gate B — 16-Case Independent Security, SoD, Storage, PII & Compliance Matrix", () => {
  const RUN_ID = `FM1ASEC-${Date.now()}`;
  const COMP_A = `COMP-${RUN_ID}-A`;
  const COMP_B = `COMP-${RUN_ID}-B`;

  const EMP_NO_QID = `EMP-${RUN_ID}-NOQID`;
  const EMP_EXP_QID = `EMP-${RUN_ID}-EXPQID`;
  const EMP_NO_DOC = `EMP-${RUN_ID}-NODOC`;
  const EMP_FULL = `EMP-${RUN_ID}-FULL`;
  const EMP_NO_COMP = `EMP-${RUN_ID}-NOCOMP`;
  const EMP_MAKER = `EMP-${RUN_ID}-MAKER`;
  const EMP_CHECKER = `EMP-${RUN_ID}-CHECKER`;
  const EMP_ADMIN = `EMP-${RUN_ID}-ADMIN`;
  const EMP_COMP_B = `EMP-${RUN_ID}-COMPB`;
  const EMP_SG = `EMP-${RUN_ID}-SG`;

  let tempStorageRoot = "";
  let qidDocTypeId = "";
  let validDocId = "";

  const makerUser = {
    id: EMP_MAKER,
    employeeId: EMP_MAKER,
    name: "Synthetic HR Maker",
    email: `maker.${RUN_ID}@test.local`,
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
      "compliance.verification.review",
      "compliance.verification.approve",
    ],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const checkerUser = {
    id: EMP_CHECKER,
    employeeId: EMP_CHECKER,
    name: "Synthetic Checker",
    email: `checker.${RUN_ID}@test.local`,
    role: "FM_VERIFIER",
    companyId: COMP_A,
    permissions: [
      "compliance.catalog.view",
      "compliance.documents.view",
      "compliance.documents.verify",
      "compliance.verification.review",
      "compliance.verification.approve",
      "compliance.verification.reject",
    ],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const adminSameAsMaker = {
    id: EMP_MAKER,
    employeeId: EMP_MAKER,
    name: "Synthetic Admin Maker",
    email: `maker.${RUN_ID}@test.local`,
    role: "ADMIN",
    companyId: COMP_A,
    permissions: ["*"],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: true },
  };

  const superAdminSameAsMaker = {
    ...adminSameAsMaker,
    role: "SUPER_ADMIN",
  };

  const compBUser = {
    id: EMP_COMP_B,
    employeeId: EMP_COMP_B,
    name: "Synthetic CompB Verifier",
    email: `compb.${RUN_ID}@test.local`,
    role: "FM_VERIFIER",
    companyId: COMP_B,
    permissions: ["compliance.catalog.view", "compliance.documents.view", "compliance.verification.review"],
    operationAccess: { allowedFacilityManagement: true, allowedSecurityGuarding: false },
  };

  const sgOnlyUser = {
    id: EMP_SG,
    employeeId: EMP_SG,
    name: "Synthetic SG User",
    email: `sg.${RUN_ID}@test.local`,
    role: "SECURITY_SUPERVISOR",
    companyId: COMP_A,
    permissions: ["compliance.catalog.view", "compliance.documents.view", "compliance.verification.review"],
    operationAccess: { allowedFacilityManagement: false, allowedSecurityGuarding: true },
  };

  beforeAll(async () => {
    tempStorageRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ahh-fm1a-sec-"));
    process.env.COMPLIANCE_STORAGE_ROOT = tempStorageRoot;

    await prisma.company.createMany({
      data: [
        { id: COMP_A, companyCode: `SCA-${RUN_ID}`, companyName: `Sec Co A ${RUN_ID}` },
        { id: COMP_B, companyCode: `SCB-${RUN_ID}`, companyName: `Sec Co B ${RUN_ID}` },
      ],
    });

    const future = new Date(Date.now() + 180 * 86400000);
    const past = new Date(Date.now() - 10 * 86400000);

    await prisma.employee.createMany({
      data: [
        { id: EMP_NO_QID, name: "Syn NoQID", department: "FM", companyId: COMP_A, role: "EMPLOYEE", status: "Offline", email: `nq.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT", qidNumber: null, qidExpiryDate: null, verificationStatus: "UNDER_REVIEW" },
        { id: EMP_EXP_QID, name: "Syn ExpQID", department: "FM", companyId: COMP_A, role: "EMPLOYEE", status: "Offline", email: `eq.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT", qidNumber: "29000001111", qidExpiryDate: past, verificationStatus: "UNDER_REVIEW" },
        { id: EMP_NO_DOC, name: "Syn NoDoc", department: "FM", companyId: COMP_A, role: "EMPLOYEE", status: "Offline", email: `nd.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT", qidNumber: "29000002222", qidExpiryDate: future, verificationStatus: "UNDER_REVIEW" },
        { id: EMP_FULL, name: "Syn Full", department: "FM", companyId: COMP_A, role: "EMPLOYEE", status: "Offline", email: `fl.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT", qidNumber: "29000003333", qidExpiryDate: future, verificationStatus: "REGISTERED" },
        { id: EMP_NO_COMP, name: "Syn NoComp", department: "FM", companyId: null, role: "EMPLOYEE", status: "Offline", email: `nc.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT", verificationStatus: "REGISTERED" },
        { id: EMP_MAKER, name: "Syn Maker", department: "HR", companyId: COMP_A, role: "SUPERVISOR", status: "Offline", email: `mk.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT" },
        { id: EMP_CHECKER, name: "Syn Checker", department: "Comp", companyId: COMP_A, role: "SUPERVISOR", status: "Offline", email: `ck.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT" },
        { id: EMP_ADMIN, name: "Syn Admin", department: "IT", companyId: COMP_A, role: "ADMIN", status: "Offline", email: `ad.${RUN_ID}@test.local`, operationType: "FACILITY_MANAGEMENT" },
      ],
    });

    const dt = await prisma.complianceDocumentTypeMaster.create({
      data: {
        companyId: COMP_A,
        operationType: "FACILITY_MANAGEMENT",
        code: "QID",
        name: "Qatar ID",
        category: "IDENTITY",
        isMandatoryLegal: true,
      },
    });
    qidDocTypeId = dt.id;
  });

  afterAll(async () => {
    await prisma.employeeVerificationHistory.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.employeeComplianceDocument.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceRequirementRule.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceDocumentTypeMaster.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.complianceEnforcementPolicy.deleteMany({ where: { companyId: { in: [COMP_A, COMP_B] } } });
    await prisma.employee.deleteMany({
      where: { id: { in: [EMP_NO_QID, EMP_EXP_QID, EMP_NO_DOC, EMP_FULL, EMP_NO_COMP, EMP_MAKER, EMP_CHECKER, EMP_ADMIN] } },
    });
    await prisma.company.deleteMany({ where: { id: { in: [COMP_A, COMP_B] } } });
    if (tempStorageRoot) await fs.rm(tempStorageRoot, { recursive: true, force: true });
    delete process.env.COMPLIANCE_STORAGE_ROOT;
  });

  it("Case 1: Blocks VERIFIED when QID is missing (422 QID_REQUIRED_BEFORE_VERIFIED)", async () => {
    mockSession(checkerUser);
    const res = await postVerificationAction(
      new Request("http://localhost/verify", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_NO_QID, action: "verify" } }
    );
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("QID_REQUIRED_BEFORE_VERIFIED");
  });

  it("Case 2: Blocks VERIFIED when QID is expired (422 QID_EXPIRED)", async () => {
    mockSession(checkerUser);
    const res = await postVerificationAction(
      new Request("http://localhost/verify", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_EXP_QID, action: "verify" } }
    );
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("QID_EXPIRED");
  });

  it("Case 3: Blocks VERIFIED when QID document is missing/unverified (422 QID_EVIDENCE_REQUIRED)", async () => {
    mockSession(checkerUser);
    const res = await postVerificationAction(
      new Request("http://localhost/verify", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_NO_DOC, action: "verify" } }
    );
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("QID_EVIDENCE_REQUIRED");
  });

  it("Case 4: Rejects incorrect workflow transition REGISTERED -> VERIFIED (409 INVALID_STATE_TRANSITION)", async () => {
    mockSession(checkerUser);
    const res = await postVerificationAction(
      new Request("http://localhost/verify", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "verify" } }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("INVALID_STATE_TRANSITION");
  });

  it("Case 5: Blocks Maker from reviewing/approving own submission (403 SOD_VIOLATION)", async () => {
    mockSession(makerUser);
    const sub = await postVerificationAction(
      new Request("http://localhost/submit", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "submit" } }
    );
    expect(sub.status).toBe(200);

    const selfStart = await postVerificationAction(
      new Request("http://localhost/start-review", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "start-review" } }
    );
    expect(selfStart.status).toBe(403);
    expect((await selfStart.json()).code).toBe("SOD_VIOLATION");
  });

  it("Case 6: Blocks ADMIN and SUPER_ADMIN self-approval (403 SOD_VIOLATION)", async () => {
    mockSession(adminSameAsMaker);
    const adminSelf = await postVerificationAction(
      new Request("http://localhost/start-review", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "start-review" } }
    );
    expect(adminSelf.status).toBe(403);
    expect((await adminSelf.json()).code).toBe("SOD_VIOLATION");

    mockSession(superAdminSameAsMaker);
    const saSelf = await postVerificationAction(
      new Request("http://localhost/start-review", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "start-review" } }
    );
    expect(saSelf.status).toBe(403);
    expect((await saSelf.json()).code).toBe("SOD_VIOLATION");
  });

  it("Case 7: Blocks unauthorized cross-company access (403)", async () => {
    mockSession(compBUser);
    const res = await getEmployeeDocuments(
      new Request(`http://localhost/api/v1/compliance/employees/${EMP_FULL}/documents`),
      { params: { employeeId: EMP_FULL } }
    );
    expect(res.status).toBe(403);
  });

  it("Case 8: Blocks SG/FM cross-operation access (403)", async () => {
    mockSession(sgOnlyUser);
    const res = await getDocumentTypes(
      new Request(`http://localhost/api/v1/compliance/document-types?companyId=${COMP_A}&operationType=FACILITY_MANAGEMENT`)
    );
    expect(res.status).toBe(403);
  });

  it("Case 9 & 12: Enforces authenticated document download (401/403) and prevents PII/storageKey exposure", async () => {
    mockSession(makerUser);
    const form = new FormData();
    form.append("documentTypeId", qidDocTypeId);
    form.append("documentNumber", "29000003333");
    form.append("expiryDate", "2028-12-31");
    form.append("file", new File([Buffer.from("%PDF-1.4\n%SecTest\n%%EOF")], "qid.pdf", { type: "application/pdf" }));
    const upRes = await postEmployeeDocument(
      new Request(`http://localhost/docs`, { method: "POST", body: form }),
      { params: { employeeId: EMP_FULL } }
    );
    expect(upRes.status).toBe(201);
    const upBody = await upRes.json();
    validDocId = upBody.id;
    // Case 12: No internal fileStorageKey leaked & QID masked for non-viewSensitive user
    expect(upBody.fileStorageKey).toBeUndefined();
    expect(upBody.documentNumber).toBe("*******3333");

    // Case 9: Unauthenticated download -> 401
    mockSession(null);
    const unauthDl = await downloadEmployeeDocument(
      new Request("http://localhost/dl"),
      { params: { employeeId: EMP_FULL, docId: validDocId } }
    );
    expect(unauthDl.status).toBe(401);

    // Cross-company download -> 403
    mockSession(compBUser);
    const crossCompDl = await downloadEmployeeDocument(
      new Request("http://localhost/dl"),
      { params: { employeeId: EMP_FULL, docId: validDocId } }
    );
    expect(crossCompDl.status).toBe(403);

    // Cross-operation SG download -> 403
    mockSession(sgOnlyUser);
    const crossOpDl = await downloadEmployeeDocument(
      new Request("http://localhost/dl"),
      { params: { employeeId: EMP_FULL, docId: validDocId } }
    );
    expect(crossOpDl.status).toBe(403);
  });

  it("Case 10: Rejects invalid MIME type (415) and spoofed magic bytes (415)", async () => {
    mockSession(makerUser);
    const badMime = new FormData();
    badMime.append("documentTypeId", qidDocTypeId);
    badMime.append("expiryDate", "2028-12-31");
    badMime.append("file", new File([Buffer.from("plain text")], "notes.txt", { type: "text/plain" }));
    const mimeRes = await postEmployeeDocument(
      new Request("http://localhost/docs", { method: "POST", body: badMime }),
      { params: { employeeId: EMP_FULL } }
    );
    expect(mimeRes.status).toBe(415);
    expect((await mimeRes.json()).code).toBe("UNSUPPORTED_MIME_TYPE");

    const spoofed = new FormData();
    spoofed.append("documentTypeId", qidDocTypeId);
    spoofed.append("expiryDate", "2028-12-31");
    spoofed.append("file", new File([Buffer.from("MZ\x90\x00fake-exe")], "evil.png", { type: "image/png" }));
    const magicRes = await postEmployeeDocument(
      new Request("http://localhost/docs", { method: "POST", body: spoofed }),
      { params: { employeeId: EMP_FULL } }
    );
    expect(magicRes.status).toBe(415);
    expect((await magicRes.json()).code).toBe("MAGIC_BYTE_MISMATCH");
  });

  it("Case 11: Blocks path traversal, empty (0B) and oversized (>5MB) uploads", async () => {
    expect(() => resolveSafeStoragePath(tempStorageRoot, "../escape.pdf")).toThrow("Invalid compliance storage key");
    expect(() => resolveSafeStoragePath(tempStorageRoot, "/etc/passwd")).toThrow("Invalid compliance storage key");

    mockSession(makerUser);
    const emptyForm = new FormData();
    emptyForm.append("documentTypeId", qidDocTypeId);
    emptyForm.append("expiryDate", "2028-12-31");
    emptyForm.append("file", new File([Buffer.alloc(0)], "empty.pdf", { type: "application/pdf" }));
    const emptyRes = await postEmployeeDocument(
      new Request("http://localhost/docs", { method: "POST", body: emptyForm }),
      { params: { employeeId: EMP_FULL } }
    );
    expect(emptyRes.status).toBe(400);
    expect((await emptyRes.json()).code).toBe("EMPTY_FILE");

    const bigBuf = Buffer.alloc(MAX_COMPLIANCE_FILE_SIZE_BYTES + 16, 0x41);
    bigBuf.write("%PDF-");
    const bigForm = new FormData();
    bigForm.append("documentTypeId", qidDocTypeId);
    bigForm.append("expiryDate", "2028-12-31");
    bigForm.append("file", new File([bigBuf], "huge.pdf", { type: "application/pdf" }));
    const bigRes = await postEmployeeDocument(
      new Request("http://localhost/docs", { method: "POST", body: bigForm }),
      { params: { employeeId: EMP_FULL } }
    );
    expect(bigRes.status).toBe(413);
    expect((await bigRes.json()).code).toBe("FILE_TOO_LARGE");
  });

  it("Case 13 & 14: HR sync preserves VERIFIED on non-material edits; material QID/expiry change triggers REQUIRES_REVERIFICATION/EXPIRED with audit", async () => {
    // Complete verification for EMP_FULL via independent checker
    mockSession(checkerUser);
    await postVerificationAction(
      new Request("http://localhost/sr", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "start-review" } }
    );
    await patchEmployeeDocument(
      new Request("http://localhost/vd", { method: "PATCH", body: JSON.stringify({ action: "VERIFY" }) }),
      { params: { employeeId: EMP_FULL, docId: validDocId } }
    );
    const vRes = await postVerificationAction(
      new Request("http://localhost/v", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_FULL, action: "verify" } }
    );
    expect(vRes.status).toBe(200);

    // Case 13: Non-material HR sync preserves VERIFIED
    const same = await handleEmployeeIdentityUpdateForVerification({
      employeeId: EMP_FULL,
      previous: { companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", verificationStatus: "VERIFIED", qidNumber: "29000003333" },
      next: { qidNumber: "29000003333" },
      actorId: EMP_MAKER,
      source: "HR_SAP_SYNC",
    });
    expect(same.transitionedTo).toBeNull();

    // Case 14: Expired QID date via HR sync -> EXPIRED + audit history
    const expSync = await handleEmployeeIdentityUpdateForVerification({
      employeeId: EMP_FULL,
      previous: { companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", verificationStatus: "VERIFIED", qidNumber: "29000003333" },
      next: { qidExpiryDate: new Date(Date.now() - 86400000) },
      actorId: EMP_MAKER,
      source: "HR_SAP_SYNC",
    });
    expect(expSync.transitionedTo).toBe("EXPIRED");
    const hist = await prisma.employeeVerificationHistory.findFirst({
      where: { employeeId: EMP_FULL, toStatus: "EXPIRED" },
      orderBy: { createdAt: "desc" },
    });
    expect(hist).not.toBeNull();
    expect(hist?.action).toBe("HR_SAP_SYNC_MATERIAL_CHANGE");
  });

  it("Case 15: Blocks OBSERVE -> PILOT and OBSERVE -> ENFORCE transitions in FM-1A (403)", async () => {
    mockSession(makerUser);
    for (const stage of ["PILOT", "ENFORCE"]) {
      const res = await postPolicy(
        new Request("http://localhost/policies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId: COMP_A, operationType: "FACILITY_MANAGEMENT", stage }),
        })
      );
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("STAGE_NOT_AUTHORIZED_IN_FM1A");
    }
  });

  it("Case 16: Rejects new compliance records & verification transitions without authoritative company context (400)", async () => {
    mockSession(makerUser);
    const dtNoComp = await postDocumentType(
      new Request("http://localhost/dt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "TEST", name: "Test", category: "OTHER" }),
      })
    );
    expect(dtNoComp.status).toBe(400);

    const ruleNoComp = await postRule(
      new Request("http://localhost/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentTypeId: qidDocTypeId }),
      })
    );
    expect(ruleNoComp.status).toBe(400);

    const verifNoComp = await postVerificationAction(
      new Request("http://localhost/submit", { method: "POST", body: JSON.stringify({}) }),
      { params: { employeeId: EMP_NO_COMP, action: "submit" } }
    );
    expect(verifNoComp.status).toBe(400);
  });
});
