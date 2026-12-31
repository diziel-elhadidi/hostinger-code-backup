'use strict';
// ============================================================================
// test/credit-gate-decision-1225.test.js — قرار محمد ٢٥ ديسمبر ٢٠٢٦ (بوابة الائتمان)
//   ١) ائتمان صفر (الافتراضي لكل عميل) ⇒ مفيش أي حاجة: لا تحذير ولا وقف ولا سطر تدقيق.
//   ٢) ائتمان > صفر ⇒ warn (سطر credit_warn) — ومفيش throw في وضع warn.
//   ٣) عميل آجل بأيام متفق عليها (credit_days > 0) ⇒ credit_info بس (مش تحذير ومش وقف).
//   ٤) block هو الافتراضي — قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م «منع فوق الحد» (كان warn قبل القرار).
//
// على b98391d2 بيفشل (البوابة كانت بتمنع صفر ائتمان، والوضع الافتراضي block).
//   node test/credit-gate-decision-1225.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-credit-decision-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'collect'));
const CG = require(path.join(ROOT, 'credit-gate'));
const now = D.now();
const party = (code, name, limit, days) => D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit,credit_days) VALUES(?,?,?,?,?,?,?)')
  .run(code, name, 'عميل', 'نشط', now, limit, days == null ? null : days);
party('D-ZERO', 'عميل ائتمانه صفر', 0, null);
party('D-CRED', 'عميل بحد ٥٠٬٠٠٠', 50000, null);
party('D-DAYS', 'عميل آجل ٣٠ يوم', 50000, 30);

// ---------- ٤) الوضع الافتراضي منع ----------
ok(CG.mode() === 'block', 'وضع البوابة الافتراضي منع (block) — قرار محمد ٥:١٢ م', CG.mode());
ok(C.creditMode() === 'block', 'وضع الإعدادات (credit_gate_mode) الافتراضي منع (block) برضه', C.creditMode());

// ---------- ١) ائتمان صفر: البيع بالأجل ممنوع (قرار محمد ٢٥ ديسمبر ٥:١٢م «منع مش تحذير» + «حده صفر = مفيش آجل») ----------
// ٣١ ديسمبر ٢٠٢٦: الفحص القديم كان بيسأل عن «مفيش أي حاجة» — ده كان قبل قرار المنع. البوابة دلوقتي
// بتمنع الآجل على عميل حده صفر، والكاش بيعدي. و`blockReason` من غير `payTerms` بيمشي على المسار القديم
// (credit-gate.js:27) — عشان كده الفحص بقى يمرّر شروط السداد زي ما الراوت بيعمل.
const ev0 = CG.evaluate('D-ZERO', 10000, { payTerms: 'آجل ٣٠ يوم' });
ok(!!ev0 && ev0.ok === false && /حده صفر|مفيش آجل/.test(String(ev0.msg)), 'ائتمان صفر + آجل: ممنوع برسالة صريحة', JSON.stringify(ev0 || {}).slice(0, 160));
const ev0c = CG.evaluate('D-ZERO', 10000, { payTerms: 'كاش' });
ok(!!ev0c && ev0c.ok === true, 'ائتمان صفر + كاش: بيعدي (مفيش ائتمان مش مفيش بيع)', JSON.stringify(ev0c || {}).slice(0, 160));
const b0 = C.blockReason('D-ZERO', 10000, { payTerms: 'آجل ٣٠ يوم' });
ok(b0 && b0.blocked === true && String(b0.why).length > 10, 'ائتمان صفر: blockReason بتمنع الآجل وبتطلع سبب', JSON.stringify(b0).slice(0, 200));
ok(b0 && b0.limit === 0 && b0.after === 10000, 'ائتمان صفر: الأرقام لسه بترجع (الحد ٠ والالتزام ١٠٬٠٠٠)', JSON.stringify({ limit: b0 && b0.limit, after: b0 && b0.after }));

// ---------- ٢) ائتمان > صفر وتجاوز: warn (سبب للتحذير) ومفيش منع إلا في block ----------
const ev1 = CG.evaluate('D-CRED', 60000, { payTerms: 'آجل ٣٠ يوم' });
ok(!!ev1 && ev1.over === true && ev1.warn === true && !!ev1.msg, 'ائتمان ٥٠٬٠٠٠ وطلب ٦٠٬٠٠٠: تجاوز الحد + تحذير أول التزام + رسالة', JSON.stringify(ev1 || {}).slice(0, 160));
const b1 = C.blockReason('D-CRED', 60000, { payTerms: 'آجل ٣٠ يوم' });
ok(b1 && b1.blocked === true && String(b1.why).length > 10, 'التجاوز: سبب مكتوب (بيتسجل credit_warn في وضع warn، وبيمنع في وضع block بس)', JSON.stringify(b1).slice(0, 200));
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/_cb\.blocked && _cgMode === 'block'/.test(SRV), 'المنع في وضع block بس — warn بيسجل ومابيرميش', '');
ok(/_cb\.kind === 'info' \? 'credit_info' : 'credit_warn'/.test(SRV), 'سطر التدقيق بيفرّق: credit_warn للتحذير وcredit_info للمعلومة', '');

// ---------- ٣) عميل آجل بأيام متفق عليها: معلومة بس ----------
const ev2 = CG.evaluate('D-DAYS', 60000, { payTerms: 'آجل ٣٠ يوم' });
ok(!!ev2 && ev2.info === true && ev2.warn === false, 'عميل آجل ٣٠ يوم: info بس ومفيش تحذير', JSON.stringify(ev2 || {}).slice(0, 160));
ok(!!ev2 && ev2.over === true && !!ev2.msg, 'عميل آجل: التجاوز والرسالة بيفضلوا معروضين للمعلومة', JSON.stringify({ over: ev2 && ev2.over }));
const b2 = C.blockReason('D-DAYS', 60000, { payTerms: 'آجل ٣٠ يوم' });
ok(b2 && b2.blocked === false && b2.why === '' && b2.kind === 'info' && String(b2.note).length > 10, 'عميل آجل: مش ممنوع ولا تحذير — سطر credit_info بس', JSON.stringify(b2).slice(0, 220));

console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
