import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { basename } from "node:path";
import { importCobertura } from "./cobertura.js";
import { importJunit } from "./junit.js";
import { importContextSchema, type ConventionalEvidence } from "./model.js";
import { UnsupportedEvidenceError } from "./xml.js";

export async function importConventionalEvidence(
  format: "junit" | "cobertura",
  input: string,
  contextInput: unknown,
  now = new Date(),
): Promise<ConventionalEvidence> {
  const context = importContextSchema.parse(contextInput);
  if (Date.parse(context.run.completedAt) > now.getTime())
    throw new Error("Run completion is in the future");
  const ageSeconds =
    (now.getTime() - Date.parse(context.run.completedAt)) / 1000;
  const result: ConventionalEvidence = {
    schemaVersion: 1,
    id: context.id,
    label: context.label,
    format,
    subject: context.subject,
    run: context.run,
    scope: context.scope,
    source: { name: basename(input), uri: context.sourceUri, sha256: null },
    observedAt: now.toISOString(),
    freshness: {
      status: ageSeconds > context.maxAgeSeconds ? "stale" : "fresh",
      ageSeconds,
      maxAgeSeconds: context.maxAgeSeconds,
    },
    validity: "valid",
    usable: false,
    issues: [],
    measurement: null,
  };
  let file;
  try {
    file = await open(input, constants.O_RDONLY | constants.O_NONBLOCK);
    const before = await file.stat();
    if (!before.isFile() || before.size > 16777216)
      throw new Error(
        "Evidence input must be a regular file of at most 16 MiB",
      );
    const bounded = Buffer.alloc(before.size + 1);
    let bytesRead = 0;
    while (bytesRead < bounded.length) {
      const chunk = await file.read(
        bounded,
        bytesRead,
        bounded.length - bytesRead,
      );
      if (chunk.bytesRead === 0) break;
      bytesRead += chunk.bytesRead;
    }
    const buffer = bounded.subarray(0, bytesRead);
    const after = await file.stat();
    if (
      bytesRead !== before.size ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs
    )
      throw new Error("Evidence input changed during import");
    result.source.sha256 = createHash("sha256").update(buffer).digest("hex");
    if (before.mtimeMs < Date.parse(context.run.startedAt)) {
      result.validity = "pre-existing";
      result.issues.push("Evidence file predates the declared run");
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    if (!text.trim()) {
      result.validity = "empty";
      result.issues.push("Evidence input is empty");
    } else {
      result.measurement =
        format === "junit" ? importJunit(text) : importCobertura(text);
      const count =
        result.measurement.kind === "tests"
          ? result.measurement.counts.total
          : result.measurement.lineCoverage.total;
      if (count === 0) {
        result.validity = "empty";
        result.issues.push("Evidence contains no measured tests or lines");
      }
    }
  } catch (error) {
    result.validity =
      error instanceof UnsupportedEvidenceError
        ? "unsupported"
        : (error as NodeJS.ErrnoException).code === "ENOENT"
          ? "missing"
          : "malformed";
    result.issues.push(error instanceof Error ? error.message : String(error));
  } finally {
    await file?.close();
  }
  if (result.freshness.status === "stale")
    result.issues.push("Evidence exceeds its freshness window");
  result.usable =
    result.validity === "valid" && result.freshness.status === "fresh";
  return result;
}
