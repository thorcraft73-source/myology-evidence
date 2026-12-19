# Changelog

## Unreleased

- `grade()`: a single study that has not been replicated now caps at `established`. `verified` needs `rep: "replicated"` or a meta-analysis, so one small trial can no longer outrank a large replicated body of work.

## 0.1.0

- `grade()`: derive an evidence tier from design, species, sample size, replication, direction and magnitude, with the four caps.
- `createChecker()`: check effects of a compound against openFDA labels and PubMed, with MeSH and spelling expansion.
- `myology-evidence` command line tool.
- `myology-evidence-mcp` MCP server with `grade_evidence` and `check_claim`, plus a Claude Code plugin.
- JSON Schema for the evidence record.
