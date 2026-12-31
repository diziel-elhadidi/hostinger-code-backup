'use strict';
// ============================================================================
// PORTAL-READ-LOUD — «مفيش مرفقات» مش تبقى كذبة
//   node test/portal-read-loud.test.js
//
// العيب (بند ١٩ ديسمبر): في `portal.js` قراءة مرفقات المطالبة وصور العربية كانت
//   `try { … } catch { return []; }`. لو القراءة وقعت، العميل بيشوف «مفيش مرفقات»
//   وهو رافع مرفقات — وبيصدّقها. وأسوأ: فحص إسناد العربية كان بيرجّع false فالبوابة
//   بتقول «الشاحنة غير موجودة» (٤٠٤) وهي موجودة.
// التيست: بنكسر قراءة المرفقات عمدًا ونتأكد إن الرد فيه `errors` بالمكان، وإن اللوج
//   فيه `swallowed_read`، وإن الرد لسه ٢٠٠ (تدهور مفهوم مش انهيار).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { setupDataDir, insertSafe } = require('./_db');

const DATA = setupDataDir(__dirname, '.testdata-portalread', { procsafe: 'real' });

const PARTY = 'QA-P-PORTAL';
const CLIENT_TYPE = (() => { try { return require('../terms').T.CLIENT_PREFIX + 'اختبار'; } catch (e) { return 'عميل اختبار'; } })();

// compute متستب: الطرف والخرايط بس — التيست بيقيس قراءة المرفقات مش حساب الشاشة
try {
  const cp = require.resolve('../compute');
  require.cache[cp] = { id: cp, filename: cp, loaded: true, exports: {
    computeAll: () => ({ maps: { par: new Map([[PARTY, { code: PARTY, type: CLIENT_TYPE, name: 'عميل تيست', status: 'نشط' }]]), ops: new Map(), emp: new Map() }, R: { operations: [], parties: [] } }),
    todayISO: () => new Date().toISOString().slice(0, 10),
  } };
} catch (e) { }

const D = require('../db');
const PORTAL = require('../portal');

// مسارات بوابة تانية بتتنادى قبل بلوك المطالبات — بنسكتها عشان التيست يقيس اللي بيدّعي
for (const m of ['dwell', 'weigh', 'tripagree', 'clientwallet', 'poldeliv', 'docsign', 'contractplans', 'transportplans', 'portalwallet']) {
  try { const rp = require.resolve('../' + m); const real = require(rp); require.cache[rp].exports = Object.assign({}, real, { route: async () => false, serve: () => false, ensure: () => true }); } catch (e) { }
}

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const logText = () => { try { return fs.readFileSync(path.join(DATA, 'api-errors.log'), 'utf8'); } catch (e) { return ''; } };

class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } }

const CLAIM = 'QA-CL-1';
try {
  try { require('../claimstore').ensure(); } catch (e) { }
  insertSafe(D, 'claims', { code: CLAIM, incident: 'QA-INC-1', party: PARTY, status: 'مفتوحة', amount: 1000, docs: '[]', history: '[]' });
  insertSafe(D, 'parties', { code: PARTY, name: 'عميل تيست', type: CLIENT_TYPE, status: 'نشط' });
} catch (e) { console.log('FAIL - تهيئة البيانات — ' + e.message); process.exit(1); }

const realPrepare = D.db.prepare.bind(D.db);
let broke = false;
D.db.prepare = function (sql) {
  if (/FROM attachments WHERE entity='claims'/.test(String(sql))) { broke = true; throw new Error('QA forced attachments failure'); }
  return realPrepare(sql);
};

let body = null, status = null, threw = null;
const ctx = {
  p: ['portal', 'claims', CLAIM], method: 'GET', url: '/api/portal/claims/' + CLAIM,
  u: { role: 'portal', party: PARTY, id: 1, username: 'qa-client' },
  req: { url: '/api/portal/claims/' + CLAIM, headers: {} }, res: {},
  send: (res, code, obj) => { status = code; body = obj; return true; },
  readBody: async () => ({}),
  bad: (m) => new HttpErr(400, m), forbid: (m) => new HttpErr(403, m), nf: (m) => new HttpErr(404, m),
};

(async () => {
  const before = logText();
  try { await PORTAL.route(ctx); } catch (e) { threw = e; }
  D.db.prepare = realPrepare;

  if (threw) {
    console.log('FAIL - الراوت رمى بدل ما يرجّع تدهور: ' + (threw.message || threw));
    console.log('       (لو الرسالة عن مسار تاني مش المرفقات، يبقى الـharness محتاج يستب باقي موديولات البوابة)');
    console.log('\n0 ✓ / 1 ✗');
    process.exit(1);
  }

  t('قراءة المرفقات المكسورة اتنفذت فعلًا (التيست بيكسر حاجة)', () => ok(broke, 'الاستعلام ماتنفذش — التيست مش بيقيس اللي بيدّعي'));

  t('الرد ٢٠٠ بتدهور مش ٥٠٠', () => {
    ok(status === 200, 'الحالة ' + status + ' مش 200');
    ok(body && typeof body === 'object', 'مفيش جسم رد');
  });

  t('الرد فيه errors وفيها مكان القراءة (مش «مفيش مرفقات» بسكوت)', () => {
    ok(Array.isArray(body.errors), 'الرد مفيش فيه errors — الفشل اتبلع');
    const e = body.errors.find((x) => x && x.where === 'portal.claims.attachments');
    ok(e, 'مفيش خطأ باسم portal.claims.attachments · الموجود: ' + JSON.stringify(body.errors));
    ok(/QA forced attachments failure/.test(String(e.message)), 'الرسالة مش فيها السبب: ' + JSON.stringify(e));
  });

  t('api-errors.log فيه swallowed_read بالمكان', () => {
    const added = logText().slice(before.length);
    ok(/swallowed_read/.test(added), 'اللوج مفيش فيه swallowed_read: ' + added.slice(0, 300));
    ok(/portal\.claims\.attachments/.test(added), 'اللوج مش فيه مكان القراءة: ' + added.slice(0, 300));
  });

  t('المطالبة نفسها لسه ظاهرة (العميل شايف بياناته)', () => {
    ok(body.code === CLAIM, 'كود المطالبة ' + JSON.stringify(body.code));
    // ⚠️ الرد مفيهوش حقل `files` — المرفقات بتتدمج في `docs` (portal.js:2144: `docs: legacy.concat(files)`).
    //   الفحص القديم كان بيقيس حقل مش موجود، فكان بيفشل حتى والكود سليم.
    ok(Array.isArray(body.docs), 'docs مش مصفوفة — الشكل الفعلي: ' + JSON.stringify(Object.keys(body || {})));
  });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
