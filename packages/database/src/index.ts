import fs from "fs";
import path from "path";
import { PrismaClient, Prisma } from "./generated/client/index.js";

function findCoLocatedQueryEngineLibrary(baseDir: string): string | null {
  const clientDir = path.join(baseDir, "generated", "client");
  if (!fs.existsSync(clientDir)) {
    return null;
  }

  if (process.platform === "win32") {
    const winEngine = path.join(clientDir, "query_engine-windows.dll.node");
    return fs.existsSync(winEngine) ? winEngine : null;
  }

  try {
    const entries = fs.readdirSync(clientDir);
    const engineFile = entries.find(
      (name) =>
        (name.startsWith("libquery_engine-") && name.endsWith(".node")) ||
        (name.startsWith("query_engine-") && name.endsWith(".node"))
    );
    return engineFile ? path.join(clientDir, engineFile) : null;
  } catch {
    return null;
  }
}

export function resolveLocalQueryEngineLibrary(baseDir: string = __dirname): string | null {
  const configured = process.env.PRISMA_QUERY_ENGINE_LIBRARY;
  if (configured && fs.existsSync(configured)) {
    return configured;
  }

  const coLocated = findCoLocatedQueryEngineLibrary(baseDir);
  if (coLocated) {
    process.env.PRISMA_QUERY_ENGINE_LIBRARY = coLocated;
    return coLocated;
  }

  return null;
}

resolveLocalQueryEngineLibrary(__dirname);

declare global {
  var prismaGlobal: PrismaClient | undefined;
}

export const prisma = globalThis.prismaGlobal ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.prismaGlobal = prisma;
}

export * from "./generated/client/index.js";
