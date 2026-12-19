'use strict';
// 2026-12-19 (طلب محمد): «دليل خطواتك» كان بيرجع بعد كل تحميل لأن زر × ما كانش بيسجل dismissed.
// والمطلوب كمان: ما يفتحش لوحده للمالك والأدمن.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('guidedismiss');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { fs.writeFileSync(path.join(DIR, '.drill'), ''); fs.writeFileSync(path.join(DIR, 'app.db'), ''); } catch (e) { }
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const D = require('../db');
const G = require('../guide');
D.db.prepare("INSERT OR IGNORE INTO users(username,name,role,active) VALUES('sales1','سيلز','sales',1)").run();
D.db.prepare("INSERT OR IGNORE INTO users(username,name,role,active) VALUES('adm1','أدمن','admin',1)").run();
const reload = (name) => D.db.prepare('SELECT * FROM users WHERE username=?').get(name);

// نداء الحدث زي ما السيرفر بيعمله بالظبط
async function fire(u, event) {
  const res = { setHeader() {}, end() {} };
  const send = (r, code, body) => { r.body = body; };
  await G.route({ req: {}, res, url: null, p: ['guide', 'event'], method: 'POST', u,
    send, readBody: async () => ({ event }), bad: (m) => { throw new Error(m); } });
}

(async () => {
  const s0 = reload('sales1');
  const g1 = G.getGuide(s0);
  ok(g1.auto_open === true, 'أول مرة: الدليل بيفتح لوحده');
  ok(!g1.dismissed, 'أول مرة: مش مقفول');
  ok(g1.hidden !== true, 'مستخدم عادي: مش مخفي');

  const a0 = reload('adm1');
  const ga = G.getGuide(a0);
  ok(ga.hidden === true, 'الأدمن: الدليل مخفي');
  ok(ga.auto_open === false, 'الأدمن: ما يفتحش لوحده');

  await fire(s0, 'dismissed');
  const s1 = reload('sales1');
  const g2 = G.getGuide(s1);
  ok(g2.dismissed === true, 'بعد الإغلاق: الحالة dismissed اتسجلت');
  ok(g2.auto_open === false, 'بعد الإغلاق: ما يرجعش بعد reload');
  ok(/guide_dismissed"\s*:\s*true/.test(String(s1.prefs || '')), 'الحقل محفوظ في users.prefs على السيرفر', String(s1.prefs || '').slice(0, 120));

  await fire(s1, 'reopened');
  const g3 = G.getGuide(reload('sales1'));
  ok(g3.dismissed === false, 'لو فتحه بنفسه تاني: القفل بيتشال');

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log(fail ? ('FAILED — ' + pass + ' نجح · ' + fail + ' فشل') : ('PASSED — ' + pass + ' نجح'));
  process.exit(fail ? 1 : 0);
})();
