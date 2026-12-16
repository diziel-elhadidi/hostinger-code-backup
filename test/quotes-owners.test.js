'use strict';
// A1 (قرار محمد 2026-12-16): الملاك بيدخلوا بركة عروض الأسعار زي الموردين.
// التسعير على الطلب لكل طرف قبل أي عربية — فالأهلية على مستوى الطرف، مش العربية.
// الاختبار بيزرع بياناته في قاعدة drill بتاعته (مش على بيانات التيست الحية).
const path = require('path');
const DIR = require('./_harness').prepare('qown');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const Q = require('../quotes');
const K = require('../compute');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }

ok('مورد معتمد مقبول', Q.okSupplier({ type: 'مورد', status: 'نشط', approval: 'معتمد' }) === true);
ok('مالك فرد معتمد مقبول', Q.okSupplier({ type: 'مالك فرد', status: 'نشط', approval: 'معتمد' }) === true);
ok('عميل مرفوض', Q.okSupplier({ type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }) === false);
ok('مالك غير نشط مرفوض', Q.okSupplier({ type: 'مالك فرد', status: 'غير نشط', approval: 'معتمد' }) === false);
ok('مالك مش معتمد مرفوض', Q.okSupplier({ type: 'مالك فرد', status: 'نشط', approval: 'بانتظار الموافقة' }) === false);
ok('سجل فاضي مرفوض', Q.okSupplier(null) === false);

const P = (code, type, extra) => ins('parties', Object.assign({ code, name: code, type, status: 'نشط', approval: 'معتمد' }, extra || {}));
P('SUP-Q1', 'مورد');
P('OW-Q1', 'مالك فرد');
P('OW-Q2', 'مالك فرد', { approval: 'بانتظار الموافقة' });
P('CL-Q1', 'عميل مباشر');
const TR = (code, extra) => ins('trucks', Object.assign({ code, head_plate: code, status: 'متاحة', approval: 'معتمد', tons: 30, is_archived: 0 }, extra || {}));
TR('TR-Q-SUP', { supplier: 'SUP-Q1' });
TR('TR-Q-OWN', { owner1: 'OW-Q1' });
TR('TR-Q-OWN2', { owner1: 'OW-Q2' });
ins('offers', { code: 'OF-Q1', date: K.todayISO(), client: 'CL-Q1', from_place: 'PL-Q1', to_place: 'PL-Q2', tons: 20, trucks_needed: 1, status: 'جديد', approval: 'معتمد', currency: 'EGP', unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20 });
const u = { id: 1, username: 'admin', name: 'admin', role: 'admin' };
let cand = null;
try { cand = Q.candidates('OF-Q1', u, bad, nf); } catch (e) { fail.push('candidates رمت: ' + e.message); }
if (cand) {
  const codes = cand.suppliers.map(s => String(s.code));
  ok('المورد ظاهر (صفر تراجع)', codes.includes('SUP-Q1'), codes.join(','));
  ok('المالك ظاهر', codes.includes('OW-Q1'), codes.join(','));
  ok('المالك غير المعتمد مش ظاهر', !codes.includes('OW-Q2'), codes.join(','));
  ok('العميل مش ظاهر', !codes.includes('CL-Q1'), codes.join(','));
  const sup = cand.suppliers.find(s => s.code === 'SUP-Q1') || {};
  const own = cand.suppliers.find(s => s.code === 'OW-Q1') || {};
  ok('عربيات المورد اتطابقت', sup.trucks === 1, 'trucks=' + sup.trucks);
  ok('عربيات المالك اتطابقت بـowner1', own.trucks === 1, 'trucks=' + own.trucks);
}
// فلتر البث: المالك لازم يكون عنده عربية مطابقة، والمورد بعربية متاحة
const pool = Q.publishPool([
  { code: 'OW-Q1', owner: true, matched_trucks: 1, trucks: 1, trucks_free: 1 },
  { code: 'OW-Q2', owner: true, matched_trucks: 0, trucks: 1, trucks_free: 1 },
  { code: 'SUP-Q1', owner: false, matched_trucks: 0, trucks: 1, trucks_free: 1 },
  { code: 'SUP-Q2', owner: false, matched_trucks: 0, trucks: 0, trucks_free: 0 },
]).map(x => x.code);
ok('مالك بعربية مطابقة داخل البث', pool.includes('OW-Q1'), pool.join(','));
ok('مالك من غير عربية مطابقة بره البث', !pool.includes('OW-Q2'), pool.join(','));
ok('مورد بعربية متاحة داخل البث (صفر تراجع)', pool.includes('SUP-Q1'), pool.join(','));
ok('مورد من غير عربيات بره البث', !pool.includes('SUP-Q2'), pool.join(','));
// ١٥-١٦ (قرار 154711084): عروض الملاك تظهر بعد اعتماد سعر العميل بس
{
  const PA5 = require('../priceapprove');
  ins('supplier_quotes', { code: 'SQ-OW1', offer: 'OF-Q1', supplier: 'OW-Q1', status: 'بانتظار الرد', requested_at: K.todayISO() });
  const b5 = Q.forSupplier(K.computeAll(), 'OW-Q1', false).map(x => x.code);
  ok('عرض المالك مخفي قبل الاعتماد', !b5.includes('SQ-OW1'), b5.join(','));
  D.db.prepare('UPDATE offers SET price=?, unit_price=? WHERE code=?').run(20000, 1000, 'OF-Q1');
  PA5.approve('OF-Q1', { id: 1, username: 'accmgr1', role: 'acc_mgr' }, 'فحص');
  const a5 = Q.forSupplier(K.computeAll(), 'OW-Q1', false).map(x => x.code);
  ok('عرض المالك بيظهر بعد الاعتماد', a5.includes('SQ-OW1'), a5.join(','));
}
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK quotes-owners 16 checks');
