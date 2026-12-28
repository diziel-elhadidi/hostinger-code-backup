'use strict';
// UJ-DEP-29 — إيصال الديبوزيت: مستند مرقّم مربوط بحركة تحصيل واحدة، بلا حركة فلوس جديدة
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-29');
const D = N.bootDb();
const DR = N.req('depositreceipts');
N.ins(D, 'parties', { code: 'CL-29', name: 'شركة النور', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const addL = (code, o) => N.ins(D, 'ledger', Object.assign({ code, date: '2026-12-20', type: 'تحصيل من عميل', party: 'CL-29', operation: 'OP-29', net: 1000, currency: 'جنيه', method: 'نقدي', review: 'معتمد', is_test: 0 }, o || {}));
addL('REC-1'); addL('REC-2', { net: 500 }); addL('REC-3', { net: 300 }); addL('REC-WAIT', { review: 'بانتظار الاعتماد' }); addL('REC-SUP', { type: 'سداد لمورد' });
const u = { username: 'acc1', role: 'accountant' };
const r1 = DR.create({ ledger_code: 'REC-1' }, u);
N.ok(/^DR-2026-0001$/.test(r1.code), 'إيصال مرقّم DR-2026-0001', r1.code);
N.ok(r1.amount === 1000 && r1.currency === 'جنيه' && r1.party === 'CL-29', 'المبلغ والعملة والعميل من التحصيل نفسه', r1);
N.ok(r1.party_name === 'شركة النور' && r1.received_at === '2026-12-20', 'الاسم والتاريخ من الحركة', r1);
let t = null; try { DR.create({ ledger_code: 'REC-1' }, u); } catch (e) { t = e; }
N.ok(!!t && t.status === 400, 'التحصيل الواحد ليه إيصال واحد بس', t && t.message);
const r2 = DR.create({ ledger_code: 'REC-2', amount: 200 }, u);
N.ok(r2.amount === 200, 'إيصال بجزء من التحصيل', r2.amount);
let t2 = null; try { DR.create({ ledger_code: 'REC-3', amount: 400 }, u); } catch (e) { t2 = e; }
N.ok(!!t2 && /أكبر من صافي التحصيل/.test(t2.message), 'أكتر من صافي التحصيل بيترفض', t2 && t2.message);
let t3 = null; try { DR.create({ ledger_code: 'REC-WAIT' }, u); } catch (e) { t3 = e; }
N.ok(!!t3, 'تحصيل غير معتمد ميتعملوش إيصال', t3 && t3.message);
let t4 = null; try { DR.create({ ledger_code: 'REC-SUP' }, u); } catch (e) { t4 = e; }
N.ok(!!t4, 'سداد مورد مش تحصيل من عميل', t4 && t4.message);
const v = DR.voidNote(r1.code, { reason: 'خطأ في الإيصال' }, u);
N.ok(!!v, 'الإيصال بيتبطل بدل ما يتمسح', v);
const list = DR.list({});
N.ok(JSON.stringify(list).includes(r1.code) && JSON.stringify(list).includes(r2.code), 'قايمة الإيصالات فيها الاتنين', true);
N.done();
