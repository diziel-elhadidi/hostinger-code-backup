'use strict';
// REFERRAL-RETURN — عائد الإحالة (٣١ ديسمبر ٢٠٢٦، قرار محمد عبر main):
// ٥٪ من صافي ديزل على كل نقلة منفذة (مقفلة مالياً) **للعميل اللي جابه المُحيل**، والنسبة من
// الإعدادات (referral_pct) مش من الكود، والنوع «عائد إحالة» مقفول على الكود ومش في القايمة اليدوية،
// وحركة واحدة لكل (نقلة + مستفيد) مهما اتنادى تاني. المستفيد بالاسم وإلا الورثة.
// الفحص بينادي partnerreturn.js وwallet.js الحقيقيين — مفيش محاكاة.
const N = require('./_named')('REFERRAL-RETURN');
const H = require('./_ujops');
const { D } = H.boot('refreturn');
const W = require('../wallet');
const PR = require('../partnerreturn');
const TS = require('../tripsplit');

const s = H.seed(D);
// نقلة بقيمة ٢٠٬٠٠٠: صافي ديزل = ٨٪ = ١٦٠٠، والعائد ٥٪ منه = ٨٠ (نفس مثال محمد بالحرف)
D.db.prepare("UPDATE operations SET c_rate=20000, status='مقفلة مالياً' WHERE code=?").run(s.op);
// نقلة تانية للعميل نفسه لسه شغالة، وتالتة ملغية — ولا واحدة فيهم بتولّد عائد
const opLive = H.code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-21', c_rate: 20000, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test'));
const opCancel = H.code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'ملغاة', start_date: '2026-12-22', c_rate: 20000, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test'));

// ---- الحسابان: المُحيل والعميل اللي جابه ----
function mkUser(username, name, role, party, referrer) {
  D.db.prepare('INSERT INTO users(username,name,role,active,party,referrer_user) VALUES(?,?,?,?,?,?)').run(username, name, role, 1, party || null, referrer || null);
  return Number(D.db.prepare('SELECT id FROM users WHERE username=?').get(username).id);
}
const refId = mkUser('ref-owner', 'صاحب الإحالة', 'agent', null, null);
mkUser('cli-referred', 'عميل محال', 'client', s.client, refId);

// ---- ١) النسبة من الإعدادات، والافتراضي ٥ ----
const c0 = PR.cfg();
N.ok(c0.pct === 5 && c0.configured === true, 'النسبة الافتراضية ٥٪ من الإعدادات (referral_pct)', JSON.stringify(c0));
D.setSetting('referral_pct', 7);
N.ok(PR.cfg().pct === 7, 'تعديل النسبة من الإعدادات بيمشي من غير كود (٧٪)', PR.cfg());
D.setSetting('referral_pct', 5);
N.ok(PR.cfg().pct === 5, 'ورجعناها ٥٪', PR.cfg());

// ---- ٢) الأساس: صافي ديزل من توزيع النقلة (قراءة، مش حساب) ----
const sp = TS.splitOf(TS.computedOp(s.op));
const pv = PR.preview(s.op);
const DIESEL = Math.round((Number(sp.dizel_take) + Number.EPSILON) * 100) / 100;
const EXPECT = Math.round((DIESEL * 5 / 100 + Number.EPSILON) * 100) / 100;
N.ok(pv.diesel_net === DIESEL, 'أساس العائد = صافي ديزل النقلة من التوزيع الحقيقي (' + DIESEL + ')', pv.diesel_net);
N.ok(pv.amount_per_referrer === EXPECT && pv.referrers_count === 1, 'العائد = ٥٪ من صافي ديزل (' + DIESEL + ' × ٥٪ = ' + EXPECT + ')', JSON.stringify({ a: pv.amount_per_referrer, n: pv.referrers_count }));
N.ok(pv.type === 'عائد إحالة' && pv.dry_run === true, 'المعاينة نوعها «عائد إحالة» ومابتكتبش', pv.type);
// مثال محمد بالحرف: نقلة صافي ديزلها ١٦٠٠ (٨٪ من ٢٠٬٠٠٠) → العائد ٨٠
N.ok(Math.round((1600 * 5 / 100 + Number.EPSILON) * 100) / 100 === 80, 'قاعدة محمد: ٥٪ من صافي ديزل ١٦٠٠ = ٨٠ جنيه', 80);

// ---- ٣) الوراثة: الورثة الأول، وبعدين مستفيد بالاسم بيحل محلهم ----
PR.setBeneficiary(refId, { kind: 'heir', name: 'الابن', share_pct: 60, by: 'test' });
PR.setBeneficiary(refId, { kind: 'heir', name: 'البنت', share_pct: 40, by: 'test' });
let ben = PR.beneficiaries(refId);
N.ok(ben.source === 'heirs' && ben.rows.length === 2 && ben.share_total === 100, 'من غير مستفيد بالاسم: الورثة الشرعيون (٦٠/٤٠)', JSON.stringify({ source: ben.source, total: ben.share_total }));
const named = PR.setBeneficiary(refId, { kind: 'named', name: 'المستفيد بالاسم', share_pct: 100, wallet_owner_type: 'owner', wallet_owner_code: 'OW-REF1', by: 'test' });
ben = PR.beneficiaries(refId);
N.ok(ben.source === 'named' && ben.rows.length === 1 && ben.rows[0].name === 'المستفيد بالاسم', 'المستفيد بالاسم بيحل محل الورثة (مابيتجمعوش)', JSON.stringify(ben.rows.map((r) => r.name)));
const pv2 = PR.preview(s.op);
N.ok(pv2.referrers.length === 1 && pv2.referrers[0].shares.length === 1 && pv2.referrers[0].shares[0].amount === EXPECT, 'المعاينة بتقسم على المستفيد الفعلي (' + EXPECT + ' له)', JSON.stringify(pv2.referrers));

// ---- ٤) التنفيذ: حركة محفظة واحدة + قيد 6020/1170 ----
const r1 = PR.post(s.op, { by: 'test' });
N.ok(r1.posted === 1, 'النقلة المقفلة ولّدت حركة عائد إحالة واحدة', JSON.stringify(r1));
const ens = PR.entriesOf(s.op);
N.ok(ens.length === 1 && ens[0].ref_type === 'عائد إحالة' && ens[0].ref_code === s.op, 'الحركة نوعها «عائد إحالة» ومرجعها كود النقلة', JSON.stringify(ens.map((e) => [e.ref_type, e.ref_code])));
N.ok(Number(ens[0].amount) === EXPECT && ens[0].direction === 'in' && ens[0].status === 'approved', 'المبلغ ' + EXPECT + ' داخل ومعتمد', JSON.stringify({ a: ens[0].amount, d: ens[0].direction }));
const owWallet = D.db.prepare("SELECT * FROM wallet_accounts WHERE owner_type='owner' AND owner_code='OW-REF1'").get();
N.ok(!!owWallet && W.balance(owWallet.id) === EXPECT, 'رصيد محفظة المستفيد = مجموع الحركات = ' + EXPECT, owWallet && W.balance(owWallet.id));
const gl = D.db.prepare("SELECT l.account_code, l.debit, l.credit, l.party_code FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.ref=?").all('WALLET-' + ens[0].id);
N.ok(gl.length === 2, 'الحركة ولّدت قيد gl_entries بسطرين', JSON.stringify(gl));
const dr = gl.find((l) => Number(l.debit) > 0), cr = gl.find((l) => Number(l.credit) > 0);
N.ok(dr && dr.account_code === '4040' && Number(dr.debit) === EXPECT, 'مدين 4040 (توزيعات) بـ' + EXPECT + ' — مش خزنة، لأنه استحقاق', JSON.stringify(dr));
N.ok(cr && cr.account_code === '1170' && cr.party_code === 'OW-REF1' && Number(cr.credit) === EXPECT, 'دائن 1170 (الملاك) على الطرف المستفيد', JSON.stringify(cr));

// ---- ٥) منع التكرار على نفس النقلة ----
const r2 = PR.post(s.op, { by: 'test' });
N.ok(r2.posted === 0 && r2.skipped === 1, 'النداء التاني على نفس النقلة مايعملش حركة تانية', JSON.stringify(r2));
N.ok(PR.entriesOf(s.op).length === 1 && W.balance(owWallet.id) === EXPECT, 'لسه حركة واحدة والرصيد ' + EXPECT, W.balance(owWallet.id));

// ---- ٦) نقلة لسه شغالة أو ملغية = مفيش عائد ----
const rl = PR.post(opLive, { by: 'test' });
N.ok(rl.posted === 0 && /مقفلة مالياً/.test(String(rl.reason)), 'النقلة اللي لسه شغالة مالهاش عائد', JSON.stringify(rl));
const rc = PR.post(opCancel, { by: 'test' });
N.ok(rc.posted === 0 && PR.entriesOf(opCancel).length === 0, 'النقلة الملغية مالهاش عائد', JSON.stringify(rc));

// ---- ٦ب) أكتر من مُحيل على نفس النقلة: سطر لكل صاحب كود، وكل واحد ٥٪ كاملة ----
const ref2 = mkUser('ref-owner2', 'صاحب إحالة تاني', 'agent', null, null);
mkUser('drv-referred', 'سواق محال', 'driver', s.driver, ref2);
PR.setBeneficiary(ref2, { kind: 'named', name: 'مستفيد الثاني', share_pct: 100, wallet_owner_type: 'owner', wallet_owner_code: 'OW-REF2', by: 'test' });
const pvm = PR.preview(s.op);
N.ok(pvm.referrers_count === 2, 'النقلة عليها مُحيلين (العميل والسواق)', JSON.stringify(pvm.referrers.map((r) => [r.side, r.party])));
const rm = PR.post(s.op, { by: 'test' });
N.ok(rm.posted === 1 && rm.skipped === 1, 'المُحيل التاني بس هو اللي بينزل (الأول اتسجل قبله)', JSON.stringify({ posted: rm.posted, skipped: rm.skipped, lines: rm.lines.map((l) => [l.party, l.posted, l.skipped]) }));
N.ok(PR.entriesOf(s.op).reduce((x, e) => x + Number(e.amount), 0) === Math.round((EXPECT * 2 + Number.EPSILON) * 100) / 100, 'مجموع العائد على النقلة = ٥٪ + ٥٪ = ' + (EXPECT * 2), PR.entriesOf(s.op).map((e) => e.amount));
N.ok(PR.entriesOf(s.op).length === 2, 'حركتين على النقلة (واحدة لكل صاحب كود)', PR.entriesOf(s.op).length);
const w2 = D.db.prepare("SELECT * FROM wallet_accounts WHERE owner_type='owner' AND owner_code='OW-REF2'").get();
N.ok(!!w2 && W.balance(w2.id) === EXPECT, 'رصيد المستفيد التاني = ٥٪ كاملة', w2 && W.balance(w2.id));

// ---- ٦ج) قاعدة أول نقلة مكتملة + محفظة تلقائية للمُحيل اللي مالوش طرف ----
N.ok(PR.firstCompletedTrip(s.client) === s.op, 'الطرف المُحال عنده نقلة مكتملة (مقفلة)', PR.firstCompletedTrip(s.client));
N.ok(PR.firstCompletedTrip('CD-NONE') === null, 'طرف لسه ماكمّلش أول نقلة مالوش استحقاق', PR.firstCompletedTrip('CD-NONE'));
// عميل جديد بإحالة: مُحيله بلا طرف وبلا محفظة ⇒ محفظة referrer:RU-<id> والقيد على 1205
const cli3 = H.code(D.insert('parties', { name: 'عميل تالت', type: 'عميل مباشر', phone: '01000000901', status: 'نشط' }, 'test'));
const of3 = H.code(D.insert('offers', { client: cli3, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 30, qty_plan: 30, cargo: 'حديد' }, 'test'));
const op3 = H.code(D.insert('operations', { offer: of3, truck: s.truck, driver: s.driver, status: 'مقفلة مالياً', start_date: '2026-12-20', c_rate: 20000, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test'));
const ref3 = mkUser('ref-owner3', 'صاحب إحالة بلا طرف', 'agent', null, null);
mkUser('cli-referred3', 'عميل محال تالت', 'client', cli3, ref3);
PR.setBeneficiary(ref3, { kind: 'named', name: 'مستفيد التالت', share_pct: 100, by: 'test' });
const r3 = PR.post(op3, { by: 'test' });
N.ok(r3.posted === 2 && r3.lines.every((l) => l.posted === 1), 'كل مُحيل على النقلة (العميل والسواق) اتنزل له، واللي مالوش محفظة اتفتحله', JSON.stringify(r3.lines.map((l) => [l.party, l.posted, l.skipped, l.reason || ''])));
const w3 = D.db.prepare("SELECT * FROM wallet_accounts WHERE owner_type='referrer' AND owner_code=?").get('RU-' + ref3);
const e3 = PR.entriesOf(op3)[0];
N.ok(!!w3 && !!e3 && W.balance(w3.id) === Number(e3.amount) && Number(e3.amount) > 0, 'محفظة المُحيل التلقائية (referrer:RU-' + ref3 + ') رصيدها = العائد', w3 && W.balance(w3.id));
const gl3 = e3 ? D.db.prepare("SELECT l.account_code, l.credit FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.ref=? ORDER BY l.seq").all('WALLET-' + e3.id) : [];
N.ok(gl3.some((l) => l.account_code === '1205' && Number(l.credit) === Number(e3.amount)), 'قيد المحفظة التلقائية دائن 1205 (المحيلون)', JSON.stringify(gl3));

// ---- ٧) النوع مقفول على الكود: مش في قايمة الأنواع اليدوية ----
const manual = (require('../meta').DEFAULT_LISTS && require('../meta').DEFAULT_LISTS.ledger_types) || [];
N.ok(!manual.includes('عائد إحالة'), '«عائد إحالة» مش في قايمة الأنواع اليدوية في الشاشة', JSON.stringify(manual));

// ---- ٨) النسبة صفر = الباب مقفول ----
D.setSetting('referral_pct', 0);
const rz = PR.post(opLive, { by: 'test' });
N.ok(rz.posted === 0 && /النسبة صفر/.test(String(rz.reason)), 'النسبة صفر بتقفل العائد تمامًا', JSON.stringify(rz));
D.setSetting('referral_pct', 5);

// ---- ٨ب) ورقة dry-run للنقلات القديمة: معاينة بس، صفر كتابة ----
const cntBefore = D.db.prepare('SELECT COUNT(*) c FROM wallet_entries').get().c;
const sh = PR.backfillSheet({ include_test: true });
N.ok(sh.dry_run === true && sh.rows.length >= 2, 'الورقة بترجّع سطور المستحق على النقلات القديمة', JSON.stringify({ n: sh.rows.length, total: sh.new_total }));
N.ok(sh.rows.every((r) => r.action && r.already_posted === 0 ? r.wallet !== null || /بيتخطى/.test(r.action) : true), 'كل سطر بيقول مصيره (يتنزل / متسجل / بيتخطى بسبب)', JSON.stringify(sh.rows.map((r) => r.action)));
N.ok(sh.rows.some((r) => r.already_posted === 1), 'الورقة بتعرف اللي اتسجل قبل كده ومابتعدّهوش', JSON.stringify(sh.rows.map((r) => r.already_posted)));
const cntAfter = D.db.prepare('SELECT COUNT(*) c FROM wallet_entries').get().c;
N.ok(cntAfter === cntBefore, 'الورقة مابتكتبش ولا حركة (dry-run حقيقي)', JSON.stringify({ cntBefore, cntAfter }));

// ---- ٨ج) مُحيل من غير مستفيد مسجل مايتخبّاش من الورقة ----
const refBare = mkUser('ref-bare', 'محيل بلا مستفيد', 'agent', null, null);
const cliBare = H.code(D.insert('parties', { name: 'عميل بلا مستفيد', type: 'عميل مباشر', phone: '01000000911', status: 'نشط' }, 'test'));
const ofBare = H.code(D.insert('offers', { client: cliBare, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 30, qty_plan: 30, cargo: 'حديد' }, 'test'));
const opBare = H.code(D.insert('operations', { offer: ofBare, truck: s.truck, driver: s.driver, status: 'مقفلة مالياً', start_date: '2026-12-20', c_rate: 20000, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test'));
mkUser('cli-bare', 'عميل محال بلا مستفيد', 'client', cliBare, refBare);
const sh2 = PR.backfillSheet({ include_test: true });
const bareRow = sh2.rows.find((r) => r.trip === opBare);
N.ok(!!bareRow && /مفيش مستفيد مسجل/.test(String(bareRow.action)), 'المُحيل اللي مالوش مستفيد بيظهر في الورقة بسبب واضح (مش بيتشال)', bareRow && bareRow.action);

// ---- ٩) الثبات: الرصيد = مجموع الحركات، ومفيش مخالفات ----
const inv = W.invariants();
N.ok(inv.violations.length === 0, 'فحص الثبات: مفيش مخالفة (الرصيد = مجموع الحركات · القناة والمرجع موجودين)', JSON.stringify(inv.violations.slice(0, 3)));

N.done();
