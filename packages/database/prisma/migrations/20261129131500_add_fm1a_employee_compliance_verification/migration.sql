-- AlterTable
ALTER TABLE `Employee`
    ADD COLUMN `verificationStatus` ENUM('REGISTERED', 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'REQUIRES_REVERIFICATION') NULL DEFAULT 'REGISTERED',
    ADD COLUMN `verifiedAt` DATETIME(3) NULL,
    ADD COLUMN `verifiedById` VARCHAR(191) NULL,
    ADD COLUMN `verificationExpiresAt` DATETIME(3) NULL,
    ADD COLUMN `verificationWorkflowInstanceId` VARCHAR(191) NULL,
    ADD COLUMN `verificationRemarks` TEXT NULL,
    ADD COLUMN `experienceYears` DOUBLE NULL,
    ADD COLUMN `dateOfBirth` DATE NULL,
    ADD COLUMN `nationalityCode` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `compliance_enforcement_policies` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `operationType` VARCHAR(191) NOT NULL,
    `stage` ENUM('OBSERVE', 'PILOT', 'ENFORCE') NOT NULL DEFAULT 'OBSERVE',
    `pilotSiteIds` JSON NULL,
    `gracePeriodDays` INTEGER NOT NULL DEFAULT 0,
    `requireVerifiedEmployee` BOOLEAN NOT NULL DEFAULT true,
    `requireValidQid` BOOLEAN NOT NULL DEFAULT true,
    `defaultRenewalLeadDays` INTEGER NOT NULL DEFAULT 30,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `effectiveFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `effectiveTo` DATETIME(3) NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `remarks` TEXT NULL,
    `createdById` VARCHAR(191) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_comp_enf_pol_comp_op_stage`(`companyId`, `operationType`, `stage`),
    UNIQUE INDEX `uq_comp_enf_pol_comp_op`(`companyId`, `operationType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `compliance_document_type_masters` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `operationType` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `expiryRequired` BOOLEAN NOT NULL DEFAULT true,
    `attachmentRequired` BOOLEAN NOT NULL DEFAULT true,
    `isMandatoryLegal` BOOLEAN NOT NULL DEFAULT false,
    `defaultRenewalLeadDays` INTEGER NOT NULL DEFAULT 30,
    `issuingAuthority` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdById` VARCHAR(191) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_comp_doc_type_comp_op_active`(`companyId`, `operationType`, `isActive`),
    UNIQUE INDEX `uq_comp_doc_type_comp_code`(`companyId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `compliance_requirement_rules` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `operationType` VARCHAR(191) NOT NULL,
    `documentTypeId` VARCHAR(191) NOT NULL,
    `scopeType` ENUM('GLOBAL', 'OPERATION_TYPE', 'SECTOR', 'CATEGORY', 'CLIENT', 'CONTRACT', 'PROJECT', 'SITE') NOT NULL DEFAULT 'OPERATION_TYPE',
    `sectorCode` VARCHAR(191) NULL,
    `manpowerCategoryId` VARCHAR(191) NULL,
    `designation` VARCHAR(191) NULL,
    `roleCode` VARCHAR(191) NULL,
    `clientId` VARCHAR(191) NULL,
    `contractId` VARCHAR(191) NULL,
    `projectId` VARCHAR(191) NULL,
    `siteId` VARCHAR(191) NULL,
    `isMandatory` BOOLEAN NOT NULL DEFAULT true,
    `enforcementMode` VARCHAR(191) NOT NULL DEFAULT 'HARD_BLOCK',
    `renewalLeadDays` INTEGER NOT NULL DEFAULT 30,
    `effectiveFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `effectiveTo` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `remarks` TEXT NULL,
    `createdById` VARCHAR(191) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_comp_rule_comp_op_scope`(`companyId`, `operationType`, `scopeType`, `isActive`),
    INDEX `idx_comp_rule_doc_type`(`documentTypeId`),
    INDEX `idx_comp_rule_category`(`manpowerCategoryId`),
    INDEX `idx_comp_rule_client`(`clientId`),
    INDEX `idx_comp_rule_contract`(`contractId`),
    INDEX `idx_comp_rule_project`(`projectId`),
    INDEX `idx_comp_rule_site`(`siteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee_compliance_documents` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `operationType` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `documentTypeId` VARCHAR(191) NOT NULL,
    `documentNumber` VARCHAR(191) NULL,
    `issuingAuthority` VARCHAR(191) NULL,
    `issueDate` DATE NULL,
    `expiryDate` DATE NULL,
    `status` ENUM('PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRING_SOON', 'EXPIRED', 'REVOKED') NOT NULL DEFAULT 'PENDING_REVIEW',
    `fileStorageKey` VARCHAR(191) NOT NULL,
    `fileName` VARCHAR(191) NOT NULL,
    `fileMimeType` VARCHAR(191) NOT NULL,
    `fileSizeBytes` INTEGER NOT NULL,
    `fileSha256` VARCHAR(191) NOT NULL,
    `uploadedById` VARCHAR(191) NULL,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `verifiedById` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `rejectionReason` TEXT NULL,
    `remarks` TEXT NULL,
    `supersededById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `idx_emp_comp_doc_comp_op_status`(`companyId`, `operationType`, `status`),
    INDEX `idx_emp_comp_doc_emp_type_status`(`employeeId`, `documentTypeId`, `status`),
    INDEX `idx_emp_comp_doc_expiry_status`(`expiryDate`, `status`),
    INDEX `idx_emp_comp_doc_type`(`documentTypeId`),
    INDEX `idx_emp_comp_doc_uploaded_by`(`uploadedById`),
    INDEX `idx_emp_comp_doc_verified_by`(`verifiedById`),
    INDEX `idx_emp_comp_doc_superseded_by`(`supersededById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee_verification_history` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `operationType` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `fromStatus` ENUM('REGISTERED', 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'REQUIRES_REVERIFICATION') NULL,
    `toStatus` ENUM('REGISTERED', 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'REQUIRES_REVERIFICATION') NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `actedById` VARCHAR(191) NULL,
    `actedByName` VARCHAR(191) NULL,
    `actedByRole` VARCHAR(191) NULL,
    `workflowInstanceId` VARCHAR(191) NULL,
    `remarks` TEXT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_emp_verif_hist_comp_op_dt`(`companyId`, `operationType`, `createdAt`),
    INDEX `idx_emp_verif_hist_emp_dt`(`employeeId`, `createdAt`),
    INDEX `idx_emp_verif_hist_actor`(`actedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_emp_verification_status` ON `Employee`(`verificationStatus`);

-- CreateIndex
CREATE INDEX `idx_emp_comp_op_verif` ON `Employee`(`companyId`, `operationType`, `verificationStatus`);

-- AddForeignKey
ALTER TABLE `compliance_enforcement_policies` ADD CONSTRAINT `compliance_enforcement_policies_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_document_type_masters` ADD CONSTRAINT `compliance_document_type_masters_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_documentTypeId_fkey` FOREIGN KEY (`documentTypeId`) REFERENCES `compliance_document_type_masters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_manpowerCategoryId_fkey` FOREIGN KEY (`manpowerCategoryId`) REFERENCES `ManpowerCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `ManpowerClient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_contractId_fkey` FOREIGN KEY (`contractId`) REFERENCES `ManpowerContract`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `ManpowerProject`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `compliance_requirement_rules` ADD CONSTRAINT `compliance_requirement_rules_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `ManpowerSite`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_documentTypeId_fkey` FOREIGN KEY (`documentTypeId`) REFERENCES `compliance_document_type_masters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `Employee`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `Employee`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_compliance_documents` ADD CONSTRAINT `employee_compliance_documents_supersededById_fkey` FOREIGN KEY (`supersededById`) REFERENCES `employee_compliance_documents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `employee_verification_history` ADD CONSTRAINT `employee_verification_history_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_verification_history` ADD CONSTRAINT `employee_verification_history_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_verification_history` ADD CONSTRAINT `employee_verification_history_actedById_fkey` FOREIGN KEY (`actedById`) REFERENCES `Employee`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
