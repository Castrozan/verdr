import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { queryCodex } from "../src/native/codex/protocol.js";

test("Codex protocol bounds terminate an unresponsive process even when graceful shutdown stalls", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "verdr-codex-protocol-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const executable = join(root, "codex");
  for (const mode of ["overflow", "timeout"]) {
    await writeFile(
      executable,
      `#!${process.execPath}
setInterval(() => undefined, 1000);
process.stdin.on('data', () => { if (${JSON.stringify(mode)} === 'overflow') process.stderr.write('x'.repeat(20000)); });
`,
      { mode: 0o755 },
    );
    const started = performance.now();
    await assert.rejects(
      queryCodex(
        executable,
        root,
        {
          timeoutMs: mode === "overflow" ? 3000 : 300,
          maxOutputBytes: 10000,
          maxArtifactBytes: 10000,
          maxArtifactEntries: 100,
        },
        (request) => request("skills/list", {}),
      ),
      mode === "overflow" ? /output limit/ : /time limit/,
    );
    assert.ok(performance.now() - started < 5000);
  }
});

test("Codex requests that reuse a pending identifier never settle the client request", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "verdr-codex-identifiers-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const executable = join(root, "codex");
  await writeFile(
    executable,
    `#!${process.execPath}
const send = (frame) => process.stdout.write(JSON.stringify(frame) + '\\n');
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line);
  if (id === undefined) return;
  send({ id, method: 'mcpServer/elicitation/request', params: {} });
  send({ id, result: { answered: method } });
});
`,
    { mode: 0o755 },
  );
  const result = await queryCodex(
    executable,
    root,
    {
      timeoutMs: 3000,
      maxOutputBytes: 10000,
      maxArtifactBytes: 10000,
      maxArtifactEntries: 100,
    },
    (request) => request("mcpServer/tool/call", {}),
  );
  assert.deepEqual(result, { answered: "mcpServer/tool/call" });
});
