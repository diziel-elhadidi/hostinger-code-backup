'use strict';
// CREDIT-STATUS-EVERYWHERE — credit_status في ٩ مواضع + تنبيه التجاوز + خصم ٢٥ من تقييم الدفع + creditscore + keyaccounts.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3acrstat-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok CREDIT-STATUS-EVERYWHERE: ' + l); } else { fail++; console.log('x CREDIT-STATUS-EVERYWHERE: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'compute'));
const CS = require(path.join(ROOT, 'creditscore'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const cl = code(D.insert('parties', { name: 'عميل متجاوز', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000, reg_date: '2025-01-01', client_class: 'شركة' }, 'test'));
const of = code(D.insert('offers', { date: '2026-11-01', client: cl, from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد', price: 9000, tons: 20, pay_terms: 'كاش' }, 'test'));
const op = code(D.insert('operations', { offer: of, status: 'تم التسليم', start_date: '2026-11-02', approval: 'معتمد', c_rate: 9000, calc: 'بالنقلة (مبلغ مقطوع)', pay_terms: 'كاش' }, 'test'));
try {
  D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,op_code,issue_date,due_date,subtotal,vat_amount,total,currency,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run('INV-CR-1', cl, 'عميل متجاوز', op, '2026-11-01', '2026-11-15', 9000, 0, 9000, 'EGP', 'صادرة', D.now());
} catch (e) { console.log('INV_ERR', e.message); }
let R = null; try { R = (K.computeAll() || {}); R = R.R || R; } catch (e) { R = null; }
ok('computeAll اشتغل', !!R);
if (R) {
  const p = (R.parties || []).find((x) => String(x.code) === String(cl));
  ok('العميل ظاهر في الحساب', !!p, (R.parties || []).length);
  ok('credit_status محسوب على العميل', !!p && !!p.credit_status, p && p.credit_status);
  ok('تجاوز الحد بيتقرا «تجاوز الحد»', !!p && p.credit_status === 'تجاوز الحد', p && { status: p.credit_status, usage: p.usage, limit: p.credit_limit });
  const blob = JSON.stringify(R);
  ok('تنبيه التجاوز موجود في مخرجات الحساب (اللوحة/التنبيهات)', /تجاوز حد الائتمان/.test(blob) || !!(R.kpi && R.kpi.over_credit > 0), { kpi: R.kpi && R.kpi.over_credit });
}
// creditscore بيقرا الحالة
let f = null; try { f = CS.facts(cl); } catch (e) { console.log('FACTS_ERR', e.message); }
ok('creditscore.facts بيرجّع الحالة الائتمانية', !!(f && f.credit_status), f && f.credit_status);
if (f) {
  const sc = (() => { try { return CS.score(f, {}); } catch (e) { return null; } })();
  ok('التقييم فيه بند «حالة الائتمان»', !!(sc && (sc.items || []).some((i) => /حالة الائتمان/.test(String(i.l)))), sc && (sc.items || []).map((i) => i.l).slice(-2));
  ok('تجاوز الحد بياخد صفر في بند الحالة', !!(sc && (sc.items || []).some((i) => /حالة الائتمان/.test(String(i.l)) && i.got === 0)));
}
const CSRC = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
ok('خصم ٢٥ من تقييم الدفع عند التجاوز', /- 25/.test(CSRC));
ok('credit_status مستعمل في ٩ مواضع على الأقل في compute', (CSRC.match(/credit_status/g) || []).length >= 9, (CSRC.match(/credit_status/g) || []).length);
ok('keyaccounts بيقرا credit_status', /credit_status/.test(fs.readFileSync(path.join(ROOT, 'keyaccounts.js'), 'utf8')));
ok('creditscore بيقرا credit_status', /credit_status/.test(fs.readFileSync(path.join(ROOT, 'creditscore.js'), 'utf8')));
console.log('g3a-CREDIT-STATUS-EVERYWHERE: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
