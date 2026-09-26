import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { overviewManifestSchema } from "./manifest.js";
import {
  overviewSchema,
  type OverviewEvidence,
  type QualityOverview,
} from "./model.js";
import { readEvidence } from "./read.js";
import { renderOverview } from "./render.js";

export async function buildOverview(
  configuration: unknown,
  outputPath: string,
  basePath = process.cwd(),
  now = new Date(),
): Promise<QualityOverview> {
  const manifest = overviewManifestSchema.parse(configuration);
  const output = resolve(outputPath);
  await mkdir(dirname(output), { recursive: true });
  await mkdir(output);
  await mkdir(join(output, "evidence"));
  const evidence: OverviewEvidence[] = [];
  for (const input of manifest.inputs) {
    const result = await readEvidence(input, manifest, basePath, now);
    if (result.details !== null) {
      result.evidence.detailsUri = `evidence/${input.id}.json`;
      await writeFile(
        join(output, result.evidence.detailsUri),
        JSON.stringify(result.details, null, 2),
        { flag: "wx" },
      );
    }
    evidence.push(result.evidence);
  }
  const overview = overviewSchema.parse({
    schemaVersion: 1,
    name: manifest.name,
    generatedAt: now.toISOString(),
    subject: manifest.subject,
    evidence,
    limits: [
      "Evidence categories are independent measurements; there is no combined quality score.",
      "Discovery does not prove invocation, adherence, or task success. Coverage is a measurement without an implied pass threshold.",
      "Producer metadata declares conventional test provenance. File dates cannot independently attest which revision executed.",
      "Freshness is evaluated per evidence at generation time; viewers must reevaluate it against their current time.",
      "Mutation testing and compatible history require separate evidence and are not inferred from test or coverage results.",
    ],
  });
  await writeFile(
    join(output, "overview.json"),
    JSON.stringify(overview, null, 2),
    { flag: "wx" },
  );
  await writeFile(
    join(output, "overview.schema.json"),
    JSON.stringify(z.toJSONSchema(overviewSchema), null, 2),
    { flag: "wx" },
  );
  await writeFile(join(output, "index.html"), renderOverview(overview), {
    flag: "wx",
  });
  return overview;
}
