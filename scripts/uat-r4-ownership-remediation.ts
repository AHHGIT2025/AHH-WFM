import fs from "fs";
import os from "os";
import path from "path";
import { prisma } from "@ahh-wfm/database";
import {
  DEFAULT_ALLOWED_UAT_DATABASES,
  executeOwnershipRemediation,
  OwnershipManifest,
} from "../apps/web/lib/server/uat-r4-ownership-runner";

const REQUIRED_UAT_HOSTNAME = "AHH-WFM-SERV";

async function main() {
  const args = process.argv.slice(2);
  const manifestIdx = args.indexOf("--manifest");
  const confirmed = args.includes("--confirm-approved-execution");

  const currentHost = (process.env.COMPUTERNAME || os.hostname() || "").trim().toUpperCase();
  if (currentHost !== REQUIRED_UAT_HOSTNAME) {
    console.error(
      `BLOCKED [SERVER_IDENTITY_FAILED]: Host '${currentHost}' is not authorized UAT server '${REQUIRED_UAT_HOSTNAME}'.`
    );
    process.exit(1);
  }

  if (manifestIdx === -1 || !args[manifestIdx + 1]) {
    console.error("BLOCKED: Missing --manifest <path-to-approved-manifest.json>");
    process.exit(1);
  }
  if (!confirmed) {
    console.error("BLOCKED: Explicit --confirm-approved-execution flag is required.");
    process.exit(1);
  }

  const manifestPath = path.resolve(args[manifestIdx + 1]);
  if (!fs.existsSync(manifestPath)) {
    console.error(`BLOCKED: Manifest file not found: ${manifestPath}`);
    process.exit(1);
  }

  const manifest: OwnershipManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const result = await executeOwnershipRemediation(prisma, manifest, {
    allowedDatabases: DEFAULT_ALLOWED_UAT_DATABASES,
  });
  console.log("OWNERSHIP REMEDIATION COMMITTED:", JSON.stringify(result));
}

main()
  .catch((err) => {
    console.error("OWNERSHIP REMEDIATION ROLLED BACK:", err?.message || err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
