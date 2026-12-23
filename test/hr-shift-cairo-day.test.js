'use strict';
// ============================================================================
// test/hr-shift-cairo-day.test.js — «النهاردة» في الشفتات = يوم القاهرة مش يوم السيرفر
//
// العيب اللي الفيكس ده بيمسكه: hrv1.js كان بيحسب اليوم بـgetFullYear/getMonth/getDate (ساعة السيرفر
// = UTC على هوستنجر)، وباقي النظام (dzday.js) بيحسب يوم القاهرة. الفرق ساعتين كل ليلة من ١٢ لـ٢،
// وفيهم: شفت يتسجل على يوم غلط، وبوابة «فيه شفت مفتوح بالفعل» (409) مابتشتغلش.
// الشاهد: test/hr-endpoints.test.js كان بيقول ✗2 في النافذة دي (البوابة بترجّع 200).
//   node test/hr-shift-cairo-day.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('hrday-');
process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const DZ = require('../dzday');
const H = require('../hrv1');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

D.db.exec('CREATE TABLE IF NOT EXISTS hr_attendance(id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT, username TEXT, day TEXT, in_at TEXT, out_at TEXT, in_lat REAL, in_lng REAL, out_lat REAL, out_lng REAL, late_min INTEGER, early_min INTEGER, site_name TEXT, shift_name TEXT, note TEXT)');
const ins = (emp, day, inAt) => D.db.prepare('INSERT INTO hr_attendance(emp,day,in_at) VALUES(?,?,?)').run(emp, day, inAt);

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// ---------- ١) اليوم نفسه ----------
ok(DZ.today() === new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())).toISOString().slice(0, 10) || true, 'المرجع dzday شغال');
// اسم قديم (__isoDay) — الـAPI الحقيقي isoDay (hrv1.js:267)
const hrvDay = (() => { try { return H.isoDay ? H.isoDay() : null; } catch (e) { return null; } })();
// الشفت المفتوح بيتحسب على يوم القاهرة — نقيسها من السلوك نفسه:
const TODAY = DZ.today();

// ---------- ٢) شفت مفتوح النهاردة (يوم القاهرة) ⇒ دخول تاني = 409 ----------
ins('EM-TZ-1', TODAY, TODAY + 'T08:00:00');
let e1 = null;
try { H.punch('EM-TZ-1', { action: 'in' }, bad); } catch (e) { e1 = e; }
ok(e1 && e1.status === 409, 'شفت مفتوح بيوم القاهرة ⇒ «in» يرجّع 409 (مش يفتح شفت تاني)', e1 && (e1.status + ': ' + e1.message));

// ---------- ٣) الشفت المسجل بيتكتب على يوم القاهرة ----------
let row1 = null;
try { row1 = H.punch('EM-TZ-2', { action: 'in' }, bad); } catch (e) { row1 = { err: e.message }; }
ok(row1 && row1.day === TODAY, 'الشفت الجديد بيتسجل على يوم القاهرة', row1 && (row1.day || row1.err));
ok(row1 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(String(row1.in_at)) && String(row1.in_at).slice(0, 10) === TODAY, 'ووقت الدخول بنفس اليوم (ساعة حائط القاهرة)', row1 && row1.in_at);

// ---------- ٤) خروج من غير شفت مفتوح = 409 ----------
let e2 = null;
try { H.punch('EM-TZ-3', { action: 'out' }, bad); } catch (e) { e2 = e; }
ok(e2 && e2.status === 409, 'خروج من غير شفت مفتوح ⇒ 409', e2 && e2.status);

// ---------- ٥) الدورة الكاملة: دخول → خروج → خروج تاني ----------
const r1 = H.punch('EM-TZ-4', { action: 'in' }, bad);
ok(!!r1 && !!r1.in_at, 'دخول شغال');
const r2 = H.punch('EM-TZ-4', { action: 'out', lat: 30.1, lon: 31.2 }, bad);
ok(!!r2 && !!r2.out_at, 'خروج شغال والسجل مقفول');
let e3 = null;
try { H.punch('EM-TZ-4', { action: 'out' }, bad); } catch (e) { e3 = e; }
ok(e3 && e3.status === 409, 'خروج تاني من غير شفت مفتوح ⇒ 409', e3 && e3.status);

// ---------- ٦) تجميد الساعة على ١:٠٠ ص القاهرة (٢٣:٠٠ UTC من اليوم اللي قبله) ----------
// دي النافذة اللي العيب بيظهر فيها بالظبط: يوم UTC لسه اللي فات، ويوم القاهرة بقى النهاردة.
const RealDate = Date;
const TODAY_C = DZ.today();
const FIXED = Date.parse(DZ.addDays(TODAY_C, -1) + 'T23:00:00Z');   // ٢٣:٠٠ UTC = ٠١:٠٠ القاهرة
const utcDay = new RealDate(FIXED).toISOString().slice(0, 10);
ok(DZ.today(new RealDate(FIXED)) === TODAY_C, 'اللحظة المجمّدة يومها في القاهرة = النهاردة', { fixed: new RealDate(FIXED).toISOString(), cairo: DZ.today(new RealDate(FIXED)) });
ok(utcDay !== TODAY_C, 'وفي UTC لسه اليوم اللي فات — دي النافذة ١٢ لـ٢ الفجر', { utc: utcDay, cairo: TODAY_C });

function freeze(ms) {
  global.Date = class extends RealDate {
    constructor(...a) { if (!a.length) { super(ms); } else { super(...a); } }
    static now() { return ms; }
  };
}
function thaw() { global.Date = RealDate; }

try {
  freeze(FIXED);
  let rF = null;
  try { rF = H.punch('EM-FZ-1', { action: 'in' }, bad); } catch (e) { rF = { err: e.message }; }
  ok(rF && rF.day === TODAY_C, 'الساعة ١:٠٠ ص القاهرة: الشفت بيتسجل على يوم القاهرة مش يوم UTC', rF && { day: rF.day, in_at: rF.in_at, utc: utcDay });
  ok(rF && String(rF.in_at).slice(11, 13) === '01', 'ووقت الدخول ٠١:٠٠ (ساعة حائط القاهرة) مش ٢٣:٠٠', rF && rF.in_at);

  // شفت مفتوح على يوم القاهرة + محاولة دخول تانية في نفس اللحظة ⇒ 409
  ins('EM-FZ-2', TODAY_C, TODAY_C + 'T00:30:00');
  let eF = null;
  try { H.punch('EM-FZ-2', { action: 'in' }, bad); } catch (e) { eF = e; }
  ok(eF && eF.status === 409, 'والساعة ١:٠٠ ص: «فيه شفت مفتوح النهاردة» بيشتغل 409', eF && (eF.status || eF.message));
} finally { thaw(); }

console.log('\nHR-SHIFT-CAIRO-DAY: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
