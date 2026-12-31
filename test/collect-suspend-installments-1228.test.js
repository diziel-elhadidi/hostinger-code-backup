'use strict';
// ============================================================================
// COLLECT-SUSPEND-IGNORES-INSTALLMENTS — حارس إيقاف الخدمة كان بيتحسب **قبل** ضم الأقساط
// المتأخرة، فعميل متأخر بأقساطه بس (مفيش فاتورة متأخرة) كان بيعدّي الحارس.
//   مصدر القرار: main ١٠:١٥م (بند ١٠ من قايمة عيوب الفلوس الصامتة) — إضافة تدقيق/ضم، مش تغيير رقم محفوظ.
//   node test/collect-suspend-installments-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('csusp');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'COLLECT-SUSPEND-INSTALLMENTS: ' + l, x);
const D = H.D, ins = H.ins;
const C = require('../collect');

// الحدود بتتقرا من الإعدادات الفعلية (cfg) — التيست بيقيس على نفس الحدود اللي الحارس بيستخدمها

const d = (n) => { const t = new Date('2026-12-20T00:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };

// عميل (أ): متأخر بأقساطه بس — مفيش فاتورة متأخرة
ins('parties', { code: 'CL-INST', type: 'عميل مباشر', name: 'قسط متأخر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
ins('debt_plans', { code: 'DP-1', party: 'CL-INST', status: 'ساري', total: 20000, count: 4, is_test: 0 });
ins('debt_installments', { plan: 'DP-1', seq: 1, amount: 5000, paid_amount: 0, due_date: d(50), status: "متأخر", is_test: 0 });

// عميل (ب): فاتورة متأخرة (السلوك القديم لازم يفضل شغال)
ins('parties', { code: 'CL-INV', type: 'عميل مباشر', name: 'فاتورة متأخرة', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
ins('invoices', { invoice_no: 'INV-1', party_code: 'CL-INV', party_name: 'فاتورة متأخرة', issue_date: d(60), due_date: d(50), total: 8000, status: 'صادرة', created_at: '2026-11-01', is_test: 0 });

// عميل (ج): مفيش أي تأخير
ins('parties', { code: 'CL-OK', type: 'عميل مباشر', name: 'نضيف', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
ins('invoices', { invoice_no: 'INV-2', party_code: 'CL-OK', party_name: 'نضيف', issue_date: d(5), due_date: d(-20), total: 3000, status: 'صادرة', created_at: '2026-12-15', is_test: 0 });
D.bump();

const st = C.status();
const row = (code) => (st.clients || []).find((r) => r.party === code) || {};
const a = row('CL-INST'), b = row('CL-INV'), c = row('CL-OK');

// ١) العميل اللي متأخر بأقساطه بس ⇒ موقوف (كان بيعدّي قبل الإصلاح)
H.ok(a.suspended === true, 'متأخر بأقساطه بس ⇒ موقوف', { suspended: a.suspended, overdue: a.overdue, days: a.oldest_days, inst: a.installments_overdue });
H.ok(Number(a.installments_overdue) === 5000, 'القسط المتأخر داخل في المديونية (٥٬٠٠٠)', a.installments_overdue);
H.ok(Number(a.oldest_days) >= 10, 'أقدم تأخير جاي من تاريخ القسط مش صفر', a.oldest_days);
H.ok(/متأخر/.test(String(a.why || '')), 'السبب مكتوب', a.why);

// ٢) الفاتورة المتأخرة زي ما هي
H.ok(b.suspended === true && Number(b.overdue) === 8000, 'الفاتورة المتأخرة ⇒ موقوف زي قبل (٨٬٠٠٠)', { suspended: b.suspended, overdue: b.overdue });

// ٣) مفيش تأخير ⇒ مش موقوف (مفيش إيجابيات كاذبة)
H.ok(c.suspended === false, 'عميل نضيف ⇒ مش موقوف', { suspended: c.suspended, overdue: c.overdue });

// ٤) الإيقاف بيتقرا من نفس إعدادات الحارس (mode · days · min_amount) — مفيش حد جديد في الكود
const st2 = C.status();
H.ok(a.oldest_days >= +st2.rules.service_stop_days && a.overdue >= +st2.rules.service_stop_min_amount, 'التأخير بيعدّي الحدود الفعلية (أيام ومبلغ) من نفس الإعدادات', JSON.stringify({ days: a.oldest_days, need: st2.rules.service_stop_days, amount: a.overdue, min: st2.rules.service_stop_min_amount }));

// ٥) totals.suspended بيعكس القرار الجديد
const st3 = C.status();
H.ok(st3.totals.suspended === 2, 'الملخص: ٢ موقوفين (قسط + فاتورة)', st3.totals.suspended);

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
