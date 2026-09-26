import { z } from "zod";
import { importContextSchema } from "../conventional/model.js";

export const timestampSchema = z.iso.datetime({ offset: true });
export const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const subjectSchema = importContextSchema.shape.subject.strict();
export const scopeSchema = importContextSchema.shape.scope.strict();
export const runSchema = importContextSchema.shape.run.strict();
export const countSchema = z.number().int().nonnegative();
export const coverageCountSchema = z
  .object({
    covered: countSchema,
    total: countSchema,
  })
  .strict();
export const testCountsSchema = z
  .object({
    passed: countSchema,
    failed: countSchema,
    error: countSchema,
    skipped: countSchema,
    total: countSchema,
  })
  .strict();
export const suiteCountsSchema = z
  .object({
    pass: countSchema,
    fail: countSchema,
    error: countSchema,
    "not-run": countSchema,
    expected: countSchema,
  })
  .strict();
export const caseResultSchema = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    target: z.string().min(1).nullable(),
    status: z.enum(["pass", "fail", "error", "not-run"]),
    reason: z.string(),
    durationMs: z.number().nonnegative(),
  })
  .strict();
export const measurementSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("tests"),
      counts: testCountsSchema,
      durationSeconds: z.number().nonnegative().nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("coverage"),
      lineCoverage: coverageCountSchema,
      branchCoverage: coverageCountSchema.nullable(),
      files: countSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("artifact"),
      gate: z.enum(["pass", "fail"]),
      suiteDigest: digestSchema,
      artifactBefore: digestSchema.nullable(),
      artifactAfter: digestSchema.nullable(),
      counts: suiteCountsSchema,
      cases: z.array(caseResultSchema).max(100),
    })
    .strict(),
]);
export const categorySchema = z.enum([
  "artifact",
  "tests",
  "coverage",
  "mutation",
  "instruction",
]);
export const validitySchema = z.enum([
  "valid",
  "missing",
  "malformed",
  "empty",
  "pre-existing",
  "unsupported",
  "unmeasured",
  "incompatible",
]);
export const overviewEvidenceSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    category: categorySchema,
    target: z.string().min(1).nullable(),
    scope: scopeSchema,
    subject: subjectSchema,
    run: runSchema.nullable(),
    source: z
      .object({ uri: z.string().min(1), sha256: digestSchema.nullable() })
      .strict()
      .nullable(),
    detailsUri: z.string().min(1).nullable(),
    validity: validitySchema,
    freshness: z
      .object({
        status: z.enum(["fresh", "stale", "unknown"]),
        ageSeconds: z.number().nonnegative().nullable(),
        maxAgeSeconds: z.number().int().positive(),
      })
      .strict(),
    outcome: z.enum([
      "passed",
      "failed",
      "error",
      "skipped",
      "not-run",
      "measured",
      "unmeasured",
    ]),
    usable: z.boolean(),
    issues: z.array(z.string()),
    measurement: measurementSchema.nullable(),
  })
  .strict();
export const overviewSchema = z
  .object({
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    generatedAt: timestampSchema,
    subject: subjectSchema,
    evidence: z.array(overviewEvidenceSchema).min(1).max(256),
    limits: z.array(z.string().min(1)),
  })
  .strict();

export type OverviewEvidence = z.infer<typeof overviewEvidenceSchema>;
export type QualityOverview = z.infer<typeof overviewSchema>;

export function evidenceFreshness(
  completedAt: string | undefined,
  maxAgeSeconds: number,
  now: Date,
): OverviewEvidence["freshness"] {
  if (!completedAt || Date.parse(completedAt) > now.getTime())
    return { status: "unknown", ageSeconds: null, maxAgeSeconds };
  const ageSeconds = (now.getTime() - Date.parse(completedAt)) / 1000;
  return {
    status: ageSeconds > maxAgeSeconds ? "stale" : "fresh",
    ageSeconds,
    maxAgeSeconds,
  };
}
