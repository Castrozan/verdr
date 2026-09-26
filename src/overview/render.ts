import type { OverviewEvidence, QualityOverview } from "./model.js";

function escape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function link(uri: string | undefined | null, label: string): string {
  if (!uri) return "";
  const safe =
    /^https?:\/\//i.test(uri) ||
    (!/^[a-z][a-z0-9+.-]*:/i.test(uri) &&
      !/[\\\s]/.test(uri) &&
      !uri.startsWith("//"));
  return safe ? `<a href="${escape(uri)}">${escape(label)}</a>` : escape(label);
}

function measurementText(evidence: OverviewEvidence): string {
  const measurement = evidence.measurement;
  if (!measurement) return "No measurement";
  if (measurement.kind === "tests") {
    const count = measurement.counts;
    return `${count.passed}/${count.total} passed · ${count.failed} failed · ${count.error} errors · ${count.skipped} skipped${measurement.durationSeconds === null ? "" : ` · ${measurement.durationSeconds} test seconds`}`;
  }
  if (measurement.kind === "coverage")
    return `${measurement.lineCoverage.covered}/${measurement.lineCoverage.total} lines covered · ${measurement.branchCoverage ? `${measurement.branchCoverage.covered}/${measurement.branchCoverage.total} branches covered` : "Branches unmeasured"} · ${measurement.files} files`;
  const count = measurement.counts;
  return `${count.pass}/${count.expected} cases passed · ${count.fail} failed · ${count.error} errors · ${count["not-run"]} not run`;
}

function evidenceCard(evidence: OverviewEvidence): string {
  const cases =
    evidence.measurement?.kind === "artifact"
      ? `<table><thead><tr><th>Case</th><th>Target</th><th>Capability</th><th>Outcome</th><th>Reason</th></tr></thead><tbody>${evidence.measurement.cases.map((item) => `<tr><td>${escape(item.id)}</td><td>${escape(item.target ?? "Shared")}</td><td>${escape(item.kind)}</td><td>${item.status}</td><td>${escape(item.reason)}</td></tr>`).join("")}</tbody></table>`
      : "";
  return `<article data-completed="${escape(evidence.run?.completedAt ?? "")}" data-max-age="${evidence.freshness.maxAgeSeconds}" data-validity="${evidence.validity}" data-freshness="${evidence.freshness.status}" data-outcome="${evidence.outcome}">
<h3>${escape(evidence.label)}</h3><p>${escape(evidence.scope.name)} · ${escape(evidence.scope.tier)} · ${escape(evidence.scope.platform)}${evidence.target ? ` · ${escape(evidence.target)}` : ""}</p>
<p class="status"><strong>${evidence.outcome}</strong> · Evidence: ${evidence.validity} · <span class="freshness">${evidence.freshness.status}</span></p><p>${measurementText(evidence)}</p>
<p>Measured: ${escape(evidence.run?.completedAt ?? "Unknown")} · Freshness window: ${evidence.freshness.maxAgeSeconds} seconds</p>
<p>Revision: <code>${escape(evidence.subject.revision)}</code>${evidence.subject.artifactDigest ? `<br>Artifact: <code>${evidence.subject.artifactDigest}</code>` : ""}</p>
${evidence.scope.exclusions.length ? `<p>Excluded: ${escape(evidence.scope.exclusions.join("; "))}</p>` : ""}
${evidence.issues.length ? `<ul>${evidence.issues.map((issue) => `<li>${escape(issue)}</li>`).join("")}</ul>` : ""}
<p>${[link(evidence.run?.url, "Producing run"), link(evidence.source?.uri, "Raw artifact"), link(evidence.detailsUri, "Evidence details")].filter(Boolean).join(" · ")}</p>${cases}</article>`;
}

export function renderOverview(overview: QualityOverview): string {
  const categories = [
    "artifact",
    "tests",
    "coverage",
    "mutation",
    "instruction",
  ] as const;
  const sections = categories
    .map((category) => {
      const evidence = overview.evidence.filter(
        (item) => item.category === category,
      );
      return evidence.length
        ? `<section><h2>${category[0]!.toUpperCase()}${category.slice(1)}</h2>${evidence.map(evidenceCard).join("\n")}</section>`
        : "";
    })
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(overview.name)} | Verdr</title>
<style>body{font:16px system-ui,sans-serif;margin:3rem auto;padding:0 1.5rem;max-width:1100px;background:#f8faf9;color:#192b2a}h1{font-size:2.4rem}h2{margin-top:2rem}code{overflow-wrap:anywhere}article{padding:1rem;margin:1rem 0;background:white;border:1px solid #d5dedb}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #d5dedb;vertical-align:top}a{color:#175e77}.status{color:#685514}[data-validity="valid"][data-freshness="fresh"][data-outcome="passed"] .status{color:#086441}[data-outcome="failed"] .status,[data-outcome="error"] .status{color:#a22222}</style></head>
<body><p>VERDR / QUALITY OVERVIEW</p><h1>${escape(overview.name)}</h1><p>${escape(overview.subject.repository)} · <code>${escape(overview.subject.revision)}</code></p>
<p>Generated ${escape(overview.generatedAt)}. ${overview.evidence.length} declared evidence items. Freshness belongs to each measurement.</p>${sections}
<h2>Claim limits</h2><ul>${overview.limits.map((limit) => `<li>${escape(limit)}</li>`).join("")}</ul><p><a href="overview.json">Overview JSON</a> · <a href="overview.schema.json">Version 1 schema</a></p>
<script>function refreshFreshness(){for(const item of document.querySelectorAll('article[data-completed]')){const completed=Date.parse(item.dataset.completed);const age=(Date.now()-completed)/1000;const status=!Number.isFinite(age)||age<0?'unknown':age>Number(item.dataset.maxAge)?'stale':'fresh';item.dataset.freshness=status;item.querySelector('.freshness').textContent=status}}refreshFreshness();setInterval(refreshFreshness,60000);</script></body></html>`;
}
