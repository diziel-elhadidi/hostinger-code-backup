'use strict';
// INVOICE-RATES-UNREADABLE — بند محمد ١١:٣٥م (٢٥ ديسمبر ٢٠٢٦):
//   «invoices.js: لو نسب النقلة مش مقروءة من الداتابيز — الفاتورة ماتطلعش.»
//   ١) الرد ٤٠٩ · ٢) تنبيه بالسبب والنقلة · ٣) مفيش صف فاتورة · ٤) مفيش رجوع لنسب الإعدادات.
//   على faf21856: الاستثناء بيتبلع في catch التدقيق والفاتورة بتطلع — الفحص بيفشل.
//   node test/invoice-rates-unreadable.test.js
const path = require('node:path');
const H = require('./_evharness').boot('invrates');
const D = H.D; const ins = H.ins;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const now = D.now();
ins('parties', { code: 'CL-R1', type: 'عميل مباشر', name: 'عميل نسب', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-R1', date: '2026-12-01', client: 'CL-R1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-R1', offer: 'OF-R1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-R1', tons: 20, c_rate: 10000, client_price: 12000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) {}
// النسب مش مقروءة: tripsplit.resolve بيرمي (زي قاعدة مقفولة/جدول ناقص)
const tp = require.resolve(path.join(__dirname, '..', 'tripsplit'));
require.cache[tp] = { id: tp, filename: tp, loaded: true, exports: { resolve() { throw new Error('جدول op_split مش مقروء'); } } };
const IN = require(path.join(__dirname, '..', 'invoices'));
let e = null;
try { IN.createFromOp({ opCode: 'OP-R1', dueDays: null, user: 'admin', notes: 'probe' }); } catch (err) { e = err; }
ok(!!e && Number(e.status) === 409, 'نسب النقلة مش مقروءة ⇒ ٤٠٩', e && (e.status + ' ' + e.message));
ok(!!e && e.code === 'INVOICE_RATES_UNREADABLE', 'الكود INVOICE_RATES_UNREADABLE', e && e.code);
ok(!!e && /OP-R1/.test(String(e.message || '')), 'التنبيه بيقول النقلة إيه (OP-R1)', e && e.message);
ok(!!e && /نسب النقلة مش مقروءة/.test(String(e.message || '')), 'التنبيه بيقول السبب', e && e.message);
const n = H.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-R1'").get().n;
ok(Number(n) === 0, 'مفيش صف فاتورة اتكتب', n);
const a = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='invoice_rates_unreadable'").get().c;
ok(Number(a) > 0, 'الفشل اتسجل في التدقيق (invoice_rates_unreadable)', a);
console.log('\nINVOICE-RATES: ' + (fails ? 'FAILED ' + fails : 'ALL PASS'));
process.exit(fails ? 1 : 0);
