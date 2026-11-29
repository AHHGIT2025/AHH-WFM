export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: [
    "dashboard.view", "employees.view", "employees.create", "employees.edit", "employees.delete", "employees.bulkUpload", "employees.manage",
    "attendance.view", "attendance.edit", "attendance.approveCorrection", "attendance.manage", "attendance.export",
    "leaves.view", "leaves.create", "leaves.edit", "leaves.approve", "leaves.manage",
    "clearance.view", "clearance.create", "clearance.edit", "clearance.approve", "clearance.manage",
    "shifts.view", "shifts.create", "shifts.edit", "shifts.delete", "shifts.manage",
    "overtime.view", "overtime.approve", "reports.view", "reports.export", "reports.manage",
    "reports.executive.view", "reports.attendance.view", "reports.leave.view", "reports.overtime.view", "reports.shiftRoster.view", "reports.sapSync.view", "reports.audit.view", "reports.backup.view", "reports.productionReadiness.view",
    "reports.security.view", "reports.facility.view", "reports.patrol.view", "reports.deployment.view",
    "sap.view", "sap.sync", "sap.mapping",
    "backup.view", "backup.create", "backup.download", "backup.delete",
    "settings.view", "settings.roles.manage", "masters.view", "masters.manage",
    "users.view", "users.manage", "roles.view", "roles.manage", "audit.view",
    "manpower.view", "manpower.manage", "manpower.admin.full_access",
    "manpower.security.view", "manpower.security.manage", "manpower.security.reports.view", "manpower.security.reports.export",
    "manpower.fm.view", "manpower.fm.manage", "manpower.fm.reports.view", "manpower.fm.reports.export",
    "security.view", "security.manage", "security.coordinators.view", "security.coordinators.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change",
    "settings.manage", "system.config.view", "system.config.manage", "masterdata.view", "masterdata.manage", "audit.export", "integration.view", "integration.manage",
    "settings.audit.view", "settings.backup.view", "settings.backup.manage", "settings.productionReadiness.view", "settings.integration.view", "settings.integration.manage",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view", "secfac.alert.rules.manage",
    "secfac.notifications.view", "secfac.notifications.manage", "secfac.notifications.retry", "secfac.notifications.configure", "secfac.workers.view", "secfac.workers.manage",
    "secfac.checkpoints.view", "secfac.checkpoints.create", "secfac.checkpoints.edit", "secfac.checkpoints.delete",
    "secfac.checklists.view", "secfac.checklists.create", "secfac.checklists.edit", "secfac.checklists.delete",
    "secfac.patrolRoutes.view", "secfac.patrolRoutes.create", "secfac.patrolRoutes.edit", "secfac.patrolRoutes.delete",
    "secfac.patrolAssignments.view", "secfac.patrolAssignments.create", "secfac.patrolAssignments.edit", "secfac.patrolAssignments.delete",
    "secfac.dispatch.view", "secfac.dispatch.respond", "secfac.dispatch.reassign",
    "secfac.welfare.view", "secfac.welfare.manage", "secfac.welfare.acknowledge",
    "secfac.patrolAssurance.view", "secfac.patrolAssurance.manage",
    "secfac.evidence.verify", "secfac.worker.monitor",
    "secfac.postOrders.view", "secfac.postOrders.manage",
    "secfac.briefings.view", "secfac.briefings.manage",
    "secfac.incidents.view", "secfac.incidents.report", "secfac.incidents.manage", "secfac.incidents.close",
    "secfac.inspections.view", "secfac.inspections.manage",
    "manpower.roster.publish", "manpower.roster.cancel", "manpower.roster.changeRequest.submit", "manpower.roster.changeRequest.review",
    "manpower.roster.changeRequest.approve", "manpower.roster.changeRequest.reject", "manpower.roster.changeRequest.withdraw",
    "manpower.roster.changeRequest.selfApprovalOverride", "manpower.roster.acknowledge", "manpower.roster.publication.viewHistory",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay", "manpower.reconciliation.manageConfig",
    "manpower.advisory.view", "manpower.advisory.calculate", "manpower.advisory.review", "manpower.advisory.lock", "manpower.advisory.export", "manpower.calendars.manage", "manpower.calendars.approve",
    "precontract.case.view", "precontract.case.manage", "precontract.prospectClient.view", "precontract.prospectClient.manage",
    "precontract.prospectiveSite.view", "precontract.prospectiveSite.manage", "precontract.surveyConfig.view", "precontract.surveyConfig.manage",
    "precontract.siteConditionConfig.view", "precontract.siteConditionConfig.manage", "precontract.costConfig.view", "precontract.costConfig.manage",
    "precontract.formulaRuleConfig.view", "precontract.formulaRuleConfig.manage", "precontract.config.view", "precontract.config.manage",
    "precontract.config.activate", "precontract.config.retire",
    "precontract.workflow.submit", "precontract.workflow.review", "precontract.workflow.approve", "precontract.workflow.reject",
    "precontract.costing.view", "precontract.costing.manage", "precontract.costing.override", "precontract.costing.crossCompany",
    "precontract.proposal.view", "precontract.proposal.manage", "precontract.proposal.issue", "precontract.proposal.crossCompany",
    "precontract.acceptance.view", "precontract.acceptance.manage", "precontract.contractConversion.execute",
    "commercial.commandCenter.view", "commercial.commandCenter.crossCompany", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.surveys.manage",
    "commercial.opportunities.view", "commercial.opportunities.manage",
    "commercial.crm.view", "commercial.crm.manage",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.create", "commercial.addendum.update", "commercial.addendum.submit",
    "commercial.addendum.approve", "commercial.addendum.reject", "commercial.contract.terminate",
    "commercial.renewal.view", "commercial.renewal.manage", "commercial.renewal.approve",
    "commercial.activity.view", "commercial.activity.manage", "commercial.task.view", "commercial.task.manage",
    "attendance.import.view", "attendance.import.create", "attendance.import.validate", "attendance.import.review"
  ],
  ADMIN: [
    "dashboard.view", "employees.view", "employees.create", "employees.edit", "employees.bulkUpload", "employees.manage",
    "attendance.view", "attendance.edit", "attendance.approveCorrection", "attendance.manage", "attendance.export",
    "attendance.import.view", "attendance.import.create", "attendance.import.validate", "attendance.import.review",
    "leaves.view", "leaves.create", "leaves.edit", "leaves.approve", "leaves.manage",
    "clearance.view", "clearance.create", "clearance.edit", "clearance.approve", "clearance.manage",
    "shifts.view", "shifts.create", "shifts.edit", "shifts.delete", "shifts.manage",
    "overtime.view", "overtime.approve", "reports.view", "reports.export", "reports.manage",
    "reports.executive.view", "reports.attendance.view", "reports.leave.view", "reports.overtime.view", "reports.shiftRoster.view", "reports.sapSync.view", "reports.audit.view", "reports.backup.view", "reports.productionReadiness.view",
    "reports.security.view", "reports.facility.view", "reports.patrol.view", "reports.deployment.view",
    "commercial.surveys.view", "commercial.surveys.manage",
    "commercial.opportunities.view", "commercial.opportunities.manage",
    "commercial.crm.view", "commercial.crm.manage",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.create", "commercial.addendum.update", "commercial.addendum.submit",
    "commercial.addendum.approve", "commercial.addendum.reject", "commercial.contract.terminate",
    "commercial.renewal.view", "commercial.renewal.manage", "commercial.renewal.approve",
    "commercial.activity.view", "commercial.activity.manage", "commercial.task.view", "commercial.task.manage",
    "sap.view", "sap.sync", "sap.mapping",
    "backup.view", "backup.create", "backup.download",
    "settings.view", "masters.view", "masters.manage",
    "users.view", "users.manage", "roles.view", "roles.manage", "audit.view",
    "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage", "manpower.security.reports.view", "manpower.security.reports.export",
    "manpower.fm.view", "manpower.fm.manage", "manpower.fm.reports.view", "manpower.fm.reports.export",
    "security.view", "security.manage", "security.coordinators.view", "security.coordinators.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change",
    "settings.manage", "system.config.view", "system.config.manage", "masterdata.view", "masterdata.manage", "audit.export", "integration.view", "integration.manage",
    "settings.audit.view", "settings.backup.view", "settings.backup.manage", "settings.productionReadiness.view", "settings.integration.view", "settings.integration.manage",
    "manpower.advisory.view", "manpower.advisory.calculate", "manpower.advisory.review", "manpower.advisory.lock", "manpower.advisory.export", "manpower.calendars.manage", "manpower.calendars.approve",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view", "secfac.alert.rules.manage",
    "secfac.notifications.view", "secfac.notifications.manage", "secfac.notifications.retry", "secfac.notifications.configure", "secfac.workers.view", "secfac.workers.manage",
    "secfac.checkpoints.view", "secfac.checkpoints.create", "secfac.checkpoints.edit", "secfac.checkpoints.delete",
    "secfac.checklists.view", "secfac.checklists.create", "secfac.checklists.edit", "secfac.checklists.delete",
    "secfac.patrolRoutes.view", "secfac.patrolRoutes.create", "secfac.patrolRoutes.edit", "secfac.patrolRoutes.delete",
    "secfac.patrolAssignments.view", "secfac.patrolAssignments.create", "secfac.patrolAssignments.edit", "secfac.patrolAssignments.delete",
    "secfac.dispatch.view", "secfac.dispatch.respond", "secfac.dispatch.reassign",
    "secfac.welfare.view", "secfac.welfare.manage", "secfac.welfare.acknowledge",
    "secfac.patrolAssurance.view", "secfac.patrolAssurance.manage",
    "secfac.evidence.verify", "secfac.worker.monitor",
    "secfac.postOrders.view", "secfac.postOrders.manage",
    "secfac.briefings.view", "secfac.briefings.manage",
    "secfac.incidents.view", "secfac.incidents.report", "secfac.incidents.manage", "secfac.incidents.close",
    "secfac.inspections.view", "secfac.inspections.manage",
    "manpower.roster.publish", "manpower.roster.cancel", "manpower.roster.changeRequest.submit", "manpower.roster.changeRequest.review",
    "manpower.roster.changeRequest.approve", "manpower.roster.changeRequest.reject", "manpower.roster.changeRequest.withdraw",
    "manpower.roster.publication.viewHistory",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay", "manpower.reconciliation.manageConfig",
    "precontract.case.view", "precontract.case.manage", "precontract.prospectClient.view", "precontract.prospectClient.manage",
    "precontract.prospectiveSite.view", "precontract.prospectiveSite.manage", "precontract.surveyConfig.view", "precontract.surveyConfig.manage",
    "precontract.siteConditionConfig.view", "precontract.siteConditionConfig.manage", "precontract.costConfig.view", "precontract.costConfig.manage",
    "precontract.formulaRuleConfig.view", "precontract.formulaRuleConfig.manage", "precontract.config.view", "precontract.config.manage",
    "precontract.config.activate", "precontract.config.retire",
    "precontract.workflow.submit", "precontract.workflow.review", "precontract.workflow.approve", "precontract.workflow.reject",
    "precontract.costing.view", "precontract.costing.manage", "precontract.costing.override", "precontract.costing.crossCompany",
    "precontract.proposal.view", "precontract.proposal.manage", "precontract.proposal.issue", "precontract.proposal.crossCompany",
    "precontract.acceptance.view", "precontract.acceptance.manage", "precontract.contractConversion.execute",
    "commercial.commandCenter.view", "commercial.commandCenter.crossCompany", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.create", "commercial.addendum.update", "commercial.addendum.submit",
    "commercial.addendum.approve", "commercial.addendum.reject", "commercial.contract.terminate"
  ],
  SYSTEM_ADMIN: [
    "settings.view", "settings.manage", "users.view", "users.manage", "roles.view", "roles.manage",
    "system.config.view", "system.config.manage", "masterdata.view", "masterdata.manage",
    "audit.view", "audit.export", "integration.view", "integration.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  IT_ADMIN: [
    "settings.view", "settings.manage", "users.view", "users.manage", "roles.view", "roles.manage",
    "system.config.view", "system.config.manage", "audit.view", "integration.view", "integration.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  APPLICATION_ADMIN: [
    "settings.view", "users.view", "users.manage", "roles.view", "roles.manage", "masterdata.view", "masterdata.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  SETTINGS_ADMIN: [
    "settings.view", "settings.manage", "roles.view", "roles.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  AUDIT_VIEWER: [
    "settings.view", "audit.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  EMPLOYEE_SELF_SERVICE: [
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  HR_MANAGER: [
    "dashboard.view", "employees.view", "employees.create", "employees.edit", "employees.bulkUpload",
    "attendance.view", "attendance.edit", "attendance.approveCorrection", "attendance.import.view", "attendance.import.create", "attendance.import.validate", "attendance.import.review",
    "leaves.view", "leaves.approve", "shifts.view", "shifts.edit",
    "reports.view", "reports.export", "masters.view",
    "users.view", "users.manage", "roles.view", "roles.manage", "audit.view",
    "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage",
    "manpower.fm.view", "manpower.fm.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change",
    "manpower.reconciliation.view", "manpower.reconciliation.review", "manpower.reconciliation.excuse", "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay"
  ],
  HR_EXECUTIVE: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  FINANCE_MANAGER: [
    "dashboard.view", "settings.view", "employees.view", "attendance.view", "overtime.view", "overtime.approve",
    "reports.view", "reports.export", "sap.view",
    "precontract.costConfig.view", "precontract.costConfig.manage", "precontract.config.view", "precontract.config.activate", "precontract.config.retire",
    "precontract.workflow.review", "precontract.workflow.approve", "precontract.workflow.reject",
    "precontract.costing.view", "precontract.proposal.view",
    "commercial.activity.view", "commercial.task.view", "commercial.reports.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  FINANCE_VIEWER: [
    "dashboard.view", "reports.view", "sap.view",
    "precontract.costConfig.view", "precontract.config.view", "precontract.costing.view",
    "commercial.activity.view", "commercial.task.view", "commercial.reports.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  DEPARTMENT_MANAGER: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  SUPERVISOR: [
    "dashboard.view", "employees.view", "attendance.view", "attendance.approveCorrection",
    "leaves.view", "leaves.approve", "shifts.view", "overtime.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change",
    "manpower.reconciliation.view", "manpower.reconciliation.review", "manpower.reconciliation.excuse", "manpower.reconciliation.markSyncDelay"
  ],
  EMPLOYEE: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change",
    "manpower.roster.acknowledge", "secfac.postOrders.view", "secfac.incidents.report"
  ],
  SAP_ADMIN: [
    "dashboard.view", "sap.view", "sap.sync", "sap.mapping", "reports.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  REPORT_VIEWER: [
    "dashboard.view", "reports.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],

  // Security Guarding Default Roles
  SECURITY_ADMIN: [
    "dashboard.view", "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage", "manpower.security.clients.view", "manpower.security.clients.manage",
    "manpower.security.contracts.view", "manpower.security.contracts.manage", "manpower.security.contracts.foc_approve", "manpower.security.projects.view", "manpower.security.projects.manage",
    "manpower.security.sites.view", "manpower.security.sites.manage", "manpower.security.zones.view", "manpower.security.zones.manage",
    "manpower.security.manpower.view", "manpower.security.manpower.manage", "manpower.security.shifts.view", "manpower.security.shifts.manage",
    "manpower.security.deployments.view", "manpower.security.deployments.manage", "manpower.security.relievers.view", "manpower.security.relievers.manage",
    "manpower.security.reports.view", "manpower.security.reports.export",
    "security.view", "security.manage", "security.projects.view", "security.manpower.view", "security.deployment.view",
    "security.coordinators.view", "security.coordinators.manage", "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "attendance.import.view", "attendance.import.create", "attendance.import.validate", "attendance.import.review",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view", "secfac.alert.rules.manage",
    "secfac.postOrders.view", "secfac.postOrders.manage", "secfac.briefings.view", "secfac.briefings.manage",
    "secfac.incidents.view", "secfac.incidents.report", "secfac.incidents.manage", "secfac.incidents.close",
    "secfac.inspections.view", "secfac.inspections.manage",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay", "manpower.reconciliation.manageConfig"
  ],
  SECURITY_OPERATIONS_MANAGER: [
    "dashboard.view", "manpower.security.view", "manpower.security.manage", "manpower.security.clients.view",
    "manpower.security.contracts.view", "manpower.security.contracts.foc_approve", "manpower.security.projects.view", "manpower.security.sites.view", "manpower.security.zones.view",
    "manpower.security.manpower.view", "manpower.security.manpower.manage", "manpower.security.shifts.view", "manpower.security.shifts.manage",
    "manpower.security.deployments.view", "manpower.security.deployments.manage", "manpower.security.relievers.view", "manpower.security.relievers.manage",
    "manpower.security.reports.view", "manpower.security.reports.export",
    "attendance.import.view", "attendance.import.validate", "attendance.import.review",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view",
    "secfac.postOrders.view", "secfac.postOrders.manage", "secfac.briefings.view", "secfac.briefings.manage",
    "secfac.incidents.view", "secfac.incidents.report", "secfac.incidents.manage", "secfac.incidents.close",
    "secfac.inspections.view", "secfac.inspections.manage",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay"
  ],
  SECURITY_PROJECT_MANAGER: [
    "dashboard.view", "manpower.security.view", "manpower.security.projects.view", "manpower.security.sites.view",
    "manpower.security.zones.view", "manpower.security.manpower.view", "manpower.security.shifts.view", "manpower.security.deployments.view",
    "secfac.postOrders.view", "secfac.briefings.view", "secfac.incidents.view", "secfac.inspections.view",
    "manpower.reconciliation.view"
  ],
  SECURITY_SUPERVISOR: [
    "dashboard.view", "manpower.security.view", "manpower.security.manpower.view", "manpower.security.shifts.view",
    "manpower.security.deployments.manage",
    "secfac.alerts.view", "secfac.alerts.acknowledge", "secfac.alerts.resolve",
    "secfac.postOrders.view", "secfac.briefings.view", "secfac.briefings.manage",
    "secfac.incidents.view", "secfac.incidents.report", "secfac.incidents.manage",
    "secfac.inspections.view", "secfac.inspections.manage",
    "manpower.reconciliation.view", "manpower.reconciliation.review", "manpower.reconciliation.excuse", "manpower.reconciliation.markSyncDelay"
  ],
  SECURITY_HR_PAYROLL_VIEWER: [
    "dashboard.view", "manpower.security.view", "manpower.security.reports.view", "manpower.security.manpower.view"
  ],
  SECURITY_FINANCE_VIEWER: [
    "dashboard.view", "manpower.security.view", "manpower.security.reports.view",
    "precontract.costConfig.view", "precontract.costing.view", "commercial.activity.view", "commercial.task.view"
  ],
  SECURITY_READ_ONLY: [
    "dashboard.view", "manpower.security.view", "manpower.security.clients.view", "manpower.security.contracts.view",
    "manpower.security.projects.view", "manpower.security.sites.view", "manpower.security.zones.view", "manpower.security.manpower.view",
    "manpower.security.shifts.view", "manpower.security.deployments.view", "manpower.security.relievers.view", "manpower.security.reports.view",
    "secfac.postOrders.view", "secfac.briefings.view", "secfac.incidents.view", "secfac.inspections.view"
  ],


  // Facility Management Default Roles
  FM_ADMIN: [
    "dashboard.view", "manpower.view", "manpower.manage",
    "manpower.fm.view", "manpower.fm.manage", "manpower.fm.clients.view", "manpower.fm.clients.manage",
    "manpower.fm.contracts.view", "manpower.fm.contracts.manage", "manpower.fm.contracts.foc_approve", "manpower.fm.projects.view", "manpower.fm.projects.manage",
    "manpower.fm.sites.view", "manpower.fm.sites.manage", "manpower.fm.areas.view", "manpower.fm.areas.manage",
    "manpower.fm.manpower.view", "manpower.fm.manpower.manage", "manpower.fm.shifts.view", "manpower.fm.shifts.manage",
    "manpower.fm.deployments.view", "manpower.fm.deployments.manage", "manpower.fm.relievers.view", "manpower.fm.relievers.manage",
    "manpower.fm.reports.view", "manpower.fm.reports.export",
    "facility.projects.view", "facility.manpower.view", "facility.deployment.view",
    "attendance.import.view", "attendance.import.create", "attendance.import.validate", "attendance.import.review",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view", "secfac.alert.rules.manage",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay", "manpower.reconciliation.manageConfig"
  ],
  FM_OPERATIONS_MANAGER: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.manage", "manpower.fm.clients.view",
    "manpower.fm.contracts.view", "manpower.fm.contracts.foc_approve", "manpower.fm.projects.view", "manpower.fm.sites.view", "manpower.fm.areas.view",
    "manpower.fm.manpower.view", "manpower.fm.manpower.manage", "manpower.fm.shifts.view", "manpower.fm.shifts.manage",
    "manpower.fm.deployments.view", "manpower.fm.deployments.manage", "manpower.fm.relievers.view", "manpower.fm.relievers.manage",
    "manpower.fm.reports.view", "manpower.fm.reports.export",
    "attendance.import.view", "attendance.import.validate", "attendance.import.review",
    "secfac.alerts.view", "secfac.alerts.manage", "secfac.alerts.acknowledge", "secfac.alerts.resolve", "secfac.alerts.escalate", "secfac.alert.rules.view",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay"
  ],
  FM_PROJECT_MANAGER: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.projects.view", "manpower.fm.sites.view",
    "manpower.fm.areas.view", "manpower.fm.manpower.view", "manpower.fm.shifts.view", "manpower.fm.deployments.view",
    "manpower.reconciliation.view"
  ],
  FM_SUPERVISOR: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.manpower.view", "manpower.fm.shifts.view",
    "manpower.fm.deployments.manage",
    "secfac.alerts.view", "secfac.alerts.acknowledge", "secfac.alerts.resolve",
    "manpower.reconciliation.view", "manpower.reconciliation.review", "manpower.reconciliation.excuse", "manpower.reconciliation.markSyncDelay"
  ],
  FM_HR_PAYROLL_VIEWER: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.reports.view", "manpower.fm.manpower.view"
  ],
  FM_FINANCE_VIEWER: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.reports.view",
    "precontract.costConfig.view", "precontract.costing.view", "commercial.activity.view", "commercial.task.view"
  ],
  FM_READ_ONLY: [
    "dashboard.view", "manpower.fm.view", "manpower.fm.clients.view", "manpower.fm.contracts.view",
    "manpower.fm.projects.view", "manpower.fm.sites.view", "manpower.fm.areas.view", "manpower.fm.manpower.view",
    "manpower.fm.shifts.view", "manpower.fm.deployments.view", "manpower.fm.relievers.view", "manpower.fm.reports.view"
  ],
  OPERATIONS_MANAGER: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "reports.view", "reports.export",
    "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage",
    "manpower.fm.view", "manpower.fm.manage",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse",
    "manpower.reconciliation.classifyUnexcused", "manpower.reconciliation.markSyncDelay",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change"
  ],
  SECURITY_GUARDING_MANAGER: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "reports.view", "reports.export",
    "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage",
    "security.view", "security.manage", "security.coordinators.view", "security.coordinators.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change"
  ],
  OPERATIONS_COORDINATOR: [
    "dashboard.view", "employees.view", "attendance.view", "leaves.view", "shifts.view",
    "manpower.view", "manpower.manage",
    "manpower.security.view", "manpower.security.manage",
    "manpower.fm.view", "manpower.fm.manage",
    "security.view", "security.manage", "security.coordinators.view", "security.coordinators.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change",
    "manpower.reconciliation.view", "manpower.reconciliation.run", "manpower.reconciliation.review", "manpower.reconciliation.excuse", "manpower.reconciliation.markSyncDelay"
  ],
  PROJECT_SUPERVISOR: [
    "dashboard.view", "manpower.security.view", "manpower.security.manage",
    "security.view", "security.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change"
  ],
  PATROLLING_SUPERVISOR: [
    "dashboard.view", "manpower.security.view", "manpower.security.manage",
    "security.view", "security.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change"
  ],
  SECURITY_COORDINATOR: [
    "dashboard.view", "manpower.security.view", "manpower.security.manage",
    "security.view", "security.manage", "security.coordinators.view", "security.coordinators.manage",
    "security.patrols.view", "security.patrols.create", "security.patrols.manage",
    "self.profile.view", "self.attendance.view", "self.leave.view", "self.password.change"
  ],

  // Commercial & Pre-Contract Canonical Default Roles
  COMMERCIAL_VIEWER: [
    "dashboard.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.reports.view",
    "commercial.addendum.view", "commercial.renewal.view",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_MAKER: [
    "dashboard.view",
    "precontract.case.view", "precontract.case.manage",
    "precontract.prospectClient.view", "precontract.prospectClient.manage",
    "precontract.prospectiveSite.view", "precontract.prospectiveSite.manage",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.costConfig.manage", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.workflow.submit",
    "precontract.costing.view", "precontract.costing.manage",
    "precontract.proposal.view", "precontract.proposal.manage", "precontract.proposal.issue",
    "precontract.acceptance.view", "precontract.acceptance.manage",
    "precontract.contractConversion.execute",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.surveys.manage",
    "commercial.opportunities.view", "commercial.opportunities.manage",
    "commercial.crm.view", "commercial.crm.manage",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.create", "commercial.addendum.update", "commercial.addendum.submit",
    "commercial.renewal.view", "commercial.renewal.manage",
    "commercial.activity.view", "commercial.activity.manage", "commercial.task.view", "commercial.task.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_CHECKER: [
    "dashboard.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.formulaRuleConfig.view", "precontract.config.view", "precontract.config.activate", "precontract.config.retire",
    "precontract.workflow.review", "precontract.workflow.approve", "precontract.workflow.reject",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.approve", "commercial.addendum.reject",
    "commercial.renewal.view", "commercial.renewal.approve",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_ADMIN: [
    "dashboard.view", "settings.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.surveyConfig.manage",
    "precontract.siteConditionConfig.view", "precontract.siteConditionConfig.manage",
    "precontract.costConfig.view", "precontract.costConfig.manage",
    "precontract.formulaRuleConfig.view", "precontract.formulaRuleConfig.manage",
    "precontract.config.view", "precontract.config.manage", "precontract.config.activate", "precontract.config.retire",
    "precontract.costing.view", "precontract.costing.override", "precontract.costing.crossCompany",
    "precontract.proposal.view", "precontract.proposal.crossCompany", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.crossCompany", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.renewal.view",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],

  // Commercial & Pre-Contract Existing UAT Functional Roles (Preserved for Backward Compatibility)
  COMMERCIAL_CREATOR: [
    "dashboard.view",
    "precontract.case.view", "precontract.case.manage",
    "precontract.prospectClient.view", "precontract.prospectClient.manage",
    "precontract.prospectiveSite.view", "precontract.prospectiveSite.manage",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.costConfig.manage", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.workflow.submit",
    "precontract.costing.view", "precontract.costing.manage",
    "precontract.proposal.view", "precontract.proposal.manage", "precontract.proposal.issue",
    "precontract.acceptance.view", "precontract.acceptance.manage",
    "precontract.contractConversion.execute",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.surveys.manage",
    "commercial.opportunities.view", "commercial.opportunities.manage",
    "commercial.crm.view", "commercial.crm.manage",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.create", "commercial.addendum.update", "commercial.addendum.submit",
    "commercial.renewal.view", "commercial.renewal.manage",
    "commercial.activity.view", "commercial.activity.manage", "commercial.task.view", "commercial.task.manage",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_APPROVER: [
    "dashboard.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.formulaRuleConfig.view", "precontract.config.view", "precontract.config.activate", "precontract.config.retire",
    "precontract.workflow.review", "precontract.workflow.approve", "precontract.workflow.reject",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.reports.view",
    "commercial.addendum.view", "commercial.addendum.approve", "commercial.addendum.reject",
    "commercial.renewal.view", "commercial.renewal.approve",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_OPERATIONS: [
    "dashboard.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.handover.manage", "commercial.reports.view",
    "commercial.addendum.view", "commercial.renewal.view",
    "commercial.activity.view", "commercial.task.view",
    "manpower.view",
    "manpower.security.view", "manpower.security.contracts.view", "manpower.security.projects.view", "manpower.security.sites.view", "manpower.security.deployments.view",
    "manpower.fm.view", "manpower.fm.contracts.view", "manpower.fm.projects.view", "manpower.fm.sites.view", "manpower.fm.deployments.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_HR: [
    "dashboard.view", "employees.view", "shifts.view", "reports.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.reports.view",
    "commercial.addendum.view", "commercial.renewal.view",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ],
  COMMERCIAL_FINANCE: [
    "dashboard.view", "reports.view", "reports.export", "sap.view",
    "precontract.case.view", "precontract.prospectClient.view", "precontract.prospectiveSite.view",
    "precontract.surveyConfig.view", "precontract.siteConditionConfig.view", "precontract.costConfig.view", "precontract.costConfig.manage", "precontract.formulaRuleConfig.view", "precontract.config.view",
    "precontract.costing.view", "precontract.proposal.view", "precontract.acceptance.view",
    "commercial.commandCenter.view", "commercial.commandCenter.contractHealth", "commercial.commandCenter.exceptions",
    "commercial.commandCenter.rosterCoverage", "commercial.commandCenter.relieverReadiness",
    "commercial.surveys.view", "commercial.opportunities.view", "commercial.crm.view",
    "commercial.handover.view", "commercial.reports.view",
    "commercial.addendum.view",
    "commercial.renewal.view",
    "commercial.activity.view", "commercial.task.view",
    "self.profile.view", "self.attendance.view", "self.attendance.punch", "self.leave.view", "self.leave.apply", "self.announcements.view", "self.password.change"
  ]
};

export function isAdminUser(user: { role?: string } | null | undefined): boolean {
  if (!user || !user.role) return false;
  const role = user.role.trim().toUpperCase().replace(/\s+/g, "_");
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export const FM1A_COMPLIANCE_PERMISSIONS = [
  "compliance.catalog.view",
  "compliance.catalog.manage",
  "compliance.rules.view",
  "compliance.rules.manage",
  "compliance.documents.view",
  "compliance.documents.upload",
  "compliance.documents.verify",
  "compliance.verification.submit",
  "compliance.verification.review",
  "compliance.verification.approve",
  "compliance.verification.reject",
  "compliance.audit.view",
] as const;

export const MANPOWER_ADMIN_IMPLIED_PERMISSIONS = new Set<string>([
  "manpower.view",
  "manpower.manage",
  "manpower.admin.full_access",
  "manpower.schedule.view",
  "manpower.schedule.write",
  "manpower.schedule.edit",
  "manpower.schedule.manage",
  "manpower.schedule.assign",
  "manpower.schedule.unassign",
  "manpower.schedule.override",
  "manpower.schedule.sync",
  "manpower.roster.publish",
  "manpower.roster.cancel",
  "manpower.roster.changeRequest.submit",
  "manpower.roster.changeRequest.review",
  "manpower.roster.changeRequest.approve",
  "manpower.roster.changeRequest.reject",
  "manpower.roster.changeRequest.withdraw",
  "manpower.roster.acknowledge",
  "manpower.roster.publication.viewHistory",
  "manpower.reconciliation.view",
  "manpower.reconciliation.run",
  "manpower.reconciliation.review",
  "manpower.reconciliation.excuse",
  "manpower.reconciliation.classifyUnexcused",
  "manpower.reconciliation.markSyncDelay",
  "manpower.reconciliation.manageConfig",
  "manpower.advisory.view",
  "manpower.advisory.calculate",
  "manpower.advisory.review",
  "manpower.advisory.lock",
  "manpower.advisory.export",
  "manpower.calendars.manage",
  "manpower.calendars.approve",
  "security.scheduling.view",
  "security.scheduling.assign",
  "security.scheduling.instructions.manage",
  "security.scheduling.siteAllowance.manage",
  "security.scheduling.siteShift.manage",
]);

function isScopeBlockedForPermission(user: any, permissionKey: string): boolean {
  const roleUpper = (user?.role || "").trim().toUpperCase().replace(/\s+/g, "_");
  const opAccess = user?.operationAccess;
  const isOpArray = Array.isArray(opAccess);
  const arrayHasAll = isOpArray && opAccess.includes("ALL");
  const arrayAllowsSG = isOpArray ? arrayHasAll || opAccess.includes("SECURITY_GUARDING") : undefined;
  const arrayAllowsFM = isOpArray ? arrayHasAll || opAccess.includes("FACILITY_MANAGEMENT") : undefined;

  const disallowSG =
    roleUpper.startsWith("FM_") ||
    (isOpArray ? !arrayAllowsSG : opAccess?.allowedSecurityGuarding === false);
  const disallowFM =
    roleUpper.startsWith("SECURITY_") ||
    (isOpArray ? !arrayAllowsFM : opAccess?.allowedFacilityManagement === false);

  // Never allow single-scope users (even with legacy DB role assignments) to satisfy direct checks for manpower.admin.full_access
  if (permissionKey === "manpower.admin.full_access") {
    if (disallowSG || disallowFM) {
      return true;
    }
  }

  const isSecurityOnlyKey =
    permissionKey.startsWith("manpower.security.") ||
    permissionKey.startsWith("security.") ||
    permissionKey.startsWith("secfac.postOrders.") ||
    permissionKey.startsWith("secfac.briefings.") ||
    permissionKey.startsWith("secfac.incidents.") ||
    permissionKey.startsWith("secfac.inspections.");

  if (isSecurityOnlyKey && disallowSG) {
    return true;
  }

  const isFacilityOnlyKey =
    permissionKey.startsWith("manpower.fm.") ||
    permissionKey.startsWith("manpower.facility.") ||
    permissionKey.startsWith("facility.");

  if (isFacilityOnlyKey && disallowFM) {
    return true;
  }

  // FM-1A compliance keys require at least one authorized operational scope
  if (permissionKey.startsWith("compliance.") && disallowFM && disallowSG) {
    return true;
  }

  return false;
}

function isManpowerAdminWildcardAllowed(user: any, permissionKey: string): boolean {
  if (!permissionKey) return false;
  // Never grant system, user, role, settings, backup, SAP, employee master, or commercial permissions
  const isManpowerDomain =
    permissionKey.startsWith("manpower.") ||
    permissionKey.startsWith("secfac.") ||
    permissionKey.startsWith("security.") ||
    permissionKey.startsWith("facility.") ||
    permissionKey.startsWith("attendance.import.") ||
    permissionKey === "dashboard.view";

  if (!isManpowerDomain) {
    return false;
  }

  if (isScopeBlockedForPermission(user, permissionKey)) {
    return false;
  }

  return true;
}

export function hasPermission(user: { role?: string; permissions?: string[]; operationAccess?: any } | null | undefined, permissionKey: string): boolean {
  if (!user) return false;

  // Admin bypass
  if (isAdminUser(user)) {
    return true;
  }

  // Enforce Security Guarding vs Facility Management scope separation even when permission is present
  if (isScopeBlockedForPermission(user, permissionKey)) {
    return false;
  }

  const aliasKey =
    permissionKey === "manpower.facility.view"
      ? "manpower.fm.view"
      : permissionKey === "manpower.facility.manage"
        ? "manpower.fm.manage"
        : null;

  // Check database-driven combined permissions in session if loaded
  if (user.permissions && Array.isArray(user.permissions)) {
    if (user.permissions.includes(permissionKey) || (aliasKey && user.permissions.includes(aliasKey))) {
      return true;
    }
    if (
      user.permissions.includes("manpower.admin.full_access") &&
      isManpowerAdminWildcardAllowed(user, permissionKey)
    ) {
      return true;
    }
    return false;
  }

  // Fallback to hardcoded roles in code if not loaded in session
  if (!user.role) return false;
  const role = user.role.trim().toUpperCase().replace(/\s+/g, "_");
  const permissions = DEFAULT_ROLE_PERMISSIONS[role] || [];
  if (permissions.includes(permissionKey) || (aliasKey && permissions.includes(aliasKey))) {
    return true;
  }
  if (
    permissions.includes("manpower.admin.full_access") &&
    isManpowerAdminWildcardAllowed(user, permissionKey)
  ) {
    return true;
  }
  return false;
}

export function getUserPermissions(user: { role?: string; permissions?: string[] } | null | undefined): string[] {
  if (!user) return [];

  if (isAdminUser(user)) {
    const role = user.role!.trim().toUpperCase().replace(/\s+/g, "_");
    return DEFAULT_ROLE_PERMISSIONS[role] || [];
  }

  if (user.permissions && Array.isArray(user.permissions)) {
    return user.permissions;
  }

  if (!user.role) return [];
  const role = user.role.trim().toUpperCase().replace(/\s+/g, "_");
  return DEFAULT_ROLE_PERMISSIONS[role] || [];
}

export function getEffectiveUserPermissions(user: { id?: string; role?: string; permissions?: string[] } | null | undefined): string[] {
  return getUserPermissions(user);
}

export function hasCommercialAccess(user: { role?: string; permissions?: string[] } | null | undefined): boolean {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  const perms = getUserPermissions(user);
  return perms.some(p => p.startsWith("precontract.") || p.startsWith("commercial."));
}

export function canViewSecfacAlerts(user: { role?: string; permissions?: string[] } | null | undefined): boolean {
  if (!user) return false;
  return isAdminUser(user) || hasPermission(user, "secfac.alerts.view");
}

export function canViewWorkforceDirectory(user: { role?: string; permissions?: string[] } | null | undefined): boolean {
  if (!user) return false;
  return (
    isAdminUser(user) ||
    hasPermission(user, "employees.view") ||
    hasPermission(user, "manpower.security.manpower.view") ||
    hasPermission(user, "manpower.fm.manpower.view")
  );
}

export function getAuthorizedCompanyIds(user: any): string[] {
  if (!user) return [];
  const raw = user?.operationAccess?.allowedCompanyIds;
  if (Array.isArray(raw)) {
    return raw.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  }
  return [];
}

export function getAuthorizedEmployeeOperations(user: any): string[] {
  if (!user) return [];
  const ops: string[] = [];
  const opAccess = user?.operationAccess || {};
  const hasBroadEmployees = hasPermission(user, "employees.view");

  if (hasBroadEmployees && opAccess.allowedWhiteCollar !== false) {
    ops.push("WHITE_COLLAR");
  }
  if (
    opAccess.allowedSecurityGuarding === true &&
    (hasBroadEmployees || hasPermission(user, "manpower.security.manpower.view"))
  ) {
    ops.push("SECURITY_GUARDING");
  }
  if (
    opAccess.allowedFacilityManagement === true &&
    (hasBroadEmployees || hasPermission(user, "manpower.fm.manpower.view"))
  ) {
    ops.push("FACILITY_MANAGEMENT");
  }
  return ops;
}

export function canAccessEmployeeRecord(user: any, emp: any): boolean {
  if (!user || !emp) return false;
  if (isAdminUser(user)) return true;

  if (!canViewWorkforceDirectory(user)) return false;

  const allowedCompanyIds = getAuthorizedCompanyIds(user);
  if (allowedCompanyIds.length === 0) return false;
  if (!emp.companyId || !allowedCompanyIds.includes(emp.companyId)) return false;

  const allowedOps = getAuthorizedEmployeeOperations(user);
  if (allowedOps.length === 0) return false;

  const empOp = emp.operationType || "WHITE_COLLAR";
  return allowedOps.includes(empOp);
}

export function filterNavigationByPermissions(user: { role?: string; permissions?: string[] } | null | undefined, navItems: any[]): any[] {
  if (!user) return [];
  return navItems.filter(item => {
    // Map paths to permissions
    if (item.path.startsWith("/commercial")) {
      return hasCommercialAccess(user);
    }
    if (item.path === "/" || item.path === "/dashboard") return hasPermission(user, "dashboard.view");
    if (item.path === "/approvals") return Boolean(user);
    if (item.path === "/secfac/post-orders") return hasPermission(user, "secfac.postOrders.view") || hasPermission(user, "manpower.security.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/secfac/shift-briefings") return hasPermission(user, "secfac.briefings.view") || hasPermission(user, "manpower.security.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/secfac/incidents") return hasPermission(user, "secfac.incidents.view") || hasPermission(user, "manpower.security.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/secfac/supervisor-inspections") return hasPermission(user, "secfac.inspections.view") || hasPermission(user, "manpower.security.view") || hasPermission(user, "manpower.admin.full_access");

    if (item.path.startsWith("/secfac")) {
      return hasPermission(user, "manpower.admin.full_access") || 
             hasPermission(user, "manpower.security.view") || 
             hasPermission(user, "manpower.fm.view");
    }

    if (item.path.startsWith("/workforce")) return canViewWorkforceDirectory(user);
    if (item.path.startsWith("/attendance/import")) {
      const opAccess = (user as any)?.operationAccess;
      const isAdmin = user?.role === "SUPER_ADMIN" || user?.role === "ADMIN" || hasPermission(user, "manpower.admin.full_access");
      const hasSecurity = opAccess?.allowedSecurityGuarding || hasPermission(user, "manpower.security.view");
      const hasFm = opAccess?.allowedFacilityManagement || hasPermission(user, "manpower.fm.view");

      if (!isAdmin && !hasSecurity && !hasFm) {
        return false;
      }
      return hasPermission(user, "attendance.import.view") || hasPermission(user, "attendance.view") || isAdmin;
    }
    if (item.path.startsWith("/attendance")) return hasPermission(user, "attendance.view");
    if (item.path.startsWith("/leave")) return hasPermission(user, "leaves.view");
    if (item.path.startsWith("/clearance")) return hasPermission(user, "clearance.view");
    if (item.path.startsWith("/sap")) return hasPermission(user, "sap.view");
    if (item.path.startsWith("/shifts")) return hasPermission(user, "shifts.view");
    if (item.path.startsWith("/admin/backup")) return hasPermission(user, "backup.view");
    if (item.path.startsWith("/admin/masters")) return hasPermission(user, "masters.view");
    if (item.path.startsWith("/settings")) return hasPermission(user, "settings.view");
    if (item.path.startsWith("/reports")) return hasPermission(user, "reports.view");
    
    // --- Manpower Operations Navigation Filtering ---
    if (item.path === "/manpower") {
      return hasPermission(user, "manpower.admin.full_access") || 
             hasPermission(user, "manpower.security.view") || 
             hasPermission(user, "manpower.fm.view");
    }
    
    // Security Guarding sub-menu items
    if (item.path === "/manpower/security-guarding/clients") return hasPermission(user, "manpower.security.clients.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/contracts") return hasPermission(user, "manpower.security.contracts.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/projects") return hasPermission(user, "security.projects.view") || hasPermission(user, "manpower.security.projects.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/sites") return hasPermission(user, "manpower.security.sites.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/zones") return hasPermission(user, "manpower.security.zones.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/manpower") return hasPermission(user, "security.manpower.view") || hasPermission(user, "manpower.security.manpower.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/deployment-calendar") return hasPermission(user, "security.deployment.view") || hasPermission(user, "manpower.security.deployments.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/reliever-pools") return hasPermission(user, "manpower.security.relievers.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/coordinators") return hasPermission(user, "security.coordinators.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/security-guarding/alerts") return canViewSecfacAlerts(user);

    // Facility Management sub-menu items
    if (item.path === "/manpower/facility-management/clients") return hasPermission(user, "manpower.fm.clients.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/contracts") return hasPermission(user, "manpower.fm.contracts.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/projects") return hasPermission(user, "facility.projects.view") || hasPermission(user, "manpower.fm.projects.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/sites") return hasPermission(user, "manpower.fm.sites.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/areas") return hasPermission(user, "manpower.fm.areas.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/manpower") return hasPermission(user, "facility.manpower.view") || hasPermission(user, "manpower.fm.manpower.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/deployment-calendar") return hasPermission(user, "facility.deployment.view") || hasPermission(user, "manpower.fm.deployments.view") || hasPermission(user, "manpower.admin.full_access");
    if (item.path === "/manpower/facility-management/alerts") return canViewSecfacAlerts(user);

    if (item.path.startsWith("/manpower/security-guarding")) {
      return isAdminUser(user) || hasPermission(user, "manpower.security.view");
    }
    if (item.path.startsWith("/manpower/facility-management")) {
      return isAdminUser(user) || hasPermission(user, "manpower.fm.view");
    }
    
    // Fail-closed: any route without an explicit permission rule is hidden
    return false;
  });
}

export function isEmployeeActive(employee: any): boolean {
  if (!employee) return false;
  if (employee.employmentStatus) {
    return employee.employmentStatus === "ACTIVE";
  }
  return employee.isActive !== false;
}

export function getEmploymentStatusLabel(employee: any): "Active" | "Deactivated" {
  return isEmployeeActive(employee) ? "Active" : "Deactivated";
}

export function getDutyStatusLabel(employee: any): string {
  if (!employee) return "OFF_DUTY";
  return employee.dutyStatus || "OFF_DUTY";
}

export function canAssignShift(employee: any): boolean {
  return isEmployeeActive(employee);
}

export type SurveyWorkflowAction = "SUBMIT" | "APPROVE" | "RETURN" | "REJECT";

export interface SurveyWorkflowLevelApproverInput {
  approverType: string;
  employeeId?: string | null;
  roleName?: string | null;
}

export interface SurveyWorkflowLevelInput {
  levelNumber: number;
  levelName?: string | null;
  approvers?: SurveyWorkflowLevelApproverInput[];
}

export interface SurveyWorkflowAuthContext {
  lifecycle: string;
  conductedBy?: string | null;
  companyId?: string | null;
  operationType?: string | null;
}

export function canUserPerformSurveyWorkflowAction(
  user: any,
  action: SurveyWorkflowAction
): boolean {
  if (!user) return false;
  if (isAdminUser(user)) {
    return true;
  }
  if (action === "SUBMIT") {
    return (
      hasPermission(user, "precontract.workflow.submit") ||
      hasPermission(user, "precontract.case.manage") ||
      hasPermission(user, "commercial.surveys.manage")
    );
  }
  if (action === "APPROVE") {
    return hasPermission(user, "precontract.workflow.approve");
  }
  if (action === "REJECT") {
    return (
      hasPermission(user, "precontract.workflow.reject") ||
      hasPermission(user, "precontract.workflow.approve")
    );
  }
  if (action === "RETURN") {
    return (
      hasPermission(user, "precontract.workflow.review") ||
      hasPermission(user, "precontract.workflow.approve") ||
      hasPermission(user, "precontract.workflow.reject")
    );
  }
  return false;
}

export function isUserEligibleSurveyLevelApprover(
  user: any,
  currentLevel: SurveyWorkflowLevelInput | null | undefined,
  action: SurveyWorkflowAction
): boolean {
  if (!user) return false;
  if (!currentLevel || !currentLevel.approvers || currentLevel.approvers.length === 0) {
    return (
      isAdminUser(user) ||
      hasPermission(user, "precontract.workflow.approve") ||
      (action === "REJECT" && hasPermission(user, "precontract.workflow.reject")) ||
      (action === "RETURN" &&
        (hasPermission(user, "precontract.workflow.review") ||
          hasPermission(user, "precontract.workflow.reject")))
    );
  }

  let isLevelApprover = currentLevel.approvers.some((ap) => {
    if (ap.approverType === "SPECIFIC_EMPLOYEE" && ap.employeeId) {
      return user.id === ap.employeeId;
    }
    if (ap.approverType === "ROLE_BASED" && ap.roleName) {
      const normUserRole = (user.role || "").trim().toUpperCase().replace(/\s+/g, "_");
      const normTargetRole = ap.roleName.trim().toUpperCase().replace(/\s+/g, "_");
      return (
        normUserRole === normTargetRole ||
        ((normTargetRole === "COMMERCIAL_CHECKER" || normTargetRole === "COMMERCIAL_APPROVER") &&
          (hasPermission(user, "precontract.workflow.approve") ||
            hasPermission(user, "precontract.workflow.reject") ||
            hasPermission(user, "precontract.workflow.review")))
      );
    }
    if (ap.approverType === "DEPT_HEAD" || ap.approverType === "CONTRACT_ADMIN") {
      return isAdminUser(user);
    }
    return false;
  });

  if (
    !isLevelApprover &&
    user.role === "SUPER_ADMIN"
  ) {
    isLevelApprover = true;
  }

  return isLevelApprover;
}

export function getAuthorizedSurveyWorkflowActions(
  user: any,
  survey: SurveyWorkflowAuthContext | null | undefined,
  currentLevel?: SurveyWorkflowLevelInput | null
): SurveyWorkflowAction[] {
  if (!user || !survey) return [];

  // Company Boundary Check
  if (
    user.companyId &&
    !isAdminUser(user) &&
    survey.companyId &&
    survey.companyId !== user.companyId
  ) {
    return [];
  }

  // SG / FM Scope Isolation Check
  if (!isAdminUser(user)) {
    const roleUpper = (user?.role || "").trim().toUpperCase().replace(/\s+/g, "_");
    const opAccess = user?.operationAccess;
    const isOpArray = Array.isArray(opAccess);
    const arrayHasAll = isOpArray && opAccess.includes("ALL");
    const userAllowedSG = isOpArray
      ? arrayHasAll || opAccess.includes("SECURITY_GUARDING")
      : (opAccess?.allowedSecurityGuarding ?? !roleUpper.startsWith("FM_")) && !roleUpper.startsWith("FM_");
    const userAllowedFM = isOpArray
      ? arrayHasAll || opAccess.includes("FACILITY_MANAGEMENT")
      : (opAccess?.allowedFacilityManagement ?? !roleUpper.startsWith("SECURITY_")) && !roleUpper.startsWith("SECURITY_");

    if (survey.operationType === "SECURITY_GUARDING" && !userAllowedSG) {
      return [];
    }
    if (survey.operationType === "FACILITY_MANAGEMENT" && !userAllowedFM) {
      return [];
    }
  }

  if (survey.lifecycle === "DRAFT") {
    return canUserPerformSurveyWorkflowAction(user, "SUBMIT") ? ["SUBMIT"] : [];
  }

  if (survey.lifecycle === "IN_WORKFLOW") {
    const candidateActions: SurveyWorkflowAction[] = ["APPROVE", "RETURN", "REJECT"];
    const isSurveyCreator = Boolean(
      survey.conductedBy &&
        (survey.conductedBy === user.id || survey.conductedBy === user.name)
    );
    const isExplicitSelfApprover = Boolean(
      currentLevel?.approvers?.some(
        (ap) => ap.approverType === "SPECIFIC_EMPLOYEE" && ap.employeeId === user.id
      )
    );

    return candidateActions.filter((action) => {
      if (!canUserPerformSurveyWorkflowAction(user, action)) {
        return false;
      }
      if (!isUserEligibleSurveyLevelApprover(user, currentLevel, action)) {
        return false;
      }
      // Maker/Checker Segregation of Duties (SoD): creator cannot self-approve unless SUPER_ADMIN or explicit SPECIFIC_EMPLOYEE approver
      if (
        action === "APPROVE" &&
        isSurveyCreator &&
        user.role !== "SUPER_ADMIN" &&
        !isExplicitSelfApprover
      ) {
        return false;
      }
      return true;
    });
  }

  return [];
}

export function resolveInitialSurveyWorkflowAction(
  authorizedActions: SurveyWorkflowAction[]
): SurveyWorkflowAction | "" {
  if (authorizedActions.length === 1) {
    return authorizedActions[0];
  }
  return "";
}

