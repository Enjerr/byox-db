import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDbDispatcher } from '../src/ui/server.ts';

function collectTextFiles(root: string, dir: string, out: Array<{ path: string; content: string }>): void {
  if (!existsSync(dir)) {
    return;
  }
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git' || entry === 'dist') {
      continue;
    }
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      collectTextFiles(root, full, out);
    } else if (stat.isFile() && stat.size <= 512 * 1024) {
      if (/\.(?:ts|js|mjs|json|md|yml|yaml|html|sh)$/.test(entry) || entry === '.cursorrules' || entry === 'pre-commit') {
        out.push({ path: relative(root, full).replace(/\\/g, '/'), content: readFileSync(full, 'utf8') });
      }
    }
  }
}

function checkGuardrails(srcFiles: Array<{ path: string; content: string }>): string[] {
  const errors: string[] = [];
  const forbidden = [
    new RegExp(['\\buse', 'Effect\\s*\\('].join('')),
    new RegExp(['(?:', ':\\s*any\\b', '|', '\\bas\\s+any\\b', ')'].join('')),
    new RegExp(['\\b(?:', 'eval\\s*\\(', '|', 'new\\s+Function\\s*\\(', ')'].join(''))
  ];

  for (const file of srcFiles) {
    const text = file.content;
    let inSingle = false;
    let inDouble = false;
    let inTemplate = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const next = text[i + 1] ?? '';
      if (inSingle) {
        if (ch === '\\') { i += 1; } else if (ch === "'") { inSingle = false; }
        continue;
      }
      if (inDouble) {
        if (ch === '\\') { i += 1; } else if (ch === '"') { inDouble = false; }
        continue;
      }
      if (inTemplate) {
        if (ch === '\\') { i += 1; } else if (ch === '`') { inTemplate = false; }
        continue;
      }
      if (ch === "'") { inSingle = true; continue; }
      if (ch === '"') { inDouble = true; continue; }
      if (ch === '`') { inTemplate = true; continue; }
      if ((ch === '/' && next === '/') || (ch === '/' && next === '*')) {
        errors.push(`Comment forbidden in ${file.path}`);
        break;
      }
    }

    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      if (file.path.startsWith('src/core/') && /^\s*(?:import|export)\b.*['"](?:node:(?:fs|http|net|child_process)|\.\.\/(?:adapters|ui|cli)\/)/.test(line)) {
        errors.push(`Core boundary violation in ${file.path}:${idx + 1}`);
      }
      if (file.path.startsWith('src/adapters/') && /^\s*(?:import|export)\b.*['"]\.\.\/(?:ui|cli)\//.test(line)) {
        errors.push(`Adapter boundary violation in ${file.path}:${idx + 1}`);
      }
      if (file.path.startsWith('src/ui/') && /^\s*(?:import|export)\b.*['"]\.\.\/cli\//.test(line)) {
        errors.push(`UI boundary violation in ${file.path}:${idx + 1}`);
      }
      for (const regex of forbidden) {
        if (regex.test(line)) {
          errors.push(`Banned pattern in ${file.path}:${idx + 1}`);
        }
      }
    }
  }
  return errors;
}

async function main(): Promise<void> {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const allFiles: Array<{ path: string; content: string }> = [];
  collectTextFiles(repoRoot, repoRoot, allFiles);
  const srcFiles = allFiles.filter((f) => f.path.startsWith('src/') && f.path.endsWith('.ts'));
  const errors = checkGuardrails(srcFiles);

  if (!existsSync(join(repoRoot, 'feature-map.json'))) {
    errors.push('Missing feature-map.json');
  }

  const dispatch = createDbDispatcher();
  const home = await dispatch('GET', '/');
  if (home.status !== 200 || !home.body.includes('id="tables-list"')) {
    errors.push('UI verification failed for GET /');
  }

  if (errors.length > 0) {
    process.stderr.write(errors.join('\n') + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`byox-db guardrails PASSED (${allFiles.length} files, 0 violations, UI verified).\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(String(err) + '\n');
  process.exitCode = 1;
});
