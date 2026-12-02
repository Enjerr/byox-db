# `byox-db` Agent Skill
1. Consult `FEATURE_MAP.md` and `feature-map.json` before changing SQL parser, WAL framing, or index structures.
2. Keep `src/core/` pure (only `node:crypto` and `src/core/`, no `node:fs` or `node:http`).
3. Zero comments in `src/**/*.ts`. No `useEffect`, explicit `any`, `eval`, or hardcoded secrets.
4. Run `node --test tests/*.test.ts` and `node scripts/run-guardrails.ts` after every change.
