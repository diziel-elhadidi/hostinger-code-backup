'use strict';
// ============================================================================
// GATE-PASSED-ENV-OPENS-DEPLOY — أي متغيّر بيئة بيفتح النشر بيترفض بالاسم
//   كان GATE_PASSED يفتح البوابة لأي حد يصدّره. الفحص سلوكي: نشغّل بوابة النشر
//   الحقيقية بمتغيّر فتح، ونتأكد إنها ترفض برسالة الاسم قبل أي حاجة.
//   الإصلاح: 995e2354 · الأب: fbf9a3dd
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
let pass = 0, fail = 0;
const CODE = 'GATE-PASSED-ENV-OPENS-DEPLOY';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'deploygate-'));
// ساندبوكس: أي أمر خارجي بيخرج 1 — مفيش نشر حقيقي
const BIN = path.join(TMP, 'bin'); fs.mkdirSync(BIN, { recursive: true });
for (const c of ['ssh', 'rsync', 'scp', 'curl', 'systemctl', 'git', 'pm2', 'lsws', 'service']) {
  fs.writeFileSync(path.join(BIN, c), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
}
// أمر نشر معتمد في ملف مؤقت — عشان البوابة توصل لفحص المتغيّر، مش تتوقف عند بوابة الأمر
const ORDERS = path.join(TMP, 'approved-orders.txt');
fs.writeFileSync(ORDERS, '042|أمر تجربة للتيست\n');
const run = (vars) => {
  const log = path.join(TMP, 'deploy.log');
  const r = spawnSync('bash', [path.join(ROOT, 'ops', 'deploy-guarded.sh'), 'HEAD', '1'], {
    env: Object.assign({}, process.env, { DEPLOY_ORDER: '042', ORDER_FILE: ORDERS, PATH: BIN + ':' + process.env.PATH, DEPLOY_LOG: log }, vars),
    encoding: 'utf8', timeout: 20000,
  });
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || '') };
};
try {
  // ٠) ضبط: من غير أي متغيّر فتح، بوابة رقم الأمر بتقبل الأمر المعتمد — يعني الأمر مش هو سبب الرفض
  const ctl = run({});
  ok('الأمر المعتمد بيعدي بوابة الأمر (ORDER_GATE_OK) قبل أي متغيّر فتح', /ORDER_GATE_OK/.test(ctl.out), ctl.out.slice(0, 200));
  for (const v of ['GATE_PASSED', 'SKIP_TESTS', 'GATE_BYPASS']) {
    const r = run({ [v]: '1' });
    ok(v + '=1 بيترفض (خروج ١)', r.code === 1, { code: r.code, out: r.out.slice(0, 160) });
    ok(v + ' والرسالة بتسمّي المتغيّر', new RegExp('DEPLOY_REFUSED_ENV_BYPASS var=' + v).test(r.out), r.out.slice(0, 200));
    ok(v + ': الرفض قبل بوابة الأمر (مش بسبب الأمر)', !/DEPLOY_REFUSED_ORDER_GATE|ORDER_GATE_OK/.test(r.out), r.out.slice(0, 200));
  }
} catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
