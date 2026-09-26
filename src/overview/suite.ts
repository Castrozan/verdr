import { z } from "zod";
import { reconcileCases } from "../evidence.js";
import type { OverviewInput } from "./manifest.js";
import {
  caseResultSchema,
  digestSchema,
  evidenceFreshness,
  suiteCountsSchema,
  timestampSchema,
  type OverviewEvidence,
} from "./model.js";

const suiteReportSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: z.string().min(1),
    name: z.string().min(1),
    startedAt: timestampSchema,
    completedAt: timestampSchema,
    suiteDigest: digestSchema,
    artifact: z
      .object({
        root: z.string().min(1),
        before: digestSchema.optional(),
        after: digestSchema.optional(),
        provenance: z.record(z.string(), z.string()),
      })
      .strict(),
    engine: z
      .object({ name: z.literal("promptfoo"), version: z.string().min(1) })
      .strict(),
    gate: z.enum(["pass", "fail"]),
    issues: z.array(z.string()),
    cases: z
      .array(
        caseResultSchema
          .omit({ target: true })
          .extend({
            startedAt: z.union([timestampSchema, z.literal("")]),
            rawArtifact: z.string().optional(),
          })
          .strict(),
      )
      .max(100),
    summary: suiteCountsSchema,
  })
  .strict();

export function summarizeSuite(
  value: unknown,
  input: Extract<OverviewInput, { format: "verdr" }>,
  evidence: OverviewEvidence,
  now: Date,
): void {
  const report = suiteReportSchema.parse(value);
  evidence.run = {
    id: report.runId,
    url: input.runUrl,
    startedAt: report.startedAt,
    completedAt: report.completedAt,
  };
  evidence.freshness = evidenceFreshness(
    report.completedAt,
    input.maxAgeSeconds,
    now,
  );
  evidence.issues.push(...report.issues);
  const incompatible: string[] = [];
  if (report.suiteDigest !== input.suiteDigest)
    incompatible.push(
      "Suite digest does not match the expected evaluation configuration",
    );
  if (
    Date.parse(report.completedAt) < Date.parse(report.startedAt) ||
    Date.parse(report.completedAt) > now.getTime()
  )
    incompatible.push("Suite timestamps contradict the observation window");
  if (
    report.artifact.before !== evidence.subject.artifactDigest ||
    report.artifact.after !== report.artifact.before
  )
    incompatible.push("Suite did not preserve the expected artifact digest");
  for (const key of ["repository", "revision"] as const) {
    const observed = report.artifact.provenance[key];
    if (observed !== evidence.subject[key])
      incompatible.push(`Suite provenance does not match expected ${key}`);
    if (observed) evidence.subject = { ...evidence.subject, [key]: observed };
  }
  if (report.artifact.before)
    evidence.subject = {
      ...evidence.subject,
      artifactDigest: report.artifact.before,
    };
  const reconciled = reconcileCases(input.cases, report.cases);
  incompatible.push(...reconciled.issues);
  const counts = {
    pass: 0,
    fail: 0,
    error: 0,
    "not-run": 0,
    expected: input.cases.length,
  };
  for (const item of reconciled.cases) counts[item.status]++;
  for (const key of Object.keys(counts) as (keyof typeof counts)[])
    if (counts[key] !== report.summary[key])
      incompatible.push(`Suite ${key} count does not match its expected cases`);
  const gate =
    report.issues.length === 0 && counts.pass === counts.expected
      ? "pass"
      : "fail";
  if (report.gate !== gate)
    incompatible.push("Suite gate contradicts its cases and issues");
  evidence.measurement = {
    kind: "artifact",
    gate: report.gate,
    suiteDigest: report.suiteDigest,
    artifactBefore: report.artifact.before ?? null,
    artifactAfter: report.artifact.after ?? null,
    counts,
    cases: reconciled.cases.map((item, index) => ({
      id: item.id,
      kind: item.kind,
      target: input.cases[index]!.target,
      status: item.status,
      reason: item.reason,
      durationMs: item.durationMs,
    })),
  };
  evidence.outcome =
    gate === "pass"
      ? "passed"
      : counts.error
        ? "error"
        : counts.fail
          ? "failed"
          : counts["not-run"]
            ? "not-run"
            : "error";
  if (incompatible.length) evidence.validity = "incompatible";
  evidence.issues.push(...incompatible);
}
