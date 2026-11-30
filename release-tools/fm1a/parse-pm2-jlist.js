#!/usr/bin/env node
"use strict";

/**
 * Hardened, case-sensitive PM2 `jlist` parser for Windows PowerShell 5.1 compatibility.
 * - Immune to PowerShell 5.1 ConvertFrom-Json duplicate-key crashes (`username` vs `USERNAME`).
 * - Handles PM2 CLI preamble/epilogue noise around the JSON array.
 * - Rejects empty input, malformed JSON, non-array payloads, missing process names,
 *   and duplicate PM2 process names.
 * - Never emits environment variables, passwords, tokens, or secrets.
 *
 * Exit codes:
 *   0 - Valid parsed process summary written to stdout as JSON array
 *   2 - Input framing or JSON syntax error
 *   3 - Schema or duplicate-process validation error
 */
const fs = require("fs");

function fail(code, message) {
  process.stderr.write(`PM2_PARSER_ERROR: ${message}\n`);
  process.exit(code);
}

const raw = fs.readFileSync(0, "utf8");
if (!raw || !raw.trim()) {
  fail(2, "Empty stdin received from pm2 jlist");
}

const endIdx = raw.lastIndexOf("]");
if (endIdx < 0) {
  fail(2, "Could not locate closing ']' in pm2 jlist output");
}

// Skip PM2 log prefixes like "[PM2] ..." by finding a '[' that parses as a JSON array
let list = null;
let lastParseErr = null;
let searchPos = 0;
while (searchPos <= endIdx) {
  const startIdx = raw.indexOf("[", searchPos);
  if (startIdx < 0 || startIdx > endIdx) break;
  const nextChar = raw.slice(startIdx + 1, endIdx + 1).trimStart()[0];
  if (nextChar === "{" || nextChar === "]") {
    try {
      const candidate = JSON.parse(raw.slice(startIdx, endIdx + 1));
      if (Array.isArray(candidate)) {
        list = candidate;
        break;
      }
    } catch (err) {
      lastParseErr = err;
    }
  }
  searchPos = startIdx + 1;
}

if (list === null) {
  fail(
    2,
    `JSON parse failed: ${
      lastParseErr && lastParseErr.message
        ? lastParseErr.message
        : "Could not locate valid JSON array in pm2 jlist output"
    }`
  );
}

if (!Array.isArray(list)) {
  fail(3, "Parsed PM2 payload root is not an array");
}

const seenNames = new Set();
const summary = [];

for (let i = 0; i < list.length; i++) {
  const proc = list[i];
  if (!proc || typeof proc !== "object") {
    fail(3, `PM2 entry at index ${i} is not an object`);
  }
  const name = typeof proc.name === "string" ? proc.name.trim() : "";
  if (!name) {
    fail(3, `PM2 entry at index ${i} has missing or empty process name`);
  }
  if (seenNames.has(name)) {
    fail(3, `Duplicate PM2 process name detected: '${name}'`);
  }
  seenNames.add(name);

  const env = proc.pm2_env && typeof proc.pm2_env === "object" ? proc.pm2_env : {};
  const status = typeof env.status === "string" && env.status.trim() ? env.status.trim() : "unknown";
  const pid = typeof proc.pid === "number" && Number.isFinite(proc.pid) ? proc.pid : 0;
  const restarts =
    typeof env.restart_time === "number" && Number.isFinite(env.restart_time)
      ? env.restart_time
      : 0;
  const pm2User =
    typeof env.username === "string" && env.username.trim()
      ? env.username.trim()
      : typeof env.USERNAME === "string" && env.USERNAME.trim()
      ? env.USERNAME.trim()
      : "";

  summary.push({ name, pid, status, restarts, pm2User });
}

process.stdout.write(JSON.stringify(summary));
