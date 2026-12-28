'use strict';
// UJ-PLAN-14: الطلب المعمول من الخطة مربوط بيها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-14');
(async () => {
  const a = await create();
  const o = await api('POST', '/' + a.id + '/order', {});
  // ٢٨ ديسمبر ٢٠٢٦: الطلب بيتكتب من `db.js` (D.insert('offers')) — يعني على قاعدة التطبيق،
  // مش على مقبض الهارنس اللي بيكتب عليه جدول الخطط. القراءة كانت من المقبض الغلط فبترجع فاضي.
  const APPDB = require('../db').db;
  const row = o.json && o.json.offer ? APPDB.prepare('SELECT plan_id FROM offers WHERE code=?').get(o.json.offer) : null;
  N.ok(o.status === 200 && row && +row.plan_id === a.id, 'عمود plan_id على الطلب = رقم الخطة', show(o));
  N.done();
})();
