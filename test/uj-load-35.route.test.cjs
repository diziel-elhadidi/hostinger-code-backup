'use strict';
// UJ-LOAD-35 — غرامة التأخير بتتحسب من السيرفر (مش نص في العقد).
//   العيب (b2a7c531^): مفيش latepenalty ولا راوت — الغرامة كانت نص في العقد مش حساب.
//   الإصلاح: b2a7c531 (latepenalty.js + راوت GET /api/reports/late-penalty).
//   القياس من الراوت الحقيقي.
//   node test/uj-load-35.route.test.cjs
const N = require('./_named')('UJ-LOAD-35');
const H = require('./_evharness').boot('latepen');

(async () => {
  const ck = H.sess(H.user('adm1', 'admin'));
  const r = await H.call('GET', '/api/reports/late-penalty?from=2026-12-01&to=2026-12-31', { cookie: ck });
  const j = r.json || {};
  N.ok(r.status === 200, 'راوت تقرير غرامة التأخير بيرد ٢٠٠', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 200));
  N.ok(Array.isArray(j.rows) || Array.isArray(j.items) || j.totals !== undefined, 'الرد فيه صفوف/إجماليات التقرير', Object.keys(j).join(',') || String(r.body || '').slice(0, 160));
  const LP = (() => { try { return require('../latepenalty'); } catch (e) { return null; } })();
  N.ok(!!LP && typeof LP.calc === 'function', 'موديول latepenalty موجود وبيصدّر calc', LP ? 'ok' : 'مش موجود');
  if (LP && typeof LP.calc === 'function') {
    const c = LP.calc({ promised: '2026-12-01T00:00:00Z', actual: '2026-12-05T00:00:00Z', freight: 10000 });
    N.ok(c.late === true && c.amount > 0, 'حساب الغرامة على تأخير ٤ أيام بيرجع مبلغ > ٠', JSON.stringify(c));
  }
  try { H.server.close(); } catch (e) { }
  N.done();
})();
