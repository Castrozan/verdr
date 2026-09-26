import type {
  CoverageCount,
  CoverageFile,
  CoverageMeasurement,
} from "./model.js";
import {
  attribute,
  children,
  content,
  numberAttribute,
  parseXml,
  reconcile,
  requiredAttribute,
  type XmlElement,
} from "./xml.js";

function branches(line: XmlElement): CoverageCount | null {
  if (attribute(line, "branch") !== "true") return null;
  const value = requiredAttribute(line, "condition-coverage");
  const match = /^\s*\d+(?:\.\d+)?%\s*\((\d+)\/(\d+)\)\s*$/.exec(value);
  if (!match)
    throw new Error("Cobertura branch line lacks covered/total counts");
  const covered = Number(match[1]);
  const total = Number(match[2]);
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(covered) ||
    total === 0 ||
    covered > total
  )
    throw new Error("Invalid Cobertura branch counts");
  return { covered, total };
}

export function importCobertura(text: string): CoverageMeasurement {
  const roots = children(parseXml(text), "coverage");
  if (roots.length !== 1)
    throw new Error("Cobertura requires one coverage root");
  const root = roots[0]!;
  const files = new Map<string, Map<number, CoverageFile["lines"][number]>>();
  for (const group of children(root, "packages")) {
    for (const packageElement of children(group, "package")) {
      for (const classes of children(packageElement, "classes")) {
        for (const classElement of children(classes, "class")) {
          const path = requiredAttribute(classElement, "filename");
          const lines =
            files.get(path) ?? new Map<number, CoverageFile["lines"][number]>();
          for (const lineGroup of children(classElement, "lines")) {
            for (const line of children(lineGroup, "line")) {
              const number = numberAttribute(line, "number", true);
              const hits = numberAttribute(line, "hits", true);
              if (!number || hits === undefined)
                throw new Error("Coverage line requires number and hits");
              if (lines.has(number))
                throw new Error(`Duplicate coverage line ${path}:${number}`);
              lines.set(number, { number, hits, branches: branches(line) });
              if (lines.size > 100000)
                throw new Error("Coverage file exceeds 100000 lines");
            }
          }
          files.set(path, lines);
          if (files.size > 10000)
            throw new Error("Coverage report exceeds 10000 files");
        }
      }
    }
  }
  const measurement: CoverageMeasurement = {
    kind: "coverage",
    outcome: "measured",
    sources: children(root, "sources").flatMap((group) =>
      children(group, "source").map(content),
    ),
    files: [],
    lineCoverage: { covered: 0, total: 0 },
    branchCoverage: null,
  };
  const branchCoverage = { covered: 0, total: 0 };
  for (const [path, indexedLines] of files) {
    const lines = [...indexedLines.values()];
    lines.sort((left, right) => left.number - right.number);
    const fileBranches = { covered: 0, total: 0 };
    for (const line of lines) {
      if (!line.branches) continue;
      fileBranches.covered += line.branches.covered;
      fileBranches.total += line.branches.total;
    }
    const file: CoverageFile = {
      path,
      lines,
      lineCoverage: {
        covered: lines.filter((line) => line.hits > 0).length,
        total: lines.length,
      },
      branchCoverage: fileBranches.total ? fileBranches : null,
    };
    measurement.files.push(file);
    measurement.lineCoverage.covered += file.lineCoverage.covered;
    measurement.lineCoverage.total += file.lineCoverage.total;
    branchCoverage.covered += fileBranches.covered;
    branchCoverage.total += fileBranches.total;
  }
  for (const name of ["lines-covered", "lines-valid"])
    if (numberAttribute(root, name, true) === undefined)
      throw new Error(`Missing ${name} total`);
  reconcile(root, "lines-covered", measurement.lineCoverage.covered);
  reconcile(root, "lines-valid", measurement.lineCoverage.total);
  const declaresBranches = attribute(root, "branches-valid") !== undefined;
  if (declaresBranches || branchCoverage.total) {
    if (
      numberAttribute(root, "branches-valid", true) === undefined ||
      numberAttribute(root, "branches-covered", true) === undefined
    )
      throw new Error("Cobertura branch totals must include covered and valid");
    reconcile(root, "branches-covered", branchCoverage.covered);
    reconcile(root, "branches-valid", branchCoverage.total);
    measurement.branchCoverage = branchCoverage;
  }
  return measurement;
}
