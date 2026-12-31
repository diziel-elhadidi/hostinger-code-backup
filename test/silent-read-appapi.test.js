'use strict';
// ============================================================================
// SILENT-READ-APPAPI — شاشة «عربيات الوكيل» بتقول إن في قراءة وقعت
//   node test/silent-read-appapi.test.js
//
// العيب (بند ١٩ ديسمبر): في appapi.js لامبدتين بتغذّوا شاشة، وcatch بتاعهم `return []`،
//   فلو استعلام وقع الشاشة بتعرض «مفيش عربيات» بدل «تعذر التحميل» ومحدش بيعرف.
// التيست ده بيكسر الاستعلام عمدًا (SILENT-READ-LOUD) وبيتأكد إن:
//   ١. الرد فيه `errors` وفيها المكان بالحرف.
//   ٢. api-errors.log فيه سطر swallowed_read.
//   ٣. الشاشة لسه بترجع باقي البيانات (تدهور مش انهيار) — mش 500.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { setupDataDir, insertSafe } = require('./_db');

const DATA = setupDataDir(__dirname, '.testdata-appapi', { procsafe: 'real' });
const D = require('../db');
const APP = require('../appapi');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const AG = 'QA-AG-SILENT';
try {
  APP.ensureTables();
  insertSafe(D, 'agents', { code: AG, name: 'وكيل تيست', status: 'نشط', own_party: 'QA-P-SILENT', phone: '01000000001' });
  insertSafe(D, 'parties', { code: 'QA-P-SILENT', name: 'وكيل تيست', type: 'مورد', status: 'نشط' });
} catch (e) { console.log('FAIL - تهيئة البيانات — ' + e.message); process.exit(1); }

const logText = () => { try { return fs.readFileSync(path.join(DATA, 'api-errors.log'), 'utf8'); } catch (e) { return ''; } };

// ---- نكسر استعلام truck_agent_links بس، ونسيب الباقي شغال ----
const realPrepare = D.db.prepare.bind(D.db);
let broke = false;
D.db.prepare = function (sql) {
  if (/truck_agent_links/.test(String(sql))) { broke = true; throw new Error('QA forced read failure'); }
  return realPrepare(sql);
};

let body = null, status = null, threw = null;
const ctx = {
  p: ['agent', 'trucks'], method: 'GET', url: '/api/agent/trucks',
  u: { role: 'agent', party: AG, code: AG, id: 1, username: 'qa-agent' },
  req: {}, res: {},
  send: (res, code, obj) => { status = code; body = obj; return true; },
  readBody: async () => ({}),
  bad: (m) => Object.assign(new Error(m), { status: 400 }),
  forbid: (m) => Object.assign(new Error(m), { status: 403 }),
  nf: (m) => Object.assign(new Error(m), { status: 404 }),
};

(async () => {
  const before = logText();
  try { await APP.route(ctx); } catch (e) { threw = e; }
  D.db.prepare = realPrepare;   // نرجّع القاعدة زي ما كانت

  if (threw) {
    console.log('FAIL - الراوت رمى بدل ما يرجّع تدهور: ' + (threw.message || threw));
    console.log('\n0 ✓ / 1 ✗');
    process.exit(1);
  }

  t('الاستعلام المكسور اتنفذ فعلًا (التيست مش بيمرّ من غير ما يكسر حاجة)', () => {
    ok(broke, 'الاستعلام اللي كسرناه ماتنفذش — التيست مش بيقيس اللي بيدّعي');
  });

  t('الرد رجع 200 بتدهور مش 500', () => {
    ok(status === 200, 'الحالة ' + status + ' مش 200');
    ok(body && typeof body === 'object', 'مفيش جسم رد');
  });

  t('الرد فيه errors وفيها المكان بالحرف (مش [] بسكوت)', () => {
    ok(Array.isArray(body.errors), 'الرد مفيش فيه errors — الفشل اتبلع');
    ok(body.errors.length >= 1, 'errors فاضية — الفشل اتبلع');
    const e = body.errors.find((x) => x && x.where === 'appapi.agent.trucks.links');
    ok(e, 'مفيش خطأ باسم appapi.agent.trucks.links · اللي موجود: ' + JSON.stringify(body.errors));
    ok(/QA forced read failure/.test(String(e.message)), 'رسالة الخطأ مش فيها السبب: ' + JSON.stringify(e));
  });

  t('api-errors.log فيه سطر swallowed_read بالمكان', () => {
    const added = logText().slice(before.length);
    ok(/swallowed_read/.test(added), 'اللوج مفيش فيه swallowed_read: ' + added.slice(0, 300));
    ok(/appapi\.agent\.trucks\.links/.test(added), 'اللوج مش فيه مكان القراءة: ' + added.slice(0, 300));
  });

  t('باقي الشاشة لسه شغال (العربيات والعدّادات موجودة)', () => {
    ok(Array.isArray(body.trucks), 'trucks مش مصفوفة');
    ok(body.counts && typeof body.counts === 'object', 'counts مش موجودة');
  });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
