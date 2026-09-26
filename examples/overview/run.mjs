import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { digest, inspectArtifact } from "../../dist/artifact.js";
import { buildOverview } from "../../dist/overview/build.js";
import { runSuite } from "../../dist/runner.js";
import { suiteSchema } from "../../dist/suite/schema.js";

const directory = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.argv[2] ?? "results/overview-example");
await mkdir(dirname(output), { recursive: true });
await mkdir(output);
const provenance = {
  repository: "example/standalone",
  revision: "owned-fixture-v1",
};
const configuration = suiteSchema.parse(
  JSON.parse(
    await readFile(join(directory, "../standalone/suite.json"), "utf8"),
  ),
);
configuration.artifact.root = await realpath(
  join(directory, "../standalone/emitted"),
);
configuration.artifact.provenance = provenance;
const expectedSuiteDigest = digest(JSON.stringify(configuration));
const subject = {
  ...provenance,
  artifactDigest: (await inspectArtifact(configuration)).digest,
};
const runUrl = "https://example.test/owned-fixture";
const startedAt = new Date().toISOString();
const native = spawnSync(
  process.execPath,
  ["--test", "--test-reporter=junit", join(directory, "tests.mjs")],
  { encoding: "utf8", timeout: 10000 },
);
assert.equal(native.status, 1, native.stderr);
await writeFile(join(output, "native-tests.xml"), native.stdout, {
  flag: "wx",
});
const completedAt = new Date().toISOString();
const run = { id: "owned-native-tests", url: runUrl, startedAt, completedAt };
const suite = await runSuite(configuration, join(output, "suite"));
assert.equal(suite.gate, "pass");
const scope = {
  name: "owned fixture",
  tier: "unit",
  platform: process.platform,
  exclusions: ["models", "production services"],
};
const common = { target: null, scope, maxAgeSeconds: 86400 };
const manifest = {
  schemaVersion: 1,
  name: "Independent quality overview fixture",
  subject,
  inputs: [
    {
      ...common,
      id: "artifact",
      label: "Emitted artifact",
      format: "verdr",
      path: "suite/report.json",
      sourceUri: "../suite/report.json",
      runUrl,
      suiteDigest: expectedSuiteDigest,
      cases: configuration.cases.map(({ id, kind }) => ({
        id,
        kind,
        target: null,
      })),
    },
    {
      ...common,
      id: "tests",
      label: "Native Node tests",
      format: "junit",
      path: "native-tests.xml",
      sourceUri: "../native-tests.xml",
      run,
    },
    {
      ...common,
      id: "coverage",
      label: "Coverage",
      format: "unmeasured",
      category: "coverage",
      reason: "This fixture produces no coverage report",
    },
    {
      ...common,
      id: "mutation",
      label: "Mutation testing",
      format: "unmeasured",
      category: "mutation",
      reason: "No mutation runner executed",
    },
  ],
};
await writeFile(
  join(output, "manifest.json"),
  JSON.stringify(manifest, null, 2),
  { flag: "wx" },
);
const overview = await buildOverview(
  manifest,
  join(output, "overview"),
  output,
);
assert.equal(overview.evidence[0].validity, "valid");
assert.equal(overview.evidence[1].outcome, "failed");
assert.deepEqual(overview.evidence[1].measurement.counts, {
  passed: 1,
  failed: 1,
  error: 0,
  skipped: 1,
  total: 3,
});
assert.equal(overview.evidence[2].validity, "unmeasured");
process.stdout.write(`${join(output, "overview/index.html")}\n`);
