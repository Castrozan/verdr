import { createHash } from "node:crypto";
import type {
  ImportedTestCase,
  TestMeasurement,
  TestOutcome,
} from "./model.js";
import {
  attribute,
  children,
  content,
  numberAttribute,
  parseXml,
  reconcile,
  requiredAttribute,
  UnsupportedEvidenceError,
  type XmlElement,
} from "./xml.js";

export function importJunit(text: string): TestMeasurement {
  const root = parseXml(text);
  const containers = children(root, "testsuites");
  const suites = children(root, "testsuite");
  if (containers.length + suites.length !== 1)
    throw new Error("JUnit requires one testsuite or testsuites root");
  const cases: ImportedTestCase[] = [];
  const occurrences = new Map<string, number>();

  function summarize(selected: ImportedTestCase[]) {
    const counts = {
      passed: 0,
      failed: 0,
      error: 0,
      skipped: 0,
      total: selected.length,
    };
    for (const item of selected) counts[item.outcome]++;
    return counts;
  }

  function visit(parent: XmlElement, path: string[], depth: number): void {
    if (depth > 32) throw new Error("JUnit nesting exceeds 32 levels");
    const start = cases.length;
    for (const test of children(parent, "testcase")) {
      if (cases.length >= 50000)
        throw new Error("JUnit exceeds 50000 test cases");
      for (const key of Object.keys(test))
        if (
          !key.startsWith("@") &&
          ![
            "#text",
            "failure",
            "error",
            "skipped",
            "properties",
            "system-out",
            "system-err",
          ].includes(key)
        )
          throw new UnsupportedEvidenceError(
            `Unsupported JUnit testcase element: ${key}`,
          );
      const outcomes = (
        [
          ["failure", "failed"],
          ["error", "error"],
          ["skipped", "skipped"],
        ] as const
      ).filter(([tag]) => test[tag] !== undefined);
      if (outcomes.length > 1)
        throw new Error("JUnit testcase has conflicting outcomes");
      const status = attribute(test, "status");
      const result = attribute(test, "result");
      if (
        (status && !["run", "notrun"].includes(status)) ||
        (result && !["completed", "skipped", "suppressed"].includes(result))
      )
        throw new UnsupportedEvidenceError(
          "Unsupported JUnit execution status",
        );
      const notRun =
        status === "notrun" || result === "skipped" || result === "suppressed";
      if (notRun && outcomes.some(([, value]) => value !== "skipped"))
        throw new Error("JUnit testcase has conflicting execution status");
      const outcome: TestOutcome =
        outcomes[0]?.[1] ?? (notRun ? "skipped" : "passed");
      const name = attribute(test, "name");
      if (
        name === undefined ||
        (!name.trim() && outcome !== "failed" && outcome !== "error")
      )
        throw new Error("Missing name attribute");
      const className = attribute(test, "classname") ?? null;
      const file = attribute(test, "file") ?? null;
      const identity = JSON.stringify([path, className, name, file]);
      const occurrence = (occurrences.get(identity) ?? 0) + 1;
      occurrences.set(identity, occurrence);
      const messages = outcomes.flatMap(([tag]) =>
        children(test, tag).map((item) =>
          [attribute(item, "message"), content(item)]
            .filter(Boolean)
            .join("\n")
            .slice(0, 8192),
        ),
      );
      const properties = children(test, "properties").flatMap((group) =>
        children(group, "property").map((property) => ({
          name: requiredAttribute(property, "name"),
          value: attribute(property, "value") ?? content(property),
        })),
      );
      cases.push({
        id: createHash("sha256")
          .update(JSON.stringify([identity, occurrence]))
          .digest("hex"),
        suite: path,
        name,
        className,
        file,
        occurrence,
        line: numberAttribute(test, "line", true) ?? null,
        durationSeconds: numberAttribute(test, "time") ?? null,
        outcome,
        messages,
        properties,
      });
    }
    for (const suite of children(parent, "testsuite"))
      visit(suite, [...path, requiredAttribute(suite, "name")], depth + 1);
    const counts = summarize(cases.slice(start));
    reconcile(parent, "tests", counts.total);
    reconcile(parent, "failures", counts.failed);
    reconcile(parent, "errors", counts.error);
    reconcile(parent, "skipped", counts.skipped);
  }

  if (containers.length) visit(containers[0]!, [], 0);
  else visit(suites[0]!, [requiredAttribute(suites[0]!, "name")], 0);
  const counts = summarize(cases);
  const outcome = counts.error
    ? "error"
    : counts.failed
      ? "failed"
      : counts.passed
        ? "passed"
        : "skipped";
  return { kind: "tests", outcome, counts, cases };
}
