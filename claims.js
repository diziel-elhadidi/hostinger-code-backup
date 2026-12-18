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
// بوابة الدخول السريع للاختبار — نفس شرط server.js/db.js بالظبط: فلاج + مش برود + مضيف تيست (2026-12-09)
const FASTLOGIN = () => process.env.DIZIEL_TEST_FAST_LOGIN === '1'
  && String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
 const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const AP = require('./approve'); const PR = require('./pricing'); const SC = require('./scope');

const CLOSED = ['تم الحل', 'مغلق بدون حل'];
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const who = (u) => u.name || u.username;
const money = (v) => { if (v === '' || v === null || v === undefined) return 0; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

// النقلة تقبل خصماً جديداً أو إلغاء خصم؟ (ملغاة / مقفلة مالياً / حساب المورد مقفول بالتسوية)
function opOpen(o, touchesSupplier, bad) {
  if (!o) throw bad('كود النقلة غير موجود');
  if (!AP.isApproved(o)) throw bad(`النقلة ${o.code} لسه مستنية موافقة الإدارة`);
  if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`);
  if (o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو فيه تصحيح.`);
  if (touchesSupplier && o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. مدير النظام يلغي اعتماد التسوية أولاً.`);
}

// مجموع العُهد على النقلة لا يزيد عن قيمتها (للعميل وللمورد)
function custodyCaps(o, x, bad) { const n = (v) => +v || 0;
  if (x.side === 'العميل والمورد' && o.c_cur !== o.s_cur) throw bad(`النقلة ${o.code}: عملة حساب العميل (${o.c_cur}) غير عملة حساب المورد (${o.s_cur}). العهدة تتسجل على طرف واحد (العميل فقط أو المورد فقط) بعملة حسابه.`);
  if (x.side !== 'العميل فقط' && o.supplier_price != null && n(o.s_custody) + n(x.amount) > o.supplier_price) throw bad(`مجموع عهدة المورد على النقلة هيبقى أكبر من إجمالي النقلة للمورد (${o.supplier_price})`);
  if (x.side !== 'المورد فقط' && o.client_price != null && n(o.c_custody) + n(x.amount) > o.client_price + n(o.c_vat_amt)) throw bad(`مجموع عهدة العميل على النقلة هيبقى أكبر من قيمة النقلة للعميل (${o.client_price + n(o.c_vat_amt)})`); }
// قواعد الإنشاء والتعديل (تُستدعى من prepare في server.js)
function rules(e, out, full, existing, u, bad, forbid, comp) {
  if (e === 'custody') {
    if (existing && existing.void === 'نعم') throw bad('العهدة ملغاة ولا تُعدَّل');
    if (!(+full.amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
    if (!existing) { const o = comp.maps.ops.get(full.operation); opOpen(o, full.side !== 'العميل فقط', bad);
      if (M.MONEY.includes(u.role)) custodyCaps(o, full, bad);
      else {   // الأوبريشن: يبلّغ بالعهدة اللي السائق استلمها من العميل فقط، والحسابات تعتمدها (حدود المبلغ بتتراجع وقت الاعتماد)
        if (full.side !== 'العميل والمورد') throw forbid('الأوبريشن يسجّل العهدة اللي السائق استلمها من العميل فقط (تُخصم من: العميل والمورد)');
        out.review = K.CU_WAIT; out.reported_by = who(u); } }
  }
  if (e === 'shortages') {
    if (full.qty != null && !(+full.qty > 0)) throw bad('الكمية الناقصة لازم تكون أكبر من صفر (أو سيبها فاضية)');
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
  // عروض أسعار الموردين على نفس الطلب: المورد اللي عرضه مقبول يتقدّم في الترشيح
  const qmap = new Map(D.db.prepare("SELECT supplier, status, price, basis, accepted_via, client_price FROM supplier_quotes WHERE offer=? AND status IN ('مقبول','تم الرد') ORDER BY id").all(of_.code).map(q => [q.supplier, q]));
  for (const t of c.R.trucks) { if (!SC.see('trucks', t, u, c)) continue;   // موظف الأوبريشن يرشّح من شاحناته المكلَّف بها
    const sp = c.maps.par.get(t.supplier);
    const _spOk = !t.supplier || (!!sp && AP.isApproved(sp) && sp.status !== 'غير نشط');
    if (!AP.isApproved(t)) { skipped.pending++; continue; }
    if (!_spOk) { skipped.sup = (skipped.sup || 0) + 1; continue; }
    if (['في صيانة', 'خارج الخدمة'].includes(t.status)) { skipped.off++; continue; }
    if (t.license_status === 'منتهي') { skipped.expired++; continue; }
    if (busyTruck.has(t.code)) { skipped.busy++; continue; }
    const why = []; let score = 30; const hist = byTruck.get(t.code) || [];
    // الحمولة
    if (need && +t.tons > 0) { if (+t.tons >= need) { score += 20; why.push({ ok: true, t: `حمولتها ${t.tons} طن تكفي المطلوب (${need})` }); } else why.push({ ok: false, t: `حمولتها ${t.tons} طن أقل من المطلوب (${need})` }); }
    else if (need) { score += 6; why.push({ ok: null, t: 'حمولة الشاحنة مش مسجلة' }); } else score += 10;
    // القرب: آخر مكان معروف للشاحنة (تسليم آخر رحلة) مقابل مكان التحميل
    const last = hist.length ? hist[hist.length - 1] : null; const lastPlace = last ? last.to_place : '';
    if (lastPlace && from) { const d = PR.distance(cfg, lastPlace, of_.from_place);
      if (d) { const pts = d.km <= 50 ? 20 : d.km <= 150 ? 14 : d.km <= 300 ? 8 : 3; score += pts; why.push({ ok: d.km <= 150 ? true : null, t: d.km === 0 ? `آخر تسليم لها في ${lastPlace}، نفس مكان التحميل` : `آخر تسليم لها في ${lastPlace} (حوالي ${d.km} كم من مكان التحميل)` }); }
      else { score += 5; why.push({ ok: null, t: `آخر تسليم لها في ${lastPlace}` }); } }
    else { score += 5; why.push({ ok: null, t: 'ما اشتغلتش معانا قبل كده، مكانها الحالي مش معروف' }); }
    // خبرة بنفس الخط أو نفس العميل
    const sameRoute = hist.filter(o => norm(o.from_place) === from && norm(o.to_place) === to).length, sameClient = hist.filter(o => o.client === of_.client).length;
    if (sameRoute) { score += Math.min(10, sameRoute * 4); why.push({ ok: true, t: `اشتغلت على نفس الخط ${sameRoute} مرة` }); } else if (sameClient) { score += Math.min(6, sameClient * 2); why.push({ ok: true, t: `اشتغلت مع نفس العميل ${sameClient} مرة` }); }
    // الالتزام بالمواعيد
    const rated = hist.filter(o => o.on_time === 'نعم' || o.on_time === 'لا'); if (rated.length >= 2) { const r = rated.filter(o => o.on_time === 'نعم').length / rated.length; score += Math.round(r * 10); why.push({ ok: r >= 0.8 ? true : r < 0.5 ? false : null, t: `التزام بالميعاد ${Math.round(r * 100)}% من ${rated.length} رحلة` }); } else score += 5;
    // التراخيص والبيانات
    if (t.license_status === 'ينتهي قريباً') { score -= 5; why.push({ ok: false, t: `ترخيصها ينتهي قريباً${t.days_left != null ? ' (باقي ' + t.days_left + ' يوم)' : ''}` }); } else if (t.license_status === 'غير مسجل') { score -= 3; why.push({ ok: null, t: 'تاريخ الترخيص مش مسجل' }); }
    if (t.gps === 'نعم') { score += 3; why.push({ ok: true, t: 'عليها جهاز تتبع' }); }
    if (!t.ops_emp) why.push({ ok: null, t: 'مفيش موظف أوبريشن مسؤول عنها' });
    // السائق المقترح: سائق آخر رحلة للشاحنة لو متاح (السائق مش تابع لمورد)
    const okDrv = okDrvAny;
    let drv = last ? c.maps.drv.get(last.driver) : null; if (!okDrv(drv)) drv = null;
    const sq = qmap.get(t.supplier); if (sq && sq.status === 'مقبول') { score += 15; why.unshift({ ok: true, t: 'عرض سعر المورد على الطلب ده مقبول' }); } else if (sq) why.push({ ok: null, t: 'المورد قدّم عرض سعر على الطلب ده ولسه ما اتقبلش' });
    const tl = t.trailer ? c.maps.trl.get(t.trailer) : null;
    const row = { truck: t.code, plate: t.head_plate, trailer: tl ? tl.code : null, trailer_plate: tl ? tl.plate : '', trailer_type: tl ? tl.type || '' : '', type: t.type, tons: t.tons ?? null, dims: t.dims || '', supplier: t.supplier, supplier_name: t.supplier_name || '', driver: drv ? drv.code : null, driver_name: drv ? drv.name : '', trips: hist.length, score: Math.max(0, Math.min(100, score)), why };
    if (fin && sq) row.quote = { status: sq.status, price: sq.price, basis: sq.basis };
    if (fin && sq && sq.status === 'مقبول') { const r = QT.opRates(of_, sq, of_.calc, of_.qty_plan); row.rates = { s_rate: r.s_rate, s_lump: r.s_lump }; if (canSeeFin(u) && sq.accepted_via === 'العميل') row.rates.c_rate = r.c_rate; }   // النولون المقترح من عرض المورد المقبول
    if (fin) { const lastSame = [...hist].reverse().find(o => norm(o.from_place) === from && norm(o.to_place) === to && o.s_rate != null); if (lastSame) row.last_rate = { s_rate: lastSame.s_rate, total: lastSame.supplier_price, date: lastSame.start_date }; }
    out.push(row);
  }
  out.sort((a, b) => b.score - a.score || b.trips - a.trips || a.truck.localeCompare(b.truck));
  // السائقين المتاحين (السائق مستقل عن المورد): معتمد، شغّال، رخصته سارية، ومش في رحلة جارية. ومعاه آخر شاحنة اشتغل عليها عشان تترشّح له أولاً
  const drivers = c.R.drivers.filter(okDrvAny).map(d => ({ code: d.code, name: d.name, phone: d.phone || '', license_status: d.license_status, last_truck: d._last_truck || '', last_plate: d.last_plate || '', trips: d.trips || 0, power_label: d.power_label || '' })).sort((a, b) => b.trips - a.trips || a.name.localeCompare(b.name, 'ar'));
  const all = url_all ? out : out.slice(0, 10);
  // التسعير على شاشة الإسناد: طريقة الحساب والكمية من العرض، ونولون العميل المقترح لمن يرى أسعار العملاء
  const pricing = fin || canSeeFin(u) ? { calc: of_.calc || '', unit: K.calcUnit(of_), qty_plan: K.calcBasis(of_) && +of_.qty_plan > 0 ? +of_.qty_plan : null, c_cur: K.curOf(of_.currency), s_cur: K.curOf(of_.s_currency), c_rate: canSeeFin(u) ? QT.opRates(of_, null, of_.calc, of_.qty_plan).c_rate : undefined } : null;
  return { offer: { code: of_.code, from_place: of_.from_place, to_place: of_.to_place, tons: of_.tons ?? null, cargo: of_.cargo || '', client_name: of_.client_name || '', trucks_needed: of_.trucks_needed ?? null, calc_terms: of_.calc_terms || '', det_terms: of_.det_terms || '', date: of_.date || null }, pricing, candidates: all, total: out.length, skipped, drivers };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf, canSeeFin } = ctx;

  // ===== بند 191: ملفات المطالبات — /api/claims (قسم السلامة) =====
  if (p[0] === 'claims') {
    const CF = require('./claimfile'); const RL = require('./roles').gateRole(u);
    try { D.db.exec("CREATE TABLE IF NOT EXISTS claims(number TEXT PRIMARY KEY, incident TEXT NOT NULL, date TEXT, party TEXT, amount REAL, policy TEXT, insurer TEXT, status TEXT NOT NULL, documents TEXT, notified_at TEXT, notify_by TEXT, history TEXT, created_by TEXT, created_at TEXT)"); } catch (e) {}
    const RO = ['admin', 'executive', 'operations', 'accountant', 'sales'];
    const RW = ['admin', 'executive', 'operations', 'accountant'];
    const FULL = ['admin', 'executive'];
    const err = (code, ar, status) => { const e = new Error(code + ': ' + ar); e.http = status || 400; e.code = code; return e; };
    const need = (list) => { if (!list.includes(RL)) throw forbid('claims: الصلاحية دي مش من حقك'); };
    const parse = (v, d) => { try { const x = v ? JSON.parse(v) : d; return x == null ? d : x; } catch (e) { return d; } };
    const row = (n) => D.db.prepare('SELECT * FROM claims WHERE number=?').get(String(n));
    const view = (r) => ({ number: r.number, incidentCode: r.incident, date: r.date, party: r.party || '', amount: r.amount == null ? null : Number(r.amount), policy: r.policy || null, insurer: r.insurer || '', status: r.status, documents: parse(r.documents, []), notifiedAt: r.notified_at || null, notifyBy: r.notify_by || null, history: parse(r.history, []) });
    const save = (v, u2) => { D.db.prepare('UPDATE claims SET status=?, documents=?, notified_at=?, notify_by=?, history=? WHERE number=?').run(v.status, JSON.stringify(v.documents || []), v.notifiedAt || null, v.notifyBy || null, JSON.stringify(v.history || []), v.number); D.bump(); D.audit(u2.username, 'claim_action', 'claims', v.number, { status: v.status, documents: (v.documents || []).length }); };

    if (method === 'POST' && p[1] === 'open' && !p[2]) {
      need(RW);
      const b = (await readBody(req)) || {};
      const guard = CF.assertNoLiability(b);
      if (!guard.ok) throw err('LIABILITY_FIELD', 'ممنوع حكم على المسؤولية: ' + guard.found.join(', '));
      const code = String(b.incidentCode || '').trim().toUpperCase();
      if (!code) throw err('INCIDENT_MISSING', 'كود الحادث مطلوب');
      const inc = D.db.prepare('SELECT * FROM incidents WHERE code=?').get(code);
      if (!inc) throw err('INCIDENT_MISSING', 'الحادث مش موجود');
      if (D.db.prepare('SELECT 1 FROM claims WHERE incident=?').get(code)) throw err('CLAIM_EXISTS', 'فيه ملف مطالبة على الحادث ده', 409);
      const date = String(b.date || inc.date || '').slice(0, 10);
      if (!date) throw err('DATE_MISSING', 'تاريخ الحادث مطلوب');
      const seq = (D.db.prepare('SELECT COUNT(*) c FROM claims').get().c || 0) + 1;
      const out = CF.openClaim({ incidentCode: code, date, party: b.party || inc.party || '', amount: b.amount == null ? null : b.amount, policy: b.policy, insurer: b.insurer }, { seq });
      if (!out.ok) throw err(out.code, (out.message && out.message.ar) || 'مش قادرين نفتح المطالبة');
      const c = out.claim;
      D.tx(() => { D.db.prepare('INSERT INTO claims(number,incident,date,party,amount,policy,insurer,status,documents,notified_at,notify_by,history,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(c.number, c.incidentCode, c.date, c.party, c.amount, c.policy, c.insurer, c.status, JSON.stringify(c.documents), null, c.notifyBy, JSON.stringify(c.history), u.username, D.now()); D.audit(u.username, 'claim_action', 'claims', c.number, { action: 'open', incident: code }); });
      return send(res, 200, { ok: true, claim: { number: c.number, status: c.status, missing: CF.missingDocs(c), notifyBy: c.notifyBy } }), true;
    }
    if (method === 'GET' && !p[1]) {
      need(RO);
      const q = (k) => String(url.searchParams.get(k) || '').trim();
      const where = [], args = [];
      if (q('status')) { where.push('status=?'); args.push(q('status')); }
      if (q('incident')) { where.push('incident=?'); args.push(q('incident').toUpperCase()); }
      if (q('from')) { where.push('date>=?'); args.push(q('from')); }
      if (q('to')) { where.push('date<=?'); args.push(q('to')); }
      const rows = D.db.prepare('SELECT * FROM claims' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC LIMIT 500').all(...args).map((r) => { const v = view(r); return { number: v.number, incident: v.incidentCode, date: v.date, party: v.party, amount: v.amount, insurer: v.insurer, status: v.status, missing: CF.missingDocs(v), notifyBy: v.notifyBy, notified: !!v.notifiedAt }; });
      return send(res, 200, { count: rows.length, rows }), true;
    }
    if (method === 'GET' && p[1]) {
      need(RO);
      const r = row(p[1]); if (!r) throw nf('ملف المطالبة مش موجود');
      const v = view(r);
      return send(res, 200, { claim: v, summary: CF.summary(v), history: v.history }), true;
    }
    if (method === 'POST' && p[1] && p[2] === 'document') {
      need(RW);
      const r = row(p[1]); if (!r) throw nf('ملف المطالبة مش موجود');
      const b = (await readBody(req)) || {};
      const out = CF.addDocument(view(r), b.doc);
      if (!out.ok) throw err(out.code, (out.message && out.message.ar) || 'اسم المستند مطلوب');
      save(out.claim, u);
      return send(res, 200, { ok: true, missing: out.missing }), true;
    }
    if (method === 'POST' && p[1] && p[2] === 'notify') {
      need(['admin', 'executive', 'operations']);
      const r = row(p[1]); if (!r) throw nf('ملف المطالبة مش موجود');
      const b = (await readBody(req)) || {};
      const v0 = view(r); const out = CF.markNotified(v0, String(b.at || D.now()));
      save(out.claim, u);
      return send(res, 200, { ok: true, late: CF.isLate(out.claim, D.now()) }), true;
    }
    if (method === 'POST' && p[1] && p[2] === 'status') {
      need(FULL);
      const r = row(p[1]); if (!r) throw nf('ملف المطالبة مش موجود');
      const b = (await readBody(req)) || {};
      const out = CF.setStatus(view(r), String(b.status || ''), { reason: b.reason, at: b.at || D.now(), by: u.username });
      if (!out.ok) throw err(out.code, (out.message && out.message.ar) || 'تغيير حالة غير مسموح');
      save(out.claim, u);
      return send(res, 200, { ok: true, claim: view(row(p[1])) }), true;
    }
  }
  if (p[0] === 'match' && method === 'GET') {
    if (!require('./roles').allows(u, M.entities.operations, 'create')) throw forbid('ترشيح السيارات لمن يفتح العمليات');
    const r = match(String(url.searchParams.get('offer') || ''), u, canSeeFin, url.searchParams.get('all') === '1'); if (!r) throw nf('الطلب غير موجود'); return send(res, 200, r), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'void' && method === 'POST') {
    try { require('./finpermit').check(u, 'custody'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١+٤ مالي)
    if (!SC.moneyBoss(u)) throw forbid('إلغاء العهدة لمدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.custody.find(r => r.code === p[1]); if (!x) throw nf(); if (x._void) throw bad('العهدة ملغاة بالفعل'); if (x._wait) throw bad('العهدة لسه بانتظار الاعتماد: ارفضها بدل الإلغاء'); if (x._no) throw bad('العهدة مرفوضة ولا تدخل الحساب');
    const b = await readBody(req); const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب الإلغاء');
    opOpen(c.maps.ops.get(x.operation), x.side !== 'العميل فقط', bad);
    D.tx(() => { D.update('custody', x.code, { void: 'نعم', void_reason: reason, void_by: who(u), void_at: K.todayISO() }, u.username); D.audit(u.username, 'void', 'custody', x.code, { reason, operation: x.operation, side: x.side, amount: x.amount }); });
    require('./notify').custodyFlow(x.code, x, 'void', u);   // مركز الإشعارات: إلغاء العهدة للمسجّل (الاعتماد/الرفض ليهم tell موجود)
    return send(res, 200, { ok: true }), true;
  }
  // عهدة سجّلها الأوبريشن: الحسابات أو مدير النظام يعتمدوها (تدخل حساب النقلة) أو يرفضوها بسبب
  if (p[0] === 'custody' && p[1] && ['approve', 'reject'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'custody'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١+٤ مالي)
    if (!SC.acctApprove(u)) throw forbid('اعتماد العهدة للمحاسب ومدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.custody.find(r => r.code === p[1]); if (!x) throw nf(); if (!x._wait) throw bad('العهدة مش بانتظار الاعتماد');
    if (String(x.created_by || '') === u.username) throw forbid('العهدة اللي سجّلتها بنفسك لازم يعتمدها شخص تاني (فصل الصلاحيات).');
    const b = await readBody(req); if (p[2] === 'approve' && (!FASTLOGIN() || process.env.DIZIEL_TEST_STEPUP === '1')) { const rw = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!rw || !rw.hash || !D.checkPw(String(b.account_password || ''), rw.salt, rw.hash)) { const e = bad(b.account_password ? 'كلمة المرور غير صحيحة. الإجراء ده حساس ومحتاج كلمة مرور حسابك.' : 'الإجراء ده حساس: اكتب كلمة مرور حسابك للتأكيد.'); e.extra = { need_stepup: true }; throw e; } } /* p54h35: F05 على اعتماد العهدة */ const note = String(b.reason || b.note || '').trim().slice(0, 300); const o = c.maps.ops.get(x.operation); const NT = require('./notify');
    const tell = (title, body) => { const row = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(x.created_by || ''); if (row) NT.safe(() => NT.notify([row.id], { title, body, url: '/staff/#/custody/' + x.code, tag: x.code })); };
    if (p[2] === 'reject') { if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('custody', x.code, { review: K.CU_NO, review_by: who(u), review_at: K.todayISO(), review_note: note }, u.username); D.audit(u.username, 'custody_reject', 'custody', x.code, { operation: x.operation, amount: x.amount, reason: note }); });
      tell('الحسابات رفضت العهدة', `${x.code} على النقلة ${x.operation}: ${note}`); return send(res, 200, { ok: true }), true; }
    opOpen(o, true, bad); custodyCaps(o, x, bad);
    D.tx(() => { D.update('custody', x.code, { review: 'معتمدة', review_by: who(u), review_at: K.todayISO(), review_note: null }, u.username); D.audit(u.username, 'custody_approve', 'custody', x.code, { operation: x.operation, side: x.side, amount: x.amount }); });
    tell('الحسابات اعتمدت العهدة', `${x.code} على النقلة ${x.operation}: دخلت حساب العميل والمورد.`); return send(res, 200, { ok: true }), true;
  }
  if (p[0] === 'shortages' && p[1] && ['approve', 'reject', 'void'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ٤ مالي): قرار العجز محتاج منحة مالية + تحقق بخطوتين
    if (!(p[2] === 'void' ? SC.moneyBoss(u) : SC.acctApprove(u))) throw forbid(p[2] === 'void' ? 'إلغاء قرار العجز لمدير الحسابات ومدير النظام فقط' : 'قرار العجز للمحاسب ومدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = c.R.shortages.find(r => r.code === p[1]); if (!x) throw nf();
    const b = await readBody(req); const note = String(b.note || b.reason || '').trim().slice(0, 300); const o = c.maps.ops.get(x.operation);
    if (p[2] !== 'void' && x.status === 'بانتظار القرار' && (!FASTLOGIN() || process.env.DIZIEL_TEST_STEPUP === '1')) { const rw = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!rw || !rw.hash || !D.checkPw(String(b.account_password || ''), rw.salt, rw.hash)) { const e = bad(b.account_password ? 'كلمة المرور غير صحيحة. الإجراء ده حساس ومحتاج كلمة مرور حسابك.' : 'الإجراء ده حساس: اكتب كلمة مرور حسابك للتأكيد.'); e.extra = { need_stepup: true }; throw e; } }   // p54h36: قرار العجز بكلمة المرور
    if (p[2] === 'approve' && u.role !== 'admin' && !note) throw bad('اكتب سبب قرار العجز');
    if (p[2] === 'void') {
      if (x.status !== 'معتمد') throw bad('الإلغاء للعجز المعتمد فقط'); if (!note) throw bad('اكتب سبب الإلغاء'); opOpen(o, +x.s_amount > 0, bad);
      D.tx(() => { D.update('shortages', x.code, { status: 'ملغى', decided_by: who(u), decided_at: K.todayISO(), decision_note: 'ملغى: ' + note }, u.username); D.audit(u.username, 'shortage_void', 'shortages', x.code, { operation: x.operation, c_amount: x.c_amount, s_amount: x.s_amount, reason: note }); });
      require('./notify').shortFlow(x.code, x, 'void', u);   // مركز الإشعارات: إلغاء قرار العجز
      return send(res, 200, { ok: true }), true;
    }
    if (x.status !== 'بانتظار القرار') throw bad('تم البت في هذا البلاغ بالفعل');
    if (String(x.created_by || '') === u.username) throw forbid('لا تقرر في بلاغ سجّلته بنفسك. محاسب تاني أو مدير النظام يقرر.');   // p57: مفيش استثناء لمدير النظام
    if (p[2] === 'reject') { if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('shortages', x.code, { status: 'مرفوض', decided_by: who(u), decided_at: K.todayISO(), decision_note: note }, u.username); D.audit(u.username, 'shortage_reject', 'shortages', x.code, { operation: x.operation, note }); });
      require('./notify').shortFlow(x.code, x, 'rejected', u);   // مركز الإشعارات: رفض بلاغ العجز للمسجّل
      return send(res, 200, { ok: true }), true; }
    const ca = money(b.c_amount), sa = money(b.s_amount); if (Number.isNaN(ca) || Number.isNaN(sa) || ca < 0 || sa < 0) throw bad('اكتب المبالغ أرقام صحيحة');
    if (!(ca > 0) && !(sa > 0)) throw bad('اكتب مبلغ الخصم للعميل أو على المورد (أو ارفض البلاغ لو مفيش خصم)');
    opOpen(o, sa > 0, bad);
    if (ca > 0 && o.client_price != null && ca > o.client_price) throw bad(`خصم العميل (${ca}) أكبر من إجمالي النقلة للعميل (${o.client_price})`);
    if (sa > 0 && o.supplier_price != null && sa > o.supplier_price) throw bad(`الخصم على المورد (${sa}) أكبر من إجمالي النقلة للمورد (${o.supplier_price})`);
    D.tx(() => { D.update('shortages', x.code, { status: 'معتمد', c_amount: ca > 0 ? ca : null, s_amount: sa > 0 ? sa : null, decided_by: who(u), decided_at: K.todayISO(), decision_note: note || null }, u.username); D.audit(u.username, 'shortage_approve', 'shortages', x.code, { operation: x.operation, c_amount: ca, s_amount: sa }); });
    require('./notify').shortFlow(x.code, Object.assign({}, x, { c_amount: ca, s_amount: sa }), 'approved', u);   // مركز الإشعارات: قرار العجز للمسجّل والأطراف (من غير مبلغ)
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
module.exports = { route, rules, match, CLOSED };

