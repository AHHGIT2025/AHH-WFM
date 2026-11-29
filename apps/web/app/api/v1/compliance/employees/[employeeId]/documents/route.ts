import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import {
  requireComplianceAuth,
  canViewSensitiveIdentity,
} from "@/lib/compliance-api-auth";
import {
  validateComplianceUpload,
  saveComplianceFile,
  ComplianceFileValidationError,
} from "@/lib/compliance-file-storage";
import {
  classifyExpiryBucket,
  maskCompliancePii,
} from "@/lib/compliance-document-service";

export async function GET(
  _request: Request,
  { params }: { params: { employeeId: string } }
) {
  const employee = await prisma.employee.findUnique({
    where: { id: params.employeeId },
    select: {
      id: true,
      name: true,
      companyId: true,
      operationType: true,
      verificationStatus: true,
      qidNumber: true,
      qidExpiryDate: true,
      verifiedAt: true,
      verifiedById: true,
      verificationExpiresAt: true,
      verificationRemarks: true,
    },
  });

  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const operationType = employee.operationType || "FACILITY_MANAGEMENT";
  const auth = await requireComplianceAuth({
    permission: "compliance.documents.view",
    operationType,
    companyId: employee.companyId,
    requireCompanyOnWrite: true,
  });
  if (auth.error) return auth.error;

  const canViewPii = canViewSensitiveIdentity(auth.user);
  const [documents, history] = await Promise.all([
    prisma.employeeComplianceDocument.findMany({
      where: { employeeId: employee.id, supersededById: null },
      include: {
        documentType: {
          select: { id: true, code: true, name: true, category: true, isMandatoryLegal: true },
        },
      },
      orderBy: { uploadedAt: "desc" },
    }),
    prisma.employeeVerificationHistory.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return NextResponse.json({
    employee: {
      id: employee.id,
      name: employee.name,
      companyId: employee.companyId,
      operationType,
      verificationStatus: employee.verificationStatus || "REGISTERED",
      qidNumber: canViewPii ? employee.qidNumber : maskCompliancePii(employee.qidNumber),
      qidExpiryDate: employee.qidExpiryDate,
      qidExpiryStatus: classifyExpiryBucket(employee.qidExpiryDate),
      verifiedAt: employee.verifiedAt,
      verificationExpiresAt: employee.verificationExpiresAt,
      verificationRemarks: employee.verificationRemarks,
    },
    documents: documents.map((d) => ({
      id: d.id,
      documentTypeId: d.documentTypeId,
      documentType: d.documentType,
      documentNumber: canViewPii ? d.documentNumber : maskCompliancePii(d.documentNumber),
      issuingAuthority: d.issuingAuthority,
      issueDate: d.issueDate,
      expiryDate: d.expiryDate,
      expiryStatus: classifyExpiryBucket(d.expiryDate),
      status: d.status,
      fileName: d.fileName,
      fileMimeType: d.fileMimeType,
      fileSizeBytes: d.fileSizeBytes,
      fileSha256: d.fileSha256,
      uploadedById: d.uploadedById,
      uploadedAt: d.uploadedAt,
      verifiedById: d.verifiedById,
      verifiedAt: d.verifiedAt,
      rejectionReason: d.rejectionReason,
      remarks: d.remarks,
      downloadUrl: `/api/v1/compliance/employees/${employee.id}/documents/${d.id}/download`,
    })),
    history,
  });
}

export async function POST(
  request: Request,
  { params }: { params: { employeeId: string } }
) {
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: params.employeeId },
      select: { id: true, companyId: true, operationType: true },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const operationType = employee.operationType || "FACILITY_MANAGEMENT";
    const auth = await requireComplianceAuth({
      permission: "compliance.documents.upload",
      operationType,
      companyId: employee.companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const companyId = employee.companyId!;
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const documentTypeId = String(formData.get("documentTypeId") || "").trim();
    const documentNumber = formData.get("documentNumber")
      ? String(formData.get("documentNumber")).trim()
      : null;
    const issuingAuthority = formData.get("issuingAuthority")
      ? String(formData.get("issuingAuthority")).trim()
      : null;
    const issueDateRaw = formData.get("issueDate") ? String(formData.get("issueDate")).trim() : null;
    const expiryDateRaw = formData.get("expiryDate") ? String(formData.get("expiryDate")).trim() : null;
    const remarks = formData.get("remarks") ? String(formData.get("remarks")).trim() : null;

    if (!documentTypeId) {
      return NextResponse.json({ error: "documentTypeId is required" }, { status: 400 });
    }
    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Compliance document file is required" }, { status: 400 });
    }

    const docType = await prisma.complianceDocumentTypeMaster.findUnique({
      where: { id: documentTypeId },
    });
    if (!docType || docType.companyId !== companyId) {
      return NextResponse.json(
        { error: "Document type not found in the authorized company scope" },
        { status: 404 }
      );
    }

    if (docType.expiryRequired && !expiryDateRaw) {
      return NextResponse.json(
        { error: `Expiry date is required for ${docType.name}` },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validated = validateComplianceUpload(buffer, file.type, file.name);
    const { storageKey } = await saveComplianceFile(companyId, employee.id, validated);
    const actorId = auth.user.employeeId || auth.user.id;

    // Supersede any prior active document of the same type for this employee
    const priorDocs = await prisma.employeeComplianceDocument.findMany({
      where: {
        employeeId: employee.id,
        documentTypeId: docType.id,
        supersededById: null,
      },
      select: { id: true },
    });

    const created = await prisma.employeeComplianceDocument.create({
      data: {
        companyId,
        operationType,
        employeeId: employee.id,
        documentTypeId: docType.id,
        documentNumber,
        issuingAuthority,
        issueDate: issueDateRaw ? new Date(issueDateRaw) : null,
        expiryDate: expiryDateRaw ? new Date(expiryDateRaw) : null,
        status: "PENDING_REVIEW",
        fileStorageKey: storageKey,
        fileName: validated.sanitizedOriginalName,
        fileMimeType: validated.mimeType,
        fileSizeBytes: validated.sizeBytes,
        fileSha256: validated.sha256,
        uploadedById: actorId,
        remarks,
      },
      include: {
        documentType: { select: { id: true, code: true, name: true, category: true } },
      },
    });

    if (priorDocs.length > 0) {
      await prisma.employeeComplianceDocument.updateMany({
        where: { id: { in: priorDocs.map((p) => p.id) } },
        data: { supersededById: created.id },
      });
    }

    await prisma.userActivityLog
      .create({
        data: {
          id: `LOG-CDOC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: actorId,
          action: "COMPLIANCE_DOCUMENT_UPLOAD",
          entityType: "EMPLOYEE_COMPLIANCE_DOCUMENT",
          entityId: created.id,
          afterJson: JSON.stringify({
            employeeId: employee.id,
            documentTypeCode: docType.code,
            fileMimeType: created.fileMimeType,
            fileSizeBytes: created.fileSizeBytes,
            fileSha256: created.fileSha256,
          }),
          ipAddress: "127.0.0.1",
          userAgent: "API",
        },
      })
      .catch(() => {});

    const { fileStorageKey: _redactedStorageKey, ...safeCreated } = created;
    return NextResponse.json(
      {
        ...safeCreated,
        documentNumber: canViewSensitiveIdentity(auth.user)
          ? created.documentNumber
          : maskCompliancePii(created.documentNumber),
        downloadUrl: `/api/v1/compliance/employees/${employee.id}/documents/${created.id}/download`,
      },
      { status: 201 }
    );
  } catch (e: any) {
    if (e instanceof ComplianceFileValidationError) {
      return NextResponse.json(
        { error: e.message, code: e.code },
        { status: e.statusCode }
      );
    }
    return NextResponse.json(
      { error: e?.message || "Failed to upload compliance document" },
      { status: 500 }
    );
  }
}
