'use strict';
// ============================================================================
// DEPLOY-ORDER-GATE-REQUIRED — مفيش نشر على برود من غير رقم أمر معتمد
//   التيست بيشغّل بوابة النشر الحقيقية (ops/order-gate.sh) بأربع حالات:
//   من غير رقم · رقم غلط الشكل · رقم مش في قائمة الأوامر · رقم معتمد.
//   الأب: 5e2f2b08^ · الإصلاح: 5e2f2b08 (البوابة نفسها)
// ============================================================================
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const CODE = 'DEPLOY-ORDER-GATE-REQUIRED';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const run = (env) => {
  const p = spawnSync('bash', [path.join(ROOT, 'ops', 'order-gate.sh')], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, env), timeout: 20000 });
  return { status: p.status, out: String((p.stdout || '') + (p.stderr || '')) };
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-ordergate-'));
fs.writeFileSync(path.join(dir, '.drill'), '');
const FILE = path.join(dir, 'orders.txt');
fs.writeFileSync(FILE, '037|5cb92cf480|2026-12-22|أمر تجربة\n');

const a = run({ DEPLOY_ORDER: '', ORDER_FILE: FILE });
ok(a.status === 1 && /DEPLOY_REFUSED_NO_ORDER/.test(a.out), 'من غير رقم أمر: مرفوض', a.status + ' ' + a.out.trim().slice(0, 120));
const b = run({ DEPLOY_ORDER: 'abc', ORDER_FILE: FILE });
ok(b.status === 1 && /DEPLOY_REFUSED_BAD_ORDER/.test(b.out), 'رقم مش أرقام: مرفوض', b.status + ' ' + b.out.trim().slice(0, 120));
const c = run({ DEPLOY_ORDER: '999', ORDER_FILE: FILE });
ok(c.status === 1 && /NOT_APPROVED/.test(c.out), 'رقم مش معتمد: مرفوض', c.status + ' ' + c.out.trim().slice(0, 120));
const d = run({ DEPLOY_ORDER: '037', ORDER_FILE: FILE });
ok(d.status === 0 && /ORDER_GATE_OK/.test(d.out), 'رقم معتمد: مسموح', d.status + ' ' + d.out.trim().slice(0, 120));
const e = run({ DEPLOY_ORDER: '037', ORDER_FILE: path.join(dir, 'missing.txt') });
ok(e.status === 1 && /ORDER_FILE/.test(e.out), 'ملف الأوامر مش موجود: مرفوض', e.status + ' ' + e.out.trim().slice(0, 120));

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {}
process.exit(fail ? 1 : 0);
