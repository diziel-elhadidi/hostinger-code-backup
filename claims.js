'use strict';
// العُهد، العجز، النزاعات والحوادث، ومطابقة السيارات للطلب.
//   custody     كل عهدة سجل مستقل مربوط بكود النقلة. مجموع السارية يُخصم في حساب النقلة. لا حذف: إلغاء بسبب.
//   shortages   العجز إجراء: بلاغ ← قرار (اعتماد بمبلغ / رفض بسبب). الخصم يدخل حساب النقلة بعد الاعتماد فقط.
//   incidents   سجل النزاعات والحوادث: مسؤول متابعة، حل، وإغلاق للإدارة.
//   POST /api/custody/<code>/void            { reason }
//   POST /api/shortages/<code>/approve       { c_amount, s_amount, note }
//   POST /api/shortages/<code>/reject|void   { note }
//   GET  /api/match?offer=<code>             ترشيح الشاحنات المناسبة للطلب مرتبة بالأفضلية
const M = require('./meta');
// بوابة الدخول السريع للاختبار — نفس شرط server.js/db.js بالظبط: فلاج + غير برود + مضيف تيست (2026-12-09)
const FASTLOGIN = () => process.env.DIZIEL_TEST_FAST_LOGIN === '1'
  && String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
 const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const AP = require('./approve'); const PR = require('./pricing'); const SC = require('./scope');

const CLOSED = ['تم الحل', 'مغلق بدون حل'];
// UJ-DISP-11-3 (٢١ ديسمبر): مطالبة النزاع المالي بتتقيد في الدفتر — قيد بانتظار اعتماد المحاسب،
// والقيد بيتربط بالحادث نفسه في العمود ده (claim_ledger) عشان يبان في سجل النزاع.
try { if (!D.db.prepare('PRAGMA table_info(incidents)').all().some((c) => c.name === 'claim_ledger')) D.db.exec('ALTER TABLE incidents ADD COLUMN claim_ledger TEXT'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claims.js:19' }); } catch (e2) { } }
const LEDGER_TYPES = () => { try { const L = (D.getSettings().lists || {}).ledger_types; if (Array.isArray(L) && L.length) return L; } catch (e) {} try { const M2 = require('./meta'); return (M2.FIXED && M2.FIXED.ledger_types) || (M2.DEFAULT_LISTS && M2.DEFAULT_LISTS.ledger_types) || []; } catch (e) { return []; } };
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const who = (u) => u.name || u.username;
const money = (v) => { if (v === '' || v === null || v === undefined) return 0; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

// النقلة تقبل خصماً جديداً أو إلغاء خصم؟ (ملغاة / مقفلة مالياً / حساب المورد مقفول بالتسوية)
function opOpen(o, touchesSupplier, bad) {
  if (!o) throw bad('كود النقلة غير موجود');
  if (!AP.isApproved(o)) throw bad(`النقلة ${o.code} لا تزال في انتظار موافقة الإدارة`);
  if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`);
  if (o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو هناك تصحيح.`);
  if (touchesSupplier && o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. مدير النظام يلغي اعتماد التسوية أولاً.`);
}

// مجموع العُهد على النقلة لا يزيد عن قيمتها (للعميل وللمورد)
function custodyCaps(o, x, bad) { const n = (v) => +v || 0;
  if (x.side === 'العميل والمورد' && o.c_cur !== o.s_cur) throw bad(`النقلة ${o.code}: عملة حساب العميل (${o.c_cur}) غير عملة حساب المورد (${o.s_cur}). العهدة تتسجل على طرف واحد (العميل فقط أو المورد فقط) بعملة حسابه.`);
  if (x.side !== 'العميل فقط' && o.supplier_price != null && n(o.s_custody) + n(x.amount) > o.supplier_price) throw bad(`مجموع عهدة المورد على النقلة سيكون أكبر من إجمالي النقلة للمورد (${o.supplier_price})`);
  if (x.side !== 'المورد فقط' && o.client_price != null && n(o.c_custody) + n(x.amount) > o.client_price + n(o.c_vat_amt)) throw bad(`مجموع عهدة العميل على النقلة سيكون أكبر من قيمة النقلة للعميل (${o.client_price + n(o.c_vat_amt)})`); }
// قواعد الإنشاء والتعديل (تُستدعى من prepare في server.js)
function rules(e, out, full, existing, u, bad, forbid, comp) {
  if (e === 'custody') {
    if (existing && existing.void === 'نعم') throw bad('العهدة ملغاة ولا تُعدَّل');
    if (!(+full.amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
    if (!existing) { const o = comp.maps.ops.get(full.operation); opOpen(o, full.side !== 'العميل فقط', bad);
      if (M.MONEY.includes(u.role)) custodyCaps(o, full, bad);
      else {   //       else {   // الأوبريشن: يبلّغ بالعهدة التي استلمها السائق من العميل فقط، والحسابات تعتمدها (حدود المبلغ تُراجَع وقت الاعتماد)
        if (full.side !== 'العميل والمورد') throw forbid('يسجّل التشغيل العهدة التي استلمها السائق من العميل فقط (تُخصم من: العميل والمورد)');
        out.review = K.CU_WAIT; out.reported_by = who(u); } }
  }
  if (e === 'shortages') {
    if (full.qty != null && !(+full.qty > 0)) throw bad('الكمية الناقصة يجب أن تكون أكبر من صفر (أو سيبها فاضية)');
    if (existing) {
      if (existing.status !== 'بانتظار القرار') throw bad('لا يمكن تعديل بلاغ العجز بعد القرار');
      if (!(M.MONEY.includes(u.role) || EX.isMgr(u) || existing.created_by === u.username)) throw forbid('التعديل لمن سجّل البلاغ أو للإدارة والحسابات');
    } else {
      const o = comp.maps.ops.get(full.operation); if (!o) throw bad('كود النقلة غير موجود'); if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`);
      out.status = 'بانتظار القرار'; out.requested_by = who(u);
    }
  }
  if (e === 'incidents') {
    const wasClosed = !!existing && CLOSED.includes(existing.status), isClosed = CLOSED.includes(full.status);
    if (wasClosed && u.role !== 'admin') throw forbid('السجل مقفول. إعادة فتحه أو تعديله لمدير النظام فقط');
    if (isClosed && !wasClosed) { if (!EX.isMgr(u)) throw forbid('إغلاق النزاع أو الحادث للإدارة فقط'); if (!String(full.resolution || '').trim()) throw bad('اكتب الحل أو القرار قبل الإغلاق'); out.closed_by = who(u); out.closed_at = K.todayISO(); }
    if (wasClosed && !isClosed) { out.closed_by = null; out.closed_at = null; }
    if (full.operation && !comp.maps.ops.get(full.operation)) throw bad('كود النقلة غير موجود');
    if (!existing) out.reported_by = who(u);
  }
}

// UJ-DISP-11-3: قيد مطالبة النزاع في الحسابات — المبلغ من الحادث، والطرف والنقلة من الحادث،
// والقيد «بانتظار الاعتماد» (مايدخلش أي كشف قبل اعتماد محاسب تاني — نفس قاعدة القيود اليدوية).
function postClaim(code, u, b, bad, nf) {
  const inc = D.db.prepare('SELECT * FROM incidents WHERE code=?').get(String(code || ''));
  if (!inc) throw nf('الحادث غير موجود');
  const amt = money(inc.claim);
  if (!(amt > 0)) throw bad('مفيش مبلغ مطالبة على الحادث — سجّل قيمة المطالبة الأول');
  if (!inc.party) throw bad('الحادث مش مربوط بطرف — المطالبة بتتحسب على طرف لازم يتحدد');
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  // ١ يناير ٢٠٢٧ (قرار main): «اتقيدت بالفعل» معناها القيد **حي**. قيد اتلغى من مسار الدفتر العام
  //   (POST /api/ledger/:code/void) كان بيسدّ الباب للأبد: claim_ledger بيفضل مربوط بصف ملغي والرسالة
  //   بتقول «اتقيدت بالفعل» — والمطالبة ما ينفعش تتقيد تاني. الفحص بقى على void، وإعادة القيد بتكتب
  //   قيد جديد وتحدّث claim_ledger عليه (القيد القديم بيفضل في الدفتر ملغي بدليله — مفيش حذف).
  const prevLedger = String(inc.claim_ledger || '');
  if (prevLedger) {
    let ex = null; try { ex = D.db.prepare('SELECT code,review,void FROM ledger WHERE code=?').get(prevLedger); } catch (e) { ex = null; }
    if (ex && String(ex.void || '').trim() !== 'نعم') throw bad('المطالبة اتقيدت بالفعل في الحسابات (' + ex.code + ')');
  }
  const types = LEDGER_TYPES();
  const type = String((b && b.type) || '').trim();
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  if (!type) { let hint = ''; try { const pt = String((D.db.prepare('SELECT type FROM parties WHERE code=?').get(String(inc.party)) || {}).type || ''); if (/عميل/.test(pt)) hint = ' — على عميل عادةً «فاتورة عميل»'; } catch (e) {} throw bad('اختار نوع الحركة (' + types.join(' · ') + ')' + hint); }
  if (!types.includes(type)) throw bad('نوع الحركة غير معروف: ' + type + ' — المتاح: ' + types.join(' · '));
  const cur = String((b && b.currency) || '').trim() || K.BASE;
  const lg = D.insert('ledger', {
    date: K.todayISO(), type, party: String(inc.party), operation: inc.operation || null, doc_no: inc.code,
    net: amt, currency: cur, review: 'بانتظار الاعتماد',
    notes: ('مطالبة نزاع ' + inc.code + ' — ' + (inc.title || '')).slice(0, 400),
  }, u.username);
  D.db.prepare('UPDATE incidents SET claim_ledger=? WHERE id=?').run(lg, inc.id);
  // SILENT-CATCH-MONEY: مطالبة نزاع بتتقيد في الدفتر — سطر تدقيقها مايتبلعش.
  try { D.audit(u.username, 'incident_claim_post', 'incidents', inc.code, { ledger: lg, amount: amt, type, currency: cur, replaces: prevLedger || null }); }
  catch (e) { try { require('./auditfail').write({ action: 'incident_claim_post', entity: 'incidents', entity_id: inc.code, username: u.username, detail: { ledger: lg, amount: amt } }, e); } catch (x) {} }
  return { ok: true, ledger: lg, amount: amt, type, currency: cur };
}

// ---------- مطابقة السيارات ----------
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
function match(offerCode, u, canSeeFin, url_all) {
  const c = K.computeAll(); const of_ = c.maps.off.get(offerCode); if (!of_) return null; const cfg = PR.get(); const QT = require('./quotes'); const fin = QT.seeS(u);   // أسعار المورد: الإدارة والحسابات والأوبريشن
  const from = norm(of_.from_place), to = norm(of_.to_place); const need = +of_.tons > 0 ? +of_.tons : null;
  const done = c.R.operations.filter(o => o.status !== 'ملغاة').sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '') || a.id - b.id);
  const byTruck = new Map(); for (const o of done) (byTruck.get(o.truck) || byTruck.set(o.truck, []).get(o.truck)).push(o);
  const busyTruck = new Set(done.filter(o => ACTIVE.includes(o.status)).map(o => o.truck)), busyDriver = new Set(done.filter(o => ACTIVE.includes(o.status)).map(o => o.driver));
  const out = []; const skipped = { busy: 0, off: 0, expired: 0, pending: 0, sup: 0 };
  const okDrvAny = (d) => d && AP.isApproved(d) && !['موقوف', 'غير نشط', 'إجازة'].includes(d.status) && d.license_status !== 'منتهية' && !busyDriver.has(d.code);
  // عروض أسعار الموردين على نفس الطلب: المورد الذي عرضه مقبول يتقدّم في الترشيح
  const qmap = new Map(D.db.prepare("SELECT supplier, status, price, basis, accepted_via, client_price FROM supplier_quotes WHERE offer=? AND status IN ('مقبول','تم الرد') ORDER BY id").all(of_.code).map(q => [q.supplier, q]));
  for (const t of c.R.trucks) { if (!SC.see('trucks', t, u, c)) continue;   // موظف الأوبريشن يرشّح من شاحناته المكلَّف بها
    const sp = c.maps.par.get(t.supplier);
    const _spOk = !t.supplier || (!!sp && AP.isApproved(sp) && sp.status !== 'غير نشط');
    if (!AP.isApproved(t)) { skipped.pending++; continue; }
    if (!_spOk) { skipped.sup = (skipped.sup || 0) + 1; continue; }
    if (['في صيانة', 'خارج الخدمة', 'موقوف'].includes(t.status)) { skipped.off++; continue; }   // 2026-12-31: الموقوفة (وقف وثائق) مش عربية شغالة
    if (t.license_status === 'منتهي') { skipped.expired++; continue; }
    if (busyTruck.has(t.code)) { skipped.busy++; continue; }
    const why = []; let score = 30; const hist = byTruck.get(t.code) || [];
    // الحمولة
    if (need && +t.tons > 0) { if (+t.tons >= need) { score += 20; why.push({ ok: true, t: `حمولتها ${t.tons} طن تكفي المطلوب (${need})` }); } else why.push({ ok: false, t: `حمولتها ${t.tons} طن أقل من المطلوب (${need})` }); }
    else if (need) { score += 6; why.push({ ok: null, t: 'حمولة الشاحنة غير مسجَّلة' }); } else score += 10;
    // القرب: آخر مكان معروف للشاحنة (تسليم آخر رحلة) مقابل مكان التحميل
    const last = hist.length ? hist[hist.length - 1] : null; const lastPlace = last ? last.to_place : '';
    if (lastPlace && from) { const d = PR.distance(cfg, lastPlace, of_.from_place);
      if (d) { const pts = d.km <= 50 ? 20 : d.km <= 150 ? 14 : d.km <= 300 ? 8 : 3; score += pts; why.push({ ok: d.km <= 150 ? true : null, t: d.km === 0 ? `آخر تسليم لها في ${lastPlace}، نفس مكان التحميل` : `آخر تسليم لها في ${lastPlace} (حوالي ${d.km} كم من مكان التحميل)` }); }
      else { score += 5; why.push({ ok: null, t: `آخر تسليم لها في ${lastPlace}` }); } }
    else { score += 5; why.push({ ok: null, t: 'لم تعمل معنا من قبل، ومكانها الحالي غير معروف' }); }
    // خبرة بنفس الخط أو نفس العميل
    const sameRoute = hist.filter(o => norm(o.from_place) === from && norm(o.to_place) === to).length, sameClient = hist.filter(o => o.client === of_.client).length;
    if (sameRoute) { score += Math.min(10, sameRoute * 4); why.push({ ok: true, t: `اشتغلت على نفس الخط ${sameRoute} مرة` }); } else if (sameClient) { score += Math.min(6, sameClient * 2); why.push({ ok: true, t: `اشتغلت مع نفس العميل ${sameClient} مرة` }); }
    // الالتزام بالمواعيد
    const rated = hist.filter(o => o.on_time === 'نعم' || o.on_time === 'لا'); if (rated.length >= 2) { const r = rated.filter(o => o.on_time === 'نعم').length / rated.length; score += Math.round(r * 10); why.push({ ok: r >= 0.8 ? true : r < 0.5 ? false : null, t: `التزام بالميعاد ${Math.round(r * 100)}% من ${rated.length} رحلة` }); } else score += 5;
    // التراخيص والبيانات
    if (t.license_status === 'ينتهي قريباً') { score -= 5; why.push({ ok: false, t: `ترخيصها ينتهي قريباً${t.days_left != null ? ' (باقي ' + t.days_left + ' يوم)' : ''}` }); } else if (t.license_status === 'غير مسجل') { score -= 3; why.push({ ok: null, t: 'تاريخ الترخيص غير مسجل' }); }
    if (t.gps === 'نعم') { score += 3; why.push({ ok: true, t: 'عليها جهاز تتبع' }); }
    if (!t.ops_emp) why.push({ ok: null, t: 'لا يوجد موظف تشغيل مسؤول عنها' });
    // السائق المقترح: سائق آخر رحلة للشاحنة إن كان متاحًا (السائق غير تابع لمورد)
    const okDrv = okDrvAny;
    let drv = last ? c.maps.drv.get(last.driver) : null; if (!okDrv(drv)) drv = null;
    const sq = qmap.get(t.supplier); if (sq && sq.status === 'مقبول') { score += 15; why.unshift({ ok: true, t: 'عرض سعر المورد على هذا الطلب مقبول' }); } else if (sq) why.push({ ok: null, t: 'المورد قدّم عرض سعر على هذا الطلب ولم يُقبل بعد' });
    const tl = t.trailer ? c.maps.trl.get(t.trailer) : null;
    const row = { truck: t.code, plate: t.head_plate, trailer: tl ? tl.code : null, trailer_plate: tl ? tl.plate : '', trailer_type: tl ? tl.type || '' : '', type: t.type, tons: t.tons ?? null, dims: t.dims || '', supplier: t.supplier, supplier_name: t.supplier_name || '', driver: drv ? drv.code : null, driver_name: drv ? drv.name : '', trips: hist.length, score: Math.max(0, Math.min(100, score)), why };
    if (fin && sq) row.quote = { status: sq.status, price: sq.price, basis: sq.basis };
    if (fin && sq && sq.status === 'مقبول') { const r = QT.opRates(of_, sq, of_.calc, of_.qty_plan); row.rates = { s_rate: r.s_rate, s_lump: r.s_lump }; if (canSeeFin(u) && sq.accepted_via === 'العميل') row.rates.c_rate = r.c_rate; }   // النولون المقترح من عرض المورد المقبول
    if (fin) { const lastSame = [...hist].reverse().find(o => norm(o.from_place) === from && norm(o.to_place) === to && o.s_rate != null); if (lastSame) row.last_rate = { s_rate: lastSame.s_rate, total: lastSame.supplier_price, date: lastSame.start_date }; }
    out.push(row);
  }
  out.sort((a, b) => b.score - a.score || b.trips - a.trips || a.truck.localeCompare(b.truck));
  // السائقين المتاحين (السائق مستقل عن المورد): معتمد، نشط، رخصته سارية، وليس في رحلة جارية. ومعه آخر شاحنة عمل عليها حتى تُرشَّح له أولًا
  const drivers = c.R.drivers.filter(okDrvAny).map(d => ({ code: d.code, name: d.name, phone: d.phone || '', license_status: d.license_status, last_truck: d._last_truck || '', last_plate: d.last_plate || '', trips: d.trips || 0, power_label: d.power_label || '' })).sort((a, b) => b.trips - a.trips || a.name.localeCompare(b.name, 'ar'));
  const all = url_all ? out : out.slice(0, 10);
  // التسعير على شاشة الإسناد: طريقة الحساب والكمية من العرض، ونولون العميل المقترح لمن يرى أسعار العملاء
  const pricing = fin || canSeeFin(u) ? { calc: of_.calc || '', unit: K.calcUnit(of_), qty_plan: K.calcBasis(of_) && +of_.qty_plan > 0 ? +of_.qty_plan : null, c_cur: K.curOf(of_.currency), s_cur: K.curOf(of_.s_currency), c_rate: canSeeFin(u) ? QT.opRates(of_, null, of_.calc, of_.qty_plan).c_rate : undefined } : null;
  return { offer: { code: of_.code, from_place: of_.from_place, to_place: of_.to_place, tons: of_.tons ?? null, cargo: of_.cargo || '', client_name: of_.client_name || '', trucks_needed: of_.trucks_needed ?? null, calc_terms: of_.calc_terms || '', det_terms: of_.det_terms || '', date: of_.date || null }, pricing, candidates: all, total: out.length, skipped, drivers };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf, canSeeFin } = ctx;
  if (p[0] === 'match' && method === 'GET') {
    if (!M.entities.operations.create.includes(u.role)) throw forbid('ترشيح السيارات لمن يفتح العمليات');
    const r = match(String(url.searchParams.get('offer') || ''), u, canSeeFin, url.searchParams.get('all') === '1'); if (!r) throw nf('الطلب غير موجود'); return send(res, 200, r), true;
  }
  if (p[0] === 'incidents' && p[1] && p[2] === 'claim' && method === 'POST') {   // UJ-DISP-11-3: قيد المطالبة في الحسابات
    if (!(M.MONEY.includes(u.role) || EX.isMgr(u))) throw forbid('قيد المطالبة للحسابات والإدارة');
    return send(res, 200, postClaim(p[1], u, await readBody(req), bad, nf)), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'void' && method === 'POST') {
    try { require('./finpermit').check(u, 'custody'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١+٤ مالي)
    if (!SC.moneyBoss(u)) throw forbid('إلغاء العهدة لمدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.custody.find(r => r.code === p[1]); if (!x) throw nf(); if (x._void) throw bad('العهدة ملغاة بالفعل'); if (x._wait) throw bad('العهدة ما زالت في انتظار الاعتماد: ارفضها بدل الإلغاء'); if (x._no) throw bad('العهدة مرفوضة ولا تدخل الحساب');
    const b = await readBody(req); const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب الإلغاء');
    opOpen(c.maps.ops.get(x.operation), x.side !== 'العميل فقط', bad);
    D.tx(() => { D.update('custody', x.code, { void: 'نعم', void_reason: reason, void_by: who(u), void_at: K.todayISO() }, u.username); D.audit(u.username, 'void', 'custody', x.code, { reason, operation: x.operation, side: x.side, amount: x.amount }); });
    require('./notify').custodyFlow(x.code, x, 'void', u);   // مركز الإشعارات: إلغاء العهدة للمسجّل (الاعتماد/الرفض ليهم tell موجود)
    return send(res, 200, { ok: true }), true;
  }
  // عهدة سجّلها الأوبريشن: الحسابات أو مدير النظام يعتمدوها (تدخل حساب النقلة) أو يرفضوها بسبب
  if (p[0] === 'custody' && p[1] && ['approve', 'reject'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'custody'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١+٤ مالي)
    if (!SC.acctApprove(u)) throw forbid('اعتماد العهدة للمحاسب ومدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.custody.find(r => r.code === p[1]); if (!x) throw nf(); if (!x._wait) throw bad('العهدة لا تنتظر اعتمادًا');
    if (String(x.created_by || '') === u.username) throw forbid('العهدة التي سجّلتها بنفسك يجب أن يعتمدها شخص آخر (فصل الصلاحيات).');
    { const _mt = require('./moneytiers').check(u, x.amount); if (!_mt.ok) throw forbid(_mt.msg); }   // 2026-12-18: شرائح الاعتماد المعتمدة من محمد
    // 2026-12-18 (بند ٤٥٢): العهدة فوق سقف التأكيد محتاجة تأكيد المالك قبل ما تدخل حساب النقلة.
    require('./spendgate').check({ entity: 'custody', code: x.code, amount: x.amount, cur: 'EGP', requester: x.created_by || null, party: x.operation || null, operation: x.operation || null, user: u, bad: bad, NT: require('./notify') });
    const b = await readBody(req); if (p[2] === 'approve' && (!FASTLOGIN() || process.env.DIZIEL_TEST_STEPUP === '1')) { const rw = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!rw || !rw.hash || !D.checkPw(String(b.account_password || ''), rw.salt, rw.hash)) { const e = bad(b.account_password ? 'كلمة المرور غير صحيحة. هذا الإجراء حساس ويحتاج كلمة مرور حسابك.' : 'هذا الإجراء حساس: اكتب كلمة مرور حسابك للتأكيد.'); e.extra = { need_stepup: true }; throw e; } } /* p54h35: F05 على اعتماد العهدة */ const note = String(b.reason || b.note || '').trim().slice(0, 300); const o = c.maps.ops.get(x.operation); const NT = require('./notify');
    require('./fastlogin').guardMoney();   // 2026-12-17: وجود DIZIEL_TEST_FAST_LOGIN = الاعتماد المالي مرفوض
    const tell = (title, body) => { const row = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(x.created_by || ''); if (row) NT.safe(() => NT.notify([row.id], { title, body, url: '/staff/#/custody/' + x.code, tag: x.code })); };
    if (p[2] === 'reject') { if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('custody', x.code, { review: K.CU_NO, review_by: who(u), review_at: K.todayISO(), review_note: note }, u.username); D.audit(u.username, 'custody_reject', 'custody', x.code, { operation: x.operation, amount: x.amount, reason: note }); });
      tell('الحسابات رفضت العهدة', `${x.code} على النقلة ${x.operation}: ${note}`); return send(res, 200, { ok: true }), true; }
    opOpen(o, true, bad); custodyCaps(o, x, bad);
    D.tx(() => { D.update('custody', x.code, { review: 'معتمدة', review_by: who(u), review_at: K.todayISO(), review_note: null }, u.username); D.audit(u.username, 'custody_approve', 'custody', x.code, { operation: x.operation, side: x.side, amount: x.amount }); });
    tell('الحسابات اعتمدت العهدة', `${x.code} على النقلة ${x.operation}: دخلت حساب العميل والمورد.`); require('./moneyreview').addIfNeeded({ entity: 'custody', code: x.code, amount: x.amount, cur: 'EGP', user: u, isTest: require('./db').isTestVal(x.is_test) }); return send(res, 200, { ok: true }), true;
  }
  if (p[0] === 'shortages' && p[1] && ['approve', 'reject', 'void'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ٤ مالي): قرار العجز يحتاج منحة مالية + تحقق بخطوتين
    if (!(p[2] === 'void' ? SC.moneyBoss(u) : SC.acctApprove(u))) throw forbid(p[2] === 'void' ? 'إلغاء قرار العجز لمدير الحسابات ومدير النظام فقط' : 'قرار العجز للمحاسب ومدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.shortages.find(r => r.code === p[1]); if (!x) throw nf();
    const b = await readBody(req); const note = String(b.note || b.reason || '').trim().slice(0, 300); const o = c.maps.ops.get(x.operation);
    // 2026-12-18 (بند ٤٥٢): قرار العجز بمبلغ فوق السقف محتاج تأكيد المالك — قبل أي خطوة تحقق زيادة،
    // عشان ما نطلبش كلمة مرور على قرار هيترفض أصلاً. المبلغ من الـbody الخام، والتحقق الحقيقي بعده.
    if (p[2] === 'approve') require('./spendgate').check({ entity: 'shortages', code: x.code, amount: (Number(b.c_amount) || 0) + (Number(b.s_amount) || 0), cur: 'EGP', requester: x.created_by || null, operation: x.operation || null, user: u, bad: bad, NT: require('./notify') });
    if (p[2] !== 'void') require('./fastlogin').guardMoney();   // 2026-12-17: قرار عجز = قرار مالي
    if (p[2] !== 'void' && x.status === 'بانتظار القرار' && (!FASTLOGIN() || process.env.DIZIEL_TEST_STEPUP === '1')) { const rw = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!rw || !rw.hash || !D.checkPw(String(b.account_password || ''), rw.salt, rw.hash)) { const e = bad(b.account_password ? 'كلمة المرور غير صحيحة. هذا الإجراء حساس ويحتاج كلمة مرور حسابك.' : 'هذا الإجراء حساس: اكتب كلمة مرور حسابك للتأكيد.'); e.extra = { need_stepup: true }; throw e; } }   // p54h36: قرار العجز بكلمة المرور
    if (p[2] === 'approve' && u.role !== 'admin' && !note) throw bad('اكتب سبب قرار العجز');
    if (p[2] === 'void') {
      if (x.status !== 'معتمد') throw bad('الإلغاء للعجز المعتمد فقط'); if (!note) throw bad('اكتب سبب الإلغاء'); opOpen(o, +x.s_amount > 0, bad);
      D.tx(() => { D.update('shortages', x.code, { status: 'ملغى', decided_by: who(u), decided_at: K.todayISO(), decision_note: 'ملغى: ' + note }, u.username); D.audit(u.username, 'shortage_void', 'shortages', x.code, { operation: x.operation, c_amount: x.c_amount, s_amount: x.s_amount, reason: note });
        // SHORTAGE-CREDIT-NOTE: قرار العجز اتلغى ⇒ إشعار الدائن اللي طلع منه بيتلغى بنفس السبب (مش بيفضل خصم على العميل)
        require('./creditnotes').voidShortageFor(x.operation, 'إلغاء قرار العجز: ' + note, u, { inTx: true }); });
      require('./notify').shortFlow(x.code, x, 'void', u);   // مركز الإشعارات: إلغاء قرار العجز
      return send(res, 200, { ok: true }), true;
    }
    if (x.status !== 'بانتظار القرار') throw bad('تم البتّ في هذا البلاغ بالفعل');
    if (String(x.created_by || '') === u.username) throw forbid('لا تقرر في بلاغ سجّلته بنفسك. محاسب آخر أو مدير النظام يقرر.');   // p57: لا استثناء لمدير النظام
    if (p[2] === 'reject') { if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('shortages', x.code, { status: 'مرفوض', decided_by: who(u), decided_at: K.todayISO(), decision_note: note }, u.username); D.audit(u.username, 'shortage_reject', 'shortages', x.code, { operation: x.operation, note }); });
      require('./notify').shortFlow(x.code, x, 'rejected', u);   // مركز الإشعارات: رفض بلاغ العجز للمسجّل
      return send(res, 200, { ok: true }), true; }
    const ca = money(b.c_amount), sa = money(b.s_amount); if (Number.isNaN(ca) || Number.isNaN(sa) || ca < 0 || sa < 0) throw bad('اكتب المبالغ أرقام صحيحة');
    if (!(ca > 0) && !(sa > 0)) throw bad('اكتب مبلغ الخصم للعميل أو على المورد (أو ارفض البلاغ إن لم يكن هناك خصم)');
    opOpen(o, sa > 0, bad);
    if (ca > 0 && o.client_price != null && ca > o.client_price) throw bad(`خصم العميل (${ca}) أكبر من إجمالي النقلة للعميل (${o.client_price})`);
    if (sa > 0 && o.supplier_price != null && sa > o.supplier_price) throw bad(`الخصم على المورد (${sa}) أكبر من إجمالي النقلة للمورد (${o.supplier_price})`);
    D.tx(() => { D.update('shortages', x.code, { status: 'معتمد', c_amount: ca > 0 ? ca : null, s_amount: sa > 0 ? sa : null, decided_by: who(u), decided_at: K.todayISO(), decision_note: note || null }, u.username); D.audit(u.username, 'shortage_approve', 'shortages', x.code, { operation: x.operation, c_amount: ca, s_amount: sa });
      // SHORTAGE-CREDIT-NOTE (قرار محمد ٢٥ ديسمبر): العجز المعتمد بعد إصدار الفاتورة بيطلع له إشعار دائن هنا.
      //   fail-closed: لو الإشعار مطلعش، قرار العجز مايثبتش (الخصم في الدفتر لازم يبقى له مستند).
      // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٥:٣٣م — fail-closed): مفيش اعتماد عجز من غير إشعار دائن.
      //   الإشعار الدائن هو المستند اللي بيخصم العجز في الدفتر (الدليل: journal-invoice-vat-double-deduct.behavior.test.js).
      //   لو النقلة مش مفوترة، `shortageFor` بترجّع null من غير ما ترمي — قبل كده كان الرد بيتجاهَل،
      //   فالعجز كان بيتعتمد والخصم مايوصلش الدفتر خالص. دلوقتي: الاعتماد يترفض والرسالة تقول السبب،
      //   والمعاملة ترجع فالعجز يفضل «بانتظار القرار» (مفيش حالة عالقة).
      if (ca > 0) {
        const _cn = require('./creditnotes').shortageFor(x.operation, u, { inTx: true });
        if (!_cn) throw bad('النقلة ' + x.operation + ' مش مفوترة — اطلع الفاتورة الأول، وبعدها اعتمد العجز');
      } });
    require('./moneyreview').addIfNeeded({ entity: 'shortages', code: x.code, amount: (ca + sa), cur: 'EGP', user: u, isTest: require('./db').isTestVal(x.is_test) });   // 2026-12-18: اعتماد محاسب يدخل مراجعة المدير
    require('./notify').shortFlow(x.code, Object.assign({}, x, { c_amount: ca, s_amount: sa }), 'approved', u);   // مركز الإشعارات: قرار العجز للمسجّل والأطراف (من غير مبلغ)
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
module.exports = { route, rules, match, postClaim, CLOSED };

