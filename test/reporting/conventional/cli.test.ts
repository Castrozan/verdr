import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("import CLI retains rejected evidence and refuses to overwrite previous evidence", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "verdr-import-cli-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const metadata = {
    schemaVersion: 1,
    id: "unit",
    label: "Unit tests",
    subject: { repository: "example/project", revision: "abc123" },
    run: {
      id: "run-1",
      url: "https://example.test/runs/1",
      startedAt: new Date(Date.now() - 60000).toISOString(),
      completedAt: new Date().toISOString(),
    },
    scope: { name: "library", tier: "unit", platform: "linux", exclusions: [] },
    sourceUri: "artifacts/junit.xml",
    maxAgeSeconds: 3600,
  };
  const metadataPath = join(root, "context.json");
  await writeFile(metadataPath, JSON.stringify(metadata));
  const input = join(root, "report.xml");
  const cases = [
    {
      name: "pass",
      xml: '<testsuite name="unit"><testcase name="x"/></testsuite>',
      status: 0,
      validity: "valid",
      outcome: "passed",
    },
    {
      name: "fail",
      xml: '<testsuite name="unit"><testcase name="x"><failure/></testcase></testsuite>',
      status: 1,
      validity: "valid",
      outcome: "failed",
    },
    {
      name: "skip",
      xml: '<testsuite name="unit"><testcase name="x"><skipped/></testcase></testsuite>',
      status: 1,
      validity: "valid",
      outcome: "skipped",
    },
    {
      name: "malformed",
      xml: "<testsuite>",
      status: 1,
      validity: "malformed",
      outcome: undefined,
    },
  ];
  for (const scenario of cases) {
    await writeFile(input, scenario.xml);
    const output = join(root, scenario.name + ".json");
    const args = [
      "--import",
      "tsx",
      "src/cli.ts",
      "import",
      "junit",
      input,
      "--context",
      metadataPath,
      "--output",
      output,
    ];
    const result = spawnSync(process.execPath, args, {
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(result.status, scenario.status, result.stderr);
    const evidence = JSON.parse(await readFile(output, "utf8"));
    assert.equal(evidence.validity, scenario.validity);
    assert.equal(evidence.measurement?.outcome, scenario.outcome);
    const original = await readFile(output, "utf8");
    const repeated = spawnSync(process.execPath, args, {
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(repeated.status, 2);
    assert.equal(await readFile(output, "utf8"), original);
  }
});
