# `byox-db` — Build Your Own Embedded SQL Database with WAL & Index

Base de datos SQL embebida construida desde cero con parser Mini-SQL, índice ordenado por clave primaria, transacciones atómicas (`BEGIN`/`COMMIT`/`ROLLBACK`) y Write-Ahead Log (WAL) con checksum SHA-256 para recuperación ante fallos.

```bash
node --test tests/*.test.ts
node scripts/run-guardrails.ts
```
