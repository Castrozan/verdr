import { z } from "zod";
import {
  categorySchema,
  digestSchema,
  runSchema,
  scopeSchema,
  subjectSchema,
} from "./model.js";

const entryFields = {
  id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/),
  label: z.string().min(1),
  scope: scopeSchema,
  target: z.string().min(1).nullable(),
  maxAgeSeconds: z.number().int().positive(),
};
const inputFields = {
  path: z.string().min(1),
  sourceUri: z.string().min(1),
};
const conventionalFields = {
  ...entryFields,
  ...inputFields,
  run: runSchema,
};
const expectedCase = z
  .object({
    id: z.string().min(1),
    kind: z.string().min(1),
    target: z.string().min(1).nullable(),
  })
  .strict();
const unavailableFields = {
  ...entryFields,
  category: categorySchema,
  reason: z.string().min(1),
  sourceUri: z.string().min(1).optional(),
};
export const overviewInputSchema = z.discriminatedUnion("format", [
  z.object({ ...conventionalFields, format: z.literal("junit") }).strict(),
  z.object({ ...conventionalFields, format: z.literal("cobertura") }).strict(),
  z
    .object({
      ...entryFields,
      ...inputFields,
      format: z.literal("verdr"),
      runUrl: z.url(),
      suiteDigest: digestSchema,
      cases: z.array(expectedCase).min(1).max(100),
    })
    .strict(),
  z.object({ ...unavailableFields, format: z.literal("unmeasured") }).strict(),
  z.object({ ...unavailableFields, format: z.literal("unsupported") }).strict(),
  z.object({ ...unavailableFields, format: z.literal("missing") }).strict(),
  z.object({ ...unavailableFields, format: z.literal("malformed") }).strict(),
]);
export const overviewManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    subject: subjectSchema,
    inputs: z.array(overviewInputSchema).min(1).max(256),
  })
  .strict()
  .superRefine((manifest, context) => {
    const identifiers = new Set<string>();
    for (const [index, input] of manifest.inputs.entries()) {
      if (identifiers.has(input.id))
        context.addIssue({
          code: "custom",
          path: ["inputs", index, "id"],
          message: "Duplicate evidence identifier",
        });
      identifiers.add(input.id);
      if (input.format !== "verdr") continue;
      if (!manifest.subject.artifactDigest)
        context.addIssue({
          code: "custom",
          path: ["subject"],
          message: "Artifact evidence requires the expected digest",
        });
      if (
        new Set(input.cases.map((item) => item.id)).size !== input.cases.length
      )
        context.addIssue({
          code: "custom",
          path: ["inputs", index, "cases"],
          message: "Duplicate expected case",
        });
    }
  });
export type OverviewInput = z.infer<typeof overviewInputSchema>;
export type OverviewManifest = z.infer<typeof overviewManifestSchema>;
