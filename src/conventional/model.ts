import { z } from "zod";

const timestamp = z.iso.datetime({ offset: true });

export const importContextSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    label: z.string().min(1),
    subject: z.object({
      repository: z.string().min(1),
      revision: z.string().min(1),
      artifactDigest: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    }),
    run: z.object({
      id: z.string().min(1),
      url: z.url(),
      startedAt: timestamp,
      completedAt: timestamp,
    }),
    scope: z.object({
      name: z.string().min(1),
      tier: z.string().min(1),
      platform: z.string().min(1),
      exclusions: z.array(z.string()),
    }),
    sourceUri: z.string().min(1),
    maxAgeSeconds: z.number().int().positive(),
  })
  .strict()
  .refine(
    (value) =>
      Date.parse(value.run.completedAt) >= Date.parse(value.run.startedAt),
    "Run completion precedes its start",
  );

export type ImportContext = z.infer<typeof importContextSchema>;
export type TestOutcome = "passed" | "failed" | "error" | "skipped";

export type ImportedTestCase = {
  id: string;
  suite: string[];
  name: string;
  className: string | null;
  file: string | null;
  line: number | null;
  occurrence: number;
  durationSeconds: number | null;
  outcome: TestOutcome;
  messages: string[];
  properties: { name: string; value: string }[];
};

export type TestMeasurement = {
  kind: "tests";
  outcome: TestOutcome;
  counts: Record<TestOutcome, number> & { total: number };
  cases: ImportedTestCase[];
};

export type CoverageCount = { covered: number; total: number };
export type CoverageFile = {
  path: string;
  lines: { number: number; hits: number; branches: CoverageCount | null }[];
  lineCoverage: CoverageCount;
  branchCoverage: CoverageCount | null;
};

export type CoverageMeasurement = {
  kind: "coverage";
  outcome: "measured";
  sources: string[];
  files: CoverageFile[];
  lineCoverage: CoverageCount;
  branchCoverage: CoverageCount | null;
};

export type ConventionalEvidence = {
  schemaVersion: 1;
  id: string;
  label: string;
  format: "junit" | "cobertura";
  subject: ImportContext["subject"];
  run: ImportContext["run"];
  scope: ImportContext["scope"];
  source: { name: string; uri: string; sha256: string | null };
  observedAt: string;
  freshness: {
    status: "fresh" | "stale";
    ageSeconds: number;
    maxAgeSeconds: number;
  };
  validity:
    | "valid"
    | "missing"
    | "malformed"
    | "empty"
    | "pre-existing"
    | "unsupported";
  usable: boolean;
  issues: string[];
  measurement: TestMeasurement | CoverageMeasurement | null;
};
