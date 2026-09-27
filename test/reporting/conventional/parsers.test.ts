import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { importJunit } from "../../../src/conventional/junit.js";
import { importCobertura } from "../../../src/conventional/cobertura.js";

const junit = await readFile(
  new URL("./fixtures/junit.xml", import.meta.url),
  "utf8",
);
const cobertura = await readFile(
  new URL("./fixtures/cobertura.xml", import.meta.url),
  "utf8",
);

test("JUnit preserves outcomes, identity, repetitions, duration and properties", () => {
  const result = importJunit(junit);
  assert.deepEqual(result.counts, {
    passed: 2,
    failed: 1,
    error: 1,
    skipped: 1,
    total: 5,
  });
  assert.equal(result.outcome, "error");
  const first = result.cases[0]!;
  assert.deepEqual(first.suite, ["outer", "unit"]);
  assert.equal(first.name, "repeated & safe");
  assert.equal(first.durationSeconds, 0.125);
  assert.equal(first.line, 4);
  assert.equal(first.file, "vector.ts");
  assert.deepEqual(first.properties, [{ name: "seed", value: "42" }]);
  assert.deepEqual(
    result.cases.slice(0, 2).map((item) => item.occurrence),
    [1, 2],
  );
  assert.notEqual(first.id, result.cases[1]!.id);
  assert.deepEqual(result.cases[2]!.messages, ["expected 2\nactual 3"]);
  assert.equal(result.cases[2]!.durationSeconds, null);
});

test("JUnit rejects missing cases, impossible counts and conflicting outcomes", () => {
  assert.throws(
    () => importJunit('<testsuite name="unit" tests="1"/>'),
    /disagrees/,
  );
  assert.throws(
    () => importJunit(junit.replace('failures="1"', 'failures="0"')),
    /disagrees/,
  );
  assert.throws(
    () =>
      importJunit(
        '<testsuite name="unit"><testcase name="x"><failure/><skipped/></testcase></testsuite>',
      ),
    /conflicting/,
  );
  assert.throws(
    () => importJunit('<testsuite name="unit"><testcase/></testsuite>'),
    /name/,
  );
  assert.throws(
    () =>
      importJunit(
        '<testsuite name="unit"><testcase name="x" time="NaN"/></testsuite>',
      ),
    /nonnegative/,
  );
});

test("Cobertura preserves measured scope and reconciles line and branch counts", () => {
  const result = importCobertura(cobertura);
  assert.equal(result.outcome, "measured");
  assert.deepEqual(result.sources, ["src"]);
  assert.deepEqual(result.lineCoverage, { covered: 1, total: 2 });
  assert.deepEqual(result.branchCoverage, { covered: 1, total: 2 });
  assert.equal(result.files[0]!.path, "vector.ts");
  assert.deepEqual(result.files[0]!.lines, [
    { number: 2, hits: 3, branches: { covered: 1, total: 2 } },
    { number: 3, hits: 0, branches: null },
  ]);
  assert.throws(
    () =>
      importCobertura(
        cobertura.replace('lines-covered="1"', 'lines-covered="2"'),
      ),
    /disagrees/,
  );
  assert.throws(
    () =>
      importCobertura(
        cobertura.replace(
          'condition-coverage="50% (1/2)"',
          'condition-coverage="50% (3/2)"',
        ),
      ),
    /branch counts/,
  );
  assert.throws(
    () => importCobertura(cobertura.replace('number="3"', 'number="2"')),
    /Duplicate/,
  );
});

test("XML validation rejects malformed documents and entity declarations", () => {
  assert.throws(() =>
    importJunit('<testsuite name="unit"><testcase name="x"></testsuite>'),
  );
  assert.throws(
    () =>
      importJunit(
        '<!DOCTYPE x [<!ENTITY secret SYSTEM "file:///etc/passwd">]><testsuite name="x"/>',
      ),
    /declarations/,
  );
  assert.throws(() => importJunit("<other/>"), /root/);
});

test("JUnit does not turn an explicit not-run status into a pass", () => {
  const result = importJunit(
    '<testsuite name="unit"><testcase name="x" status="notrun" result="suppressed"/></testsuite>',
  );
  assert.equal(result.outcome, "skipped");
  assert.equal(result.counts.passed, 0);
  assert.throws(
    () =>
      importJunit(
        '<testsuite name="unit"><testcase name="x" status="pending"/></testsuite>',
      ),
    /Unsupported/,
  );
});

test("JUnit retains unnamed setup failures without inventing names or successful cases", () => {
  const result = importJunit(
    '<testsuite name="setup.bats" tests="2" failures="1" errors="1"><testcase classname="setup.bats" name=""><failure type="failure">setup_file failed</failure></testcase><testcase classname="setup.bats" name=""><error>teardown_file failed</error></testcase></testsuite>',
  );
  assert.deepEqual(result.counts, {
    passed: 0,
    failed: 1,
    error: 1,
    skipped: 0,
    total: 2,
  });
  assert.equal(result.outcome, "error");
  assert.deepEqual(
    result.cases.map((item) => item.name),
    ["", ""],
  );
  assert.deepEqual(
    result.cases.map((item) => item.occurrence),
    [1, 2],
  );
  assert.notEqual(result.cases[0]!.id, result.cases[1]!.id);
  assert.deepEqual(result.cases[0]!.messages, ["setup_file failed"]);
  assert.throws(
    () =>
      importJunit(
        '<testsuite name="setup.bats"><testcase name=""/></testsuite>',
      ),
    /name/,
  );
  assert.throws(
    () =>
      importJunit(
        '<testsuite name="setup.bats"><testcase><failure/></testcase></testsuite>',
      ),
    /name/,
  );
});
