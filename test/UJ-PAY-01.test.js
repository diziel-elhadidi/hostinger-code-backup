'use strict';
// test/UJ-PAY-01.test.js — «حالة حساب العميل (منتظم · متأخر · موقوف) محسوبة من الفواتير والدفعات»
// شرط الإقفال في الشيت: دليل — شحنة #1، خطوة الدفع، الشاشة: الدفع.
// بيقيس الحساب نفسه من collect.status: مستحق من الفواتير الصادرة غير المدفوعة، والمتأخر بتاريخ الاستحقاق،
// والوقف بإعدادات service_stop_days / service_stop_min_amount.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const N = require('./_named')('UJ-PAY-01');
const DIR = path.join(os.homedir(), '.dz-test-ujpay01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const CO = require('../collect');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-P1', 'عميل متأخر', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-P2', 'عميل منتظم', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  // فاتورة صادرة متأخرة ٤٠ يوم بمبلغ ١٠٬٠٠٠
  D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,due_date,total,status,created_at) VALUES(?,?,?,?,?,?,?,?)").run('INV-P1', 'CD-P1', 'عميل متأخر', day(-60), day(-40), 10000, 'صادرة', t);
  D.bump();

  const pick = (code) => { const r = CO.status(code); const row = ((r && r.clients) || []).find(x => String(x.party || '') === code); return Object.assign({ mode: r && r.mode, days: r && r.days }, row || {}); };
  const s1 = pick('CD-P1');
  N.ok(s1 && Number(s1.outstanding) === 10000, '١) المستحق محسوب من الفاتورة الصادرة غير المدفوعة', { got: s1 && s1.outstanding });
  N.ok(s1 && Number(s1.overdue) === 10000 && Number(s1.oldest_days) >= 39, '٢) المتأخر محسوب من تاريخ الاستحقاق', { overdue: s1 && s1.overdue, days: s1 && s1.oldest_days });
  N.ok(s1 && s1.suspended === false, '٣) الافتراضي ٤٥ يوم ⇒ متأخر ٤٠ يوم مابيوقفش الخدمة', { suspended: s1 && s1.suspended, mode: s1 && s1.mode });

  // قرار محمد ٢١ ديسمبر: الإيقاف عند ٤٥ يوم — نجرب حد ٣٠ يوم
  try { D.setSetting('collect', Object.assign({}, (D.getSettings() || {}).collect || {}, { service_stop_days: 30, service_stop_mode: 'block', service_stop_min_amount: 0 })); } catch (e) { console.log('  (setting: ' + e.message + ')'); }
  const s2 = pick('CD-P1');
  N.ok(s2 && s2.suspended === true, '٤) بعد ٣٠ يوم حد ⇒ نفس العميل بيتوقف', { suspended: s2 && s2.suspended, why: s2 && s2.why });

  // دفعة كاملة ⇒ مفيش متأخر ومفيش وقف
  D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount) VALUES(?,?,?)").run('INV-P1', D.today(), 10000);
  D.bump();
  const s3 = pick('CD-P1');
  N.ok(!s3.party ? true : (Number(s3.overdue) === 0 && s3.suspended === false), '٥) دفعة كاملة ⇒ المتأخر صفر والوقف بيرتفع', { present: !!s3.party, overdue: s3.overdue, suspended: s3.suspended });   // غياب الطرف من القايمة = مفيش مستحق

  const s4 = pick('CD-P2');
  N.ok(!s4.party || Number(s4.outstanding) === 0, '٦) عميل بلا فواتير = منتظم (مفيش مستحق)', { present: !!s4.party, got: s4.outstanding });
  N.done();
})().catch((e) => { console.log('✗ x UJ-PAY-01: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
