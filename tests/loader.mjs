import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const srcRoot = path.resolve(import.meta.dirname, "../src");

function resolveTs(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, "index.ts"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }

  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return {
      shortCircuit: true,
      url: pathToFileURL(path.resolve(import.meta.dirname, "server-only-stub.mjs"))
        .href,
    };
  }

  if (specifier.startsWith("@/")) {
    const mapped = resolveTs(path.join(srcRoot, specifier.slice(2)));
    if (mapped) {
      return { shortCircuit: true, url: pathToFileURL(mapped).href };
    }
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL
  ) {
    const parentPath = new URL(context.parentURL).pathname;
    const mapped = resolveTs(path.resolve(path.dirname(parentPath), specifier));
    if (mapped) {
      return { shortCircuit: true, url: pathToFileURL(mapped).href };
    }
  }

  return nextResolve(specifier, context);
}
