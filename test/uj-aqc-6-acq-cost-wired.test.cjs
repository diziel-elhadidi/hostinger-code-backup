'use strict';
// test/uj-aqc-6-acq-cost-wired.test.cjs — UJ-AQC-6 «تكلفة اكتساب العميل» (٢٥ ديسمبر ٢٠٢٦).
// العيب: acqcost.js كان كامل (جدول acq_spend + addSpend + cac + series + route) **ومش متوصل**
// بأي راوت في server.js — يعني الميزة موجودة في الكود ومش موجودة في النظام.
const H = require('./_ujops');
const { D } = H.boot('aqc6');
const t = H.harness();
const AC = require('../acqcost');

const month = new Date().toISOString().slice(0, 7);
AC.addSpend({ channel: 'واتساب', month, amount: 1000, note: 'قياس' });
const c = AC.cac(month);
t.ok(c && Array.isArray(c.rows), 'حساب التكلفة بيرجّع صفوف لكل قناة', JSON.stringify(c).slice(0, 60));
const wa = (c.rows || []).find((r) => r.channel === 'واتساب');
t.ok(!!wa && wa.spend === 1000, 'المصروف المسجل ظاهر على قناته', wa && wa.spend);
t.ok(!!wa && wa.cac === null, 'قناة بلا عملاء جدد = CAC فاضي (مش صفر مخترع)', wa && wa.cac);
t.ok(c.totals && c.totals.spend >= 1000, 'الإجمالي بيجمع المصروف', c.totals && c.totals.spend);
t.ok(Array.isArray(AC.series(3)) && AC.series(3).length === 3, 'السلسلة الزمنية بترجّع عدد الشهور المطلوب', '');

// الراوت: صلاحيات + رد
const mk = (role, method, p2, urlQs) => {
  let out = null;
  const ctx = { p: p2, method, u: role ? { role, username: 'x' } : null, url: new URL('http://x/api/acq-cost' + (urlQs || '')),
    req: {}, res: {}, send: (res, code, body) => { out = { code, body }; return true; }, readBody: async () => ({ channel: 'مكالمة', month, amount: 500 }),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) };
  return { ctx, get: () => out };
};
(async () => {
  let forb = null; try { await AC.route(mk('driver', 'GET', ['acq-cost']).ctx); } catch (e) { forb = e; }
  t.ok(!!forb && forb.status === 403, 'دور مش إداري بيترفض 403', forb && forb.status);
  const g = mk('admin', 'GET', ['acq-cost']);
  await AC.route(g.ctx);
  t.ok(g.get() && g.get().code === 200 && Array.isArray(g.get().body.channels), 'الأدمن بياخد 200 بقايمة القنوات', g.get() && g.get().code);
  const gs = mk('admin', 'GET', ['acq-cost'], '?series=3');
  await AC.route(gs.ctx);
  t.ok(gs.get() && gs.get().body && Array.isArray(gs.get().body.series), '?series=3 بيرجّع سلسلة', gs.get() && Object.keys(gs.get().body || {}).join(','));
  const post = mk('admin', 'POST', ['acq-cost', 'spend']);
  await AC.route(post.ctx);
  t.ok(post.get() && post.get().code === 200, 'تسجيل مصروف جديد شغال', post.get() && post.get().code);
  const srv = H.read('server.js');
  t.ok(/require\('\.\/acqcost'\)\.route\(/.test(srv), 'server.js فعلًا بينادي acqcost.route', 'مش متوصل');
  t.done();
})();
