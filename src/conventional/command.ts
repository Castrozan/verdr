import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { importConventionalEvidence } from "./import.js";

export async function importCommand(args: string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { context: { type: "string" }, output: { type: "string" } },
  });
  const [format, input] = positionals;
  if (
    positionals.length !== 2 ||
    !["junit", "cobertura"].includes(format ?? "") ||
    !input ||
    !values.context ||
    !values.output
  )
    throw new Error(
      "Usage: verdr import junit|cobertura INPUT --context RUN.json --output EVIDENCE.json",
    );
  const context = JSON.parse(await readFile(values.context, "utf8"));
  const evidence = await importConventionalEvidence(
    format as "junit" | "cobertura",
    input,
    context,
  );
  await writeFile(values.output, JSON.stringify(evidence, null, 2) + "\n", {
    flag: "wx",
  });
  const failedTests =
    evidence.measurement?.kind === "tests" &&
    evidence.measurement.outcome !== "passed";
  process.exitCode = evidence.usable && !failedTests ? 0 : 1;
  process.stdout.write(
    `${evidence.label}: ${evidence.validity}, ${evidence.freshness.status}, ${evidence.measurement?.outcome ?? "unmeasured"}\n`,
  );
}
