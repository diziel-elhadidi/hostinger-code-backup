'use strict';
// ops/sql-lint.js — فحص بناء استعلامات SQL: كل مكان بيتبني فيه استعلام بـinterpolation أو
// concatenation بيتطبع بالملف والسطر ونص الاستعلام والسبب. الاستثناءات بأسبابها في ops/sql-allowlist.js.
//
//   node ops/sql-lint.js                      # كل الشجرة
//   node ops/sql-lint.js --since release      # الجديد بس (اللي اتضاف من الفرع ده)
//   node ops/sql-lint.js --json
//   node ops/sql-lint.js --since release --strict   # exit 1 لو فيه تحذير غير مسموح
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKIP_DIR = new Set(['node_modules', '.git', 'test', 'public', 'app-private', 'hbuilds', 'backups']);
const SQL_RE = /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|CREATE\s+TABLE)\b/i;
const CALL_RE = /\.(prepare|exec|all|get|run|pluck|each)\s*\(/;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.github') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name) && !e.name.startsWith('.testdata')) walk(p, out); continue; }
    if (e.isFile() && /\.(js|cjs|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

// أسطر مضافة من مرجع معيّن (git diff -U0) → Map(file → Set(line))
function addedLines(since) {
  const run = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let out = '';
  try { out = run(['diff', '-U0', since + '...HEAD', '--', '*.js', '*.cjs', '*.mjs']); }
  catch (e) { try { out = run(['diff', '-U0', since, '--', '*.js', '*.cjs', '*.mjs']); } catch (e2) { return null; } }
  const map = new Map(); let cur = null;
  for (const ln of out.split('\n')) {
    const m = /^\+\+\+ b\/(.+)$/.exec(ln);
    if (m) { cur = m[1]; if (!map.has(cur)) map.set(cur, new Set()); continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(ln);
    if (h && cur) { const start = +h[1], n = h[2] === undefined ? 1 : +h[2]; for (let i = 0; i < n; i++) map.get(cur).add(start + i); }
  }
  return map;
}

// السبب: إيه اللي بيتحط جوّه الاستعلام؟
function reasonOf(line) {
  const tpl = /\$\{([^}]*)\}/.exec(line);
  if (tpl) return { kind: 'TEMPLATE', why: 'interpolation جوه نص الاستعلام: ${' + tpl[1].trim().slice(0, 80) + '}' };
  const cc = /['"]\s*\+\s*([A-Za-z_$][\w$.\[\]()'" ]{0,60})/.exec(line);
  if (cc) return { kind: 'CONCAT', why: 'concatenation: ' + cc[1].trim().replace(/\s+/g, ' ').slice(0, 80) };
  return { kind: 'CONCAT', why: 'نص استعلام مبني بالتجميع' };
}

// أدوات معروفة بترجّع جزء SQL من قيمة حرفية في الكود (مش من المستخدم) — بتتطبع في باب لوحدها مش بتختفي
const SAFE_HELPER = [/\$\{\s*(?:D\.)?noTest\(\s*'[^']*'\s*(?:,\s*'[^']*'\s*)?\)\s*\}/, /\$\{\s*(?:L\.)?SQ\(\s*'[^']*'\s*\)\s*\}/];
function scan(onlyAdded) {
  const allow = require('./sql-allowlist');
  const findings = [], suppressed = [], helpers = [];
  for (const abs of walk(ROOT, [])) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    let src; try { src = fs.readFileSync(abs, 'utf8'); } catch (e) { continue; }
    if (!SQL_RE.test(src)) continue;
    const added = onlyAdded ? (onlyAdded.get(rel) || null) : null;
    if (onlyAdded && !added) continue;
    src.split('\n').forEach((ln, i) => {
      const n = i + 1;
      if (added && !added.has(n)) return;
      if (!SQL_RE.test(ln) || !CALL_RE.test(ln)) return;
      const dynamic = /\$\{/.test(ln) || /['"]\s*\+\s*[A-Za-z_$(]/.test(ln);
      if (!dynamic) return;
      if (SAFE_HELPER.some((re) => re.test(ln))) { helpers.push({ file: rel, line: n, stmt: Array.from(ln.trim()).slice(0, 120).join('') }); return; }
      const r = reasonOf(ln);
      const stmt = Array.from(ln.trim().replace(/\s+/g, ' ')).slice(0, 220).join('');
      const hit = allow.find((a) => a.file === rel && stmt.includes(a.match));
      const item = { file: rel, line: n, kind: r.kind, why: r.why, stmt };
      if (hit) suppressed.push(Object.assign(item, { allow_why: hit.why })); else findings.push(item);
    });
  }
  return { findings, suppressed, helpers };
}

const argv = process.argv.slice(2);
const sinceIdx = argv.indexOf('--since');
const since = sinceIdx >= 0 ? argv[sinceIdx + 1] : null;
const json = argv.includes('--json');
const strict = argv.includes('--strict');
const added = since ? addedLines(since) : null;
if (since && !added) { console.error('مش قادر أقرا git diff من ' + since); process.exit(2); }
const { findings, suppressed, helpers } = scan(added);

if (json) {
  console.log(JSON.stringify({ since: since || null, findings: findings.length, suppressed: suppressed.length, helpers: helpers.length, rows: findings, allowed: suppressed }, null, 2));
} else {
  console.log((since ? 'SQL lint — الجديد بس من ' + since : 'SQL lint — كل الشجرة') + ' · تحذيرات: ' + findings.length + ' · مسموح بسبب: ' + suppressed.length + ' · أدوات بقيمة حرفية: ' + helpers.length);
  for (const f of findings) console.log('\n' + f.file + ':' + f.line + '  [' + f.kind + ']\n  السبب: ' + f.why + '\n  الاستعلام: ' + f.stmt);
  if (suppressed.length) {
    console.log('\n--- مسموح (بسبب مكتوب) ---');
    for (const f of suppressed) console.log(f.file + ':' + f.line + ' — ' + f.allow_why.slice(0, 170));
  }
}
process.exit(strict && findings.length ? 1 : 0);
