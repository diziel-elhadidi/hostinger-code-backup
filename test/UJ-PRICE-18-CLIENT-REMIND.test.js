'use strict';
// UJ-PRICE-18 — متابعة رد العميل: تنبيه واحد للعميل قبل ما مهلة تأكيد العرض تخلص
// الكود: quotes.js:279-292 (remindDue) + quotes.js:296 (المؤقّت كل دقيقة)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-price18-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const inMin = (m) => new Date(Date.now() + m * 60000).toISOString();

(async () => {
  const now = D.now();
  ins('parties', { code: 'SP-R18', name: 'مورد تنبيه', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('parties', { code: 'CL-R18', name: 'عميل تنبيه', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: 'OF-R18', date: '2026-12-20', client: 'CL-R18', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, trucks_needed: 1, approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', price: 1000, is_test: 0 });
  // عرض مقبول ومهلته بتخلص بعد ٣ دقايق — ده اللي المفروض يتنبّه
  ins('supplier_quotes', { code: 'Q-DUE', offer: 'OF-R18', supplier: 'SP-R18', status: 'مقبول', price: 1000, trucks: 1, requested_at: now, replied_at: now, accepted_at: now, cancel_until: inMin(3) });
  // مقبول ومهلته لسه بعيدة
  ins('supplier_quotes', { code: 'Q-FAR', offer: 'OF-R18', supplier: 'SP-R18', status: 'مقبول', price: 1000, trucks: 1, requested_at: now, replied_at: now, accepted_at: now, cancel_until: inMin(60) });
  // مقبول ومؤكَّد خلاص
  ins('supplier_quotes', { code: 'Q-CONF', offer: 'OF-R18', supplier: 'SP-R18', status: 'مقبول', price: 1000, trucks: 1, requested_at: now, replied_at: now, accepted_at: now, confirm_at: now, cancel_until: inMin(3) });
  // عرض لسه منتظر رد المورد — مش من شغل التنبيه ده
  ins('supplier_quotes', { code: 'Q-WAIT', offer: 'OF-R18', supplier: 'SP-R18', status: 'بانتظار الرد', trucks: 1, requested_at: now, deadline: inMin(30) });
  D.bump();

  const Q = require('../quotes');
  const n = Q.remindDue();
  ok(n === 1, '١) تنبيه واحد بس — للعرض اللي مهلته بتخلص', n);
  const due = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-DUE'").get() || {};
  ok(!!due.client_remind_at, '٢) وقت التنبيه اتسجل على العرض', due.client_remind_at);
  const far = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-FAR'").get() || {};
  ok(!far.client_remind_at, '٣) العرض اللي مهلته بعيدة ماتنبّهش', far.client_remind_at);
  const conf = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-CONF'").get() || {};
  ok(!conf.client_remind_at, '٤) العرض المؤكَّد ماتنبّهش', conf.client_remind_at);
  const wait = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-WAIT'").get() || {};
  ok(!wait.client_remind_at, '٥) العرض المنتظر رد المورد ماتنبّهش', wait.client_remind_at);

  const n2 = Q.remindDue();
  ok(n2 === 0, '٦) التنبيه مرة واحدة بس — التشغيل التاني مابيكررش', n2);

  console.log('RESULT UJ-PRICE-18-CLIENT-REMIND pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('THROW ' + (e && e.stack || e)); process.exit(1); });
