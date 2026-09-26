import assert from "node:assert/strict";
import { readFile, rm, utimes } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import { buildOverview } from "../../../src/overview/build.js";
import { overviewSchema } from "../../../src/overview/model.js";
import { createOverviewFixture } from "./fixture.js";

test("overview preserves unlike outcomes, expected gaps, provenance, schema and detailed evidence", async (context) => {
  const { root, manifest, now } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  const output = join(root, "out");
  const report = await buildOverview(manifest, output, root, now);
  assert.equal(report.evidence.length, 6);
  assert.deepEqual(
    report.evidence.map((item) => item.validity),
    ["valid", "valid", "valid", "missing", "unmeasured", "unsupported"],
  );
  assert.deepEqual(
    report.evidence.map((item) => item.outcome),
    ["passed", "failed", "measured", "unmeasured", "unmeasured", "unmeasured"],
  );
  assert.equal(
    report.evidence[0]!.subject.artifactDigest,
    manifest.subject.artifactDigest,
  );
  assert.equal(report.evidence[1]!.usable, true);
  assert.deepEqual(report.evidence[1]!.measurement, {
    kind: "tests",
    counts: { passed: 1, failed: 1, error: 0, skipped: 1, total: 3 },
    durationSeconds: 3,
  });
  assert.deepEqual(report.evidence[2]!.measurement, {
    kind: "coverage",
    lineCoverage: { covered: 1, total: 2 },
    branchCoverage: null,
    files: 1,
  });
  assert.equal(report.evidence[3]!.usable, false);
  const details = JSON.parse(
    await readFile(join(output, "evidence/unit.json"), "utf8"),
  );
  assert.equal(details.measurement.cases.length, 3);
  assert.equal(details.source.uri, "https://example.test/artifact/junit.xml");
  const schema = JSON.parse(
    await readFile(join(output, "overview.schema.json"), "utf8"),
  );
  const validator = new Ajv2020({
    strict: false,
    validateFormats: false,
  }).compile(schema);
  assert.equal(validator(report), true, JSON.stringify(validator.errors));
  assert.equal(validator({ ...report, schemaVersion: 2 }), false);
  assert.deepEqual(overviewSchema.parse(report), report);
  const html = await readFile(join(output, "index.html"), "utf8");
  assert.match(html, /failed<\/strong>/);
  assert.match(html, /Evidence: unmeasured/);
  assert.match(html, /Evidence: unsupported/);
  await assert.rejects(buildOverview(manifest, output, root, now), /EEXIST/);
});

test("freshness expires per producing run while future and pre-existing evidence remain unusable", async (context) => {
  const { root, manifest, now } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  const aged = await buildOverview(
    manifest,
    join(root, "aged"),
    root,
    new Date(now.getTime() + 61000),
  );
  assert.equal(aged.evidence[0]!.freshness.status, "stale");
  assert.equal(aged.evidence[0]!.outcome, "passed");
  assert.equal(aged.evidence[0]!.usable, false);
  assert.equal(aged.evidence[1]!.freshness.status, "fresh");
  const old = new Date(now.getTime() - 20000);
  await utimes(join(root, "junit.xml"), old, old);
  const preexisting = await buildOverview(
    manifest,
    join(root, "old"),
    root,
    now,
  );
  assert.equal(preexisting.evidence[1]!.validity, "pre-existing");
  const future = structuredClone(manifest);
  if (future.inputs[1]!.format === "junit")
    future.inputs[1]!.run.completedAt = new Date(
      now.getTime() + 60000,
    ).toISOString();
  const invalid = await buildOverview(future, join(root, "future"), root, now);
  assert.equal(invalid.evidence[1]!.validity, "malformed");
  assert.equal(invalid.evidence[1]!.usable, false);
});

test("manifest rejects duplicate inventory and missing artifact identity before writing a report", async (context) => {
  const { root, manifest, now } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(
    buildOverview(
      { ...manifest, inputs: [manifest.inputs[0], manifest.inputs[0]] },
      join(root, "duplicate"),
      root,
      now,
    ),
    /Duplicate evidence/,
  );
  delete manifest.subject.artifactDigest;
  await assert.rejects(
    buildOverview(manifest, join(root, "identity"), root, now),
    /expected digest/,
  );
});
