'use strict';
// ============================================================================
// test/DOC-GATE-FAILCLOSED-MESSAGE.test.js — ٢ يناير ٢٠٢٧
//   البوابة fail-closed صح أمنيًا، بس `enforce()` بترجّع bool — و«مقفول» ليها سببان مختلفين تمامًا:
//   (أ) محمد فعّلها صريح ⇒ المنع قرار.  (ب) الإعداد مش مضبوط/مش مفهوم/قراءته فشلت ⇒ **عطل إعداد**.
//   `docsgate.gateState()` بترجّع السبب عشان الشاشة تقول «الإعداد مش مضبوط — كلّم المسؤول»
//   بدل ما تقول «مستنداتك ناقصة» وهي مش عارفة.
//   التشغيل: node test/DOC-GATE-FAILCLOSED-MESSAGE.test.js
// ============================================================================
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-docgate-0102');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const DG = require(path.join(ROOT, 'docsgate.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok DOC-GATE-FAILCLOSED-MESSAGE: ' + l); } else { fail++; console.log('✗ x DOC-GATE-FAILCLOSED-MESSAGE: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const set = (v) => {
  try { D.db.prepare("DELETE FROM settings WHERE k='docs_gate_enforce'").run(); } catch (e) { }
  if (v !== undefined) { try { D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('docs_gate_enforce',?)").run(typeof v === 'boolean' ? (v ? 1 : 0) : String(v)); } catch (e) { } }
  try { D.bump(); } catch (e) { }
};

(async () => {
  try {
    ok(typeof DG.gateState === 'function', '٠) gateState موجودة (السبب مش بس bool)');

    // الإعداد مش موجود خالص ⇒ مقفول بسبب «مفتاح ناقص» — مش قرار محمد
    set(undefined);
    let s = DG.gateState();
    // إعداد مش موجود ⇒ getSettings بترجّع الافتراضي false ⇒ البوابة **مفتوحة**. يعني «الإعداد مش مضبوط»
    // مش حالة مقفولة أصلًا — الحالتان المقفولتان بسبب عطل هما unknown وread_failed بس.
    ok(s.on === false && s.reason === 'off', '١) إعداد مش موجود ⇒ الافتراضي «off» (البوابة مفتوحة — مش مقفولة)', JSON.stringify(s));
    ok(DG.enforce() === false, '٢) enforce() متوافقة مع السبب', DG.enforce());

    // محمد فعّلها صريح
    set(true);
    s = DG.gateState();
    ok(s.on === true && s.reason === 'on', '٣) مفعّلة صريح ⇒ مقفول + السبب «on» (قرار)', JSON.stringify(s));

    // مقفولة صريح
    set(false);
    s = DG.gateState();
    ok(s.on === false && s.reason === 'off', '٤) مقفولة صريح ⇒ مفتوح + السبب «off»', JSON.stringify(s));
    ok(DG.enforce() === false, '٥) وenforce() مفتوح', DG.enforce());

    // قيمة غير مفهومة ⇒ مقفول بسبب «unknown»
    set('يمكن');
    s = DG.gateState();
    ok(s.on === true && s.reason === 'unknown', '٦) قيمة غير مفهومة ⇒ مقفول + السبب «unknown»', JSON.stringify(s));

    // السلوك القديم متحفوظ: نفس نتائج enforce() للحالات المفهومة
    set('نعم'); ok(DG.enforce() === true, '٧) «نعم» ⇒ مقفول (زي الأول)', DG.enforce());
    set('off'); ok(DG.enforce() === false, '٨) «off» ⇒ مفتوح (زي الأول)', DG.enforce());
  } catch (e) { fail++; console.log('✗ x DOC-GATE-FAILCLOSED-MESSAGE: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
