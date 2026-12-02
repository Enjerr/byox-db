# Feature Map — `byox-db`

## Architecture
- `src/core/wal.ts` — JSONL Write-Ahead Log record framing with SHA-256 checksums.
- `src/core/sql-parser.ts` — Mini-SQL lexer & parser (`CREATE TABLE`, `INSERT`, `SELECT`, `UPDATE`, `DELETE`, `BEGIN`, `COMMIT`, `ROLLBACK`).
- `src/core/engine.ts` — Relational engine with sorted primary-key binary search index, atomic transaction snapshots, and WAL replay.
- `src/adapters/memory-wal.ts` & `src/adapters/file-wal.ts` — In-memory and disk WAL storage adapters.
- `src/ui/server.ts` — Web Database Studio (`GET /`, `GET /api/tables`, `POST /api/query`, `GET /api/wal`).
- `src/cli/index.ts` — Mini-SQL CLI runner.

## Verification
`node scripts/run-guardrails.ts && node --test tests/*.test.ts`
