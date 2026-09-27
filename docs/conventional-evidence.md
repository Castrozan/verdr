# Import conventional test evidence

`verdr import` consumes reports from existing test and coverage runners. It does not execute tests or turn coverage into a passing quality score. JUnit XML preserves individual outcomes and repeated test identities; Cobertura XML preserves measured files, lines and branch counts. Parsing uses [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser); JUnit follows the [common format conventions](https://github.com/testmoapp/junitxml).

Write a run context alongside the report:

```json
{
  "schemaVersion": 1,
  "id": "unit-linux",
  "label": "Unit tests on Linux",
  "subject": { "repository": "example/project", "revision": "FULL_COMMIT" },
  "run": {
    "id": "RUN_ID",
    "url": "https://example.test/runs/RUN_ID",
    "startedAt": "2026-09-26T12:00:00Z",
    "completedAt": "2026-09-26T12:01:00Z"
  },
  "scope": {
    "name": "library",
    "tier": "unit",
    "platform": "linux",
    "exclusions": ["generated sources"]
  },
  "sourceUri": "https://example.test/runs/RUN_ID/artifacts/junit.xml",
  "maxAgeSeconds": 86400
}
```

The timestamps must identify the producing run. Use an absolute HTTP URL or an artifact-relative source URI for drilldown. `subject.artifactDigest` optionally binds the evidence to an exact emitted artifact. Metadata is a producer declaration, not an independent source attestation.

```sh
verdr import junit junit.xml --context run.json --output tests.json
verdr import cobertura coverage.xml --context coverage-run.json --output coverage.json
```

Each output records the input SHA-256, subject, run, scope, observation time, freshness policy, validity and measurement. File modification time before the declared run makes the evidence pre-existing. Missing, malformed and empty reports remain visible as unusable evidence; declared test or coverage counts must reconcile with observed records. An older run remains stale even when its report is copied into a newly created file. Future completion timestamps are rejected.

JUnit retains nested suite names, class/name/file identity, line, duration, properties, messages and occurrence number for repeated identities. Failures, errors and skips remain distinct. Cobertura retains source roots and per-file hit and branch counts; omitted branch measurement remains null. Unknown coverage thresholds are not invented.

The importer accepts UTF-8 XML up to 16 MiB. Document type and entity declarations, conflicting test outcomes, duplicated coverage lines and inconsistent counters are rejected. Preserve the original report at the declared source URI; imported messages are bounded to 8192 characters each. A report containing no tests or executable lines is empty evidence.

Exit zero means usable passing test evidence or usable coverage measurement. Exit one retains a JSON output with failing, errored, wholly skipped or unusable evidence. Exit two means a command/context/output error. Existing output files are never overwritten. Coverage measurement has no implied pass threshold. Freshness is evaluated at import time and must be reevaluated by consumers as time advances.

JUnit setup or teardown failures may carry an explicitly empty testcase name, as
Bats emits when setup fails before any test body runs. The importer preserves that
empty name, the failure or error outcome, suite, message and occurrence identity.
It does not invent successful test cases for bodies that never ran. Missing name
attributes and unnamed successful or skipped cases remain malformed evidence.
