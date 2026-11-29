import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

export const MAX_COMPLIANCE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_COMPLIANCE_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export interface ValidatedComplianceFile {
  buffer: Buffer;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  extension: ".pdf" | ".jpg" | ".png";
  sizeBytes: number;
  sha256: string;
  sanitizedOriginalName: string;
}

export class ComplianceFileValidationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "ComplianceFileValidationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Resolves private storage root strictly OUTSIDE `apps/web/public/`.
 */
export function getComplianceStorageRoot(): string {
  const configured = process.env.COMPLIANCE_STORAGE_ROOT?.trim();
  const root = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), ".private-storage", "compliance");

  const publicDir = path.resolve(process.cwd(), "public");
  const normalizedRoot = root.toLowerCase();
  const normalizedPublic = publicDir.toLowerCase();
  if (
    normalizedRoot === normalizedPublic ||
    normalizedRoot.startsWith(normalizedPublic + path.sep)
  ) {
    throw new ComplianceFileValidationError(
      "COMPLIANCE_STORAGE_ROOT must be outside the public webroot",
      500,
      "INVALID_STORAGE_ROOT"
    );
  }
  return root;
}

/**
 * Verifies actual file signature (magic bytes) against claimed MIME type.
 */
export function detectMagicByteMime(
  buf: Buffer
): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (buf.length < 4) return null;

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  return null;
}

export function validateComplianceUpload(
  buffer: Buffer,
  claimedMimeType: string,
  originalFileName: string
): ValidatedComplianceFile {
  if (!buffer || buffer.length === 0) {
    throw new ComplianceFileValidationError(
      "Uploaded file is empty (0 bytes)",
      400,
      "EMPTY_FILE"
    );
  }

  if (buffer.length > MAX_COMPLIANCE_FILE_SIZE_BYTES) {
    throw new ComplianceFileValidationError(
      `File exceeds maximum allowed size of ${MAX_COMPLIANCE_FILE_SIZE_BYTES / (1024 * 1024)} MB`,
      413,
      "FILE_TOO_LARGE"
    );
  }

  const normalizedMime = (claimedMimeType || "").trim().toLowerCase();
  if (!ALLOWED_COMPLIANCE_MIME_TYPES.has(normalizedMime)) {
    throw new ComplianceFileValidationError(
      "Unsupported file MIME type. Allowed: application/pdf, image/jpeg, image/png",
      415,
      "UNSUPPORTED_MIME_TYPE"
    );
  }

  const detectedMime = detectMagicByteMime(buffer);
  if (!detectedMime || detectedMime !== normalizedMime) {
    throw new ComplianceFileValidationError(
      "File content signature (magic bytes) does not match an allowed PDF, JPEG, or PNG format",
      415,
      "MAGIC_BYTE_MISMATCH"
    );
  }

  const extension: ".pdf" | ".jpg" | ".png" =
    detectedMime === "application/pdf"
      ? ".pdf"
      : detectedMime === "image/jpeg"
        ? ".jpg"
        : ".png";

  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const base = path.basename(originalFileName || `document${extension}`);
  const sanitizedOriginalName = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);

  return {
    buffer,
    mimeType: detectedMime,
    extension,
    sizeBytes: buffer.length,
    sha256,
    sanitizedOriginalName,
  };
}

export async function saveComplianceFile(
  companyId: string,
  employeeId: string,
  validated: ValidatedComplianceFile
): Promise<{ storageKey: string }> {
  const root = getComplianceStorageRoot();
  const safeCompany = companyId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeEmployee = employeeId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileId = crypto.randomUUID();
  const relativeKey = path.posix.join(
    safeCompany,
    safeEmployee,
    `${fileId}${validated.extension}`
  );
  const fullPath = resolveSafeStoragePath(root, relativeKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, validated.buffer, { mode: 0o600 });

  return { storageKey: relativeKey };
}

export async function readComplianceFile(storageKey: string): Promise<Buffer> {
  const root = getComplianceStorageRoot();
  const fullPath = resolveSafeStoragePath(root, storageKey);
  return fs.readFile(fullPath);
}

export function resolveSafeStoragePath(root: string, storageKey: string): string {
  if (!storageKey || storageKey.includes("..") || path.isAbsolute(storageKey)) {
    throw new ComplianceFileValidationError(
      "Invalid compliance storage key",
      400,
      "INVALID_STORAGE_KEY"
    );
  }
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, storageKey);
  if (
    !target.toLowerCase().startsWith(resolvedRoot.toLowerCase() + path.sep)
  ) {
    throw new ComplianceFileValidationError(
      "Path traversal attempt blocked",
      400,
      "PATH_TRAVERSAL_BLOCKED"
    );
  }
  return target;
}
