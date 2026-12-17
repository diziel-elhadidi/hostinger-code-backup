'use strict';
// DEC-131: العارضة أقصاها ٦ أيام في الطلب الواحد، والحد من الإعدادات leave_casual_max_days
// اختبار وحدة على مسار hr مباشرةً — من غير HTTP
const run = require('./_portal1217');
run(async ({ D, ok }) => {
  const hr = require('../hr');
  const emp = D.insert('employees', { name: 'موظف اختبار العارضة', status: 'نشط', job: 'موظف', join_date: '2026-01-01' }, 'test');
  const empCode = typeof emp === 'string' ? emp : emp.code;
  const admin = { role: 'admin', username: 'qa-hr', id: 1, employee: null };
  const mkCtx = (body) => ({
    req: {}, res: {}, url: new URL('http://x/api/hr/leaves'), p: ['hr', 'leaves'], method: 'POST', u: admin,
    send: () => {},
    readBody: async () => body,
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: () => { const e = new Error('forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; },
  });
  const post = async (days, start) => {
    const d0 = start || '2026-12-20';
    const d1 = new Date(Date.parse(d0) + (days - 1) * 86400000).toISOString().slice(0, 10);
    try { await hr.route(mkCtx({ emp: empCode, kind: 'عارضة', from_date: d0, to_date: d1, reason: 'اختبار الحد' })); return { ok: true }; }
    catch (e) { return { ok: false, msg: String(e.message || e) }; }
  };
  const setCap = (v) => { try { D.setSetting('leave_casual_max_days', v); } catch (e) {} };
  setCap(6);
  const over = await post(7);
  ok(!over.ok && /العارضة أقصاها 6/.test(over.msg), 'عارضة ٧ أيام مرفوضة برسالة الحد', over);
  const six = await post(6);
  ok(six.ok, 'عارضة ٦ أيام بتعدي', six);
  setCap(3);
  const four = await post(4, '2027-02-10');
  ok(!four.ok && /العارضة أقصاها 3/.test(four.msg), 'بعد ما الإعداد بقى ٣: ٤ أيام مرفوضة', four);
  setCap(6);
});
