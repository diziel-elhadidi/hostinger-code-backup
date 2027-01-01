'use strict';
// UJ-DEP-31 — إشعار العميل بمبلغ الديبوزيت (مبلغ محسوب + مسودة + إرسال لحسابات العميل)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-31');
const D = N.bootDb();
// جدول السداد بيتحسب في paysched (مكانه هو) — هنا بنثبّت إجمالي ١٠٠٠٠ وعربون ١٠٪ عشان نقيس منطق إشعار الديبوزيت نفسه
const psPath = require.resolve(require('node:path').join(N.ROOT, 'paysched'));
require.cache[psPath] = { id: psPath, filename: psPath, loaded: true, exports: { pcts: () => [10, 50, 40], schedule: () => ({ total: 10000, parts: [{ key: 'deposit', label: 'عربون الحجز', pct: 10, amount: 1000 }, { key: 'after_load', label: 'عند التحميل', pct: 50, amount: 5000 }, { key: 'before_unload', label: 'عند التفريغ', pct: 40, amount: 4000 }] }) } };
const DN = N.req('depositnotice');
N.ins(D, 'parties', { code: 'CL-31', name: 'عميل ديبوزيت', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
N.ins(D, 'offers', { code: 'OF-31', client: 'CL-31', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 10000, trucks_needed: 1, pay_terms: 'advance', advance_pct: 20, currency: 'EGP', is_test: 0 });
const d = DN.depositOf('OF-31');
N.ok(!!d && d.ok !== false, 'مبلغ الديبوزيت بيتحسب للطلب', d);
N.ok(d.total === 10000 && d.pct === 20 && d.amount === 2000, '٢٠٪ من ١٠٠٠٠ = ٢٠٠٠', d && { t: d.total, p: d.pct, a: d.amount });
const noUser = DN.generate('OF-31', { username: 'sales1' });
N.ok(noUser.ok === false && noUser.code === 'NO_CLIENT_ACCOUNT', 'من غير حساب بوابة للعميل → مفيش إشعار', noUser && noUser.code);
const h = D.hashPw('pw-31');
N.ins(D, 'users', { username: 'cl31', name: 'عميل', role: 'portal', party: 'CL-31', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'cl31@example.test' });
const g = DN.generate('OF-31', { username: 'sales1' });
N.ok(g.ok === true && g.amount === 2000, 'المسودة اتولدت بالمبلغ', g);
const again = DN.generate('OF-31', { username: 'sales1' });
N.ok(again.already === true, 'نفس المبلغ مبيتولدش مرتين', again);
const n = DN.notifyFor('OF-31', { username: 'sales1' });
N.ok(n.ok === true, 'الإشعار اتبعت لحساب العميل', n);
N.ok(D.db.prepare('SELECT COUNT(*) c FROM notifications').get().c > 0, 'في إشعار متسجل في قاعدة الإشعارات', true);
const miss = DN.depositOf('OF-NONE');
N.ok(miss.ok === false && miss.code === 'NOT_FOUND', 'طلب مش موجود → NOT_FOUND', miss);
N.done();
