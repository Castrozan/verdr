import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { buildOverview } from "../../../src/overview/build.js";
import type { EvaluationReport } from "../../../src/report.js";
import { createOverviewFixture } from "./fixture.js";

test("suite claims cannot survive missing, duplicate, contradictory or mismatched evidence", async (context) => {
  const { root, manifest, report, now } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  const changes: [string, (value: EvaluationReport) => void][] = [
    [
      "wrong-suite",
      (value) => {
        value.suiteDigest = "d".repeat(64);
      },
    ],
    [
      "missing-case",
      (value) => {
        value.cases = [];
      },
    ],
    [
      "duplicate-case",
      (value) => {
        value.cases.push(value.cases[0]!);
      },
    ],
    [
      "wrong-kind",
      (value) => {
        value.cases[0]!.kind = "injected";
      },
    ],
    [
      "wrong-count",
      (value) => {
        value.summary.pass = 2;
      },
    ],
    [
      "wrong-revision",
      (value) => {
        value.artifact.provenance.revision = "wrong";
      },
    ],
    [
      "wrong-digest",
      (value) => {
        value.artifact.before = "c".repeat(64);
      },
    ],
    [
      "changed-artifact",
      (value) => {
        value.artifact.after = "c".repeat(64);
      },
    ],
    [
      "missing-origin",
      (value) => {
        value.artifact.provenance = {};
      },
    ],
    [
      "forged-pass",
      (value) => {
        value.cases[0]!.status = "fail";
        value.summary.pass = 0;
        value.summary.fail = 1;
      },
    ],
  ];
  for (const [name, change] of changes) {
    const changed = structuredClone(report);
    change(changed);
    await writeFile(join(root, "report.json"), JSON.stringify(changed));
    const output = await buildOverview(manifest, join(root, name), root, now);
    assert.equal(output.evidence[0]!.validity, "incompatible", name);
    assert.equal(output.evidence[0]!.usable, false, name);
    if (name === "wrong-revision")
      assert.equal(output.evidence[0]!.subject.revision, "wrong");
  }
  for (const [name, content, validity] of [
    ["empty", "", "empty"],
    ["malformed", "{", "malformed"],
  ]) {
    await writeFile(join(root, "report.json"), content!);
    const output = await buildOverview(manifest, join(root, name!), root, now);
    assert.equal(output.evidence[0]!.validity, validity);
  }
});
