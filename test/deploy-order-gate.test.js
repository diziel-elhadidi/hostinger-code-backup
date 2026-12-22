'use strict';
// INFRA/DEPLOY-ORDER (2026-12-22): بوابة رقم الأمر — من غير DEPLOY_ORDER معتمد مفيش نشر على برود.
// التيست بيشغّل ops/order-gate.sh كعملية مستقلة (نفس اللي deploy-guarded.sh بينده) ويتحقق من الخروج.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const gate = path.join(root, 'ops', 'order-gate.sh');
const orders = path.join(root, 'ops', 'approved-orders.txt');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

function run(env) {
  const r = spawnSync('bash', [gate], { env: Object.assign({}, process.env, env, { LOG: '' }), encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

ok(fs.existsSync(gate), 'ops/order-gate.sh موجود');
ok(fs.existsSync(orders), 'ops/approved-orders.txt موجود');
if (fs.existsSync(gate)) {
  const a = run({ DEPLOY_ORDER: '' });
  ok(a.code === 1 && /DEPLOY_REFUSED_NO_ORDER/.test(a.out), 'من غير رقم أمر → مرفوض (exit 1)');
  const b = run({ DEPLOY_ORDER: '999' });
  ok(b.code === 1 && /NOT_APPROVED/.test(b.out), 'رقم أمر مش معتمد (999) → مرفوض');
  const c = run({ DEPLOY_ORDER: 'abc' });
  ok(c.code === 1 && /BAD_ORDER/.test(c.out), 'رقم أمر مش رقم (abc) → مرفوض');
  const d = run({ DEPLOY_ORDER: '037' });
  ok(d.code === 0 && /ORDER_GATE_OK/.test(d.out), 'أمر-037 المعتمد → مسموح (exit 0)');
  const e = run({ DEPLOY_ORDER: '037', ORDER_FILE: '/tmp/no-such-orders.txt' });
  ok(e.code === 1 && /ORDER_FILE/.test(e.out), 'ملف الأوامر مش موجود → مرفوض (فشل مقفول)');
}
const dep = fs.readFileSync(path.join(root, 'ops', 'deploy-guarded.sh'), 'utf8');
ok(/order-gate\.sh/.test(dep) && /exit 1/.test(dep), 'deploy-guarded.sh بينده البوابة ويقف عند الرفض');
ok(/DEPLOY_OK commit=\$TARGET order=\$DEPLOY_ORDER/.test(dep), 'سطر DEPLOY_OK بيسجّل رقم الأمر');
const o = fs.readFileSync(orders, 'utf8');
ok(/^037\|/m.test(o), 'أمر-037 مسجّل في قائمة المعتمدة');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
