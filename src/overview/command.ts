import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildOverview } from "./build.js";
import { readOverviewInput } from "./input.js";

export async function overviewCommand(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { output: { type: "string" } },
  });
  if (positionals.length !== 1 || !values.output)
    throw new Error(
      "Usage: verdr overview MANIFEST.json --output FRESH_DIRECTORY",
    );
  const path = resolve(positionals[0]!);
  const manifest = await readOverviewInput(path);
  const report = await buildOverview(
    manifest.value,
    values.output,
    dirname(path),
  );
  process.stdout.write(
    `${report.evidence.length} evidence items retained\n${resolve(values.output, "index.html")}\n`,
  );
}
