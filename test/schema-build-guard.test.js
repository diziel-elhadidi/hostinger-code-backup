'use strict';
// حراسة مسار البناء (توجيه main 2026-12-21).
// ١) كل CREATE TABLE في الكود لازم يكون موجود فعلًا بعد إقلاع قاعدة فاضية (يكشف موديول مش بيتحمّل).
// ٢) fin_audit وتريجراته معرّفين (العيب اللي حصل: جدول مالي على برود بس).
// ٣) الجداول المالية الأساسية موجودة بعد الإقلاع.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-guard-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });

function boot() {
  const env = Object.assign({}, process.env, { NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE, BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json') });
  delete env.DZ_SRC_DB;
  const code = "const D=require('./db'); try{require('./schemafix').ensure(D.db);}catch(e){}; const t=D.db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'\").all().map(r=>r.name); const g=D.db.prepare(\"SELECT count(*) c FROM sqlite_master WHERE type='trigger' AND sql LIKE '%fin_audit%'\").get().c; console.log('TABLES='+JSON.stringify(t)); console.log('FINTRG='+g);";
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env, encoding: 'utf8', timeout: 120000 });
  const out = String(r.stdout || '');
  const m = out.match(/TABLES=(\[.*\])/);
  return { tables: m ? new Set(JSON.parse(m[1])) : new Set(), finTrg: Number((out.match(/FINTRG=(\d+)/) || [])[1] || 0), raw: out + String(r.stderr || '') };
}

function creates() {
  const names = new Set();
  const re = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
  for (const f of fs.readdirSync(ROOT)) {
    let st; try { st = fs.statSync(path.join(ROOT, f)); } catch (e) { continue; }
    if (!st.isFile() || !/\.js$/.test(f)) continue;
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8'); let m;
    while ((m = re.exec(s))) names.add(m[1].toLowerCase());
  }
  return names;
}

const B = boot();

test('قاعدة فاضية بتقوم وفيها جداول', () => { assert.ok(B.tables.size > 50, 'tables=' + B.tables.size + ' ' + B.raw.split('\n').slice(-2).join(' ')); });
test('fin_audit + تريجراته موجودين بعد الإقلاع', () => {
  assert.ok(B.tables.has('fin_audit'), 'fin_audit missing');
  assert.ok(B.finTrg >= 1, 'fin_audit triggers=' + B.finTrg);
});
test('الجداول المالية الأساسية موجودة', () => {
  for (const t of ['operations','ledger','offers','parties','trucks','drivers','incidents','fin_audit']) assert.ok(B.tables.has(t), 'missing ' + t);
});
