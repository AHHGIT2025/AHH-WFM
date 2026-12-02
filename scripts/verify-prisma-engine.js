const fs = require("fs");
const path = require("path");
const {
  computeSha256,
  findPlatformQueryEngineFiles
} = require("../packages/database/scripts/copy-generated-client.js");

const STALE_PATH_PATTERNS = [
  /staging[\\/]/i,
  /fm1a-5bac68d9/i
];

function extractConfigDirname(indexJsPath) {
  if (!fs.existsSync(indexJsPath)) {
    return null;
  }
  const content = fs.readFileSync(indexJsPath, "utf8");
  const match = content.match(/config\.dirname\s*=\s*(["'`])((?:\\.|(?!\1).)*)\1/);
  if (!match) {
    return null;
  }
  return match[2].replace(/\\\\/g, "\\");
}

function hasStaleStagingReference(value) {
  if (!value || typeof value !== "string") return false;
  return STALE_PATH_PATTERNS.some((re) => re.test(value));
}

function verifyClientDir({ clientDir, label, platform = process.platform, allowStagingDirname = false, checkDirnameExists = false }) {
  const errors = [];
  const resolved = path.resolve(clientDir);

  if (!fs.existsSync(resolved)) {
    errors.push(`[${label}] Prisma Client directory does not exist: ${resolved}`);
    return { ok: false, errors, engines: {}, dirname: null };
  }

  const indexJs = path.join(resolved, "index.js");
  if (!fs.existsSync(indexJs)) {
    errors.push(`[${label}] Missing index.js in ${resolved}`);
  }

  const engineFiles = findPlatformQueryEngineFiles(resolved, platform);
  const engines = {};
  if (engineFiles.length === 0) {
    const expected = platform === "win32" ? "query_engine-windows.dll.node" : "libquery_engine-*.node";
    errors.push(`[${label}] Missing platform Prisma query engine binary (${expected}) in ${resolved}`);
  } else {
    for (const file of engineFiles) {
      const fullPath = path.join(resolved, file);
      const stat = fs.statSync(fullPath);
      if (stat.size <= 0) {
        errors.push(`[${label}] Empty (0-byte) Prisma query engine binary: ${fullPath}`);
      } else {
        engines[file] = {
          path: fullPath,
          size: stat.size,
          sha256: computeSha256(fullPath)
        };
      }
    }
  }

  const dirname = extractConfigDirname(indexJs);
  if (dirname) {
    if (!allowStagingDirname && hasStaleStagingReference(dirname)) {
      errors.push(`[${label}] Stale staging path detected in config.dirname: ${dirname}`);
    }
    if (checkDirnameExists && !fs.existsSync(dirname)) {
      errors.push(`[${label}] config.dirname does not exist on disk: ${dirname}`);
    }
  }

  return { ok: errors.length === 0, errors, engines, dirname };
}

function scanNextBuildArtifacts(nextDir) {
  const errors = [];
  const resolvedNext = path.resolve(nextDir);

  if (!fs.existsSync(resolvedNext)) {
    errors.push(`[next-artifacts] .next directory does not exist: ${resolvedNext}`);
    return { ok: false, errors, buildId: null, scannedFiles: 0 };
  }

  const buildIdPath = path.join(resolvedNext, "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    errors.push(`[next-artifacts] Missing BUILD_ID: ${buildIdPath}`);
    return { ok: false, errors, buildId: null, scannedFiles: 0 };
  }

  const buildId = fs.readFileSync(buildIdPath, "utf8").trim();
  if (!buildId) {
    errors.push(`[next-artifacts] Empty BUILD_ID in ${buildIdPath}`);
  }

  const serverDir = path.join(resolvedNext, "server");
  let scannedFiles = 0;
  if (!fs.existsSync(serverDir)) {
    errors.push(`[next-artifacts] Missing .next/server directory: ${serverDir}`);
    return { ok: false, errors, buildId, scannedFiles };
  }

  const stack = [serverDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && /\.(js|mjs|cjs|json)$/i.test(entry.name)) {
        scannedFiles++;
        const text = fs.readFileSync(fullPath, "utf8");
        if (hasStaleStagingReference(text)) {
          errors.push(
            `[next-artifacts] Stale staging path reference leaked into build output: ${path.relative(resolvedNext, fullPath)}`
          );
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, buildId, scannedFiles };
}

function verifyRuntimeInitialization(repoRoot) {
  const errors = [];
  const distIndex = path.join(path.resolve(repoRoot), "packages", "database", "dist", "index.js");
  if (!fs.existsSync(distIndex)) {
    errors.push(`[runtime-init] Missing compiled database entrypoint: ${distIndex}`);
    return { ok: false, errors, resolvedEngine: null };
  }

  const prevEnv = process.env.PRISMA_QUERY_ENGINE_LIBRARY;
  delete process.env.PRISMA_QUERY_ENGINE_LIBRARY;
  try {
    delete require.cache[require.resolve(distIndex)];
    const db = require(distIndex);
    if (!db || !db.prisma) {
      errors.push(`[runtime-init] Compiled database entrypoint did not export prisma client: ${distIndex}`);
    }
    const resolvedEngine =
      typeof db.resolveLocalQueryEngineLibrary === "function"
        ? db.resolveLocalQueryEngineLibrary(path.dirname(distIndex))
        : process.env.PRISMA_QUERY_ENGINE_LIBRARY || null;
    if (!resolvedEngine || !fs.existsSync(resolvedEngine)) {
      errors.push(`[runtime-init] Failed to resolve co-located query engine library from ${distIndex}`);
    }
    return { ok: errors.length === 0, errors, resolvedEngine };
  } catch (err) {
    errors.push(`[runtime-init] Exception loading ${distIndex}: ${err && err.message ? err.message : String(err)}`);
    return { ok: false, errors, resolvedEngine: null };
  } finally {
    if (prevEnv === undefined) {
      delete process.env.PRISMA_QUERY_ENGINE_LIBRARY;
    } else {
      process.env.PRISMA_QUERY_ENGINE_LIBRARY = prevEnv;
    }
  }
}

function verifyPrismaEngineIntegrity({
  repoRoot = process.cwd(),
  platform = process.platform,
  allowStagingDirname = false,
  checkDirnameExists = false,
  nextDir = null,
  checkRuntime = false
} = {}) {
  const root = path.resolve(repoRoot);
  const srcClientDir = path.join(root, "packages", "database", "src", "generated", "client");
  const distClientDir = path.join(root, "packages", "database", "dist", "generated", "client");

  const srcResult = verifyClientDir({
    clientDir: srcClientDir,
    label: "src/generated/client",
    platform,
    allowStagingDirname,
    checkDirnameExists
  });
  const distResult = verifyClientDir({
    clientDir: distClientDir,
    label: "dist/generated/client",
    platform,
    allowStagingDirname,
    checkDirnameExists
  });

  const errors = [...srcResult.errors, ...distResult.errors];

  // Cross-check SHA-256 parity between src and dist engine binaries
  for (const [engineName, srcMeta] of Object.entries(srcResult.engines)) {
    const distMeta = distResult.engines[engineName];
    if (!distMeta) {
      errors.push(`[parity] Engine "${engineName}" present in src/generated/client but missing in dist/generated/client`);
    } else if (distMeta.sha256 !== srcMeta.sha256) {
      errors.push(
        `[parity] SHA-256 mismatch for "${engineName}": src=${srcMeta.sha256}, dist=${distMeta.sha256}`
      );
    }
  }

  let nextResult = null;
  if (nextDir) {
    nextResult = scanNextBuildArtifacts(nextDir);
    errors.push(...nextResult.errors);
  }

  let runtimeResult = null;
  if (checkRuntime) {
    runtimeResult = verifyRuntimeInitialization(root);
    errors.push(...runtimeResult.errors);
  }

  return {
    ok: errors.length === 0,
    errors,
    src: srcResult,
    dist: distResult,
    next: nextResult,
    runtime: runtimeResult
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (prefix) => {
    const hit = args.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : null;
  };

  const repoRoot = getArg("--root=") || process.cwd();
  const platform = getArg("--platform=") || process.platform;
  const nextDir = getArg("--check-next=");
  const allowStagingDirname = args.includes("--allow-staging-dirname");
  const checkDirnameExists = args.includes("--check-dirname-exists");
  const checkRuntime = args.includes("--check-runtime");

  const report = verifyPrismaEngineIntegrity({
    repoRoot,
    platform,
    allowStagingDirname,
    checkDirnameExists,
    nextDir,
    checkRuntime
  });

  if (!report.ok) {
    console.error("[verify-prisma-engine] FAILED:");
    for (const err of report.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const engineSummary = Object.entries(report.dist.engines)
    .map(([name, meta]) => `${name} (${meta.sha256.slice(0, 12)}...)`)
    .join(", ");
  console.log(`[verify-prisma-engine] PASS — engines: ${engineSummary}`);
  if (report.next) {
    console.log(`[verify-prisma-engine] PASS — .next BUILD_ID=${report.next.buildId}, scanned=${report.next.scannedFiles} server files, 0 staging path leaks`);
  }
  if (report.runtime) {
    console.log(`[verify-prisma-engine] PASS — runtime init resolved engine: ${report.runtime.resolvedEngine}`);
  }
  process.exit(0);
}

module.exports = {
  extractConfigDirname,
  hasStaleStagingReference,
  verifyClientDir,
  scanNextBuildArtifacts,
  verifyRuntimeInitialization,
  verifyPrismaEngineIntegrity
};
