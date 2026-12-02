const fs = require("fs");

/**
 * Case-sensitive, secret-free parser for `pm2 jlist` JSON output.
 *
 * Windows PowerShell 5.1 `ConvertFrom-Json` fails when `pm2_env.env` contains
 * case-variant duplicate environment keys (e.g. `username` and `USERNAME`).
 * This helper parses JSON using V8's case-sensitive `JSON.parse`, strips all
 * environment variables/secrets (`pm2_env.env`), and emits only safe scalar
 * process metadata fields.
 */
function parsePm2Jlist(rawJson) {
  const trimmed = String(rawJson || "").trim();
  if (!trimmed) {
    throw new Error("Empty pm2 jlist input");
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`Invalid pm2 jlist JSON: ${err && err.message ? err.message : String(err)}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Expected pm2 jlist JSON root to be an array");
  }

  return parsed.map((proc) => {
    const envMeta = proc && typeof proc.pm2_env === "object" && proc.pm2_env !== null ? proc.pm2_env : {};
    return {
      name: typeof proc.name === "string" ? proc.name : "",
      pid: typeof proc.pid === "number" ? proc.pid : 0,
      pm_id: typeof proc.pm_id === "number" ? proc.pm_id : -1,
      status: typeof envMeta.status === "string" ? envMeta.status : "unknown",
      restart_time: typeof envMeta.restart_time === "number" ? envMeta.restart_time : 0,
      pm_uptime: typeof envMeta.pm_uptime === "number" ? envMeta.pm_uptime : 0,
      pm_cwd: typeof envMeta.pm_cwd === "string" ? envMeta.pm_cwd : "",
      pm_exec_path: typeof envMeta.pm_exec_path === "string" ? envMeta.pm_exec_path : ""
    };
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const inputArg = args.find((a) => a.startsWith("--input="));
  try {
    const raw = inputArg
      ? fs.readFileSync(inputArg.slice("--input=".length), "utf8")
      : fs.readFileSync(0, "utf8");
    const sanitized = parsePm2Jlist(raw);
    process.stdout.write(JSON.stringify(sanitized));
  } catch (err) {
    console.error(`[parse-pm2-jlist] ${err && err.message ? err.message : String(err)}`);
    process.exit(1);
  }
}

module.exports = {
  parsePm2Jlist
};
