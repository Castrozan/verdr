import { resolve } from "node:path";
import { importConventionalEvidence } from "../conventional/import.js";
import { readOverviewInput } from "./input.js";
import type { OverviewInput, OverviewManifest } from "./manifest.js";
import { evidenceFreshness, type OverviewEvidence } from "./model.js";
import { summarizeSuite } from "./suite.js";

function emptyEvidence(
  input: OverviewInput,
  manifest: OverviewManifest,
): OverviewEvidence {
  return {
    id: input.id,
    label: input.label,
    target: input.target,
    scope: input.scope,
    subject: { ...manifest.subject },
    run: null,
    source: null,
    detailsUri: null,
    category:
      input.format === "verdr"
        ? "artifact"
        : input.format === "junit"
          ? "tests"
          : input.format === "cobertura"
            ? "coverage"
            : input.category,
    validity: "valid",
    outcome: "unmeasured",
    usable: false,
    freshness: {
      status: "unknown",
      ageSeconds: null,
      maxAgeSeconds: input.maxAgeSeconds,
    },
    issues: [],
    measurement: null,
  };
}

export async function readEvidence(
  input: OverviewInput,
  manifest: OverviewManifest,
  basePath: string,
  now: Date,
) {
  const evidence = emptyEvidence(input, manifest);
  if (input.sourceUri) evidence.source = { uri: input.sourceUri, sha256: null };
  let details: unknown = null;
  if (
    input.format === "unmeasured" ||
    input.format === "unsupported" ||
    input.format === "missing" ||
    input.format === "malformed"
  ) {
    evidence.validity = input.format;
    evidence.issues.push(input.reason);
    return { evidence, details };
  }
  if (input.format === "verdr") {
    try {
      const source = await readOverviewInput(resolve(basePath, input.path));
      evidence.source!.sha256 = source.sha256;
      details = source.value;
      if (source.value === null) {
        evidence.validity = "empty";
        evidence.issues.push("Suite report is empty");
      } else {
        summarizeSuite(source.value, input, evidence, now);
        if (
          evidence.run &&
          source.modifiedAt < Date.parse(evidence.run.startedAt)
        ) {
          evidence.validity = "pre-existing";
          evidence.issues.push("Suite report predates its declared run");
        }
      }
    } catch (error) {
      evidence.validity =
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? "missing"
          : "malformed";
      evidence.issues.push(
        error instanceof Error ? error.message : String(error),
      );
    }
  } else {
    evidence.run = input.run;
    let imported;
    try {
      imported = await importConventionalEvidence(
        input.format,
        resolve(basePath, input.path),
        {
          schemaVersion: 1,
          id: input.id,
          label: input.label,
          subject: manifest.subject,
          run: input.run,
          scope: input.scope,
          sourceUri: input.sourceUri,
          maxAgeSeconds: input.maxAgeSeconds,
        },
        now,
      );
    } catch (error) {
      evidence.validity = "malformed";
      evidence.issues.push(
        error instanceof Error ? error.message : String(error),
      );
      return { evidence, details };
    }
    details = imported;
    evidence.run = imported.run;
    evidence.source = {
      uri: imported.source.uri,
      sha256: imported.source.sha256,
    };
    evidence.validity = imported.validity;
    evidence.freshness = evidenceFreshness(
      imported.run.completedAt,
      input.maxAgeSeconds,
      now,
    );
    evidence.outcome = imported.measurement?.outcome ?? "unmeasured";
    evidence.issues = imported.issues;
    const measurement = imported.measurement;
    if (measurement?.kind === "tests")
      evidence.measurement = {
        kind: "tests",
        counts: measurement.counts,
        durationSeconds: measurement.cases.every(
          (item) => item.durationSeconds !== null,
        )
          ? measurement.cases.reduce(
              (total, item) => total + item.durationSeconds!,
              0,
            )
          : null,
      };
    if (measurement?.kind === "coverage")
      evidence.measurement = {
        kind: "coverage",
        lineCoverage: measurement.lineCoverage,
        branchCoverage: measurement.branchCoverage,
        files: measurement.files.length,
      };
  }
  if (
    evidence.freshness.status === "stale" &&
    !evidence.issues.includes("Evidence exceeds its freshness window")
  )
    evidence.issues.push("Evidence exceeds its freshness window");
  evidence.usable =
    evidence.validity === "valid" && evidence.freshness.status === "fresh";
  return { evidence, details };
}
