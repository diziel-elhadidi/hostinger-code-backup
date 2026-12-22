'use strict';
// test/credit-notes-silent.test.js — ٢٢ ديسمبر ٢٠٢٦ (قرار main): اقفل الصمت على credit_notes.
//
// العيب: creditnotes.js فيه CREATE TABLE، بس مفيش أي ملف تطبيق بيعمل له require، فالجدول عمره ما اتعمل.
// compute.js و journal.js بيقراوا منه جوه try/catch، فالإشعارات الدائنة كانت بتتخطى في صمت.
//
// التيست بيثبت بالتنفيذ:
//   ١) الجدول مش موجود → الدالة بترجّع صفر سطور وبس، وكانت ساكتة (دلوقتي بتكتب لوج بالسبب).
//   ٢) بعد ensure() الجدول موجود وفاضي → نفس النتيجة بالحرف: صفر سطور. **الأرقام مابتتغيّرش.**
//   ٣) إشعار واحد في الجدول → سطر واحد في الدفتر بإشارة سالبة، والقيود بتتولد.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });

function run(code) {
  const DIR = fs.mkdtempSync(path.join(BASE, 'dz-cn-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
  const env = Object.assign({}, process.env, { NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE, BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json') });
  delete env.DZ_SRC_DB;
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env, encoding: 'utf8', timeout: 180000 });
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  const m = String(r.stdout || '').match(/RESULT=(\{.*\})/);
  if (!m) throw new Error('الطفل مرجّعش نتيجة: ' + String(r.stdout || '').slice(-400) + ' | ' + String(r.stderr || '').slice(-400));
  return { res: JSON.parse(m[1]), stderr: String(r.stderr || '') };
}

const PRE = `
const D = require('./db');
const out = {};
`;

test('١) جدول مش موجود: صفر سطور + لوج واضح بدل الصمت', () => {
  const { res, stderr } = run(PRE + `
D.db.exec('DROP TABLE IF EXISTS credit_notes');
const C = require('./compute');
out.rows_missing = C.creditNoteLedgerRows().length;
out.table_after = !!D.db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='credit_notes'").get();
console.log('RESULT=' + JSON.stringify(out));
`);
  assert.strictEqual(res.rows_missing, 0, 'لازم صفر سطور');
  assert.strictEqual(res.table_after, false, 'الجدول لسه مش موجود');
  // اللوج بيطلع على stderr من نفس العملية
  assert.ok(/credit_notes \(compute\)/.test(stderr), 'مفيش لوج واضح للسبب: ' + stderr.slice(-300));
});

test('٢) جدول موجود وفاضي: نفس الأرقام بالحرف — صفر تغيير', () => {
  const { res } = run(PRE + `
require('./creditnotes').ensure();
out.table_after = !!D.db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='credit_notes'").get();
out.rows_empty = require('./compute').creditNoteLedgerRows().length;
console.log('RESULT=' + JSON.stringify(out));
`);
  assert.strictEqual(res.table_after, true, 'ensure() ماعملش الجدول');
  assert.strictEqual(res.rows_empty, 0, 'الجدول الفاضي لازم يدي صفر سطور — نفس رقم الحالة اللي قبله');
});

test('٣) إشعار واحد: بيتحسب في الدفتر بإشارة سالبة', () => {
  const { res } = run(PRE + `
require('./creditnotes').ensure();
D.db.prepare("INSERT INTO credit_notes(code,party,party_name,currency,issue_date,invoice_no,reason,subtotal,vat_rate,vat_amount,total,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
  .run('CN-1','P1','عميل','EGP','2026-12-10','INV-9','خصم',1000,14,140,1140,'معتمد');
const rows = require('./compute').creditNoteLedgerRows();
out.n = rows.length;
out.first = rows[0] || null;
console.log('RESULT=' + JSON.stringify(out));
`);
  assert.strictEqual(res.n, 1, 'الإشعار ماتحسبش');
  assert.strictEqual(res.first.code, 'CN-1');
  assert.strictEqual(res.first.net, -1000, 'الصافي لازم يبقى سالب');
  assert.strictEqual(res.first.vat, -140, 'الضريبة سالبة');
  assert.strictEqual(res.first.total, -1140, 'الإجمالي سالب');
  assert.strictEqual(res.first._credit_note, 'CN-1', 'الوسم اللي journal.js بيتخطاه بيه');
});
