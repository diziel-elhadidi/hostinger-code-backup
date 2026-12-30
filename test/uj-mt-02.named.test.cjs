'use strict';
// UJ-MT-02 — مصروف الصيانة على العربية: المصروف المتسجل عليها بيبان في كشف العربية.
// سلوك حقيقي على السيرفر: POST /api/expenses ثم GET /api/trucks/:code/expenses. إصلاح b0e36178.
const N = require('./_named')('UJ-MT-02');
const H = require('./_evharness').boot('mt02named');
(async () => {
  // ٢٨ ديسمبر: شاحنة في انتظار الموافقة مابيقبلش عليها مصروف — الفيكستشر لازم معتمدة.
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'MT-2', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const ck = H.sess(H.user('boss', 'admin'));
  const day = new Date().toISOString().slice(0, 10);
  const p = await H.call('POST', '/api/expenses', { cookie: ck, body: { date: day, category: 'صيانة', amount: 1200, truck, details: 'تغيير زيت وفلاتر' } });
  N.ok(p.status === 200 || p.status === 201, 'مصروف الصيانة اتسجل على العربية', p.status + ' ' + p.body.slice(0, 140));
  // ٢٨ ديسمبر: هارنس _named بيكتب .drill ⇒ أي صف بيتعمل عبر الـAPI بيتوسم is_test=1، وقراءة الكشف
  // بتفلتر صفوف التيست زي المنتج. الفيكستشر بيحوّل صفه لصف إنتاجي (is_test=0) قبل ما يقيس الكشف.
  {
    const path = require('node:path'), { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
    raw.prepare('UPDATE expenses SET is_test=0 WHERE truck=? AND amount=1200').run(truck);
    raw.close();
  }
  const g = await H.call('GET', '/api/trucks/' + encodeURIComponent(truck) + '/expenses?months=3', { cookie: ck });
  const m = ((g.json && g.json.months) || []).find((x) => x.month === day.slice(0, 7));
  N.ok(g.status === 200 && !!m && m.expenses.total === 1200, 'كشف العربية بيعرض مصروف الصيانة ١٢٠٠ في شهره', g.status + ' ' + g.body.slice(0, 160));
  N.done();
})();
