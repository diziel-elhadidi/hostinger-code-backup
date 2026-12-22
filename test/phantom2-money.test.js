'use strict';
// ============================================================================
// إثبات سلوك — المجموعة ٢ (فلوس): ٢١ ديسمبر ٢٠٢٦
//
//   ١) payoutgate  — عدّاد تجاوزات بوابة الصرف بيقرا الـaudit الصح
//   ٢) optruck     — إلغاء النقلة بيسجل أساس الغرامة
//   ٣) bol         — صلاحية البوليصة بتتخزن والبوليصة المنتهية بترجع مسودة
//   ٤) fxcenter    — مركز العملات: سعر الصرف، المغطى/غير المغطى، والجنيه = ١
//   ٥) bank        — مطابقة البنك بتشوف الكشوف (كانت بترجع «مفيش كشف» دايمًا)
//
//   node test/phantom2-money.test.js
// ============================================================================
const H = require('./_evharness').boot('phantom2m');
const { ok, ins, call, db } = H;
const D = require('../db');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const admin = H.user('ev-adm', 'admin');
const C = H.sess(admin);

(async () => {
  // ---------- ١) بوابة الصرف: عدّاد التجاوزات ----------
  H.T.item = 'payoutgate';
  const now = new Date().toISOString();
  const old = new Date(Date.now() - 30 * 86400000).toISOString();
  ins('audit', { at: now, user: 'u1', action: 'payout_gate_override', entity: 'operations', code: 'OP-A', detail: '{}' });
  ins('audit', { at: now, user: 'u2', action: 'payout_gate_override', entity: 'operations', code: 'OP-B', detail: '{}' });
  ins('audit', { at: now, user: 'u3', action: 'payout_gate_warn', entity: 'operations', code: 'OP-C', detail: '{}' });
  ins('audit', { at: old, user: 'u4', action: 'payout_gate_override', entity: 'operations', code: 'OP-D', detail: '{}' });
  const PG = require('../payoutgate');
  const st = PG.status();
  ok('تجاوزات آخر ٧ أيام = ٢ (والقديم اللي من ٣٠ يوم مش محسوب)', st.overrides_7d === 2, JSON.stringify(st));
  ok('تحذيرات آخر ٧ أيام = ١', st.warns_7d === 1, JSON.stringify(st));

  // ---------- ٢) إلغاء النقلة: أساس الغرامة ----------
  H.T.item = 'optruck';
  ins('offers', { code: 'OF-C1', client: 'C-1', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-CAN', offer: 'OF-C1', truck: 'T-1', status: 'جاري التنفيذ', start_date: day(-1), c_rate: 1000, s_rate: 800, is_test: '0' });
  const OT = require('../optruck');
  let cancelled = null, cancelErr = null;
  try { cancelled = OT.cancelOp('OP-CAN', { username: 'ev-adm', role: 'admin' }, { reason: 'العميل ألغى الطلب قبل التحميل' }); } catch (e) { cancelErr = e.message; }
  const rowC = db.prepare('SELECT status, cancel_reason, cancel_fee, cancel_fee_basis, cancel_fee_state FROM operations WHERE code=?').get('OP-CAN');
  ok('إلغاء النقلة بينجح ومبيرميش', !cancelErr, String(cancelErr));
  ok('سبب الإلغاء وأساس الغرامة وحالتها اتسجلوا كلهم', rowC && rowC.status === 'ملغاة' && rowC.cancel_fee_basis && rowC.cancel_fee_state, JSON.stringify(rowC));

  // ---------- ٣) صلاحية البوليصة ----------
  H.T.item = 'bol';
  const mkBol = (no, vu, st2) => ins('bols', { bol_no: no, seal_no: 'S-' + no, verify_code: 'V-' + no, op_code: 'OP-' + no, version: 1, status: st2 || 'valid', snapshot: '{}', lawyer_draft: 1, issued_by: 'ev-adm', issued_at: now, valid_until: vu, is_test: 0 });
  mkBol('BOL-OLD', day(-1));
  mkBol('BOL-NEW', day(10));
  const BOL = require('../bol');
  const expired = BOL.expireBols();
  const sOld = db.prepare("SELECT status FROM bols WHERE bol_no='BOL-OLD'").get().status;
  const sNew = db.prepare("SELECT status FROM bols WHERE bol_no='BOL-NEW'").get().status;
  ok('البوليصة اللي صلاحيتها عدّت رجعت مسودة', expired === 1 && sOld === 'draft', JSON.stringify({ expired, sOld }));
  ok('البوليصة اللي لسه في صلاحيتها فضلت سارية', sNew === 'valid', sNew);
  ok('الصلاحية الافتراضية ٣٠ يوم من الإعدادات', BOL.bolValidDays() === 30, String(BOL.bolValidDays()));

  // ---------- ٤) مركز العملات ----------
  H.T.item = 'fxcenter';
  // TEST-EDIT-CITES-DECISION (221739224 بند ٤): مفيش قرار ومفيش كوميت كود هنا — السبب داتا القالب:
  // التيست نفسه من 0fc8d57f، والقالب restore-drill-seed-template.db فيه fx_rates فيها EUR بتاريخ 2026-12-10 بسعر 58.7849.
  // عزل البيئة: قالب الـdrill جاي من برودكشن وفيه ٣٨٤ سعر صرف (منها EUR بتاريخ 2026-12-10)،
  // فـ«اليورو من غير سعر» مستحيل يتحقق. التيست بيفترض بيئة نضيفة، فبنفضّي الأسعار
  // وبنخلي دفتر العملات هو اللي بنكتبه بس. (الـdrill نسخة مؤقتة، مش برودكشن.)
  D.wipeTable('fx_rates', { reason: 'عزل تيست phantom2-money: قالب الـdrill فيه أسعار صرف جاهزة من برودكشن' });
  db.prepare("DELETE FROM ledger WHERE COALESCE(currency,'') NOT IN ('EGP','USD','EUR')").run();
  ins('fx_rates', { currency: 'USD', rate_date: day(-2), rate_to_egp: 50, set_by: 'ev-adm', note: 'سعر', is_test: 0 });
  ins('ledger', { code: 'TX-U1', date: day(-1), type: 'تحصيل من عميل', party: 'C-1', net: 100, currency: 'USD', void: 'لا', is_test: 0 });
  ins('ledger', { code: 'TX-E1', date: day(-1), type: 'تحصيل من عميل', party: 'C-1', net: 200, currency: 'EUR', void: 'لا', is_test: 0 });
  ins('ledger', { code: 'TX-G1', date: day(-1), type: 'تحصيل من عميل', party: 'C-1', net: 300, currency: 'EGP', void: 'لا', is_test: 0 });
  const c1 = await call('GET', '/api/fin/currency?test=0', { cookie: C });
  ok('مركز العملات بيرد ٢٠٠', c1.status === 200, c1.status + ' ' + c1.body.slice(0, 160));
  const by = (cur) => ((c1.json && c1.json.centers) || []).find((x) => x.currency_code === cur) || {};
  const usd = by('USD'), eur = by('EUR'), egp = by('EGP');
  ok('الدولار: ١٠٠ × ٥٠ = ٥٠٠٠ جنيه', usd.total_egp === 5000, JSON.stringify(usd));
  ok('اليورو من غير سعر: total_egp = null (مش صفر) وواخد «غير مغطى»', eur.total_egp === null && eur.n_uncovered === 1, JSON.stringify(eur));
  ok('الجنيه بسعره ١: ٣٠٠ جنيه', egp.total_egp === 300, JSON.stringify(egp));
  ok('الرقم الموحّد مش مكتمل (فيه عملة مش مغطاة)', c1.json.unified && c1.json.unified.complete === false, JSON.stringify(c1.json.unified && { complete: c1.json.unified.complete }));

  const post = await call('POST', '/api/fin/currency/rate', { cookie: C, body: { currency: 'EUR', rate_date: day(-1), rate_to_egp: 60, note: 'سعر اليورو' } });
  ok('تسجيل سعر صرف جديد بينجح', post.status === 200, post.status + ' ' + post.body.slice(0, 160));
  const c2 = await call('GET', '/api/fin/currency?test=0', { cookie: C });
  const eur2 = ((c2.json && c2.json.centers) || []).find((x) => x.currency_code === 'EUR') || {};
  ok('بعد تسجيل السعر: اليورو ٢٠٠ × ٦٠ = ١٢٠٠٠ جنيه', eur2.total_egp === 12000, JSON.stringify(eur2));
  ok('والرقم الموحّد بقى مكتمل', c2.json.unified && c2.json.unified.complete === true, JSON.stringify(c2.json.unified && { complete: c2.json.unified.complete }));

  // ---------- ٥) مطابقة البنك ----------
  H.T.item = 'bank';
  const acc = ins('bank_accounts', { code: 'BK-1', label: 'البنك الأهلي', bank: 'NBE', active: 1, currency: 'EGP', is_test: 0 });
  const stm = ins('bank_statements', { account_id: acc, period_from: '2026-12-01', period_to: '2026-12-31', status: 'open', imported_at: now, is_test: 0 });
  ins('bank_statement_lines', { statement_id: stm, match_status: 'unmatched' });
  const BK = require('../bank');
  let probs = null, bankErr = null;
  try { probs = BK.reconProblems('2026-12'); } catch (e) { bankErr = e.message; }
  const kinds = (probs || []).map((p) => p.kind);
  ok('مطابقة البنك بتشوف الكشف (مش «مفيش كشف»)', !bankErr && kinds.includes('unmatched') && !kinds.includes('no_statement'), JSON.stringify(probs));

  H.done('المجموعة ٢ — فلوس');
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(2); });
