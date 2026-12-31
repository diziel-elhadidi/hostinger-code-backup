'use strict';
// ============================================================================
// PORTAL-PRINT-LOUD — طباعة البوليصة من بوابة العميل: مفيش مستند ناقص
//   node test/portal-print-loud.test.js
//
// العيبين (بند ١٩ ديسمبر، مسار مستند قانوني):
//   `portal.js:3991` — قراءة الرقم الضريبي/السجل التجاري جوه `catch{}` ⇒ البوليصة تطبع ناقصة.
//   `portal.js:4003` — **فحص بوابة الطباعة كله** جوه `catch{}` ⇒ لو الفحص وقع، الطباعة تكمّل
//                      من غير أي فحص. البوابة كانت بتفتح لما تقع.
//
// التيست بيكسر كل واحد **لوحده** (بالترتيب: أول قراءة إعدادات = 3991 · تاني قراءة = 4003)
// ويثبت: مفيش مستند اتولد · الرد ٥٠٠ · الرسالة عربية مفهومة · `swallowed_read` في اللوج.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { setupDataDir, insertSafe } = require('./_db');

const DATA = setupDataDir(__dirname, '.testdata-portalprint', { procsafe: 'real' });

const PARTY = 'QA-P-PRINT';
const CLIENT_TYPE = (() => { try { return require('../terms').T.CLIENT_PREFIX + 'اختبار'; } catch (e) { return 'عميل اختبار'; } })();

try {
  const cp = require.resolve('../compute');
  require.cache[cp] = { id: cp, filename: cp, loaded: true, exports: {
    computeAll: () => ({ maps: { par: new Map([[PARTY, { code: PARTY, type: CLIENT_TYPE, name: 'عميل تيست', status: 'نشط' }]]), ops: new Map(), emp: new Map() }, R: { operations: [], parties: [] } }),
    todayISO: () => new Date().toISOString().slice(0, 10),
  } };
} catch (e) { }

const D = require('../db');
const PORTAL = require('../portal');
const BOLM = require('../bol');

for (const m of ['dwell', 'weigh', 'tripagree', 'clientwallet', 'poldeliv', 'docsign', 'contractplans', 'transportplans', 'portalwallet']) {
  try { const rp = require.resolve('../' + m); const real = require(rp); require.cache[rp].exports = Object.assign({}, real, { route: async () => false, serve: () => false, ensure: () => true }); } catch (e) { }
}

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const logText = () => { try { return fs.readFileSync(path.join(DATA, 'api-errors.log'), 'utf8'); } catch (e) { return ''; } };

const BOL_NO = 'QA-BOL-1';
try {
  insertSafe(D, 'offers', { code: 'QA-OF-1', client: PARTY, status: 'تم الاتفاق' });
  insertSafe(D, 'operations', { code: 'QA-OP-1', offer: 'QA-OF-1', status: 'تم التسليم' });
  insertSafe(D, 'bols', { bol_no: BOL_NO, op_code: 'QA-OP-1', version: 1, status: 'valid', snapshot: JSON.stringify({ cargo: { declared_value: 50000 } }), issued_at: (D.now ? D.now() : new Date().toISOString()) });
} catch (e) { console.log('FAIL - تهيئة البيانات — ' + e.message); process.exit(1); }

// نراقب الطباعة: لو printHtml اتنادى يبقى مستند اتولد
let printed = false;
const realPrint = BOLM.printHtml;
BOLM.printHtml = function (...a) { printed = true; return realPrint.apply(this, a); };

const realPrepare = D.db.prepare.bind(D.db);
// nth = رقم نداء قراءة الإعدادات اللي نكسّره (1 = 3991 · 2 = 4003)
const breakSettings = (nth) => {
  let n = 0;
  D.db.prepare = function (sql) {
    if (/FROM settings WHERE k IN \('company_tax_id'/.test(String(sql))) { n++; if (n === nth) throw new Error('QA forced settings failure #' + nth); }
    return realPrepare(sql);
  };
};
const restore = () => { D.db.prepare = realPrepare; };

function run() {
  printed = false;
  let status = null, bodyOut = '', threw = null;
  const res = {
    writeHead: (s) => { status = s; return res; },
    end: (b) => { bodyOut = String(b == null ? '' : b); return res; },
    setHeader: () => res,
  };
  const ctx = {
    p: ['portal', 'bols', BOL_NO, 'print'], method: 'GET', url: '/api/portal/bols/' + BOL_NO + '/print',
    u: { role: 'portal', party: PARTY, id: 1, username: 'qa-client' },
    req: { url: '/api/portal/bols/' + BOL_NO + '/print', headers: { 'accept-language': 'ar' } }, res,
    send: (r, code, obj) => { status = code; bodyOut = JSON.stringify(obj); return true; },
    readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m), { status: 404 }),
  };
  return { ctx, get: () => ({ status, bodyOut, threw, printed }), setThrew: (e) => { threw = e; } };
}

(async () => {
  // ---------- ٤٠٠٣: الفحص نفسه بيقع ----------
  const beforeB = logText();
  breakSettings(2);
  const B = run();
  try { await PORTAL.route(B.ctx); } catch (e) { B.setThrew(e); }
  restore();
  const b = B.get();

  t('فحص البوابة الواقع بيمنع الطباعة (مفيش مستند اتولد)', () => {
    ok(!b.threw, 'الراوت رمى بدل ما يرد بصفحة مفهومة: ' + (b.threw && b.threw.message));
    ok(!b.printed, 'printHtml اتنادى — يعني بوليصة اتولدت رغم إن الفحص وقع');
    ok(b.status === 500, 'الحالة ' + b.status + ' مش 500');
  });

  t('الرسالة عربية مفهومة (مش رد تقني)', () => {
    ok(/تعذر/.test(b.bodyOut), 'الرسالة مش عربية مفهومة: ' + b.bodyOut.slice(0, 200));
    ok(/البوليصة/.test(b.bodyOut), 'الرسالة مش بتقول إنها البوليصة: ' + b.bodyOut.slice(0, 200));
  });

  t('اللوج فيه swallowed_read بمكان الفحص', () => {
    const added = logText().slice(beforeB.length);
    ok(/swallowed_read/.test(added), 'اللوج مفيش فيه swallowed_read: ' + added.slice(0, 300));
    ok(/portal\.bol\.print\.gate/.test(added), 'اللوج مش فيه مكان الفحص: ' + added.slice(0, 300));
  });

  // ---------- ٣٩٩١: قراءة الضريبي/السجل نفسها بتقع ----------
  const beforeA = logText();
  breakSettings(1);
  const A = run();
  try { await PORTAL.route(A.ctx); } catch (e) { A.setThrew(e); }
  restore();
  const a = A.get();

  t('قراءة الضريبي الواقعة بتمنع الطباعة (مفيش مستند ناقص)', () => {
    ok(!a.threw, 'الراوت رمى: ' + (a.threw && a.threw.message));
    ok(!a.printed, 'printHtml اتنادى — يعني بوليصة اتولدت من غير الضريبي');
    ok(a.status === 500, 'الحالة ' + a.status + ' مش 500');
  });

  t('رسالة قراءة الضريبي عربية ومفهومة', () => {
    ok(/تعذر/.test(a.bodyOut) && /البوليصة/.test(a.bodyOut), 'الرسالة: ' + a.bodyOut.slice(0, 200));
  });

  t('اللوج فيه swallowed_read بمكان قراءة الإعدادات', () => {
    const added = logText().slice(beforeA.length);
    ok(/swallowed_read/.test(added), 'اللوج مفيش فيه swallowed_read: ' + added.slice(0, 300));
    ok(/portal\.bol\.print\.settings/.test(added), 'اللوج مش فيه مكان القراءة: ' + added.slice(0, 300));
  });

  // ---------- الحالة السليمة: الطباعة بتشتغل ----------
  // ⚠️ لازم إعدادات الشركة الأول: من غير `company_tax_id` و`company_cr` بوابة الطباعة بترجع ٤٠٩
  //   (`broker_reg_ready: false`)، فالـprintHtml عمره ما بيتنفذ — والتيست كان بيحسب ده «طباعة فاشلة».
  for (const [k, v] of [['company_tax_id', '"123-456-789"'], ['company_cr', '"CR-99887"'], ['bol_vat_base_ready', 'true']]) {
    try { D.db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, v); }
    catch (e) { try { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?)').run(k, v); } catch (e2) { console.log('      (تعذر زرع الإعداد ' + k + ': ' + e2.message + ')'); } }
  }
  // إقرار الشروط وأساس الضريبة: بيتقروا من القاعدة، وبنثبتهم هنا عشان الفحص يقيس الطباعة مش البوابة
  const _origTerms = BOLM.termsReview, _origVat = BOLM.vatBaseCheck;
  try { BOLM.termsReview = () => ({ approved: true }); } catch (e) { }
  try { BOLM.vatBaseCheck = () => true; } catch (e) { }

  const C = run();
  let threwC = null;
  try { await PORTAL.route(C.ctx); } catch (e) { threwC = e; }
  const c = C.get();
  try { BOLM.termsReview = _origTerms; BOLM.vatBaseCheck = _origVat; } catch (e) { }

  t('الحالة السليمة: الطباعة بتشتغل فعلًا (التيست مش بيقفل كل حاجة)', () => {
    ok(!threwC, 'الراوت رمى في الحالة السليمة: ' + (threwC && threwC.message));
    if (!c.printed) {
      ok(c.status !== 409, 'البوابة قافلة الطباعة (٤٠٩) — ده مش فشل في الكود ولا في التسجيل، ده إعداد ناقص في التيست');
      ok(false, 'printHtml ماتناداش في الحالة السليمة · الحالة ' + c.status + ' · الجسم: ' + String(c.bodyOut).slice(0, 200));
    }
    ok(c.status === 200, 'الحالة ' + c.status + ' مش 200');
  });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
