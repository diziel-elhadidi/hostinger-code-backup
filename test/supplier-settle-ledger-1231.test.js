'use strict';
// test/supplier-settle-ledger-1231.test.js — سداد المورد (٣١ ديسمبر ٢٠٢٦، قرار main)
//   تسوية المورد مالهاش سجل، والدفتر مفيهوش «فاتورة مورد» من مسار شغل ⇒ جانب المورد مش مسجّل.
//   القرار: صف تسوية لكل نقلة (مبلغ = s_rate بس) + ترحيل قيد «فاتورة مورد» مرة واحدة، والتعديل = عكس + جديد.
//   node test/supplier-settle-ledger-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('supsettle');
const D = H.D, ins = H.ins, now = D.now();
const SS = require(path.join(__dirname, '..', 'supsettle'));

ins('parties', { code: 'SP-S1', type: 'مورد', supplier_class: 'عام', name: 'مورد التسوية', status: 'نشط', created_at: now });
ins('parties', { code: 'CL-S1', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل', status: 'نشط', approval: 'معتمد', created_at: now });
// supplier عمود محسوب (compute.js:324) — المخزّن هو supplier_snap، والعربية كمان مصدر
ins('trucks', { code: 'TR-S1', head_plate: 'ABC-1', supplier: 'SP-S1', type: 'تريلا', is_test: 0 });
ins('operations', { code: 'OP-SS1', status: 'تم التسليم', start_date: '2026-12-02', truck: 'TR-S1', supplier_snap: 'SP-S1', client: 'CL-S1', tons: 20, c_rate: 10000, s_rate: 8000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

let err = null, res = null;
try { res = SS.approve({ op: 'OP-SS1', user: 'acct' }); } catch (e) { err = e; }
H.ok(!err, 'التسوية اتعملت', err && err.message);
H.ok(res && res.amount === 8000, 'المبلغ = سعر المورد s_rate بالظبط (8000)', res && res.amount);

const f = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const st = f.prepare("SELECT * FROM settlements WHERE type='تسوية مورد' AND op_code='OP-SS1'").all();
const lg = f.prepare("SELECT * FROM ledger WHERE type='فاتورة مورد' AND operation='OP-SS1'").all();
try { f.close(); } catch (e) { }
H.ok(st.length === 1, 'صف تسوية واحد للنقلة', st.length);
H.ok(st[0] && st[0].status === 'معتمد' && st[0].approved_by === 'acct', 'الصف معتمد ومربوط بالمستخدم', st[0] && [st[0].status, st[0].approved_by]);
H.ok(st[0] && st[0].supplier_party === 'SP-S1', 'الصف مربوط بالمورد', st[0] && st[0].supplier_party);
H.ok(lg.length === 1, 'قيد «فاتورة مورد» واحد في الدفتر', lg.length);
H.ok(lg[0] && Math.abs((+lg[0].net || 0) - 8000) < 0.005, 'القيد = سعر المورد بس (مفيش إداري ولا عمولة وكيل)', lg[0] && lg[0].net);
H.ok(lg[0] && lg[0].doc_no === st[0].code, 'القيد مربوط برقم التسوية', lg[0] && [lg[0].doc_no, st[0] && st[0].code]);

// منع التكرار
const again = SS.approve({ op: 'OP-SS1', user: 'acct' });
H.ok(again && again.duplicate === true, 'اعتماد تاني بنفس المبلغ = مفيش تكرار', again);
const f2 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const n2 = f2.prepare("SELECT count(*) c FROM ledger WHERE type='فاتورة مورد' AND operation='OP-SS1'").get();
try { f2.close(); } catch (e) { }
H.ok(n2 && +n2.c === 1, 'مفيش قيد مكرر', n2 && n2.c);

// تعديل المبلغ ⇒ قيد عكسي + قيد جديد (مش تعديل على القائم)
const chg = SS.approve({ op: 'OP-SS1', user: 'acct', amount: 7500 });
H.ok(chg && chg.replaced === true, 'تعديل المبلغ بيرجّع replaced', chg);
const f3 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const all3 = f3.prepare("SELECT type,net,doc_no FROM ledger WHERE operation='OP-SS1' ORDER BY id").all();
try { f3.close(); } catch (e) { }
const rev = all3.filter((r) => /^REV-/.test(String(r.doc_no)));
H.ok(rev.length === 1 && Math.abs(+rev[0].net + 8000) < 0.005, 'فيه قيد عكسي −8000', rev);
H.ok(all3.filter((r) => !/^REV-/.test(String(r.doc_no))).length === 2, 'قيد جديد بعد العكس (٢ قيود أصلية)', all3.length);
H.done();
