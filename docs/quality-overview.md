# Quality overview

`verdr overview MANIFEST.json --output FRESH_DIRECTORY` combines expected artifact, test and coverage evidence into a portable report. It emits `overview.json`, its version 1 JSON Schema, standalone HTML and full evidence details. Missing inputs remain in the declared inventory. A fresh report directory prevents overwriting previous results.

Run the independent example after building Verdr:

```sh
node examples/overview/run.mjs results/overview-example
```

Open `results/overview-example/overview/index.html`. The example runs native Node tests containing one pass, one intentional failure and one skip, plus the standalone emitted-artifact suite. Coverage and mutation stay unmeasured. It needs no Nix, hosted service, credentials or model call. CI retains this report as an artifact.

## Producer contract

The [manifest schema](../src/overview/manifest.ts) is the input authority; the example writes a complete manifest beside its inputs. Paths resolve relative to the manifest. Freeze its evidence inventory and expected suite identity before evaluating results.

Every entry declares an identifier, label, scope, platform, exclusions, optional target expressed as a string or `null`, and freshness window in seconds. The manifest subject identifies the repository and exact revision; measured artifact evidence additionally requires its expected SHA-256 digest.

| Format        | Required producer evidence                                                           | Meaning                                                                                            |
| ------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `verdr`       | Report path, source URI, producing-run URL, expected suite digest and case inventory | Reconciles cases, counts, gate, artifact identity and repository/revision provenance               |
| `junit`       | XML path, source URI and run identity/timestamps                                     | Uses the [JUnit importer](conventional-evidence.md), preserving outcomes and full testcase details |
| `cobertura`   | XML path, source URI and run identity/timestamps                                     | Retains line/branch counts, scope and full file details; no coverage pass threshold is inferred    |
| `unmeasured`  | Category and concrete reason                                                         | A declared gap with no execution claim                                                             |
| `unsupported` | Category and concrete reason                                                         | A capability this configuration cannot exercise                                                    |
| `missing`     | Category and concrete reason                                                         | Expected producer output is absent, possibly before artifact identity was established              |
| `malformed`   | Category and concrete reason                                                         | Producer output cannot supply a usable expected inventory or run identity                          |

Declared unavailable entries retain their reason and optional source URI without claiming a measurement, execution timestamp or artifact digest. Use them when a producer fails before it can supply the fields required by a measured format. If the expected identity is available, keep the measured entry so Verdr inspects its missing or malformed report directly.

For `verdr`, suite provenance must declare `repository` and `revision`. The expected suite digest is SHA-256 of the parsed, defaulted suite with its resolved artifact root, before execution. The example calculates it independently of the result. A mismatched digest, provenance, missing/duplicate case, contradictory count or forged gate makes evidence incompatible. Observed incompatible identity remains visible.

Source URIs point to retained raw artifacts. Run URLs identify the producing execution. Keep the generated detail files with the HTML report; hosted consumers can instead link directly to retained source artifacts and runs. The overview uses compact counts; full testcase and coverage-file records remain in the details.

## Outcomes and freshness

Validity, freshness and execution outcome are independent. A fresh failed test report is usable evidence of failure. An expired pass retains its observed outcome but is unusable as current evidence. Unsupported, malformed, empty, pre-existing and missing inputs never become passes. Producer timestamps and metadata declare conventional provenance; filesystem dates cannot independently attest a tested revision.

The JSON records freshness at generation time. Viewers must recompute it from each producing run's completion timestamp and freshness window. Standalone HTML does so on load and once per minute. Uploading an old report does not refresh its measurement date.

The overview command exits `0` when it has produced the report, including failed or missing evidence, and `2` for invalid configuration or output errors. Report generation is not a quality gate. Continue enforcing the native test runner and Verdr suite exit statuses separately.

Inputs are bounded to 16 MiB each, at most 256 declared evidence items and 100 cases per suite. Mutation measurement, compatible history, instruction effectiveness and deployment claims require their own evidence. The overview does not infer them or combine unlike measurements into one score.
