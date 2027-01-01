'use strict';
// WALLET-CHANNELS · WALLET-TRUCK · WALLET-SINGLE-LEDGER · WALLET-PARTY-TYPES · WALLET-INVARIANTS
// (٣١ ديسمبر ٢٠٢٦ — قرار محمد على خطة الحساب): محفظة لكل طرف ولكل عربية، دفتر واحد لكل محفظة،
// الرصيد مشتق من الحركات، القنوات على الحركة، والسالب ممنوع افتراضيًا. الفحص بينادي wallet.js الحقيقي.
const N = require('./_named')('WALLET-INVARIANTS');
const H = require('./_ujops');
const { D } = H.boot('wallet');
const W = require('../wallet');

// ---- WALLET-PARTY-TYPES: محفظة لكل نوع طرف ----
const c = W.account('client', 'CD-W1');
const a = W.account('agent', 'AG-W1');
const o = W.account('owner', 'OW-W1');
const t = W.account('truck', 'TR-W1');
N.ok(!!c.id && !!a.id && !!o.id && !!t.id, 'محفظة لكل نوع (عميل · وكيل · مالك · عربية)', [c.id, a.id, o.id, t.id].join(','));
N.ok(W.account('client', 'CD-W1').id === c.id, 'نفس الطرف مايفتحش محفظتين', c.id);
let badType = null; try { W.account('bank', 'X'); } catch (e) { badType = e; }
N.ok(!!badType, 'نوع صاحب محفظة غريب مرفوض', badType && badType.message);

// ---- WALLET-CHANNELS: القناة على الحركة ----
let noCh = null; try { W.post(c.id, { direction: 'in', amount: 100, ref_type: 'شحن', status: 'approved' }); } catch (e) { noCh = e; }
N.ok(!!noCh && /قناة/.test(noCh.message), 'حركة من غير قناة مرفوضة', noCh && noCh.message);
let badCh = null; try { W.post(c.id, { direction: 'in', amount: 100, channel: 'فيزا', ref_type: 'شحن' }); } catch (e) { badCh = e; }
N.ok(!!badCh && /قناة/.test(badCh.message), 'قناة مش في القايمة (فيزا) مرفوضة', badCh && badCh.message);
for (const ch of ['cash', 'bank', 'instapay', 'ewallet']) {
  W.post(c.id, { direction: 'in', amount: 100, channel: ch, ref_type: 'شحن', ref_code: 'CH-' + ch, status: 'approved' });
}
N.ok(W.balance(c.id) === 400, 'أربع قنوات اتسجلوا والرصيد ٤٠٠', W.balance(c.id));

// ---- WALLET-SINGLE-LEDGER: الرصيد مشتق من الدفتر، مفيش رصيد مخزّن ----
const cols = new Set(D.db.prepare('PRAGMA table_info(wallet_accounts)').all().map((r) => r.name));
N.ok(!cols.has('balance') && !cols.has('balance_egp'), 'جدول المحافظ مفيهوش عمود رصيد مخزّن', [...cols].join(','));
const ens = W.entries(c.id);
const sum = ens.filter((e) => e.status === 'approved' && !Number(e.void)).reduce((s, e) => s + (e.direction === 'in' ? Number(e.amount) : -Number(e.amount)), 0);
N.ok(Math.abs(sum - W.balance(c.id)) < 0.01, 'مجموع الحركات = الرصيد بالحرف', { sum, balance: W.balance(c.id) });
W.post(c.id, { direction: 'out', amount: 50, channel: 'cash', ref_type: 'نقلة', ref_code: 'OP-W1' });
N.ok(W.balance(c.id) === 400, 'الحركة المعلّقة (لسه ما اعتمدتش) مابتنقصش الرصيد', W.balance(c.id));
const pend = W.entries(c.id).find((e) => e.status === 'pending');
W.approve(pend.id, 'acc1');
N.ok(W.balance(c.id) === 350, 'بعد الاعتماد الرصيد بقى ٣٥٠', W.balance(c.id));

// ---- السالب ممنوع افتراضيًا، ومسموح بحد أقصى لما يتسمح ----
let neg = null; try { W.post(c.id, { direction: 'out', amount: 1000, channel: 'cash', ref_type: 'نقلة', ref_code: 'OP-W2', status: 'approved' }); } catch (e) { neg = e; }
N.ok(!!neg && /السالب/.test(neg.message), 'السحب اللي يخلي الرصيد سالب مرفوض افتراضيًا', neg && neg.message);
N.ok(W.balance(c.id) === 350, 'والرصيد ما اتغيّرش بعد الرفض', W.balance(c.id));
const cred = W.account('agent', 'AG-W2', { allow_negative: true, max_debit: 500 });
W.post(cred.id, { direction: 'out', amount: 300, channel: 'bank', ref_type: 'نقلة', ref_code: 'OP-W3', status: 'approved' });
N.ok(W.balance(cred.id) === -300, 'محفظة مسموح لها بالسالب لحد ٥٠٠ نزلت لـ-٣٠٠', W.balance(cred.id));
let over = null; try { W.post(cred.id, { direction: 'out', amount: 400, channel: 'bank', ref_type: 'نقلة', ref_code: 'OP-W4', status: 'approved' }); } catch (e) { over = e; }
N.ok(!!over, 'تجاوز الحد الأقصى للسالب مرفوض', over && over.message);

// ---- حساب العربية كامل: حق صاحب العربية + مصاريفها في نفس الدفتر ----
W.post(t.id, { direction: 'in', amount: 5000, channel: 'bank', ref_type: 'نقلة', ref_code: 'OP-T1', status: 'approved', note: 'حق صاحب العربية' });
W.post(t.id, { direction: 'out', amount: 1200, channel: 'cash', ref_type: 'وقود', ref_code: 'FUEL-1', status: 'approved' });
W.post(t.id, { direction: 'out', amount: 800, channel: 'cash', ref_type: 'صيانة', ref_code: 'MAINT-1', status: 'approved' });
N.ok(W.balance(t.id) === 3000, 'حساب العربية = حق + مصاريف في دفتر واحد (٥٠٠٠ − ١٢٠٠ − ٨٠٠ = ٣٠٠٠)', W.balance(t.id));

// ---- الترحيل: حركة افتتاحية واحدة موثقة المصدر ----
const op2 = W.account('supplier', 'SP-W1');
W.opening(op2.id, 750, { source: 'client_wallet القديم — ترحيل ٣١/١٢', ref_code: 'MIG-001' });
const oe = W.entries(op2.id);
N.ok(oe.length === 1 && oe[0].ref_type === 'opening' && W.balance(op2.id) === 750, 'الترحيل حركة افتتاحية واحدة والرصيد ٧٥٠', JSON.stringify(oe.map((x) => x.ref_type)));

// ---- WALLET-INVARIANTS: الأربعة ----
const inv = W.invariants();
N.ok(inv.wallets >= 6 && inv.entries >= 10, 'الفحص شاف المحافظ والحركات', { w: inv.wallets, e: inv.entries });
N.ok(inv.violations.length === 0, 'مفيش أي مخالفة ثبات على الدفتر السليم', JSON.stringify(inv.violations));
// كل قاعدة بتلقط مخالفتها لما تتحق
D.db.prepare("INSERT INTO wallet_entries(wallet_id,at,direction,amount,currency,channel,ref_type,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(c.id, D.now(), 'in', 0, c.currency, 'cash', 'شحن', 'approved', D.now());
const inv2 = W.invariants();
N.ok(inv2.violations.some((v) => v.rule === 'ENTRY_CHANNEL_REF'), 'حركة بمبلغ صفر بتتلقط', JSON.stringify(inv2.violations.map((v) => v.rule)));
D.db.prepare("UPDATE wallet_accounts SET allow_negative=0, max_debit=0 WHERE id=?").run(cred.id);
const inv3 = W.invariants();
N.ok(inv3.violations.some((v) => v.rule === 'NO_NEGATIVE_BALANCE'), 'رصيد سالب في محفظة ممنوع عليها بيتلقط', JSON.stringify(inv3.violations.map((v) => v.rule)));
// ---- WALLET-GL: كل حركة معتمدة بتولّد قيد في gl_entries بمرجعها ----
const glRows = () => D.db.prepare("SELECT * FROM gl_entries WHERE ref LIKE 'WALLET-%' ORDER BY id").all();
const approved = D.db.prepare("SELECT * FROM wallet_entries WHERE status='approved' AND COALESCE(void,0)=0").all();
// الحركة اللي اتزرعت SQL خام في فحص الثبات (مبلغ صفر) مابتعدّيش على post، فمش داخلة المقارنة
const viaModule = approved.filter((e) => Number(e.amount) > 0);
N.ok(glRows().length === viaModule.length, 'قيد لكل حركة معتمدة عدّت على الدفتر (والمعلّقة مالهاش قيد)', { gl: glRows().length, approved: viaModule.length });
N.ok(viaModule.every((e) => !!e.gl_entry_id), 'كل حركة معتمدة عليها رقم قيدها', JSON.stringify(viaModule.map((e) => [e.id, e.gl_entry_id])));
const e1 = approved[0];
const g1 = D.db.prepare("SELECT * FROM gl_entries WHERE ref=?").get('WALLET-' + e1.id);
N.ok(!!g1, 'القيد مربوط بمرجع الحركة نفسه WALLET-<id>', e1.id);
const lines1 = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq').all(g1.id);
N.ok(lines1.length === 2, 'قيد من سطرين (قناة + طرف)', JSON.stringify(lines1.length));
const debit = lines1.reduce((s, l) => s + Number(l.debit), 0), credit = lines1.reduce((s, l) => s + Number(l.credit), 0);
N.ok(Math.abs(debit - credit) < 0.01 && Math.abs(debit - Number(e1.amount)) < 0.01, 'القيد متوازن وبمبلغ الحركة', { debit, credit, amount: e1.amount });
N.ok(lines1.some((l) => l.account_code === W.CHANNEL_GL[e1.channel]), 'سطر القناة على حساب القناة الصح', JSON.stringify(lines1.map((l) => l.account_code)));
N.ok(lines1.some((l) => l.account_code === W.PARTY_GL[e1.party_type || 'client'] || l.party_code === 'CD-W1'), 'وسطر الطرف على حسابه', JSON.stringify(lines1.map((l) => [l.account_code, l.party_code])));
// حركة معلّقة جديدة: مالهاش قيد لحد الاعتماد، وبعد الاعتماد بيجيلها قيد واحد
const pe = W.post(c.id, { direction: 'in', amount: 70, channel: 'instapay', ref_type: 'شحن', ref_code: 'CH-P1' });
N.ok(!D.db.prepare("SELECT 1 FROM gl_entries WHERE ref=?").get('WALLET-' + pe.id), 'الحركة المعلّقة مالهاش قيد', pe.id);
const glBefore = glRows().length;
W.approve(pe.id, 'acc2');
N.ok(glRows().length === glBefore + 1, 'وبعد الاعتماد اتولد قيد واحد بس', { before: glBefore, after: glRows().length });
N.ok(!!D.db.prepare("SELECT gl_entry_id FROM wallet_entries WHERE id=?").get(pe.id).gl_entry_id, 'ورقم القيد متسجل على الحركة', pe.id);
// ---- الترحيل: dry-run بورقة، صفر كتابة ----
const sheet = W.migrationSheet();
N.ok(sheet.dry_run === true && Array.isArray(sheet.rows), 'ورقة الترحيل dry-run', JSON.stringify({ d: sheet.dry_run, n: sheet.count }));
const walletsBefore = D.db.prepare('SELECT COUNT(*) c FROM wallet_accounts').get().c;
const entriesBefore = D.db.prepare('SELECT COUNT(*) c FROM wallet_entries').get().c;
W.migrationSheet();
N.ok(D.db.prepare('SELECT COUNT(*) c FROM wallet_accounts').get().c === walletsBefore && D.db.prepare('SELECT COUNT(*) c FROM wallet_entries').get().c === entriesBefore, 'dry-run مابيكتبش ولا صف', { walletsBefore, entriesBefore });
// ---- حساب مستقل لكل نوع طرف ----
const accts = new Set(D.db.prepare('SELECT code FROM gl_accounts').all().map((r) => String(r.code)));
N.ok(['1100', '1110', '1160', '1170', '1180', '1190', '1205'].every((c) => accts.has(c)), 'حسابات الأطراف السبعة في الدليل (ومعاهم المحيلون 1205)', [...accts].filter((c) => /^11[0-9]0$/.test(c)).join(','));
N.ok(new Set(Object.values(W.PARTY_GL)).size === Object.keys(W.PARTY_GL).length, 'كل نوع طرف على حسابه المستقل (مفيش نوعين على نفس الحساب)', JSON.stringify(W.PARTY_GL));
const seen = {};
for (const [type, code] of [['agent', 'AG-W1'], ['owner', 'OW-W1'], ['driver', 'DR-W9'], ['supplier', 'SP-W1'], ['truck', 'TR-W1']]) {
  const acc = W.account(type, code);
  const e = W.post(acc.id, { direction: 'in', amount: 10, channel: 'cash', ref_type: 'شحن', ref_code: 'GL-' + type, status: 'approved', by: 'q1' });
  const g = D.db.prepare('SELECT * FROM gl_entries WHERE ref=?').get('WALLET-' + e.id);
  const l = D.db.prepare('SELECT account_code FROM gl_lines WHERE entry_id=? AND party_code=?').get(g.id, code);
  seen[type] = l && l.account_code;
}
N.ok(seen.agent === '1160' && seen.owner === '1170' && seen.driver === '1180' && seen.supplier === '1110' && seen.truck === '1190', 'كل نوع طرف بيتقيد على حسابه (وكيل ١١٦٠ · مالك ١١٧٠ · سائق ١١٨٠ · مورد ١١١٠ · عربية ١١٩٠)', JSON.stringify(seen));
// ---- التحصيل: المحفظة سجل فرعي بيشاور على ledger (مش سجل تاني) ----
const L1 = D.insert('ledger', { type: 'تحصيل من عميل', date: '2026-12-30', party: 'CD-W1', operation: 'OP-W1', currency: 'جنيه', net: 1000, review: 'معتمد' }, 'acc1');
const balBefore = W.balance(c.id);
const colBefore = D.db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE type='تحصيل من عميل' AND COALESCE(review,'')='معتمد' AND COALESCE(void,'')<>'نعم'").get().s;
const w1 = W.postFromLedger(L1);
N.ok(!!w1 && w1.ref_type === 'تحصيل' && String(w1.ref_code) === String(L1), 'التحصيل عمل حركة محفظة مربوطة بصف الدفتر', JSON.stringify({ ref: w1 && w1.ref_code, code: L1 }));
N.ok(W.balance(c.id) === balBefore + 1000, 'والرصيد زاد بمبلغ التحصيل بالحرف', { before: balBefore, after: W.balance(c.id) });
let dup = null; try { W.postFromLedger(L1); } catch (e) { dup = e; }
N.ok(!!dup, 'نفس صف التحصيل مايعملش حركة تانية (UNIQUE على المرجع)', dup && dup.message);
N.ok(D.db.prepare("SELECT COUNT(*) c FROM wallet_entries WHERE ref_type='تحصيل' AND ref_code=?").get(String(L1)).c === 1, 'حركة تحصيل واحدة بس', L1);
// تحصيل ملغي/غير معتمد: مفيش حركة
const L2 = D.insert('ledger', { type: 'تحصيل من عميل', date: '2026-12-30', party: 'CD-W1', currency: 'جنيه', net: 500, review: 'بانتظار' }, 'acc1');
let nope = null; try { W.postFromLedger(L2); } catch (e) { nope = e; }
N.ok(!!nope && /معتمد/.test(nope.message), 'التحصيل غير المعتمد مابيعملش حركة', nope && nope.message);
// ---- الشحن: نوع «شحن محفظة» ومش تحصيل ----
const tu = W.topUp(c.id, { amount: 300, channel: 'bank', ref_code: 'TOP-1', by: 'acc1' });
N.ok(!!tu && tu.ref_type === 'شحن', 'الشحن عمل حركة محفظة', JSON.stringify(tu && tu.ref_type));
const led = D.db.prepare("SELECT * FROM ledger WHERE code=?").get(String(tu.ledger_code));
N.ok(!!led && led.type === 'شحن محفظة' && Number(led.net) === 300, 'واتسجل صف دفتر واحد نوعه «شحن محفظة»', JSON.stringify(led && [led.type, led.net]));
const manualTypes = (require('../meta').DEFAULT_LISTS && require('../meta').DEFAULT_LISTS.ledger_types) || [];
N.ok(!manualTypes.includes('شحن محفظة'), '«شحن محفظة» مش في قايمة الأنواع اليدوية (يتعمل من مسار المحفظة بس)', JSON.stringify(manualTypes));
const colAfter = D.db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE type='تحصيل من عميل' AND COALESCE(review,'')='معتمد' AND COALESCE(void,'')<>'نعم'").get().s;
N.ok(Math.abs(Number(colAfter) - Number(colBefore)) < 0.01, 'الشحن مادخلش في مجموع التحصيل (كان ' + colBefore + '، بقى ' + colAfter + ')', { colBefore, colAfter });
N.ok(W.balance(c.id) === balBefore + 1000 + 300, 'الرصيد = تحصيل + شحن', W.balance(c.id));
N.done();
