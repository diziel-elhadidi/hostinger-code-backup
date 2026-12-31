'use strict';
// ============================================================================
// test/backup-check-false-delivered.test.js — BACKUP-CHECK-FALSE-DELIVERED
//   العيب: ops/nightly-delivery.js بيحسب hashOk ويطبعه في اللوج، بس **مش بيدخله في الحكم** —
//   فملف بصمته غلط (اتغيّر/اتلف على القرص) كان لسه بيطلع DELIVERED.
//   الحل: بصمة الملف المحلي لازم تطابق البصمة المسجّلة قبل أي DELIVERED.
//   node test/backup-check-false-delivered.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'ops', 'nightly-delivery.js');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function env(tag, recs, fileBytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-nld-' + tag + '-'));
  const bdir = path.join(dir, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  const last = recs[recs.length - 1];
  if (fileBytes !== null) fs.writeFileSync(path.join(bdir, last.name), fileBytes);
  const log = path.join(dir, 'nightly-proof.log');
  fs.writeFileSync(log, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return { dir, log, bdir };
}
function run(e) {
  return execFileSync(process.execPath, [SCRIPT], { env: Object.assign({}, process.env, { NIGHTLY_LOG: e.log, NIGHTLY_DIR: e.bdir }), encoding: 'utf8' });
}
const rec = (name, bytes, at) => ({ at: at || new Date().toISOString(), name, bytes, sha256: sha(bytes), kid: 'k1', uploaded: true, verified: '3 parts' });

// ١) الحالة اللي البند بيوصفها: البصمة المسجّلة مختلفة عن الملف اللي على القرص
{
  const good = rec('Diziel-backup-auto-2026-12-25-0300.dzbk', Buffer.from('الملف الأصلي'));
  const bad = Object.assign({}, good, { sha256: sha(Buffer.from('حاجة تانية خالص')) });
  const e = env('mismatch', [bad, Object.assign({}, bad, { uploaded: true, verified: '3 parts' })], Buffer.from('الملف الأصلي'));
  const out = run(e);
  // قرار main ٢٥ ديسمبر: حالتين مختلفتين — DELIVERY_FAILED (التوصيل فشل) ≠ HASH_MISMATCH (اتسلّم والمحتوى مختلف).
  // البصمة الغلط بقت HASH_MISMATCH (أدق)، والفحص بيتأكد إنها مش DELIVERED.
  ok('١) بصمة غلط = HASH_MISMATCH مش DELIVERED', out.indexOf('HASH_MISMATCH') === 0, out.trim());
  ok('١) sha_match=false ظاهر في اللوج', /sha_match=false/.test(out), out.trim());
  fs.rmSync(e.dir, { recursive: true, force: true });
}

// ٢) بصمة صح + رفع متحقق = DELIVERED (مفيش انحدار)
{
  const r = rec('Diziel-backup-auto-2026-12-25-0300.dzbk', Buffer.from('ملف سليم'));
  const e = env('ok', [r, Object.assign({}, r, { uploaded: true, verified: '3 parts' })], Buffer.from('ملف سليم'));
  const out = run(e);
  ok('٢) بصمة صح = DELIVERED', out.indexOf('DELIVERED') === 0, out.trim());
  ok('٢) sha_match=true', /sha_match=true/.test(out), out.trim());
  fs.rmSync(e.dir, { recursive: true, force: true });
}

// ٣) الملف المحلي مش موجود والرفع متحقق — السلوك القديم مايتغيّرش
{
  const r = rec('Diziel-backup-auto-2026-12-25-0300.dzbk', Buffer.from('ملف مرفوع'));
  const e = env('missing', [r, Object.assign({}, r, { uploaded: true, verified: '3 parts' })], null);
  const out = run(e);
  ok('٣) ملف محلي ناقص بس الرفع متحقق = DELIVERED', out.indexOf('DELIVERED') === 0, out.trim());
  fs.rmSync(e.dir, { recursive: true, force: true });
}

// ٤) --check بيكتب سطر فشل بسبب البصمة
{
  const r = rec('Diziel-backup-auto-2026-12-25-0300.dzbk', Buffer.from('الأصلي'));
  const bad = Object.assign({}, r, { sha256: sha(Buffer.from('مختلف')) });
  const e = env('write', [bad, Object.assign({}, bad, { uploaded: true, verified: '3 parts' })], Buffer.from('الأصلي'));
  let out = '';
  try { out = execFileSync(process.execPath, [SCRIPT, '--check'], { env: Object.assign({}, process.env, { NIGHTLY_LOG: e.log, NIGHTLY_DIR: e.bdir }), encoding: 'utf8' }); }
  catch (err) { out = String((err && err.stdout) || ''); }
  const wrote = fs.readFileSync(e.log, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (x) { return null; } }).filter(Boolean).some((x) => x.delivery_failed === true && /بصمة/.test(String(x.reason || '')));
  ok('٤) --check بيسجّل سطر فشل بسبب البصمة', wrote, out.trim());
  fs.rmSync(e.dir, { recursive: true, force: true });
}

console.log('backup-check-false-delivered: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
