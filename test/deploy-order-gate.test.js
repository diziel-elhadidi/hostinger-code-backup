'use strict';
// INFRA/DEPLOY-ORDER (2026-12-22): بوابة رقم الأمر — من غير DEPLOY_ORDER معتمد مفيش نشر على برود.
// ٢٢ ديسمبر ٢٠٢٦ (أمر محمد 221133068): الافتراضي بقى ملف الأوامر الحقيقي في private-backups-diziel
// (اللي قناة الشيت بتكتب فيه)، مش النسخة اللي جوه الشجرة. الملف مش موجود = رفض، مش تعدية.
// التيست بيشغّل ops/order-gate.sh كعملية مستقلة (نفس اللي deploy-guarded.sh بينده) ويتحقق من الخروج.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const gate = path.join(root, 'ops', 'order-gate.sh');
const orders = path.join(root, 'ops', 'approved-orders.txt');
const LIVE_ORDERS = process.env.LIVE_ORDERS_FILE || '/home/u203575446/private-backups-diziel/approved-orders.txt';
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

function run(env) {
  const r = spawnSync('bash', [gate], { env: Object.assign({}, process.env, env, { LOG: '' }), encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

ok(fs.existsSync(gate), 'ops/order-gate.sh موجود');
ok(fs.existsSync(orders), 'نسخة الشجرة ops/approved-orders.txt موجودة (مش الافتراضي بقى)');
ok(fs.existsSync(LIVE_ORDERS), 'ملف الأوامر الحقيقي موجود: ' + LIVE_ORDERS);
if (fs.existsSync(gate)) {
  const a = run({ DEPLOY_ORDER: '' });
  ok(a.code === 1 && /DEPLOY_REFUSED_NO_ORDER/.test(a.out), 'من غير رقم أمر → مرفوض (exit 1)');
  const b = run({ DEPLOY_ORDER: '999' });
  ok(b.code === 1 && /NOT_APPROVED/.test(b.out), 'رقم أمر مش معتمد (999) → مرفوض');
  const c = run({ DEPLOY_ORDER: 'abc' });
  ok(c.code === 1 && /BAD_ORDER/.test(c.out), 'رقم أمر مش رقم (abc) → مرفوض');
  const d = run({ DEPLOY_ORDER: '138' });   // أمر موجود في الملف الحقيقي (مش في نسخة الشجرة)
  ok(d.code === 0 && /ORDER_GATE_OK/.test(d.out), 'أمر-138 (من الملف الحقيقي) → مسموح (exit 0)', d.out.trim());
  const d2 = run({ DEPLOY_ORDER: '138', ORDER_FILE: orders });   // نسخة الشجرة القديمة مفيهاش ١٣٨
  ok(d2.code === 1 && /NOT_APPROVED/.test(d2.out), 'أمر-138 على نسخة الشجرة القديمة → مرفوض (البوابة بتقرا الملف اللي اتقالها)', d2.out.trim());
  const e = run({ DEPLOY_ORDER: '037', ORDER_FILE: '/tmp/no-such-orders.txt' });
  ok(e.code === 1 && /ORDER_FILE/.test(e.out), 'ملف الأوامر مش موجود → مرفوض (فشل مقفول)');
}
const dep = fs.readFileSync(path.join(root, 'ops', 'deploy-guarded.sh'), 'utf8');
ok(/order-gate\.sh/.test(dep) && /exit 1/.test(dep), 'deploy-guarded.sh بينده البوابة ويقف عند الرفض');
ok(/DEPLOY_OK commit=\$TARGET order=\$DEPLOY_ORDER/.test(dep), 'سطر DEPLOY_OK بيسجّل رقم الأمر');
const o = fs.readFileSync(LIVE_ORDERS, 'utf8');
ok(/^138\|/m.test(o), 'أمر-138 مسجّل في الملف الحقيقي');
const sh = fs.readFileSync(gate, 'utf8');
ok(/ORDER_FILE:-\/home\/u203575446\/private-backups-diziel\/approved-orders\.txt/.test(sh), 'الافتراضي في السكربت = الملف الحقيقي');
ok(/ORDER_FILE/.test(sh), 'ORDER_FILE كـoverride لسه شغال');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
