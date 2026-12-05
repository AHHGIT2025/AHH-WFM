const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  syncGeneratedClient,
  computeSha256
} = require("../../packages/database/scripts/copy-generated-client.js");
const {
  extractConfigDirname,
  hasStaleStagingReference,
  scanNextBuildArtifacts,
  verifyPrismaEngineIntegrity
} = require("../../scripts/verify-prisma-engine.js");

const REPO_ROOT = path.resolve(__dirname, "../..");

function createMockGeneratedClientDir(dir, { includeWinDll = true, includeLinuxEngine = false, dllBytes = "MOCK-WINDOWS-DLL-BYTES-V522", dirnameValue = "D:\\Apps\\AHH-WFM\\dev\\packages\\database\\src\\generated\\client" } = {}) {
  fs.mkdirSync(path.join(dir, "runtime"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "index.js"),
    `const config = {};\nconfig.dirname = ${JSON.stringify(dirnameValue)};\nclass PrismaClient { constructor() {} }\nmodule.exports = { PrismaClient, Prisma: {} };\n`,
    "utf8"
  );
  fs.writeFileSync(path.join(dir, "index.d.ts"), "export class PrismaClient {}\n", "utf8");
  fs.writeFileSync(path.join(dir, "default.js"), "module.exports = require('./index.js');\n", "utf8");
  fs.writeFileSync(path.join(dir, "default.d.ts"), "export * from './index';\n", "utf8");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: ".prisma/client" }), "utf8");
  fs.writeFileSync(path.join(dir, "schema.prisma"), "datasource db { provider = \"mysql\" }\n", "utf8");
  fs.writeFileSync(path.join(dir, "runtime", "library.js"), "module.exports = {};\n", "utf8");

  if (includeWinDll) {
    fs.writeFileSync(path.join(dir, "query_engine-windows.dll.node"), dllBytes);
  }
  if (includeLinuxEngine) {
    fs.writeFileSync(path.join(dir, "libquery_engine-debian-openssl-3.0.x.so.node"), dllBytes);
  }
}

describe("Gate 2: Prisma Engine Packaging, Path Integrity, Next.js Externalization & Staged Deploy", () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ahh-wfm-gate2-"));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  test("1. copy-generated-client fails closed when Windows query_engine-windows.dll.node is missing", () => {
    const srcDir = path.join(tmpRoot, "src", "generated", "client");
    const dstDir = path.join(tmpRoot, "dist", "generated", "client");
    createMockGeneratedClientDir(srcDir, { includeWinDll: false });

    expect(() =>
      syncGeneratedClient({ srcDir, dstDir, label: "test-missing-win-dll", silent: true, platform: "win32" })
    ).toThrow(/query_engine-windows\.dll\.node.*missing/i);
  });

  test("2. copy-generated-client fails closed when Prisma query engine binary is empty (0 bytes)", () => {
    const srcDir = path.join(tmpRoot, "src", "generated", "client");
    const dstDir = path.join(tmpRoot, "dist", "generated", "client");
    createMockGeneratedClientDir(srcDir, { includeWinDll: true, dllBytes: "" });

    expect(() =>
      syncGeneratedClient({ srcDir, dstDir, label: "test-empty-dll", silent: true, platform: "win32" })
    ).toThrow(/empty \(0 bytes\)/i);
  });

  test("3. copy-generated-client copies and SHA-256 verifies Windows query_engine-windows.dll.node", () => {
    const srcDir = path.join(tmpRoot, "src", "generated", "client");
    const dstDir = path.join(tmpRoot, "dist", "generated", "client");
    createMockGeneratedClientDir(srcDir, { includeWinDll: true });

    const res = syncGeneratedClient({ srcDir, dstDir, label: "test-valid-win-dll", silent: true, platform: "win32" });
    expect(res.engineFiles).toEqual(["query_engine-windows.dll.node"]);
    expect(computeSha256(path.join(dstDir, "query_engine-windows.dll.node"))).toBe(
      computeSha256(path.join(srcDir, "query_engine-windows.dll.node"))
    );
  });

  test("4. verify-prisma-engine detects stale fm1a-5bac68d9 / staging path in config.dirname", () => {
    const srcDir = path.join(tmpRoot, "packages", "database", "src", "generated", "client");
    const distDir = path.join(tmpRoot, "packages", "database", "dist", "generated", "client");
    const staleDir = "D:\\Apps\\AHH-WFM\\staging\\fm1a-5bac68d9\\packages\\database\\src\\generated\\client";
    createMockGeneratedClientDir(srcDir, { includeWinDll: true, dirnameValue: staleDir });
    createMockGeneratedClientDir(distDir, { includeWinDll: true, dirnameValue: staleDir });

    expect(extractConfigDirname(path.join(srcDir, "index.js"))).toBe(staleDir);
    expect(hasStaleStagingReference(staleDir)).toBe(true);

    const report = verifyPrismaEngineIntegrity({
      repoRoot: tmpRoot,
      platform: "win32",
      allowStagingDirname: false
    });
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => /Stale staging path detected/i.test(e))).toBe(true);
  });

  test("5. verify-prisma-engine detects source/dist engine SHA-256 mismatch", () => {
    const srcDir = path.join(tmpRoot, "packages", "database", "src", "generated", "client");
    const distDir = path.join(tmpRoot, "packages", "database", "dist", "generated", "client");
    createMockGeneratedClientDir(srcDir, { includeWinDll: true, dllBytes: "ENGINE-A" });
    createMockGeneratedClientDir(distDir, { includeWinDll: true, dllBytes: "ENGINE-B" });

    const report = verifyPrismaEngineIntegrity({
      repoRoot: tmpRoot,
      platform: "win32",
      allowStagingDirname: false
    });
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => /SHA-256 mismatch/i.test(e))).toBe(true);
  });

  test("6. post-build .next portability gate rejects leaked staging paths and passes on clean artifacts", () => {
    const cleanNext = path.join(tmpRoot, "clean-next");
    fs.mkdirSync(path.join(cleanNext, "server", "chunks"), { recursive: true });
    fs.writeFileSync(path.join(cleanNext, "BUILD_ID"), "build-r4-clean", "utf8");
    fs.writeFileSync(path.join(cleanNext, "server", "chunks", "route.js"), "const db = require('@ahh-wfm/database');\n", "utf8");

    const cleanRes = scanNextBuildArtifacts(cleanNext);
    expect(cleanRes.ok).toBe(true);
    expect(cleanRes.buildId).toBe("build-r4-clean");
    expect(cleanRes.scannedFiles).toBe(1);

    const pollutedNext = path.join(tmpRoot, "polluted-next");
    fs.mkdirSync(path.join(pollutedNext, "server", "chunks"), { recursive: true });
    fs.writeFileSync(path.join(pollutedNext, "BUILD_ID"), "build-r4-polluted", "utf8");
    fs.writeFileSync(
      path.join(pollutedNext, "server", "chunks", "route.js"),
      "const engineDir = 'D:\\\\Apps\\\\AHH-WFM\\\\staging\\\\fm1a-5bac68d9\\\\packages\\\\database';\n",
      "utf8"
    );

    const pollutedRes = scanNextBuildArtifacts(pollutedNext);
    expect(pollutedRes.ok).toBe(false);
    expect(pollutedRes.errors.some((e) => /Stale staging path reference leaked/i.test(e))).toBe(true);
  });

  test("7. runtime engine initialization resolves co-located engine binary relative to __dirname with zero DB writes", () => {
    const srcDir = path.join(tmpRoot, "packages", "database", "src", "generated", "client");
    const distDir = path.join(tmpRoot, "packages", "database", "dist", "generated", "client");
    const isWin = process.platform === "win32";
    createMockGeneratedClientDir(srcDir, { includeWinDll: isWin, includeLinuxEngine: !isWin });
    createMockGeneratedClientDir(distDir, { includeWinDll: isWin, includeLinuxEngine: !isWin });

    // Create a compiled CJS dist/index.js mirroring packages/database/src/index.ts behavior
    const distIndexPath = path.join(tmpRoot, "packages", "database", "dist", "index.js");
    fs.writeFileSync(
      distIndexPath,
      `const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("./generated/client/index.js");
function resolveLocalQueryEngineLibrary(baseDir = __dirname) {
  const clientDir = path.join(baseDir, "generated", "client");
  const entries = fs.readdirSync(clientDir);
  const hit = entries.find((n) => n.endsWith(".node"));
  if (hit) {
    const full = path.join(clientDir, hit);
    process.env.PRISMA_QUERY_ENGINE_LIBRARY = full;
    return full;
  }
  return null;
}
resolveLocalQueryEngineLibrary(__dirname);
exports.resolveLocalQueryEngineLibrary = resolveLocalQueryEngineLibrary;
exports.prisma = new PrismaClient();
`,
      "utf8"
    );

    const report = verifyPrismaEngineIntegrity({
      repoRoot: tmpRoot,
      platform: process.platform,
      allowStagingDirname: false,
      checkRuntime: true
    });
    expect(report.ok).toBe(true);
    expect(report.runtime.resolvedEngine).toContain(path.join("packages", "database", "dist", "generated", "client"));
  });

  test("8. apps/web/next.config.js externalizes @ahh-wfm/database & @prisma/client on server builds only, and package.json declares @ahh-wfm/database", () => {
    const nextConfig = require(path.join(REPO_ROOT, "apps", "web", "next.config.js"));
    expect(nextConfig.experimental.serverComponentsExternalPackages).toEqual(
      expect.arrayContaining(["@prisma/client", "@ahh-wfm/database"])
    );

    const serverCfg = nextConfig.webpack({ externals: [] }, { isServer: true });
    expect(serverCfg.externals).toEqual(expect.arrayContaining(["@ahh-wfm/database", "@prisma/client"]));

    const clientCfg = nextConfig.webpack({ externals: [] }, { isServer: false });
    expect(clientCfg.externals).toEqual([]);

    const webPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "apps", "web", "package.json"), "utf8"));
    expect(webPkg.dependencies["@ahh-wfm/database"]).toBe("*");
  });

  test("9. R4 Opportunities Table-view accessible button fix is preserved", () => {
    const oppPage = fs.readFileSync(
      path.join(REPO_ROOT, "apps", "web", "app", "commercial", "opportunities", "page.tsx"),
      "utf8"
    );
    expect(oppPage).toMatch(/<button\s+type="button"\s+onClick=\{\(\) => setDetailCase\(c\)\}/);
    expect(oppPage).toContain('role="dialog" aria-label="Opportunity Details"');
  });

  test("10. deploy-web-staged.ps1 validates staging artifacts BEFORE stopping Web, implements zero-rebuild rollback, and verifies port-PID ownership", () => {
    const script = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "deploy-web-staged.ps1"),
      "utf8"
    );

    const mainStart = script.indexOf("# PHASE 1: READ-ONLY PREFLIGHT");
    expect(mainStart).toBeGreaterThan(-1);
    const mainFlow = script.slice(mainStart);

    const stagingGateIdx = mainFlow.indexOf("STAGING_BUILD_VERIFIED");
    const pm2StopIdx = mainFlow.indexOf('Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("stop", $Pm2ProcessName)');
    expect(stagingGateIdx).toBeGreaterThan(-1);
    expect(pm2StopIdx).toBeGreaterThan(stagingGateIdx);

    // Zero-rebuild rollback: rollback function must not call npm run build
    const rollbackStart = script.indexOf("function Invoke-ZeroRebuildRollback");
    const rollbackEnd = script.indexOf("$baselineOtherProcesses = @{}");
    const rollbackBody = script.slice(rollbackStart, rollbackEnd);
    expect(rollbackBody).toContain("ROLLBACK_COMPLETE");
    expect(rollbackBody).not.toMatch(/npm\s+run\s+build/i);

    // Port-PID ownership & safe parse-pm2-jlist.js parsing (no raw pm2 jlist | ConvertFrom-Json, no pm2 restart all)
    expect(script).toContain("parse-pm2-jlist.js");
    expect(script).not.toMatch(/pm2\s+jlist\s*\|\s*ConvertFrom-Json/i);
    expect(script).toContain("Get-NetTCPConnection -LocalPort $HealthPort -State Listen");
    expect(script).toContain("Get-DescendantPids");
    expect(script).toContain("stagedEngineSha256 -ne $liveEngineSha256");
    expect(script).not.toMatch(/pm2\s+restart\s+all/i);
  });

  test("11. parse-pm2-jlist.js handles case-variant duplicate keys (username + USERNAME) and strips all PM2 environment secrets", () => {
    const { parsePm2Jlist } = require(path.join(REPO_ROOT, "scripts", "deploy", "parse-pm2-jlist.js"));
    const rawPm2Json = JSON.stringify([
      {
        name: "ahh-wfm-web-dev",
        pid: 4242,
        pm_id: 0,
        pm2_env: {
          status: "online",
          restart_time: 3,
          pm_uptime: 1730000000000,
          pm_cwd: "D:\\Apps\\AHH-WFM\\dev",
          pm_exec_path: "D:\\Apps\\AHH-WFM\\dev\\start-web-dev.js",
          env: {
            username: "svc_wfm",
            USERNAME: "AHH-WFM-SERV$",
            DATABASE_URL: "mysql://user:super-secret-password@127.0.0.1:3306/wfm",
            NEXTAUTH_SECRET: "ultra-secret-token-value"
          }
        }
      },
      {
        name: "ahh-wfm-mobile-dev",
        pid: 5151,
        pm_id: 1,
        pm2_env: {
          status: "online",
          restart_time: 1,
          pm_uptime: 1730000000001,
          pm_cwd: "D:\\Apps\\AHH-WFM\\dev",
          pm_exec_path: "D:\\Apps\\AHH-WFM\\dev\\node_modules\\next\\dist\\bin\\next",
          env: {
            username: "svc_wfm",
            USERNAME: "AHH-WFM-SERV$"
          }
        }
      }
    ]);

    const parsed = parsePm2Jlist(rawPm2Json);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      name: "ahh-wfm-web-dev",
      pid: 4242,
      pm_id: 0,
      status: "online",
      restart_time: 3,
      pm_uptime: 1730000000000,
      pm_cwd: "D:\\Apps\\AHH-WFM\\dev",
      pm_exec_path: "D:\\Apps\\AHH-WFM\\dev\\start-web-dev.js"
    });

    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain("DATABASE_URL");
    expect(serialized).not.toContain("super-secret-password");
    expect(serialized).not.toContain("NEXTAUTH_SECRET");
    expect(serialized).not.toContain("ultra-secret-token-value");
    expect(serialized).not.toContain("username");
    expect(serialized).not.toContain("USERNAME");
  });

  test("12. apps/web/package.json dependencies match root package-lock.json packages['apps/web'].dependencies", () => {
    const webPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "apps", "web", "package.json"), "utf8"));
    const rootLock = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package-lock.json"), "utf8"));
    expect(rootLock.packages["apps/web"].dependencies).toEqual(webPkg.dependencies);
    expect(rootLock.packages["node_modules/@ahh-wfm/database"]).toEqual({
      resolved: "packages/database",
      link: true
    });
  });

  test("13. deploy-web-staged.ps1 is pure 7-bit ASCII (Windows PowerShell 5.1 safe), has balanced braces, and isolates SkipLiveCutover via if/else inside try/catch/finally", () => {
    const ps1Path = path.join(REPO_ROOT, "scripts", "deploy", "deploy-web-staged.ps1");
    const rawBuf = fs.readFileSync(ps1Path);
    const nonAsciiByteIndex = rawBuf.findIndex((b) => b >= 0x80);
    expect(nonAsciiByteIndex).toBe(-1);

    const text = rawBuf.toString("ascii");
    let depth = 0;
    let inDouble = false;
    let inSingle = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const prev = i > 0 ? text[i - 1] : "";
      if (ch === "#" && !inDouble && !inSingle) {
        while (i < text.length && text[i] !== "\n") i++;
        continue;
      }
      if (ch === '"' && !inSingle && prev !== "`") {
        inDouble = !inDouble;
        continue;
      }
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
        continue;
      }
      if (!inDouble && !inSingle) {
        if (ch === "{") depth++;
        if (ch === "}") depth--;
        expect(depth).toBeGreaterThanOrEqual(0);
      }
    }
    expect(inDouble).toBe(false);
    expect(inSingle).toBe(false);
    expect(depth).toBe(0);

    // SkipLiveCutover must branch via if/else (never exit inside try skipping cutover cleanly) and keep try/catch/finally intact
    expect(text).toMatch(/if\s*\(\$SkipLiveCutover\)\s*\{[\s\S]*?\}\s*else\s*\{/);
    expect(text).toMatch(/\}\s*catch\s*\{[\s\S]*?\}\s*finally\s*\{/);
  });

  test("14. simulate-staged-deploy-local.ps1 is pure 7-bit ASCII, blocks execution on SERVER host, and verifies all 3 Gate 2C-C scenarios", () => {
    const simPath = path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1");
    const rawBuf = fs.readFileSync(simPath);
    expect(rawBuf.findIndex((b) => b >= 0x80)).toBe(-1);

    const text = rawBuf.toString("ascii");
    expect(text).toContain('if ($env:COMPUTERNAME -ieq "AHH-WFM-SERV")');
    expect(text).toContain("STAGING_BUILD_VERIFIED");
    expect(text).toContain("STAGING_FAILED_LIVE_UNTOUCHED");
    expect(text).toContain("ROLLBACK_COMPLETE");
    expect(text).toContain('"username": "svc_wfm"');
    expect(text).toContain('"USERNAME": "SIM-HOST$"');
    expect(text).not.toContain("10.10.50.24");
  });

  test("15. P0 regression: deploy-web-staged.ps1 never calls terminating Write-Error under ErrorActionPreference=Stop, preserves originalError, and verifies pre-cutover snapshot before PM2 stop", () => {
    const script = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "deploy-web-staged.ps1"),
      "utf8"
    );
    // P0 defect guard: Write-Error under $ErrorActionPreference = "Stop" would abort catch before Invoke-ZeroRebuildRollback
    expect(script).not.toMatch(/\bWrite-Error\b/i);
    expect(script).toContain('[Console]::Error.WriteLine("Deployment error: $errMsg")');
    expect(script).toContain("Invoke-ZeroRebuildRollback -BaselineOtherProcesses $baselineOtherProcesses -OriginalError $errMsg");
    expect(script).toContain('Save-Manifest -Status "ROLLBACK_FAILED" -ErrorMessage $combinedErr -OriginalError $OriginalError');

    // Pre-cutover snapshot SHA-256 verification must precede pm2 stop
    const snapVerifyIdx = script.indexOf("$manifest.snapshotVerified = $true");
    const cutoverCheckIdx = script.indexOf("if (-not $manifest.snapshotVerified)");
    const mainStopIdx = script.indexOf('Invoke-CheckedCommand -FilePath "pm2" -ArgumentList @("stop", $Pm2ProcessName)', cutoverCheckIdx);
    expect(snapVerifyIdx).toBeGreaterThan(-1);
    expect(cutoverCheckIdx).toBeGreaterThan(snapVerifyIdx);
    expect(mainStopIdx).toBeGreaterThan(cutoverCheckIdx);
  });

  test("16. simulate-staged-deploy-local.ps1 enforces exclusive shim resolution, free-port & PID ownership, disposable sandbox path guard, and full env var restoration", () => {
    const sim = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1"),
      "utf8"
    );
    expect(sim).toContain("Apps\\\\AHH-WFM");
    expect(sim).toContain("Get-Command $tool -ErrorAction Stop");
    expect(sim).toContain("Simulation port $SimPort is already in use");
    expect(sim).toContain("[int]$_.OwningProcess -eq [int]$simServerProc.Id");
    expect(sim).toContain('[System.Environment]::SetEnvironmentVariable($v, $savedEnv[$v], "Process")');
    expect(sim).toContain("pm2 restart all was NEVER invoked");
  });

  test("17. simulate-staged-deploy-local.ps1 creates .gitignore via Invoke-SimFixtureGit before baseline commit AND real Git fixture seeding produces empty git status --porcelain", () => {
    const { execFileSync } = require("child_process");
    const sim = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1"),
      "utf8"
    );
    const gitignoreIdx = sim.indexOf('Set-Content -Path (Join-Path $liveRepo ".gitignore")');
    const baselineCommitIdx = sim.indexOf('Invoke-SimFixtureGit "commit baseline"');
    const porcelainCheckIdx = sim.indexOf("git -C $liveRepo status --porcelain");
    expect(gitignoreIdx).toBeGreaterThan(-1);
    expect(baselineCommitIdx).toBeGreaterThan(gitignoreIdx);
    expect(porcelainCheckIdx).toBeGreaterThan(baselineCommitIdx);

    // Executable behavioral verification of the exact .gitignore rules in a real Git repo
    const originDir = path.join(tmpRoot, "origin.git");
    const liveDir = path.join(tmpRoot, "live");
    execFileSync("git", ["init", "--bare", originDir], { stdio: "pipe" });
    execFileSync("git", ["clone", originDir, liveDir], { stdio: "pipe" });
    execFileSync("git", ["-C", liveDir, "config", "user.email", "sim@ahh.local"], { stdio: "pipe" });
    execFileSync("git", ["-C", liveDir, "config", "user.name", "AHH Sim"], { stdio: "pipe" });
    fs.writeFileSync(
      path.join(liveDir, ".gitignore"),
      "apps/web/.next/\npackages/database/dist/\npackages/database/src/generated/\n",
      "ascii"
    );
    execFileSync("git", ["-C", liveDir, "add", ".gitignore"], { stdio: "pipe" });
    execFileSync("git", ["-C", liveDir, "commit", "-m", "sim: baseline"], { stdio: "pipe" });

    // Seed all ignored runtime artifacts and verify git status --porcelain is empty
    fs.mkdirSync(path.join(liveDir, "apps", "web", ".next", "server", "chunks"), { recursive: true });
    fs.mkdirSync(path.join(liveDir, "packages", "database", "dist", "generated", "client"), { recursive: true });
    fs.mkdirSync(path.join(liveDir, "packages", "database", "src", "generated", "client"), { recursive: true });
    fs.writeFileSync(path.join(liveDir, "apps", "web", ".next", "BUILD_ID"), "baseline-001");
    fs.writeFileSync(path.join(liveDir, "packages", "database", "dist", "index.js"), "module.exports = {};");
    fs.writeFileSync(path.join(liveDir, "packages", "database", "src", "generated", "client", "index.js"), "module.exports = {};");

    const porcelain = execFileSync("git", ["-C", liveDir, "status", "--porcelain"], { encoding: "utf8" }).trim();
    expect(porcelain).toBe("");
  });

  test("18. deploy-web-staged.ps1 returns flat int[] from Get-DescendantPids (no unary comma nesting), validates complete .next SHA-256 in snapshot & rollback, and simulation exercises real Get-DescendantPids", () => {
    const script = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "deploy-web-staged.ps1"),
      "utf8"
    );
    // Flat int[] safety: NO unary comma nesting (`return , `), explicit [int[]]$allowedPids + -contains
    expect(script).toContain("return $pidList.ToArray()");
    expect(script).not.toMatch(/return\s*,\s*\$pidList/);
    expect(script).toContain("[int[]]$allowedPids = @(Get-DescendantPids -RootPid ([int]$webProc.pid))");
    expect(script).toContain("$allowedPids -contains ([int]$_.OwningProcess)");
    expect(script).not.toContain("$allowedPids.Contains(");

    // Complete file-inventory SHA-256 verification in both Phase 1 snapshot and Invoke-ZeroRebuildRollback
    expect(script).toContain("function Get-DirectoryHashManifest");
    expect(script).toContain("function Assert-DirectoryMatchesManifest");
    expect(script).toContain('Assert-DirectoryMatchesManifest -RootDir $snapshotDir -ExpectedManifest $liveNextManifest -Label "pre-cutover .next snapshot"');
    expect(script).toContain('Assert-DirectoryMatchesManifest -RootDir $liveNextDir -ExpectedManifest $liveNextManifest -Label "post-rollback .next"');
    expect(script).toContain("pre-cutover-hashes-$shortBaseline-$timestamp.json");

    // Simulation harness must extract & execute the real Get-DescendantPids function on single-PID and parent-child trees
    const sim = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1"),
      "utf8"
    );
    expect(sim).toContain('$n.Name -eq "Get-DescendantPids"');
    expect(sim).toContain("[int[]]$singlePids = @(Get-DescendantPids -RootPid ([int]$simServerProc.Id))");
    expect(sim).toContain("[int[]]$parentChildPids = @(Get-DescendantPids -RootPid ([int]$PID))");
  });

  test("19. Executable: embedded sim-http-server.js handles /__sim_identity nonce+PID, 200/401/500 mode transitions, and EADDRINUSE fail-fast", async () => {
    const http = require("http");
    const net = require("net");
    const { spawn, spawnSync } = require("child_process");

    const sim = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1"),
      "utf8"
    );
    const match = sim.match(/function New-MockWebServerScript[\s\S]*?\$code = @'\r?\n([\s\S]*?)\r?\n'@/);
    expect(match).not.toBeNull();
    const serverPath = path.join(tmpRoot, "sim-http-server.js");
    const modeFile = path.join(tmpRoot, "http-mode.txt");
    fs.writeFileSync(serverPath, match[1], "utf8");
    fs.writeFileSync(modeFile, "HEALTHY", "utf8");

    // Acquire a free ephemeral loopback port
    const freePort = await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.listen(0, "127.0.0.1", () => {
        const p = probe.address().port;
        probe.close(() => resolve(p));
      });
      probe.on("error", reject);
    });

    const nonce = "gate2cc-nonce-test-987654";
    const child = spawn(process.execPath, [serverPath, String(freePort), modeFile, nonce], {
      stdio: ["ignore", "pipe", "pipe"]
    });

    const httpGet = (urlPath) =>
      new Promise((resolve, reject) => {
        http.get({ host: "127.0.0.1", port: freePort, path: urlPath }, (res) => {
          let body = "";
          res.on("data", (d) => (body += d));
          res.on("end", () => resolve({ status: res.statusCode, body }));
        }).on("error", reject);
      });

    try {
      const readyLine = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for SIM_SERVER_READY")), 5000);
        let buf = "";
        child.stdout.on("data", (chunk) => {
          buf += chunk.toString("utf8");
          if (buf.includes("SIM_SERVER_READY:")) {
            clearTimeout(timer);
            resolve(buf.trim());
          }
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`Mock server exited early with code ${code}`));
        });
      });
      expect(readyLine).toContain(`SIM_SERVER_READY:${freePort}:PID=${child.pid}`);

      const idRes = await httpGet("/__sim_identity");
      expect(idRes.status).toBe(200);
      expect(JSON.parse(idRes.body)).toEqual({ pid: child.pid, port: freePort, nonce });

      expect((await httpGet("/login")).status).toBe(200);
      expect((await httpGet("/api/v1/commercial/opportunities")).status).toBe(401);

      fs.writeFileSync(modeFile, "FAIL_CUTOVER", "utf8");
      expect((await httpGet("/login")).status).toBe(500);

      fs.writeFileSync(modeFile, "HEALTHY", "utf8");
      expect((await httpGet("/login")).status).toBe(200);

      // Port-already-occupied fail-fast check
      const dup = spawnSync(process.execPath, [serverPath, String(freePort), modeFile, "dup"], {
        encoding: "utf8",
        timeout: 5000
      });
      expect(dup.status).not.toBe(0);
      expect(dup.stderr).toContain("SIM_SERVER_ERROR:EADDRINUSE");
    } finally {
      child.kill("SIGKILL");
    }
  });

  test("20. Executable CLI: parse-pm2-jlist.js parses piped stdin with username+USERNAME duplicate keys and strips secrets", () => {
    const { spawnSync } = require("child_process");
    const parserPath = path.join(REPO_ROOT, "scripts", "deploy", "parse-pm2-jlist.js");
    const payload = JSON.stringify([
      {
        name: "ahh-wfm-web-dev",
        pid: 52016,
        pm_id: 0,
        pm2_env: {
          status: "online",
          restart_time: 1,
          pm_uptime: 1730000000000,
          pm_cwd: "D:\\Apps\\AHH-WFM\\dev",
          pm_exec_path: "D:\\Apps\\AHH-WFM\\dev\\start-web-dev.js",
          env: {
            username: "svc_wfm",
            USERNAME: "AHH-WFM-SERV$",
            DATABASE_URL: "mysql://secret@127.0.0.1/db",
            NEXTAUTH_SECRET: "do-not-leak"
          }
        }
      }
    ]);

    const res = spawnSync(process.execPath, [parserPath], { input: payload, encoding: "utf8" });
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out).toHaveLength(1);
    expect(out[0].pid).toBe(52016);
    expect(out[0].status).toBe("online");
    expect(res.stdout).not.toContain("DATABASE_URL");
    expect(res.stdout).not.toContain("do-not-leak");
    expect(res.stdout).not.toContain("USERNAME");
  });

  test("21. deploy-web-staged.ps1 uses Get-FileSha256Strict (-LiteralPath) with zero wildcard Get-FileHash -Path calls", () => {
    const script = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "deploy-web-staged.ps1"),
      "utf8"
    );
    expect(script).toContain("function Get-FileSha256Strict");
    expect(script).toContain("Get-FileHash -LiteralPath $FilePath -Algorithm SHA256 -ErrorAction Stop");
    expect(script).toContain("Test-Path -LiteralPath $FilePath -PathType Leaf");
    expect(script).toContain("$rawHash.Count -ne 1");
    expect(script).toContain('PSObject.Properties.Name -contains "Hash"');
    expect(script).toContain("^[A-Fa-f0-9]{64}$");
    expect(script).toContain("Resolve-Path -LiteralPath $RootDir");
    expect(script).toContain("Get-ChildItem -LiteralPath $resolvedRoot -Recurse -File");
    expect(script).not.toContain("Get-FileHash -Path");
  });

  test("22. Executable: literal bracketed/spaced/empty/decoy .next manifest integrity & fail-closed negative matrix", () => {
    const crypto = require("crypto");
    const sim = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "deploy", "simulate-staged-deploy-local.ps1"),
      "utf8"
    );
    expect(sim).toContain("LITERAL_PATH_HASH_REGRESSION_VERIFIED");
    expect(sim).toContain("[...nextauth]");
    expect(sim).toContain("[entityType]");
    expect(sim).toContain("page [id] chunk.js");
    expect(sim).toContain("empty.txt");
    expect(sim).toContain("decoy\\[a]\\route.js");

    const fixtureRoot = path.join(tmpRoot, "literal-next-fixture");
    const files = {
      "BUILD_ID": "baseline-001",
      "server/app/api/v1/commercial/opportunities/[id]/workflow/route.js": "id-route",
      "server/app/api/auth/[...nextauth]/route.js": "nextauth-route",
      "server/app/api/v1/settings/[entityType]/[id]/versions/[versionId]/route.js": "nested-route",
      "static/chunks/page [id] chunk.js": "spaced-bracket",
      "server/app/empty marker/empty.txt": "",
      "server/app/api/decoy/[a]/route.js": "literal-a",
      "server/app/api/decoy/a/route.js": "decoy-a"
    };
    const sha = (fp) => crypto.createHash("sha256").update(fs.readFileSync(fp)).digest("hex").toUpperCase();
    const manifest = {};
    for (const [rel, body] of Object.entries(files)) {
      const full = path.join(fixtureRoot, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, body, "ascii");
      manifest[rel] = sha(full);
    }
    expect(manifest["server/app/empty marker/empty.txt"]).toBe("E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855");
    expect(manifest["server/app/api/decoy/[a]/route.js"]).not.toBe(manifest["server/app/api/decoy/a/route.js"]);

    const verifyManifest = (rootDir, exp) => {
      const actual = {};
      const walk = (dir, base) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, ent.name);
          const rel = base ? `${base}/${ent.name}` : ent.name;
          if (ent.isDirectory()) walk(full, rel);
          else actual[rel] = sha(full);
        }
      };
      walk(rootDir, "");
      if (Object.keys(actual).length !== Object.keys(exp).length) throw new Error("COUNT_MISMATCH");
      for (const [k, v] of Object.entries(exp)) {
        if (!actual[k]) throw new Error(`MISSING:${k}`);
        if (actual[k] !== v) throw new Error(`HASH_MISMATCH:${k}`);
      }
    };
    expect(() => verifyManifest(fixtureRoot, manifest)).not.toThrow();
    expect(() => verifyManifest(fixtureRoot, { ...manifest, "extra.js": "0".repeat(64) })).toThrow("COUNT_MISMATCH");
    expect(() => verifyManifest(fixtureRoot, { ...manifest, "BUILD_ID": "F".repeat(64) })).toThrow("HASH_MISMATCH:BUILD_ID");
    expect(() => JSON.parse("{malformed-manifest")).toThrow();
  });
});
