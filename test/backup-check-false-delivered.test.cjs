'use strict';
// ============================================================================
// BACKUP-CHECK-FALSE-DELIVERED — «فيه ملف» مش معناه «نسخة سليمة»
//
// العيب: ops/nightly-delivery.js بيحسب sha256 للملف المحلي (hashOk) وبعدين **مابيستخدمهوش**
// في الحكم خالص. يعني ملف اتغيّر أو اتلف — أو ملف قديم اتحط مكانه — الفحص بيقول DELIVERED
// ويرجّع كود خروج ٠. المراقبة بتطمّن على حاجة مش موجودة.
//
// بعد: تطابق البصمة شرط للنجاح. اختلافها = HASH_MISMATCH، و--check بيفشل ويكتب سطر
// delivery_failed بالسبب.
//
// التيست بيشغّل السكربت نفسه (child process) على لوج ومجلد مؤقتين:
//   (أ) سطر رفع متحقَّق + ملف ببصمة غلط → لازم مايقولش DELIVERED (يفشل على الأب)
//   (ب) نفس السطر + ملف بالبصمة الصح → DELIVERED (السلوك الصح محفوظ)
//   (ج) سطر عمره يومين → مش DELIVERED (الحماية القديمة ما اتكسرتش)
//
//   node test/backup-check-false-delivered.test.cjs
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const SCRIPT = path.join(__dirname, '..', 'ops', 'nightly-delivery.js');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-nightly-'));
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function run(label, recs, files) {
  const dir = path.join(ROOT, label);
  fs.mkdirSync(dir, { recursive: true });
  const bdir = path.join(dir, 'backups-protected');
  fs.mkdirSync(bdir, { recursive: true });
  for (const [n, buf] of Object.entries(files || {})) fs.writeFileSync(path.join(bdir, n), buf);
  const log = path.join(dir, 'nightly-proof.log');
  fs.writeFileSync(log, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [SCRIPT], { env: Object.assign({}, process.env, { NIGHTLY_LOG: log, NIGHTLY_DIR: bdir }), encoding: 'utf8' });
  return { out: String(r.stdout || ''), code: r.status };
}

const now = Date.now();
const iso = (h) => new Date(now - h * 3600000).toISOString();
const FILE = Buffer.from('BACKUP-BYTES');

// (أ) سطر رفع متحقَّق، لكن الملف المحلي مش مطابق للبصمة المسجّلة
const a = run('mismatch', [
  { at: iso(2), name: 'dz-2026-12-25-0300.dzbk', bytes: FILE.length, sha256: sha(Buffer.from('SOMETHING-ELSE')), kid: 'k1', uploaded: true, verified: 'parts=1' },
], { 'dz-2026-12-25-0300.dzbk': FILE });
ok(!/^DELIVERED/m.test(a.out), '(أ) بصمة غلط = مش DELIVERED', a.out.trim());
ok(a.code === 0 || a.code === 1, '(أ) السكربت خلص من غير كراش', a.code);

// (ب) نفس السطر بالبصمة الصح = DELIVERED
const b = run('ok', [
  { at: iso(2), name: 'dz-2026-12-25-0300.dzbk', bytes: FILE.length, sha256: sha(FILE), kid: 'k1', uploaded: true, verified: 'parts=1' },
], { 'dz-2026-12-25-0300.dzbk': FILE });
ok(/^DELIVERED/m.test(b.out), '(ب) بصمة صح = DELIVERED', b.out.trim());

// (ج) سطر عمره يومين = مش DELIVERED
const c = run('stale', [
  { at: iso(48), name: 'dz-2026-12-23-0300.dzbk', bytes: FILE.length, sha256: sha(FILE), kid: 'k1', uploaded: true, verified: 'parts=1' },
], { 'dz-2026-12-23-0300.dzbk': FILE });
ok(!/^DELIVERED/m.test(c.out), '(ج) سطر عمره يومين = مش DELIVERED', c.out.trim());

// (د) --check على البصمة الغلط = كود خروج ١ + سطر فشل مكتوب
const dirD = path.join(ROOT, 'mismatch-check');
fs.mkdirSync(path.join(dirD, 'backups-protected'), { recursive: true });
fs.writeFileSync(path.join(dirD, 'backups-protected', 'dz-2026-12-25-0300.dzbk'), FILE);
const logD = path.join(dirD, 'nightly-proof.log');
fs.writeFileSync(logD, JSON.stringify({ at: iso(2), name: 'dz-2026-12-25-0300.dzbk', bytes: FILE.length, sha256: sha(Buffer.from('NOPE')), kid: 'k1', uploaded: true, verified: 'parts=1' }) + '\n');
const d = spawnSync(process.execPath, [SCRIPT, '--check'], { env: Object.assign({}, process.env, { NIGHTLY_LOG: logD, NIGHTLY_DIR: path.join(dirD, 'backups-protected') }), encoding: 'utf8' });
ok(d.status === 1, '(د) --check على بصمة غلط = خروج ١', { code: d.status, out: String(d.stdout || '').trim() });
let wrote = false;
try { wrote = fs.readFileSync(logD, 'utf8').includes('"delivery_failed":true'); } catch (e) { wrote = false; }
ok(wrote, '(د) سطر delivery_failed اتكتب في اللوج');

try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) { }
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
