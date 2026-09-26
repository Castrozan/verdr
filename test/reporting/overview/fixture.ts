import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OverviewManifest } from "../../../src/overview/manifest.js";
import type { EvaluationReport } from "../../../src/report.js";

export async function createOverviewFixture() {
  const root = await mkdtemp(join(tmpdir(), "verdr-overview-"));
  const now = new Date();
  const subject = {
    repository: "example/fixture",
    revision: "abc123",
    artifactDigest: "a".repeat(64),
  };
  const run = {
    id: "run-1",
    url: "https://example.test/run/1",
    startedAt: new Date(now.getTime() - 10000).toISOString(),
    completedAt: now.toISOString(),
  };
  const scope = {
    name: "fixture",
    tier: "unit",
    platform: "linux",
    exclusions: ["generated"],
  };
  const report: EvaluationReport = {
    schemaVersion: 1,
    runId: run.id,
    name: "Owned fixture",
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    suiteDigest: "b".repeat(64),
    artifact: {
      root: "/owned/package",
      before: subject.artifactDigest,
      after: subject.artifactDigest,
      provenance: {
        repository: subject.repository,
        revision: subject.revision,
      },
    },
    engine: { name: "promptfoo", version: "0.122.1" },
    gate: "pass",
    issues: [],
    cases: [
      {
        id: "contract",
        kind: "file",
        status: "pass",
        reason: "Assertions passed",
        startedAt: run.startedAt,
        durationMs: 3,
        rawArtifact: "raw/0.json",
      },
    ],
    summary: { expected: 1, pass: 1, fail: 0, error: 0, "not-run": 0 },
  };
  const manifest: OverviewManifest = {
    schemaVersion: 1,
    name: "Fixture overview",
    subject,
    inputs: [
      {
        id: "artifact",
        label: "Artifact contract",
        format: "verdr",
        path: "report.json",
        sourceUri: "https://example.test/artifact/report.json",
        runUrl: run.url,
        suiteDigest: report.suiteDigest,
        scope,
        target: null,
        maxAgeSeconds: 60,
        cases: [{ id: "contract", kind: "file", target: null }],
      },
      {
        id: "unit",
        label: "Unit tests",
        format: "junit",
        path: "junit.xml",
        sourceUri: "https://example.test/artifact/junit.xml",
        run,
        scope,
        target: null,
        maxAgeSeconds: 3600,
      },
      {
        id: "coverage",
        label: "Line coverage",
        format: "cobertura",
        path: "coverage.xml",
        sourceUri: "https://example.test/artifact/coverage.xml",
        run,
        scope,
        target: null,
        maxAgeSeconds: 3600,
      },
      {
        id: "missing",
        label: "Absent tests",
        format: "junit",
        path: "absent.xml",
        sourceUri: "https://example.test/artifact/absent.xml",
        run,
        scope,
        target: null,
        maxAgeSeconds: 3600,
      },
      {
        id: "mutation",
        label: "Mutation testing",
        format: "unmeasured",
        category: "mutation",
        reason: "No mutation runner executed",
        scope,
        target: null,
        maxAgeSeconds: 3600,
      },
      {
        id: "hooks",
        label: "Native hooks",
        format: "unsupported",
        category: "artifact",
        reason: "This fixture has no supported hook execution adapter",
        scope,
        target: "fixture-harness",
        maxAgeSeconds: 3600,
      },
    ],
  };
  await writeFile(join(root, "report.json"), JSON.stringify(report));
  await writeFile(
    join(root, "junit.xml"),
    '<testsuite name="unit" tests="3" failures="1" skipped="1"><testcase name="pass" time="1"/><testcase name="failure" time="2"><failure message="expected difference"/></testcase><testcase name="skip" time="0"><skipped/></testcase></testsuite>',
  );
  await writeFile(
    join(root, "coverage.xml"),
    '<coverage lines-covered="1" lines-valid="2"><packages><package name="core"><classes><class filename="src/math.ts"><lines><line number="1" hits="1"/><line number="2" hits="0"/></lines></class></classes></package></packages></coverage>',
  );
  return { root, now, manifest, report };
}
