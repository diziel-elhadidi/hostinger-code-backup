'use strict';
// ============================================================================
// BOL-READ-LOUD — البوليصة ما تخرجش ناقصة ومحدش يعرف
//   node test/bol-read-loud.test.js
//
// العيب (بند ١٩ ديسمبر، أخطر حالة): `bol.js` كان بيقرا الرقم الضريبي والسجل التجاري
//   جوه `try { … } catch {}` — لو القراءة وقعت، `st` تفضل {} والبوليصة **تطبع من غير
//   الرقم الضريبي والسجل التجاري**، ومحدش يعرف. نفس الحكاية في `computeAll` اللي
//   بيجيب أرقام الفلوس المحسوبة.
// التيست: بنكسر قراءة الإعدادات عمدًا ونتأكد إن الإصدار بيتوقف بخطأ ٥٠٠ مفهوم
//   وإن الفشل بيتسجل `swallowed_read` — مش مستند ناقص.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { setupDataDir, insertSafe } = require('./_db');

const DATA = setupDataDir(__dirname, '.testdata-bolread', { procsafe: 'real' });

// compute متستب: التيست بيقيس قراءة الإعدادات، مش حساب النقلة
try {
  const cp = require.resolve('../compute');
  require.cache[cp] = { id: cp, filename: cp, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map() }, R: {} }) } };
} catch (e) { }

const D = require('../db');
const BOL = require('../bol');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const logText = () => { try { return fs.readFileSync(path.join(DATA, 'api-errors.log'), 'utf8'); } catch (e) { return ''; } };

class HttpErr extends Error {
  constructor(status, message, en) { super(message); this.status = status; this.en = en; }
}

const OP = 'OP-BOL-READ';
try {
  insertSafe(D, 'operations', { code: OP, truck: 'QA-TRK-BOL', status: 'جاري التنفيذ', client_price: 5000, c_rate: 5000, qty_plan: 1 });
} catch (e) { console.log('FAIL - تهيئة البيانات — ' + e.message); process.exit(1); }

// ⚠️ bol.js بيفتح اتصاله الخاص (bol.js:10: `const db = new DatabaseSync(...)`) — مش D.db.
//   فأي كسر على D.db.prepare مش بيوصله، والتيست كان بيعدّي من غير ما يكسر حاجة.
//   الحل: نكسر على prototype المحرك نفسه، فيغطي اتصال bol واتصال db مع بعض.
const { DatabaseSync } = require('node:sqlite');
const realPrepare = DatabaseSync.prototype.prepare;
const breakSettings = (on) => {
  DatabaseSync.prototype.prepare = function (sql) {
    if (on && /FROM settings WHERE k IN \('company_tax_id'/.test(String(sql))) throw new Error('QA forced settings failure');
    return realPrepare.call(this, sql);
  };
};

const ctx = (p, url) => ({
  p, method: 'GET', url, u: { role: 'admin', username: 'qa-admin', id: 1 },
  req: { url, headers: {} }, res: {},
  send: () => true, readBody: async () => ({}),
  bad: (m) => new HttpErr(400, m), forbid: (m) => new HttpErr(403, m), nf: (m) => new HttpErr(404, m),
  HttpErr,
});

let threw = null;
const before = logText();
breakSettings(true);
(async () => {
  try { await BOL.route(ctx(['bol', 'gate'], '/api/bol/gate?op=' + OP)); } catch (e) { threw = e; }
  breakSettings(false);

  t('قراءة الضريبي الواقعة بتوقف الإصدار (مش بوليصة ناقصة)', () => {
    ok(threw, 'الراوت عدّى من غير أي خطأ — يعني البوليصة هتطبع ناقصة ومحدش يعرف');
  });

  t('الخطأ ٥٠٠ مفهوم وبكود BOL_READ_FAILED', () => {
    ok(threw.status === 500, 'الحالة ' + (threw && threw.status) + ' مش 500');
    ok(threw.code === 'BOL_READ_FAILED', 'الكود ' + (threw && threw.code) + ' مش BOL_READ_FAILED');
    ok(/تعذر إصدار البوليصة/.test(String(threw.message)), 'الرسالة مش مفهومة: ' + (threw && threw.message));
  });

  t('الرسالة بتقول أنهي قراءة وقعت بالحرف', () => {
    ok(/bol\.gate\.settings/.test(String(threw.message)), 'المكان مش مذكور: ' + (threw && threw.message));
  });

  t('الفشل متسجل swallowed_read في api-errors.log', () => {
    const added = logText().slice(before.length);
    ok(/swallowed_read/.test(added), 'اللوج مفيش فيه swallowed_read: ' + added.slice(0, 300));
    ok(/bol\.gate\.settings/.test(added), 'اللوج مش فيه مكان القراءة: ' + added.slice(0, 300));
  });

  t('مفيش بوليصة اتعملت (الإصدار وقف فعلًا)', () => {
    let n = 0;
    try { n = D.db.prepare('SELECT COUNT(*) c FROM bols WHERE op_code=?').get(OP).c; } catch (e) { n = 0; }
    ok(Number(n) === 0, 'اتعمل ' + n + ' بوليصة رغم فشل قراءة الضريبي');
  });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
