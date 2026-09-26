import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { importConventionalEvidence } from "../../../src/conventional/import.js";

const junit = await readFile(
  new URL("./fixtures/junit.xml", import.meta.url),
  "utf8",
);

test("file import distinguishes fresh, failing, stale, missing, empty and pre-existing evidence", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "verdr-conventional-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, "junit.xml");
  const now = new Date();
  const metadata = {
    schemaVersion: 1,
    id: "unit-linux",
    label: "Unit tests",
    subject: { repository: "example/project", revision: "abc123" },
    run: {
      id: "run-42",
      url: "https://example.test/runs/42",
      startedAt: new Date(now.getTime() - 10000).toISOString(),
      completedAt: now.toISOString(),
    },
    scope: {
      name: "src",
      tier: "unit",
      platform: "linux",
      exclusions: ["generated"],
    },
    sourceUri: "https://example.test/runs/42/junit.xml",
    maxAgeSeconds: 60,
  };
  await writeFile(input, junit);
  const evidence = await importConventionalEvidence(
    "junit",
    input,
    metadata,
    now,
  );
  assert.equal(evidence.validity, "valid");
  assert.equal(evidence.usable, true);
  assert.equal(evidence.measurement?.outcome, "error");
  assert.equal(evidence.scope.tier, "unit");
  assert.equal(evidence.source.uri, metadata.sourceUri);
  assert.match(evidence.source.sha256!, /^[a-f0-9]{64}$/);
  const stale = await importConventionalEvidence(
    "junit",
    input,
    metadata,
    new Date(now.getTime() + 61000),
  );
  assert.equal(stale.freshness.status, "stale");
  assert.equal(stale.usable, false);
  assert.equal(stale.measurement?.outcome, "error");
  const missing = await importConventionalEvidence(
    "junit",
    join(root, "absent.xml"),
    metadata,
    now,
  );
  assert.equal(missing.validity, "missing");
  assert.equal(missing.usable, false);
  for (const value of ["", '<testsuite name="unit" tests="0"/>']) {
    await writeFile(input, value);
    const empty = await importConventionalEvidence(
      "junit",
      input,
      metadata,
      now,
    );
    assert.equal(empty.validity, "empty");
    assert.equal(empty.usable, false);
  }
  await writeFile(
    input,
    '<testsuite name="unit"><testcase name="x"/></testsuite>',
  );
  const old = new Date(now.getTime() - 20000);
  await utimes(input, old, old);
  const reused = await importConventionalEvidence(
    "junit",
    input,
    metadata,
    now,
  );
  assert.equal(reused.validity, "pre-existing");
  assert.equal(reused.usable, false);
  assert.equal(reused.measurement?.outcome, "passed");
  await writeFile(
    input,
    '<testsuite name="unit"><testcase name="x"><flakyFailure/></testcase></testsuite>',
  );
  const unsupported = await importConventionalEvidence(
    "junit",
    input,
    metadata,
    now,
  );
  assert.equal(unsupported.validity, "unsupported");
  assert.equal(unsupported.usable, false);
  assert.equal(unsupported.measurement, null);
});
