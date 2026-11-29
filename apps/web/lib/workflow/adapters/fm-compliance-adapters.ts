import { prisma } from "@ahh-wfm/database";
import { WorkflowSourceAdapter } from "./types";

export const FmEmployeeVerificationAdapter: WorkflowSourceAdapter = {
  moduleType: "FM_EMPLOYEE_VERIFICATION",
  async getBusinessSummary(referenceId: string) {
    try {
      const emp = await prisma.employee.findUnique({
        where: { id: referenceId },
        select: {
          id: true,
          name: true,
          companyId: true,
          operationType: true,
          verificationStatus: true,
          qidExpiryDate: true,
        },
      });
      if (!emp) return null;
      return {
        reference: emp.id,
        title: `Employee Verification: ${emp.name}`,
        subtitle: `${emp.operationType || "FACILITY_MANAGEMENT"} · ${emp.verificationStatus || "REGISTERED"}`,
        requesterName: "HR / Compliance",
        companyId: emp.companyId || undefined,
        createdAt: new Date().toISOString(),
        keyFields: [
          { label: "Employee ID", value: emp.id },
          { label: "Operation", value: emp.operationType || "FACILITY_MANAGEMENT" },
          {
            label: "Verification Status",
            value: emp.verificationStatus || "REGISTERED",
            badge: emp.verificationStatus || "REGISTERED",
          },
          {
            label: "QID Expiry",
            value: emp.qidExpiryDate ? emp.qidExpiryDate.toISOString().slice(0, 10) : "Not Provided",
          },
        ],
        rawDetails: { employeeId: emp.id, verificationStatus: emp.verificationStatus },
      };
    } catch {
      return null;
    }
  },
  getSourceDeepLink(referenceId: string) {
    return `/workforce/verification-queue?employeeId=${encodeURIComponent(referenceId)}`;
  },
};
