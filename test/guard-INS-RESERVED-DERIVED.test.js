'use strict';
// ============================================================================
// guard-INS-RESERVED-DERIVED — المبلغ المحجوز للتأمين **مشتق** مش مخزّن.
// قرار محمد ١ يناير ٢٠٢٧ (عبر main): عمود op_split.insurance_reserved يتشال — المصدر الوحيد هو
//   النسبة (insurance_reserve_pct)، والمبلغ = الأساس B × النسبة وقت الحساب في pricelayer.
// الحارس بيقيس الإنتاج: الجدول، والقفل، والحساب — وضابط سالب: تغيير الإعداد بيحرّك غير المقفول بس.
//   node test/guard-INS-RESERVED-DERIVED.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs');
const H = require('./_evharness').boot('insderived');
const D = H.D;
const TS = require(path.join(__dirname, '..', 'tripsplit'));
const K = require(path.join(__dirname, '..', 'compute'));
const PL = require(path.join(__dirname, '..', 'pricelayer'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const r2 = (n) => Math.round((+n || 0) * 100) / 100;
const now = D.now();
const opRow = (code) => ({ code, client: 'C1', truck: 'TR1', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'جنيه', s_cur: 'جنيه', client_price: 103000, c_rate: 103000, s_rate: 100000, qty_plan: 1, tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', approval: 'معتمد', is_test: 0, created_at: now });
H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تأمين', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('operations', opRow('OP-ID1'));   // هيتقفل
H.ins('operations', opRow('OP-ID2'));   // مش هيتقفل
try { D.setSetting('insurance_reserve_pct', 0.13); D.setSetting('insurance_off', '0'); } catch (e) { }   // التأمين مفتوح (أمر محمد 343893714 + 344048445)
D.bump();
TS.freezeRates('OP-ID1', { by: 'qa' });

// (١) العمود اتشال من الجدول
const cols = D.db.prepare('PRAGMA table_info(op_split)').all().map((c) => c.name);
ok(!cols.includes('insurance_reserved'), '(١) op_split مفيهوش عمود insurance_reserved', cols.join(','));

// (٢) القفل بيجمّد نسبة التأمين مع باقي النسب
const row1 = D.db.prepare('SELECT * FROM op_split WHERE operation=?').get('OP-ID1') || {};
ok(row1.insurance_reserve_pct != null && +row1.insurance_reserve_pct > 0, '(٢) النقلة المقفولة محفوظة فيها نسبة التأمين', row1.insurance_reserve_pct);

// (٣) المبلغ = الأساس B × النسبة — محسوب، مش مخزّن
const insOf = (code) => { D.bump(); const o = K.computeAll().maps.ops.get(code) || {}; return { amt: r2(o.insurance_reserved), owner: r2(o.owner_net) }; };
const own = (() => { try { const v = +(D.getSettings() || {}).truck_pct; return v > 0 && v < 1 ? v : require('../ratedefaults').DEFAULT_TRUCK_PCT; } catch (e) { return require('../ratedefaults').DEFAULT_TRUCK_PCT; } })();
// ٢ يناير ٢٠٢٧: اصطلاح B-IS-INPUT — سعر المورد = الناولون نفسه، مفيش قسمة على نسبة المالك.
const B = 100000;
const i1 = insOf('OP-ID1');
ok(i1.amt === r2(B * (+row1.insurance_reserve_pct || 0)), '(٣) المحجوز = B × النسبة (مش سعر المورد × النسبة)', { amt: i1.amt, b: B, pct: row1.insurance_reserve_pct });
ok(i1.amt === 13000, '(٣) مالك ٨٠٬٠٠٠ ونسبة ١٣٪ ⇒ ١٣٬٠٠٠', i1.amt);

// (٤) ضابط سالب: تغيير الإعداد بيحرّك **غير المقفول** بس — المقفول بيفضل على نسبته
const before2 = insOf('OP-ID2').amt;
D.setSetting('insurance_reserve_pct', 0.10); D.bump();
const after1 = insOf('OP-ID1').amt, after2 = insOf('OP-ID2').amt;
ok(after1 === 13000, '(٤) المقفول ما اتحركش (لسه ١٣٬٠٠٠)', after1);
ok(after2 !== before2 && after2 === r2(B * 0.10), '(٤) غير المقفول اتحرك مع الإعداد (١٠٪)', { before: before2, after: after2 });
D.setSetting('insurance_reserve_pct', 0.13); D.bump();

// (٥) المصدر: مفيش كتابة للمبلغ في op_split، ومفيش قراءة من صف
const src = fs.readFileSync(path.join(__dirname, '..', 'tripsplit.js'), 'utf8');
ok(!/INSERT INTO op_split\([^)]*insurance_reserved[,)]/.test(src), '(٥) مفيش INSERT للمبلغ في op_split');
ok(!/row\.insurance_reserved|\.get\([^)]*\)\.insurance_reserved/.test(src), '(٥) مفيش قراءة للمبلغ من صف الجدول');

console.log(fails ? '\nFAIL insderived — ' + fails : '\nOK insderived — كله أخضر');
process.exit(fails ? 1 : 0);
