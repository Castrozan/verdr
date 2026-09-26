import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { buildOverview } from "../../../src/overview/build.js";
import { createOverviewFixture } from "./fixture.js";

test("standalone report escapes input and reevaluates freshness without a page reload", async (context) => {
  const { root, manifest, now } = await createOverviewFixture();
  context.after(() => rm(root, { recursive: true, force: true }));
  manifest.name = '<script>alert("unsafe")</script>';
  manifest.inputs[0]!.label = '<img src=x onerror="alert(1)">';
  manifest.inputs[0]!.sourceUri = "javascript:alert(1)";
  const output = join(root, "report");
  await buildOverview(manifest, output, root, now);
  const html = await readFile(join(output, "index.html"), "utf8");
  assert.doesNotMatch(html, /<img src=x|<script>alert|href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
  const script = html.match(/<script>([\s\S]+)<\/script>/)![1]!;
  const status = { textContent: "" };
  const element = {
    dataset: { completed: now.toISOString(), maxAge: "60", freshness: "fresh" },
    querySelector: () => status,
  };
  let time = now.getTime();
  let refresh: () => void = () => {};
  runInNewContext(script, {
    document: { querySelectorAll: () => [element] },
    Date: { parse: Date.parse, now: () => time },
    setInterval: (callback: () => void, interval: number) => {
      assert.equal(interval, 60000);
      refresh = callback;
    },
  });
  assert.equal(status.textContent, "fresh");
  time += 61000;
  refresh();
  assert.equal(status.textContent, "stale");
  assert.equal(element.dataset.freshness, "stale");
  element.dataset.completed = "";
  refresh();
  assert.equal(status.textContent, "unknown");
});
