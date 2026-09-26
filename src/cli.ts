#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { importCommand } from "./conventional/command.js";

try {
  if (process.argv[2] === "import") {
    await importCommand(process.argv.slice(3));
  } else if (process.argv[2] === "overview") {
    const { overviewCommand } = await import("./overview/command.js");
    await overviewCommand(process.argv.slice(3));
  } else {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        output: { type: "string" },
        artifact: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      process.stdout.write(
        "Usage: verdr run SUITE.json --output FRESH_DIRECTORY [--artifact EMITTED_ROOT]\n       verdr import junit|cobertura INPUT --context RUN.json --output EVIDENCE.json\n       verdr overview MANIFEST.json --output FRESH_DIRECTORY\n",
      );
    } else {
      if (
        positionals.length !== 2 ||
        positionals[0] !== "run" ||
        !values.output
      )
        throw new Error(
          "Usage: verdr run SUITE.json --output FRESH_DIRECTORY [--artifact EMITTED_ROOT]",
        );
      const path = resolve(positionals[1]!);
      const configuration = JSON.parse(await readFile(path, "utf8"));
      if (values.artifact)
        configuration.artifact = {
          ...configuration.artifact,
          root: resolve(values.artifact),
        };
      const { runSuite } = await import("./runner.js");
      const report = await runSuite(
        configuration,
        values.output,
        dirname(path),
      );
      process.stdout.write(
        `${report.gate.toUpperCase()}: ${report.summary.pass}/${report.summary.expected} cases passed; ${report.summary.error} errors; ${report.summary["not-run"]} not run\n${resolve(values.output, "index.html")}\n`,
      );
      process.exitCode = report.gate === "pass" ? 0 : 1;
    }
  }
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
}
