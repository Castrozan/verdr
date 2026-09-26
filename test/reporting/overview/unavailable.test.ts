import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildOverview } from "../../../src/overview/build.js";

for (const format of ["missing", "malformed"] as const) {
  test(`declared ${format} artifact evidence does not invent a package digest`, async (context) => {
    const root = await mkdtemp(join(tmpdir(), "verdr-unavailable-"));
    context.after(() => rm(root, { recursive: true, force: true }));
    const subject = { repository: "example/fixture", revision: "abc123" };
    const reason = "Package build did not produce a usable expected inventory";
    const configuration = {
      schemaVersion: 1,
      name: "Unavailable artifact fixture",
      subject,
      inputs: [
        {
          format,
          id: "package",
          label: "Complete package checks",
          category: "artifact",
          target: null,
          scope: {
            name: "fixture",
            tier: "artifact",
            platform: "linux",
            exclusions: [],
          },
          maxAgeSeconds: 60,
          reason,
          sourceUri: "https://example.test/run/1",
        },
      ],
    };
    const report = await buildOverview(configuration, join(root, "output"));
    const evidence = report.evidence[0]!;
    assert.deepEqual(evidence.subject, subject);
    assert.equal(evidence.validity, format);
    assert.equal(evidence.usable, false);
    assert.equal(evidence.measurement, null);
    assert.equal(evidence.run, null);
    assert.equal(evidence.freshness.status, "unknown");
    assert.equal(evidence.outcome, "unmeasured");
    assert.deepEqual(evidence.issues, [reason]);
    assert.deepEqual(evidence.source, {
      uri: "https://example.test/run/1",
      sha256: null,
    });
    const html = await readFile(join(root, "output/index.html"), "utf8");
    assert.ok(html.includes(`Evidence: ${format}`));
    await assert.rejects(
      buildOverview(
        {
          ...configuration,
          inputs: [{ ...configuration.inputs[0], reason: "" }],
        },
        join(root, "invalid"),
      ),
    );
  });
}
