import fs from "fs";
import path from "path";
import { prisma } from "@ahh-wfm/database";
import {
  executeOwnershipRemediation,
  OwnershipManifest,
} from "../apps/web/lib/server/uat-r4-ownership-runner";

async function main() {
  const args = process.argv.slice(2);
  const manifestIdx = args.indexOf("--manifest");
  const confirmed = args.includes("--confirm-approved-execution");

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
  const result = await executeOwnershipRemediation(prisma, manifest);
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
