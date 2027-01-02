'use strict';
/* بند 508 — تأمين المسؤولية المهنية للوسيط على البوليصة + نص إن تأمين البضاعة على الناقل.
   node test/bol-pi-line-508.test.cjs
   بيغطي: piLine (فاضي/كامل) · السطر مطبوع على البوليصة · نص «تأمين البضاعة على الناقل» · إن السطر ما بيختفيش. */

const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bol508-'));
process.env.DATA_DIR = TMP;

const SETTINGS = { vat_rate: 0.14 };   // k -> v (زي جدول settings)
function makeStmt(sql) {
  const s = String(sql || '');
  return {
    get: (...a) => (s.indexOf('FROM settings') >= 0 ? (String(a[0]) in SETTINGS ? { v: SETTINGS[String(a[0])] } : undefined) : null),
    all: () => [], run: () => ({ changes: 0 }), iterate: () => [],
  };
}
const fakeHandle = { prepare: (sql) => makeStmt(sql), exec: () => {}, pragma: () => [], transaction: (fn) => fn };
const fakeDb = {
  // 2026-12-22: bol.js بينادي db.isTestVal — البديل المحلي لازم يطابقه
  isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => SETTINGS, audit: () => {}, now: () => '2026-12-18T00:00:00.000Z', bump: () => {}, tx: (f) => f() };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };

const BOL = require('../bol');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } }

const trip = { code: 'OP-77', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', cargo: 'حديد', tons: 20, start_date: '2026-12-18' };
const extra = { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123', head_exp: '2027-03-01' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي' } };
const snap = BOL.buildSnapshot(trip, extra);
const render = (code) => BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: code, bol_no: 'DZL-2026-0009', signatures: [] }, 'client', {});

// ١) من غير إعدادات
const htmlNone = render('AAAA-BBBB');
ok(/تأمين المسؤولية المهنية \(ديزل\)/.test(htmlNone), 'البوليصة فيها سطر «تأمين المسؤولية المهنية (ديزل)»');
ok(/غير مسجّل/.test(htmlNone), 'من غير إعدادات: السطر بيقول «غير مسجّل» — ظاهر مش مخفي');
ok(/تأمين البضاعة/.test(htmlNone) && /على الناقل \(المزود\)/.test(htmlNone), 'نص «تأمين البضاعة على الناقل (المزود)» مطبوع');
ok(BOL.piLine().ok === false, 'piLine: مفيش وثيقة = ok=false');

// ٢) بإعدادات كاملة
SETTINGS.pi_insurer = 'مصر للتأمين';
SETTINGS.pi_policy_no = 'PI-2026-77120';
SETTINGS.pi_exp = '2027-05-31';
const htmlYes = render('AAAA-BBBC');
ok(/مصر للتأمين/.test(htmlYes) && /وثيقة رقم PI-2026-77120/.test(htmlYes) && /سارية حتى 2027-05-31/.test(htmlYes), 'الشركة ورقم الوثيقة والسريان مطبوعين على البوليصة');
ok(BOL.piLine().ok === true, 'piLine: وثيقة كاملة = ok=true');

// ٣) ناقص تاريخ السريان
delete SETTINGS.pi_exp;
const htmlNoExp = render('AAAA-BBBD');
ok(/وثيقة رقم PI-2026-77120/.test(htmlNoExp) && BOL.piLine().ok === false, 'من غير تاريخ سريان: الرقم بيطبع والبند لسه ناقص');

try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
console.log('');
console.log((fail ? 'FAILED' : 'PASSED') + ' — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
