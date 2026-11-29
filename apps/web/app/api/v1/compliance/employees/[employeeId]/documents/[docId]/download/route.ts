import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { requireComplianceAuth } from "@/lib/compliance-api-auth";
import {
  readComplianceFile,
  ComplianceFileValidationError,
} from "@/lib/compliance-file-storage";

export async function GET(
  _request: Request,
  { params }: { params: { employeeId: string; docId: string } }
) {
  try {
    const doc = await prisma.employeeComplianceDocument.findFirst({
      where: { id: params.docId, employeeId: params.employeeId },
      select: {
        id: true,
        companyId: true,
        operationType: true,
        employeeId: true,
        fileStorageKey: true,
        fileName: true,
        fileMimeType: true,
        fileSizeBytes: true,
      },
    });
    if (!doc) {
      return NextResponse.json({ error: "Compliance document not found" }, { status: 404 });
    }

    const auth = await requireComplianceAuth({
      permission: "compliance.documents.view",
      operationType: doc.operationType,
      companyId: doc.companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const buffer = await readComplianceFile(doc.fileStorageKey);
    const actorId = auth.user.employeeId || auth.user.id;

    await prisma.userActivityLog
      .create({
        data: {
          id: `LOG-CDOCD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: actorId,
          action: "COMPLIANCE_DOCUMENT_DOWNLOAD",
          entityType: "EMPLOYEE_COMPLIANCE_DOCUMENT",
          entityId: doc.id,
          afterJson: JSON.stringify({
            employeeId: doc.employeeId,
            fileName: doc.fileName,
          }),
          ipAddress: "127.0.0.1",
          userAgent: "API",
        },
      })
      .catch(() => {});

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": doc.fileMimeType,
        "Content-Length": String(buffer.length),
        "Content-Disposition": `attachment; filename="${doc.fileName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
      },
    });
  } catch (e: any) {
    if (e instanceof ComplianceFileValidationError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.statusCode });
    }
    if (e?.code === "ENOENT") {
      return NextResponse.json({ error: "Stored compliance file not found" }, { status: 404 });
    }
    return NextResponse.json(
      { error: "Failed to download compliance document" },
      { status: 500 }
    );
  }
}
