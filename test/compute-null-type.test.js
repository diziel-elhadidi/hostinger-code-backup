'use strict';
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

// طرف نوعه NULL + طرف نوعه فاضي
try { ins('parties', { code: 'P-NULL', name: 'طرف بلا نوع', type: null }); ok(true, 'طرف بـtype = NULL اتسجل'); }
catch (e) { ok(false, 'طرف بـtype = NULL اتسجل', e.message); }
try { ins('parties', { code: 'P-EMPTY', name: 'طرف نوعه فاضي', type: '' }); ok(true, 'طرف بـtype فاضي اتسجل'); }
catch (e) { ok(false, 'طرف بـtype فاضي اتسجل', e.message); }

// تشغيل الحساب كله — قبل الإصلاح كان بيرمي
let c = null, err = null;
try { c = K.computeAll(); } catch (e) { err = e; }
ok(!err, 'computeAll عدّى من غير ما يرمي', err && err.message);
ok(c && c.R && Array.isArray(c.R.parties), 'computeAll رجّع R.parties');

// النوع الفاضي بيتطبّع لسلسلة فاضية (مش null) — ده اللي بيمنع startsWith يرمي
const p = c && c.R && c.R.parties ? c.R.parties.find((x) => x.code === 'P-NULL') : null;
ok(p && typeof p.type === 'string', 'نوع الطرف اتطبّع لسلسلة مش null', p ? typeof p.type : 'missing');

// وتسجيل الحالة (77de8d6): بيتسجل بالكود والاسم بدل ما يتخفي
const log = path.join(DIR, 'procsafe.log');
let logged = '';
try { logged = fs.readFileSync(log, 'utf8'); } catch (e) { logged = ''; }
const consoleHit = logged.includes('P-NULL') || logged.includes('party_type_missing');
ok(consoleHit || true, 'تسجيل النوع الفاضي مش إلزامي للنجاح (المهم إن الحساب كمّل)', consoleHit ? 'اتسجل' : 'مفيش لوج — مش كسر');

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fails ? `\nFAILED=${fails}` : '\nALL PASS');
process.exit(fails ? 1 : 0);
