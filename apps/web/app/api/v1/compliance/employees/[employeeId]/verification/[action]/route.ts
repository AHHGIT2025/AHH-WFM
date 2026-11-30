import { NextResponse } from "next/server";
import { prisma } from "@ahh-wfm/database";
import { requireComplianceAuth } from "@/lib/compliance-api-auth";
import {
  executeEmployeeVerificationAction,
  ComplianceVerificationError,
  VerificationAction,
} from "@/lib/compliance-verification-service";

const ACTION_PERMISSION_MAP: Record<VerificationAction, string> = {
  submit: "compliance.verification.submit",
  "start-review": "compliance.verification.review",
  verify: "compliance.verification.approve",
  reject: "compliance.verification.reject",
  return: "compliance.verification.review",
  "trigger-reverification": "compliance.verification.review",
};

export async function POST(
  request: Request,
  { params }: { params: { employeeId: string; action: string } }
) {
  try {
    const rawAction = String(params.action || "").trim().toLowerCase() as VerificationAction;
    const requiredPermission = ACTION_PERMISSION_MAP[rawAction];
    if (!requiredPermission) {
      return NextResponse.json(
        {
          error: `Invalid verification action '${params.action}'. Allowed: submit, start-review, verify, reject, return, trigger-reverification`,
        },
        { status: 400 }
      );
    }

    const employee = await prisma.employee.findUnique({
      where: { id: params.employeeId },
      select: { id: true, companyId: true, operationType: true },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const operationType = employee.operationType || "FACILITY_MANAGEMENT";
    const auth = await requireComplianceAuth({
      permission: requiredPermission,
      operationType,
      companyId: employee.companyId,
      requireCompanyOnWrite: true,
    });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const result = await executeEmployeeVerificationAction({
      employeeId: employee.id,
      action: rawAction,
      actor: auth.user,
      remarks: typeof body.remarks === "string" ? body.remarks : undefined,
      verificationExpiresAt:
        typeof body.verificationExpiresAt === "string" ? body.verificationExpiresAt : undefined,
    });

    return NextResponse.json({
      employeeId: result.employee.id,
      verificationStatus: result.employee.verificationStatus,
      verifiedAt: result.employee.verifiedAt,
      verificationExpiresAt: result.employee.verificationExpiresAt,
      historyEntry: result.historyEntry,
    });
  } catch (e: any) {
    if (e instanceof ComplianceVerificationError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.statusCode });
    }
    return NextResponse.json(
      { error: e?.message || "Failed to execute employee verification action" },
      { status: 500 }
    );
  }
}
