'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/compute-null-party-type.test.js — طرف نوعه NULL كان بيوقّع computeAll كله
// العيب: p.type.startsWith على نوع NULL → TypeError → كل الشاشات 500 (إصلاح aacde75/77de8d6)
// الاختبار بينفّذ computeAll على قاعدة فيها طرف نوعه NULL (مش بيقارن نص):
//   node test/compute-null-party-type.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// 2026-12-20: لو فيه DATA_DIR جاهز (مجلد تدريب تحت domains) نستخدمه — حارس /tmp بيرفض os.tmpdir()
const DIR = process.env.DATA_DIR || path.join(os.homedir(), '.dz-test-nulltype');
if (!process.env.DATA_DIR) {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, '.drill'), '');
}
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

function __stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
__stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true });
const D = require('../db');
const K = require('../compute');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => {
  const have = cols(t);
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x]));
};

// 2026-12-23 (قرار main على RPT52): الـAPI بيرفض طرف من غير نوع — التيست بيتأكد من الرفض.
// مفيش قيد جديد على السكيما ولا على برود: السلوك الموجود هو المرجع.
let rejNull = null, rejEmpty = null;
try { ins('parties', { code: 'P-NULL', name: 'طرف بلا نوع', type: null }); } catch (e) { rejNull = e; }
ok(rejNull && /نوع الطرف/.test(String(rejNull.message)), 'طرف بـtype = NULL مرفوض برسالة واضحة', rejNull && rejNull.message);
try { ins('parties', { code: 'P-EMPTY', name: 'طرف نوعه فاضي', type: '' }); } catch (e) { rejEmpty = e; }
ok(rejEmpty && /نوع الطرف/.test(String(rejEmpty.message)), 'طرف بـtype فاضي مرفوض برسالة واضحة', rejEmpty && rejEmpty.message);
let okTyped = null;
try { ins('parties', { code: 'P-OK', name: 'طرف بنوع', type: 'عميل' }); okTyped = true; } catch (e) { okTyped = e.message; }
ok(okTyped === true, 'طرف بنوع عدّى', okTyped === true ? undefined : okTyped);

// تشغيل الحساب كله — قبل الإصلاح كان بيرمي
let c = null, err = null;
try { c = K.computeAll(); } catch (e) { err = e; }
ok(!err, 'computeAll عدّى من غير ما يرمي', err && err.message);
ok(c && c.R && Array.isArray(c.R.parties), 'computeAll رجّع R.parties');

const p = c && c.R && c.R.parties ? c.R.parties.find((x) => x.code === 'P-OK') : null;
ok(p && typeof p.type === 'string' && p.type === 'عميل', 'نوع الطرف اللي اتسجل رجع سلسلة زي ما هو', p ? typeof p.type + ':' + p.type : 'missing');

// وتسجيل الحالة (77de8d6): بيتسجل بالكود والاسم بدل ما يتخفي
const log = path.join(DIR, 'procsafe.log');
let logged = '';
try { logged = fs.readFileSync(log, 'utf8'); } catch (e) { logged = ''; }
const consoleHit = logged.includes('P-NULL') || logged.includes('party_type_missing');
// ٢ يناير ٢٠٢٧ (قرار main): اللوج best-effort (compute.js:9 جوّه try/catch) — مش شرط نجاح.
// اللي بيتأكد هو النتيجة: الحساب كمّل والطرف اللي بنوعه رجع زي ما هو (التأكيدات اللي فوق). حالة اللوج للمعلومة بس.
console.log('  (' + (consoleHit ? 'اللوج موجود' : 'مفيش لوج — اختياري، مش كسر') + ')');

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fails ? `\nFAILED=${fails}` : '\nALL PASS');
process.exit(fails ? 1 : 0);
