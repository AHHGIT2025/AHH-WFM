import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { requireComplianceAuth } from "@/lib/compliance-api-auth";
import {
  assertStrictVerificationSoD,
  ComplianceVerificationError,
} from "@/lib/compliance-verification-service";

export async function PATCH(
  request: Request,
  { params }: { params: { employeeId: string; docId: string } }
) {
  try {
    const doc = await prisma.employeeComplianceDocument.findFirst({
      where: { id: params.docId, employeeId: params.employeeId },
      include: { documentType: true },
    });
    if (!doc) {
      return NextResponse.json({ error: "Compliance document not found" }, { status: 404 });
    }

    const auth = await requireComplianceAuth({
      permission: "compliance.documents.verify",
      operationType: doc.operationType,
      companyId: doc.companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const body = await request.json();
    const action = String(body.action || "").trim().toUpperCase();
    const remarks = body.remarks ? String(body.remarks).trim() : null;

    if (action !== "VERIFY" && action !== "REJECT" && action !== "REVOKE") {
      return NextResponse.json(
        { error: "Invalid action. Expected VERIFY, REJECT, or REVOKE" },
        { status: 400 }
      );
    }

    if ((action === "REJECT" || action === "REVOKE") && !remarks) {
      return NextResponse.json(
        { error: "Remarks are mandatory when rejecting or revoking a document" },
        { status: 400 }
      );
    }

    // Strict Maker/Checker SoD: uploader cannot verify their own uploaded document (no Admin/SuperAdmin bypass)
    assertStrictVerificationSoD({
      actor: auth.user,
      targetEmployeeId: doc.employeeId,
      uploadedByIds: [doc.uploadedById],
    });

    const actorId = auth.user.employeeId || auth.user.id;
    const nextStatus =
      action === "VERIFY" ? "VERIFIED" : action === "REJECT" ? "REJECTED" : "REVOKED";

    const updated = await prisma.employeeComplianceDocument.update({
      where: { id: doc.id },
      data: {
        status: nextStatus,
        verifiedById: action === "VERIFY" ? actorId : doc.verifiedById,
        verifiedAt: action === "VERIFY" ? new Date() : doc.verifiedAt,
        rejectionReason: action === "REJECT" || action === "REVOKE" ? remarks : null,
        remarks: remarks ?? doc.remarks,
      },
    });

    await prisma.userActivityLog
      .create({
        data: {
          id: `LOG-CDOCV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: actorId,
          action: `COMPLIANCE_DOCUMENT_${action}`,
          entityType: "EMPLOYEE_COMPLIANCE_DOCUMENT",
          entityId: doc.id,
          afterJson: JSON.stringify({
            employeeId: doc.employeeId,
            documentTypeCode: doc.documentType.code,
            status: nextStatus,
          }),
          ipAddress: "127.0.0.1",
          userAgent: "API",
        },
      })
      .catch(() => {});

    return NextResponse.json(updated);
  } catch (e: any) {
    if (e instanceof ComplianceVerificationError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.statusCode });
    }
    return NextResponse.json(
      { error: e?.message || "Failed to update compliance document" },
      { status: 500 }
    );
  }
}
