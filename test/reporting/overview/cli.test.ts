import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { createOverviewFixture } from "./fixture.js";

test("overview CLI resolves manifest inputs, keeps failed evidence and never overwrites a report", async (context) => {
  const { root, manifest } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
  const output = join(root, "nested", "output");
  const args = [
    "--import",
    "tsx",
    "src/cli.ts",
    "overview",
    join(root, "manifest.json"),
    "--output",
    output,
  ];
  const result = spawnSync(process.execPath, args, {
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /6 evidence items retained/);
  assert.doesNotMatch(result.stdout, /PASS/);
  const original = await readFile(join(output, "overview.json"), "utf8");
  assert.equal(JSON.parse(original).evidence[1].outcome, "failed");
  const repeated = spawnSync(process.execPath, args, {
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(repeated.status, 2);
  assert.equal(await readFile(join(output, "overview.json"), "utf8"), original);
});
