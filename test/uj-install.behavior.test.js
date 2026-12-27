'use strict';
// ============================================================================
// test/uj-install.behavior.test.js — UJ-INSTALL (أقساط العملاء)
//   الإصلاح `6c8bd307`: القسط المتأخر بقى يدخل في مديونية العميل على شاشة التحصيل
//   (installments_overdue + overdue)، وده اللي بيحرّك قرار إيقاف الخدمة.
//   قبل الإصلاح: خطة التزام متأخرة ٣٠٠٠ مش ظاهرة خالص ⇒ العميل بيبان نضيف
//   والمديونية الكلية أقل بـ٣٠٠٠، وحارس إيقاف الخدمة بيعدّيه.
// ============================================================================
const H = require('./_evharness').boot('install');
const D = H.D;
const DP = require('../debtplans');
const COL = require('../collect');
const U = H.user('installadmin', 'admin');

const twoAgo = new Date(Date.now() - 62 * 86400000).toISOString().slice(0, 10);
H.ins('parties', { code: 'C-INST', type: 'عميل مباشر', name: 'عميل أقساط', phone: '01009998887', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 50000 });

const tenAgo = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
H.ins('invoices', { invoice_no: 'INV-INST-1', party_code: 'C-INST', party_name: 'عميل أقساط', issue_date: tenAgo, due_date: tenAgo, total: 1000, status: 'صادرة', created_at: new Date().toISOString(), subtotal: 1000, vat_amount: 0, created_by: 'installadmin' });
try { COL.ensure(); } catch (e) {}
D.setSetting('collect', Object.assign({}, (D.getSettings() || {}).collect || {}, { service_stop_mode: 'block', service_stop_days: 5, service_stop_min_amount: 2000 })); D.bump();
const plan = DP.createPlan({ party: 'C-INST', total: 3000, count: 1, start_date: twoAgo, note: 'قسط متأخر' }, { username: 'installadmin' });
H.ok(!!plan && !!plan.code, 'UJ-INSTALL: خطة الالتزام اتولدت', plan && plan.code);
try { DP.refreshOverdue(); } catch (e) { console.log('refreshOverdue: ' + e.message); }

const od = DP.overdueOf('C-INST');
H.ok(od.amount === 3000 && od.count === 1, 'UJ-INSTALL: القسط المتأخر ٣٠٠٠', [od.amount, od.count]);

const st = COL.status('C-INST');
const row = (st.clients || []).find((r) => String(r.party || r.code) === 'C-INST') || (st.clients || [])[0] || {};
H.ok(!!row && Object.keys(row).length > 0, 'UJ-INSTALL: العميل ظاهر على شاشة التحصيل', JSON.stringify(row).slice(0, 120));
H.ok(+(row.installments_overdue || 0) === 3000, 'UJ-INSTALL: عمود «أقساط متأخرة» = ٣٠٠٠', row.installments_overdue);
H.ok(+(row.overdue || 0) === 4000, 'UJ-INSTALL: مديونية العميل المتأخرة = ٤٠٠٠ (فاتورة ١٠٠٠ + قسط ٣٠٠٠)', row.overdue);
H.ok(+(st.totals && st.totals.overdue || 0) === 4000, 'UJ-INSTALL: إجمالي المتأخرات في الشاشة = ٤٠٠٠', st.totals && st.totals.overdue);
// ملاحظة (عيب منفصل اتقرر لوحده): suspended بيتحسب قبل ما القسط يتحط في overdue ⇒ عميل اتعدّى الحد بالأقساط لوحده مش بيتوقف.
console.log('DIAG suspended=' + row.suspended + ' overdue=' + row.overdue + ' limit=' + st.min_amount + ' mode=' + st.mode);
H.done('UJ-INSTALL');
