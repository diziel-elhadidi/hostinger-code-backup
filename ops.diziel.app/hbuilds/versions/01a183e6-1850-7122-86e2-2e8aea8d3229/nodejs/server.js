'use strict';
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const SEO = require('./seo'); const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const X = require('./sheet-export'); const EX = require('./extras'); const AS = require('./assist'); const PT = require('./portal'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const DR = require('./driver'); const PR = require('./pricing'); const CLM = require('./claims'); const QT = require('./quotes'); const PL = require('./pricelog'); const NT = require('./notify'); const ID = require('./identity'); const AG = require('./agent'); const SQ = require('./salesquotes'); SQ.init();
const PORT = +process.env.PORT || 3000; const PUB = path.join(__dirname, 'public');
const SECURE = process.env.COOKIE_SECURE === '1'; const SESSION_DAYS = 14;
const NUMT = D.NUM;

class HttpErr extends Error { constructor(code, msg) { super(msg); this.status = code; } }
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح لك بهذه العملية') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);

// ---------- helpers ----------
const lists = () => Object.assign({}, M.FIXED, D.getSettings().lists);
function optsOf(f) { return Array.isArray(f.opts) ? f.opts : (f.opts ? lists()[f.opts] : null); }
function parseCookies(h) { const o = {}; (h || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function getUser(req) {
  const t = parseCookies(req.headers.cookie).sid; if (!t) return null;
  const r = D.db.prepare('SELECT u.id,u.username,u.name,u.role,u.employee,u.active,u.totp_enabled,u.party,u.perms,u.must_change,u.prefs,u.hr_officer,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get(t);
  if (!r || !r.active || r.expires < Date.now()) return null; r.token = t; return SC.norm(r);   // مدير القسم: دوره بيتحوّل لدور قسمه + علامة lead
}
const send = (res, status, body, headers = {}) => { const s = typeof body === 'string' ? body : JSON.stringify(body); res.writeHead(status, Object.assign({ 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers)); res.end(s); };
function readBody(req, limit = 2e6) { return new Promise((ok, no) => { let n = 0, over = false; const ch = [];
  req.on('data', c => { n += c.length; if (over) { if (n > limit + 8e6) req.destroy(); return; } if (n > limit) { over = true; ch.length = 0; no(new HttpErr(413, 'حجم الملف أو الطلب أكبر من المسموح')); } else ch.push(c); });   // نكمّل قراءة الطلب عشان الرد يوصل للمتصفح بدل قطع الاتصال
  req.on('end', () => { if (over) return; try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch { no(bad('JSON غير صالح')); } }); req.on('error', no); }); }

// عنوان الزائر الحقيقي: خلف بروكسي الاستضافة عنوان الاتصال يكون داخلياً، فنأخذ آخر عنوان أضافه البروكسي
function clientIp(req) {
  const ra = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd])/.test(ra)) { const xf = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop(); if (xf && xf.length <= 45) return xf; }
  return ra || '-';
}
// منع تخمين كلمات المرور: القفل على (العنوان + اسم المستخدم) حتى لا يقفل خطأ مستخدم واحد الدخول على الباقين، مع حد أعلى للعنوان كله
function newSession(userId) { const tok = crypto.randomBytes(32).toString('hex'); D.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(tok, userId, Date.now() + SESSION_DAYS * 86400000); D.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); return `sid=${tok}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${SECURE ? '; Secure' : ''}`; }
const fails = new Map();
const failed = (k, max) => { const r = fails.get(k); return !!r && r.n >= max && Date.now() - r.t < 15 * 60000; };
function throttled(ip, un) { return failed(ip + '|' + un, 8) || failed(ip, 60); }
function noteFail(ip, un) { for (const k of [ip + '|' + un, ip]) { const r = fails.get(k) || { n: 0, t: 0 }; if (Date.now() - r.t > 15 * 60000) r.n = 0; r.n++; r.t = Date.now(); fails.set(k, r); } if (fails.size > 5000) for (const [k, v] of fails) if (Date.now() - v.t > 15 * 60000) fails.delete(k); }

// ---------- field-level visibility / validation ----------
const SC = require('./scope'); const HR = require('./hr');
const canSeeFin = (u) => M.FINANCE.includes(u.role) || u.role === 'sales';
const finSee = (u, f) => canSeeFin(u) || (!!f.see && f.see.includes(u.role));   // حقل مالي يراه دور إضافي (أسعار المورد للأوبريشن)
function visibleRow(e, row, u) {
  const def = M.entities[e]; const out = {};
  for (const f of def.fields) { if (f.hidden || (f.fin && !finSee(u, f)) || (f.not && f.not.includes(u.role))) continue; out[f.k] = row[f.k] ?? null; }
  out.id = row.id; if (def.rowScoped) out.created_by = row.created_by || null; return out;
}
// تفضيلات العرض لكل مستخدم (اللغة والثيم): عرض بس، ما بتغيّرش أي بيانات
const PREFS = { lang: ['ar', 'en'], theme: ['light', 'dark', 'system'] };
function prefsOf(u) { let p = {}; try { p = JSON.parse(u.prefs || '{}') || {}; } catch {} const o = {}; for (const [k, ok] of Object.entries(PREFS)) if (ok.includes(p[k])) o[k] = p[k]; return o; }
function metaFor(u) {
  if ([PT.ROLE, DR.ROLE, OB.ROLE, AG.ROLE].includes(u.role)) {   // حسابات خارجية: أقل قدر من البيانات
    const S0 = D.getSettings(); const base = { entities: {}, settings: { company_name: S0.company_name, emergency_whatsapp: S0.emergency_whatsapp || '' }, features: EX.FEATURES }; base.settings.brand_name = S0.brand_name || S0.company_name; const usr = { username: u.username, name: u.name, role: u.role, must_change: !!u.must_change, prefs: prefsOf(u) };
    if (u.role === PT.ROLE) { const pa = D.getRow('parties', u.party || ''); const kind = pa ? PT.kindOf(pa) : 'client'; return Object.assign(base, { portal: true, app: kind === 'client' ? 'client' : 'supplier', user: Object.assign(usr, { role_name: 'حساب طرف', party: u.party, kind }) }); }
    if (u.role === DR.ROLE) return Object.assign(base, { driver: true, app: 'driver', user: Object.assign(usr, { role_name: 'سائق', driver: u.party }) });
    if (u.role === AG.ROLE) return Object.assign(base, { agent: true, app: 'agent', user: Object.assign(usr, { role_name: 'وكيل ديزل', agent: u.party }) });
    const kind = OB.kindOfUser(u); return Object.assign(base, { applicant: true, app: kind, user: Object.assign(usr, { role_name: 'حساب تحت المراجعة', kind }) });
  }
  const L = lists(); const S = D.getSettings(); const ents = {};
  for (const [k, def] of Object.entries(M.entities)) {
    if (!def.read.includes(u.role)) continue;
    ents[k] = { title: def.title, groups: def.groups || {}, hiddenGroups: def.hiddenGroups || [], badge_status: def.badge_status || {}, defaultSort: def.defaultSort || 'code', system: !!def.system,
      can: { create: def.create.includes(u.role), update: def.update.includes(u.role), del: def.del.includes(u.role) },
      fields: def.fields.filter(f => !f.hidden && !(f.fin && !finSee(u, f)) && !(f.not && f.not.includes(u.role))).map(f => ({ k: f.k, l: f.l, t: f.t, computed: !!f.computed, req: !!f.req, auto: !!f.auto, group: f.group || null, filter: f.filter || null, badge: f.badge || null, badBad: !!f.badBad, ref: f.ref || null, refTypes: f.refTypes || null, refRoles: f.refRoles || null, def: f.def ?? null, hint: f.hint || null, cur: f.cur || null, lock: !!f.lockAfterCreate, imm: !!f.imm, noform: !!f.noform, fin: !!f.fin, opts: optsOf(f), w: f.w || null,
        editable: !f.computed && !f.auto && (f.edit || def.editDefault || def.update).includes(u.role) })) };
  }
  return { app: 'staff', entities: ents, user: { prefs: prefsOf(u), username: u.username, name: u.name, role: u.role, role_name: M.ROLES[u.role_full || u.role], role_full: u.role_full || u.role, lead: !!u.lead, dept: M.DEPTS[u.role] || null, approves: SC.approves(u), money_boss: SC.moneyBoss(u), party_sides: SC.partySides(u), employee: u.employee || null, manager: EX.isMgr(u), finance: EX.isFin(u), money: M.MONEY.includes(u.role), sees_prices: canSeeFin(u), rating_tabs: require('./rating').tabs(u), quotes: QT.caps(u), sees_supplier: QT.seeS(u), price_log: PL.sides(u), sales_quotes: SQ.caps(u), hr: HR.caps(u), twofa: !!u.totp_enabled, must_change: !!u.must_change }, roles: M.ROLES,
    settings: { quote_commission_pct: S.quote_commission_pct, quote_cancel_minutes: S.quote_cancel_minutes, base_currency: M.BASE_CUR, vat_rate: S.vat_rate, wht_client_rate: S.wht_client_rate || 0, wht_supplier_rate: S.wht_supplier_rate || 0, alert_days: S.alert_days, credit_warn: S.credit_warn, idle_days: S.idle_days, company_name: S.company_name, brand_name: S.brand_name || S.company_name, emergency_whatsapp: S.emergency_whatsapp || '', require_2fa: !!S.require_2fa, google_client_id: S.google_client_id || '', company_address: S.company_address || '', company_phone: S.company_phone || '', company_tax_id: S.company_tax_id || '', company_cr: S.company_cr || '', company_hours: S.company_hours || '', waybill_terms: S.waybill_terms || '', agreement_terms: S.agreement_terms || '' },
    features: EX.FEATURES, attach: { entities: M.ATTACH_ENTITIES, kinds: M.FIXED.attach_kinds }, lists: L, party_prefix: M.PARTY_TYPES };
}
// أرقام عربية (٠-٩) وفواصل عربية تُقبل في أي خانة رقمية
const normNum = (v) => String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
function coerce(f, v) {
  if (v === '' || v === undefined || v === null) return null;
  if (NUMT.has(f.t)) {
    let n;
    if (typeof v === 'number') n = v;
    else { const raw = normNum(v); const pc = raw.endsWith('%'); const t = pc ? raw.slice(0, -1) : raw; if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) throw bad(`${f.l}: لازم يكون رقم`); n = parseFloat(t); if (pc) { if (f.t !== 'pct') throw bad(`${f.l}: لازم يكون رقم`); n = n / 100; } }
    if (!Number.isFinite(n)) throw bad(`${f.l}: لازم يكون رقم`);
    if (n < 0) throw bad(`${f.l}: لا يقبل سالب`);
    if (f.t === 'pct' && n > 1) throw bad(`${f.l}: النسبة بين 0 و 100%`);
    if (f.t === 'rating' && (n < 1 || n > 5)) throw bad(`${f.l}: من 1 إلى 5`);
    if (f.t === 'int') return Math.trunc(n);
    return n;
  }
  if (f.t === 'date') { const s = String(v).trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`${f.l}: تاريخ غير صحيح`); return s; }
  const s = String(v).trim(); if (f.len && s && s.length !== f.len) throw bad(`${f.l}: لازم ${f.len} رقم`); return s || null;
}
function checkRef(e, f, code, comp, u) {
  if (!code) return; const rows = comp.R[f.ref]; const r = rows.find(x => x.code === code); if (!r || (!SC.see(f.ref, r, u, comp) && !(e === 'ledger' && f.k === 'offer' && M.FINANCE.includes(u.role)))) throw bad(`${f.l}: الكود ${code} غير موجود`);   // الحسابات بتسجّل دفعات على أمر الشغل من غير ما تشوف العروض   // سجل خارج شغل المستخدم = غير موجود بالنسبة له
  const blk = AP.refBlocked(e, f, r); if (blk && !(e === 'offers' && f.k === 'client' && r.approval === AP.PENDING)) throw bad(`${f.l}: ${code} ${blk}`);   // عرض لعميل لسه معلّق (عميل محتمل اتسجّل وقت أول عرض): العرض بيتسجّل معلّق معاه
  if (f.refTypes && !f.refTypes.includes(r.type)) throw bad(`${f.l}: الكود ${code} نوعه (${r.type}) ولا يناسب هذا الحقل`);
  if (f.refRoles && !f.refRoles.includes(r.role)) throw bad(`${f.l}: ${r.name} وظيفته (${r.role}) ولا تناسب هذا الحقل`);
}
// خانة المقطورة تقبل كود المقطورة أو رقم لوحتها (بأي شكل كتابة)
function trailerRef(v, comp) { if (comp.maps.trl.get(v)) return v; const k = ID.plateKey(v); const hit = k ? comp.R.trailers.filter(t => ID.plateKey(t.plate) === k) : []; if (hit.length === 1) return hit[0].code; throw bad(`مفيش مقطورة مسجّلة بالرقم (${v}). لو مقطورة جديدة سجّلها من زر (إضافة مقطورة).`); }
// شاحنة كاملة: مقطورة جديدة تتسجل مع القاطرة في نفس الحفظ، تاخد كود مقطورة تلقائي وتتربط بنفس القاطرة. المورد مورد القاطرة، والمالك مالكها لو ما اتكتبش غيره
const NEW_TRAILER = ['plate', 'type', 'tons', 'axles', 'chassis', 'year', 'len_m', 'width_m', 'height_m', 'license_exp', 'insurance_exp', 'owner', 'notes'];
function newTrailerFor(b, u, truck, opts) {
  const nt = b.new_trailer; if (!nt || typeof nt !== 'object') return null;
  if (!M.entities.trailers.create.includes(u.role)) throw forbid('تسجيل المقطورات لقسم الموردين والأسطول والإدارة');
  if (b.trailer) throw bad('اختار مقطورة مسجّلة أو سجّل مقطورة جديدة، مش الاتنين مع بعض');
  const inp = { supplier: truck.supplier, owner: truck.owner1 || null }; for (const k of NEW_TRAILER) if (nt[k] != null && nt[k] !== '') inp[k] = nt[k];
  return prepare('trailers', inp, u, null, opts || {}).out;
}
// اعتماد الكمية الفعلية بعد التحميل: مدير التشغيل، مدير الحسابات، والإدارة
const qtyBoss = (u, o) => SC.canApprove(u, 'operations', o) || SC.moneyBoss(u);
const qtyAsk = (u, code, qty, unit) => NT.safe(() => NT.notify(NT.staffExact(['ops_mgr', 'acc_mgr', 'admin', 'executive']).filter(id => id !== u.id), { title: 'كمية فعلية بانتظار الاعتماد', body: `${u.name || u.username} سجّل ${qty} ${unit} على النقلة ${code} بعد التحميل. اعتمدها أو ارفضها.`, url: '/staff/#/operations/' + code, tag: 'qty-' + code }));
// يرجع الكائن المُنقّى للحفظ
function prepare(e, input, u, existing, opts = {}) {
  const def = M.entities[e]; const comp = K.computeAll(); const out = {}; const L = lists(); let after = null;   // after(code): يُنفَّذ داخل نفس معاملة الحفظ
  const nz = (v) => v != null && v !== '' && Number(v) !== 0; const sameNum = (a, b2) => (a == null || a === '') ? (b2 == null || b2 === '') : (b2 != null && b2 !== '' && +a === +b2);
  for (const f of def.fields) {
    if (f.computed || f.auto || f.noform) continue;
    if (!(f.k in input)) continue;
    if (!(f.edit || def.editDefault || (existing ? def.update : def.create)).includes(u.role) || (f.not && f.not.includes(u.role))) {
      if ((f.fin && !finSee(u, f)) || (f.not && f.not.includes(u.role))) throw forbid('لا تملك صلاحية تعديل البيانات المالية');   // حقل لا يراه المستخدم: الرفض واحد مهما كانت القيمة (لا يُستدل منه على القيمة المخزنة)
      if (existing && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw forbid(`لا تملك صلاحية تعديل: ${f.l}`); continue; }
    if (existing && f.lockAfterCreate && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw bad(`${f.l}: لا يمكن تغييره بعد الإنشاء${e === 'trucks' ? ' (استخدم طلب تغيير المورد)' : ''}`);
    if (existing && f.imm && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw bad(`${f.l}: لا يمكن تغييره بعد الإنشاء`);
    let v = coerce(f, input[f.k]); if (v !== null && f.t === 'ref' && f.ref === 'trailers') v = trailerRef(v, comp); out[f.k] = v;
    if (v !== null && f.t === 'select') { const o = optsOf(f); if (o && !o.includes(v)) throw bad(`${f.l}: القيمة (${v}) ليست من القائمة`); }
    if (v !== null && f.t === 'ref' && !(existing && String(existing[f.k] ?? '') === String(v))) checkRef(e, f, v, comp, u);   // المرجع اللي ما اتغيّرش مش بيتفحص تاني
  }
  if (e === 'leads' && !existing && !out.sales_emp && u && u.employee) out.sales_emp = u.employee;   // موظف السيلز مش إجباري: لو فاضي بياخد موظف المستخدم اللي بيسجّل
  ID.canonize(e, out);   // شكل واحد للوحات والموبايلات قبل الحفظ
  const full = Object.assign({}, existing || {}, out);
  if (!existing) for (const f of def.fields) if (!f.computed && !f.auto && !f.noform && !(f.k in out) && f.def !== undefined && f.def !== null && (f.edit || def.editDefault || def.create).includes(u.role)) { out[f.k] = f.def === 'today' ? K.todayISO() : f.def; full[f.k] = out[f.k]; }
  for (const f of def.fields) if (f.req && !f.computed && !f.auto && !f.noform && (full[f.k] === null || full[f.k] === undefined || full[f.k] === '')) throw bad(`${f.l}: مطلوب`);
  ID.check(e, full, existing, comp, bad);   // ممنوع تكرار الموبايلات واللوحات والأرقام القومية وأسماء الشركات
  // ---- business rules ----
  // المقطورة: بتتربط بقاطرة واحدة. لو مربوطة بقاطرة تانية فاضية بتتنقل، ولو القاطرة التانية في رحلة جارية ممنوع.
  if (e === 'trucks' && 'trailer' in out && out.trailer && (!existing || existing.trailer !== out.trailer)) {
    const other = comp.R.trucks.find(t => t.trailer === out.trailer && (!existing || t.code !== existing.code));
    if (other) { if (comp.R.operations.some(o => o.truck === other.code && ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status))) throw bad(`المقطورة مربوطة بالقاطرة ${other.code} (${other.head_plate}) وهي في رحلة جارية`);
      const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.update('trucks', other.code, { trailer: null }, u.username); D.audit(u.username, 'trailer_move', 'trailers', out.trailer, { from: other.code, to: code }); }; }
  }
  // طريقة الحساب والكمية المتفق عليها: بتتاخد من العرض (أمر الشغل) وقت فتح النقلة. تغيير العرض بعدين لا يغيّر النقلات القديمة
  if (e === 'operations' && !existing) { const of9 = comp.maps.off.get(full.offer); if (of9) { if (!full.c_cur && of9.currency !== M.BASE_CUR) out.c_cur = full.c_cur = of9.currency; if (!full.s_cur && of9.s_currency !== M.BASE_CUR) out.s_cur = full.s_cur = of9.s_currency; if (!full.k_cur && of9.comm_currency !== K.curOf(full.c_cur)) out.k_cur = full.k_cur = of9.comm_currency; } }   // العملات من العرض (الفاضي = جنيه)
  if (e === 'operations' && !existing) { const of0 = comp.maps.off.get(full.offer); if (of0 && of0.calc) { if (!full.calc) out.calc = full.calc = of0.calc; if (K.calcBasis(full) && !nz(full.qty_plan) && nz(of0.qty_plan) && full.calc === of0.calc) out.qty_plan = full.qty_plan = +of0.qty_plan; if (!full.bill_cycle && of0.bill_cycle && full.calc === of0.calc) out.bill_cycle = full.bill_cycle = of0.bill_cycle; } }
  if (e === 'operations' && !existing && full.calc) { const of0 = comp.maps.off.get(full.offer) || {}; const basis = K.calcBasis(full); const tk = comp.maps.trk.get(full.truck); const q = tk ? QT.acceptedFor(full.offer, tk.supplier) : null; const none = (v) => v == null || v === ''; const viaClient = !!q && q.accepted_via === 'العميل' && q.client_price != null; let sr = null, cr = null;
    if (basis && !nz(full.qty_plan)) throw bad(`الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc}). اكتبها في العرض أو على النقلة.`);
    // نولون المورد من عرضه المقبول: عرض بالطن يركب على الحساب بالوزن، وعرض للنقلة كلها يبقى مبلغ مقطوع للمورد حتى لو العميل بيتحاسب بالكمية
    const rt = QT.opRates(of0, q, full.calc, full.qty_plan);
    if (none(full.s_rate) && rt.s_rate != null) { sr = rt.s_rate; out.s_rate = full.s_rate = sr; if (rt.s_lump && !full.s_calc) out.s_calc = full.s_calc = M.CALC_LUMP; }
    // نولون العميل: سعر الوحدة من العرض (أو سعر الشاحنة ÷ الكمية)، وللمبلغ المقطوع سعر الشاحنة نفسه
    if (none(full.c_rate)) { cr = rt.c_rate; if (cr != null) out.c_rate = full.c_rate = cr; }
    if (sr != null || cr != null) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); if (sr != null) D.audit(u.username, 'quote_rate', 'operations', code, { quote: q.code, supplier: q.supplier, s_rate: sr, c_rate: viaClient && cr != null ? cr : undefined }); if (cr != null && !(viaClient && sr != null)) D.audit(u.username, 'offer_rate', 'operations', code, { offer: of0.code, price: +of0.price || null, c_rate: cr }); }; }
  }
  // نولون المورد من عرضه المقبول على الطلب (لو متسجل ومحدش كتب نولون) — النقلات القديمة من غير طريقة حساب
  if (e === 'operations' && !existing && !full.calc && (full.s_rate == null || full.s_rate === '')) { const tk = comp.maps.trk.get(full.truck); const q = tk ? QT.acceptedFor(full.offer, tk.supplier) : null; const rate = q ? QT.rateFor(q, full.tons) : null;
    const crate = q && (full.c_rate == null || full.c_rate === '') ? QT.clientRateFor(q, full.tons) : null; if (crate != null) out.c_rate = full.c_rate = crate;
    if (rate != null) { out.s_rate = full.s_rate = rate; const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'quote_rate', 'operations', code, { quote: q.code, supplier: q.supplier, s_rate: rate, c_rate: crate ?? undefined }); }; } }
  if (e === 'operations' && !existing && !full.calc && (full.c_rate == null || full.c_rate === '')) { const of0 = comp.maps.off.get(full.offer); const pr = of0 ? +of0.price : 0; const t = +full.tons; let cr = null;
    if (pr > 0) { if (t > 0) { const r = K.round2(pr / t); cr = K.round2(r * t) === pr ? r : null; } else cr = pr; }   // بوزن: السعر ÷ الوزن لو القسمة مظبوطة، ومن غير وزن: مبلغ مقطوع للنقلة
    if (cr != null) { out.c_rate = full.c_rate = cr; const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'offer_rate', 'operations', code, { offer: of0.code, price: pr, c_rate: cr }); }; } }
  // بند العطلات: شروطه وسعر يومه (للعميل وللمورد) بتتاخد من العرض وقت فتح النقلة، وتغيير العرض بعدين لا يغيّر النقلات القديمة
  if (e === 'operations' && !existing) { const of0 = comp.maps.off.get(full.offer); if (of0 && K.detHas(of0)) { for (const [k, v] of [['det_on', of0.det_on || M.DET_PLACES[0]], ['det_free_load', of0.det_free_load], ['det_free_unload', of0.det_free_unload], ['det_free_load_s', of0.det_free_load_s], ['det_free_unload_s', of0.det_free_unload_s], ['c_det_rate', of0.det_rate], ['s_det_rate', of0.det_rate_s]]) if ((full[k] == null || full[k] === '') && v != null && v !== '') out[k] = full[k] = v; } }
  if (e === 'offers' || e === 'operations') { for (const k of ['det_free_load', 'det_free_unload', 'det_free_load_s', 'det_free_unload_s']) if (k in out && out[k] != null) { const n = +out[k]; if (!(n >= 0 && n <= 30) || Math.round(n * 2) !== n * 2) throw bad(`${def.fields.find(f => f.k === k).l}: اكتب عدد الأيام (صفر إلى 30، ويُقبل نصف يوم)`); }
    if (e === 'offers' && (nz(full.det_rate) || nz(full.det_rate_s) || nz(full.det_free_load) || nz(full.det_free_unload)) && !full.det_on) { out.det_on = full.det_on = M.DET_PLACES[0]; } }
  if (e === 'operations' && !existing && !full.trailer_code) { const tk = comp.maps.trk.get(full.truck); if (tk && tk.trailer) out.trailer_code = full.trailer_code = tk.trailer; }
  if (e === 'trucks' || e === 'trailers') { for (const [k, l, mx] of [['len_m', 'طول التحميل', 30], ['width_m', 'العرض', 6], ['height_m', 'الارتفاع', 6]]) if (k in out && out[k] != null && !(+out[k] > 0 && +out[k] <= mx)) throw bad(`${l}: اكتب رقم بالمتر أكبر من صفر ولا يزيد عن ${mx}`); }
  if (e === 'trucks') {
    for (const k of ['head_plate']) { const dup = comp.R.trucks.find(t => t.head_plate && full[k] && t.head_plate.replace(/\s/g, '') === String(full[k]).replace(/\s/g, '') && (!existing || t.code !== existing.code)); if (dup) throw bad(`لوحة الرأس موجودة بالفعل (${dup.code})`); }
    if (full.owner1 && full.owner1 === full.owner2) throw bad('المالك 1 والمالك 2 لازم يكونوا مختلفين');
  }
  if (e === 'parties' && !existing && full.type && !(full.type in M.PARTY_TYPES)) throw bad('نوع الطرف غير صحيح');
  if (e === 'parties' && !SC.partyTypeOk(u, full.type)) throw forbid(u.role === 'sales' ? 'المبيعات تسجّل العملاء فقط. الموردين والملاك من قسم الموردين والأسطول.' : 'قسم الموردين والأسطول يسجّل الموردين والملاك والبروكر فقط. العملاء من قسم المبيعات.');
  if (e === 'leads') {
    if (full.stage === 'تم الفوز' && !full.client) throw bad('اختار مرحلة (تم الفوز) بعد ما تسجّل العميل المحتمل');
    if (existing && existing.client && full.stage !== 'تم الفوز') throw bad('هذا العميل المحتمل تم تحويله لعميل بالفعل');
    if (full.stage === 'مفقودة' && String(full.reason || '').trim().length < 4) throw bad('اكتب سبب الخسارة بوضوح (مثلاً: الرقم غلط، مش محتاجين نقل، السعر عالي)');
    if (!existing && !full.source) throw bad('اختار مصدر العميل المحتمل');
  }
  if (e === 'interactions') {
    if (input.lead && u.role === 'accountant') throw forbid('المحاسب يسجل التواصل مع العملاء فقط');
    if (!!full.party === !!full.lead) throw bad('اختر عميلاً واحداً أو عميلاً محتملاً واحداً (وليس الاثنين)');
    if (full.lead && u.role === 'accountant') throw forbid('المحاسب يسجل التواصل مع العملاء فقط');
    if (full.next_date && full.date && full.next_date < full.date) throw bad('موعد المتابعة لا يسبق تاريخ التواصل');
    if (!existing) out.by = u.name || u.username;
  }
  if (e === 'offers' && ['مرفوض', 'ملغي'].includes(full.status) && !full.reason) throw bad('اكتب سبب الرفض / الإلغاء');
  if (e === 'offers' && existing && ['مرفوض', 'ملغي'].includes(full.status) && !['مرفوض', 'ملغي'].includes(existing.status)) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); QT.onOfferClosed(code, u.name || u.username); }; }
  // ---- عرض لفرصة (عميل محتمل): العرض بيتسجّل على الفرصة من غير تحويل إجباري. الفرصة بتروح (تم إرسال العرض)، والتحويل لعميل بزر في كارتها وقت ما تحب ----
  if (e === 'offers') {
    const ld = full.lead ? comp.maps.lead.get(full.lead) : null;
    if (ld && !existing && ld.stage === 'مفقودة') throw bad('العميل المحتمل مصنّف (مفقودة)، غيّر المرحلة الأول');
    if (ld && ld.client) { if (!full.client) out.client = full.client = ld.client; else if (full.client !== ld.client && (!existing || 'client' in out)) throw bad(`العميل المحتمل ${ld.code} اتحول للعميل ${ld.client}، فالعرض لازم يكون على نفس العميل`); }
    if (!full.client && !full.lead) throw bad('العميل: مطلوب (أو اختار العميل المحتمل لو العرض لفرصة)');
    if (!full.client && full.status === 'تم الاتفاق') throw bad('العرض لسه على عميل محتمل. حوّله لعميل الأول بزر (تحويل إلى عميل) في كارت العميل المحتمل، وبعدها العرض يتحول لأمر شغل.');
    const ST = M.FIXED.lead_stages, sent = ST.indexOf('تم إرسال العرض');
    if (ld && !ld.client && !existing && ST.indexOf(ld.stage) < sent) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.update('leads', ld.code, { stage: ST[sent] }, u.username); D.audit(u.username, 'lead_stage', 'leads', ld.code, { from: ld.stage, to: ST[sent], offer: code }); }; }
  }
  if (e === 'offers' && existing && existing.status === 'تم الاتفاق' && full.status !== 'تم الاتفاق') { if (comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن تغيير حالة عرض عليه عمليات منفذة'); }
  // ---- طريقة الحساب في عرض العميل: بالكمية (وزن / عدد / إيجار يومي / شهري) لازم معاها الكمية المتفق عليها قبل التحميل. سعر الشاحنة = سعر الوحدة × الكمية ----
  if (e === 'offers' && full.calc) {
    if (!K.calcBasis(full)) { for (const k of ['unit_price', 'qty_plan']) if (full[k] != null && full[k] !== '') out[k] = full[k] = null; }   // مبلغ مقطوع: مفيش سعر وحدة ولا كمية
    else { const weight = full.calc === M.CALCS[0];
      if (weight) { if ('qty_plan' in out && nz(out.qty_plan)) { if (!sameNum(full.tons, out.qty_plan)) out.tons = full.tons = out.qty_plan; } else if (nz(full.tons) && ('tons' in out || !nz(full.qty_plan)) && !sameNum(full.qty_plan, full.tons)) out.qty_plan = full.qty_plan = full.tons; }   // في الحساب بالوزن: الكمية المتفق عليها هي الحمولة المطلوبة
      if (!nz(full.qty_plan)) throw bad(`الكمية المتفق عليها للشاحنة: مطلوبة مع طريقة الحساب (${full.calc}). اكتب ${weight ? 'الحمولة بالطن' : full.calc === M.CALCS[1] ? 'العدد' : full.calc === M.CALCS[2] ? 'عدد الأيام' : 'عدد الشهور'} المتوقعة قبل التحميل.`);
      const chg = !existing || existing.calc !== full.calc || !sameNum(full.qty_plan, existing.qty_plan) || ('unit_price' in out && !sameNum(out.unit_price, existing.unit_price)); const priceIn = 'price' in out && (!existing || !sameNum(out.price, existing.price));
      if (nz(full.unit_price) && chg) { const pr = K.round2(+full.unit_price * +full.qty_plan); if (!sameNum(full.price, pr)) out.price = full.price = pr; }   // سعر الشاحنة = سعر الوحدة × الكمية المتفق عليها
      else if (nz(full.price) && (priceIn || !nz(full.unit_price))) { const up = K.round2(+full.price / +full.qty_plan); if (!sameNum(full.unit_price, up)) out.unit_price = full.unit_price = up; }   // اتكتب سعر الشاحنة بس: سعر الوحدة = السعر ÷ الكمية
    }
  }
  if (e === 'offers') { if (M.RENT_CALCS.includes(full.calc)) { if (full.calc === M.RENT_CALCS[1] && !full.bill_cycle) out.bill_cycle = full.bill_cycle = M.CYCLE_MONTH; } else if (full.bill_cycle) out.bill_cycle = full.bill_cycle = null; }   // الإيجار الشهري بيتفوتر كل شهر ما لم يتحدد غير كده. غير الإيجار: مفيش فوترة دورية
  if (e === 'offers') {
    if (existing && 'client' in out && out.client !== existing.client && comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن تغيير عميل عرض عليه عمليات منفذة (الحسابات مرتبطة بالعميل)');
    if (existing && ['currency', 's_currency', 'comm_currency'].some(k => k in out && K.curOf(out[k]) !== K.curOf(existing[k])) && comp.R.operations.some(o => o.offer === existing.code && o.status !== 'ملغاة')) throw bad('العرض عليه نقلات مفتوحة بعملته. العملة بتتغير من النقلة نفسها (للحسابات) لو لسه مفيش عليها دفعات.');
    // ---- سجل التفاوض: كل سعر نسخة محفوظة (من، متى، السعر، السبب، وسيلة التواصل). السعر القديم لا يُمسح ----
    const reason = String(out.price_reason || '').trim().slice(0, 300), channel = out.price_channel || null; out.price_reason = null; out.price_channel = null; full.price_reason = null; full.price_channel = null;
    const priceChanged = existing ? ('price' in out && !sameNum(out.price, existing.price)) : nz(out.price);
    const agreedNow = full.status === 'تم الاتفاق' && (!existing || existing.status !== 'تم الاتفاق');
    if (existing && priceChanged) {
      if (nz(existing.price) && !reason) throw bad('اكتب سبب تعديل السعر. كل سعر بيتسجل في سجل التفاوض.');
      if (existing.status === 'تم الاتفاق' && !EX.isMgr(u)) throw forbid('السعر بعد الاتفاق تعدّله الإدارة فقط');
      if (!nz(out.price) && comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن مسح سعر عرض عليه عمليات منفذة');
    }
    if ((priceChanged && nz(full.price)) || (agreedNow && nz(full.price))) { const entry = { price: +full.price, side: 'عرض ديزل', channel, reason: reason || (agreedNow ? 'السعر النهائي المتفق عليه' : (existing ? '' : 'السعر الأول')), final: agreedNow ? 1 : 0 }; const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); logPrice(code, entry, u); }; }
  }
  if (e === 'operations') {
    const of_ = comp.maps.off.get(full.offer); if (!of_) throw bad('كود العرض غير موجود');
    if (!existing && of_.status !== 'تم الاتفاق') throw bad('العرض لازم يكون في حالة (تم الاتفاق) قبل فتح عملية تنفيذ');
    if (!existing) { const cl = comp.maps.par.get(of_.client); if (cl && !AP.isApproved(cl)) throw bad(cl.approval === AP.NO ? `العميل ${cl.name} (${cl.code}) مرفوض من الإدارة، ومينفعش يبدأ تشغيل` : `العميل ${cl.name} (${cl.code}) لسه مش معتمد. كمّل بياناته (الرقم القومي / السجل التجاري، الرقم الضريبي، العنوان، المسؤول) والإدارة تعتمده قبل التشغيل.`); }   // اعتماد العميل: بعد الموافقة على عرض السعر وقبل التشغيل
    const mine = comp.R.operations.filter(o => o.offer === full.offer && (!existing || o.code !== existing.code)).length;
    if (!existing && of_.trucks_needed && mine >= of_.trucks_needed) throw bad(`العرض ${of_.code} طلب ${of_.trucks_needed} شاحنة وتم فتح ${mine} عمليات بالفعل`);
    if (!existing && !full.status) out.status = full.status = 'جاري التنفيذ';   // أي عملية جديدة تبدأ من أول مرحلة مهما كان دور من سجّلها
    const act = ['جاري التنفيذ', 'تم التحميل', 'في الطريق']; const isAct = act.includes(full.status);
    const ex = existing ? comp.maps.ops.get(existing.code) : null;   // السجل الحالي بقيمه المحسوبة (المورد، الدفعات، التسوية)
    if (existing && existing.approval === AP.NO && 'status' in out && out.status !== existing.status) throw bad('العملية مرفوضة من الإدارة ولا تتحرك');
    if (isAct && comp.R.operations.some(o => o.truck === full.truck && act.includes(o.status) && (!existing || o.code !== existing.code))) throw bad(`الشاحنة ${full.truck} في عملية جارية أخرى`);
    const t = comp.maps.trk.get(full.truck), d = comp.maps.drv.get(full.driver);
    const moved = !existing || full.truck !== existing.truck || full.driver !== existing.driver;   // فحص الشاحنة والسائق عند الإنشاء أو التغيير فقط، لا عند كل تعديل
    if (moved) {
      if (existing && !act.includes(existing.status)) throw bad('لا يمكن تغيير الشاحنة أو السائق بعد انتهاء الرحلة');
      if (ex && t && t.supplier !== ex.supplier && (ex._slinked > 0 || ex._settled)) throw bad('النقلة عليها دفعات أو تسوية للمورد الحالي، ولا تُنقل لمورد آخر');
      const sp = t ? comp.maps.par.get(t.supplier) : null; if (sp && !AP.isApproved(sp)) throw bad(`مورد الشاحنة (${sp.code}) لسه مش معتمد من الإدارة`);
    }
    if (t && t.license_status === 'منتهي' && isAct && !existing) throw bad(`ترخيص الشاحنة ${t.code} منتهي`);
    if (d && d.license_status === 'منتهية' && isAct && !existing) throw bad(`رخصة السائق ${d.name} منتهية`);
    // من يحرّك الرحلة: البدء (تحميل / في الطريق) لمدير النظام أو السائق من تطبيقه. التسليم والقفل المالي للحسابات أو السائق. الإلغاء للإدارة.
    if ('status' in out && (!existing || out.status !== existing.status)) { const to = out.status, r = u.role;
      if (existing && ['تم التحميل', 'في الطريق'].includes(to) && r !== 'admin') throw forbid('بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط');
      if (existing && to === 'تم التسليم' && r !== 'accountant') throw forbid('تأكيد التسليم يتم من السائق في تطبيقه أو من الحسابات');
      if (to === 'مقفلة مالياً' && r !== 'accountant') throw forbid('القفل المالي للحسابات فقط');
      if (to === 'مقفلة مالياً' && ex && ex._periodic && (ex._rent_wait || ex._rent_due)) throw bad(ex._rent_wait ? 'على النقلة فاتورة إيجار بانتظار اعتماد الحسابات. تتعتمد أو تترفض قبل القفل المالي.' : 'فيه فترة إيجار انتهت ولسه ما اتفوترتش. سجّل فاتورتها قبل القفل المالي.');
      if (to === 'مقفلة مالياً' && ex && ex._qty_need && !('tons' in out)) throw bad(ex._qty_wait ? 'الكمية الفعلية بانتظار الاعتماد. تتعتمد أو تترفض قبل القفل المالي.' : 'الكمية الفعلية بعد التحميل لسه ما اتسجلتش واتعتمدت. سجّلها واعتمدها قبل القفل المالي.');
      if (existing && to === 'ملغاة' && !EX.isMgr(u)) throw forbid('إلغاء الرحلة للإدارة فقط');
      if (existing && to === 'جاري التنفيذ' && r !== 'admin') throw forbid('إرجاع الرحلة لأول مرحلة لمدير النظام فقط');
      if (!existing && to !== 'جاري التنفيذ') throw bad('العملية الجديدة تبدأ بحالة (جاري التنفيذ)'); }
    // الطلب اللي العميل بدأه من تطبيقه: العميل لازم يوافق على كل سيارة قبل بدء الرحلة. تغيير السيارة أو السائق يرجّعها لموافقته.
    const byClient = of_.source === 'تطبيق';
    if (!existing && byClient) out.client_ok = full.client_ok = 'بانتظار موافقة العميل';
    if (existing && existing.client_ok && (full.truck !== existing.truck || full.driver !== existing.driver)) { out.client_ok = full.client_ok = 'بانتظار موافقة العميل'; out.client_ok_at = null; out.client_ok_note = null; }
    if (full.client_ok && full.client_ok !== 'موافق' && 'status' in out && existing && out.status !== existing.status && !['جاري التنفيذ', 'ملغاة'].includes(out.status)) throw bad(full.client_ok === 'مرفوض' ? 'العميل رفض السيارة. غيّر السيارة أو السائق وابعتها لموافقته تاني.' : 'الرحلة مستنية موافقة العميل على السيارة ومش هتتحرك قبلها.');
    if (['تم التسليم', 'مقفلة مالياً'].includes(full.status) && !full.delivery_date) out.delivery_date = full.delivery_date = K.todayISO();
    if ('tons' in out && out.tons !== null && !(out.tons > 0)) throw bad('الوزن / العدد لازم يكون أكبر من صفر (أو سيبه فاضي لو النولون مبلغ مقطوع)');
    if ('qty_plan' in out && out.qty_plan !== null && !(out.qty_plan > 0)) throw bad('الكمية المتفق عليها لازم تكون أكبر من صفر');
    if (existing && K.calcBasis(full) && !nz(full.qty_plan)) throw bad(`الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc})`);
    if (full.s_calc && !K.calcBasis(full)) { out.s_calc = full.s_calc = null; }
    // الإيجار بفاتورة كل شهر: الكمية بتتسجل في فواتير الإيجار (مش في خانة الوزن)، والمورد بنفس الطريقة، والطريقة ما تتغيرش وعليها فواتير
    if (M.RENT_CALCS.includes(full.calc)) { if (full.calc === M.RENT_CALCS[1] && !full.bill_cycle) out.bill_cycle = full.bill_cycle = M.CYCLE_MONTH; } else if (full.bill_cycle) out.bill_cycle = full.bill_cycle = null;
    if (ex && ex._rent_all.some(b => !b._void && !b._no) && ((full.calc || '') !== (existing.calc || '') || !K.isPeriodic(full))) throw bad('على النقلة فواتير إيجار. الغِها أولاً قبل تغيير طريقة الحساب أو الفوترة.');
    if (K.isPeriodic(full)) { if (full.s_calc) out.s_calc = full.s_calc = null; if ('tons' in out && out.tons != null && (!existing || !sameNum(out.tons, existing.tons))) throw bad('النقلة دي إيجار بفاتورة كل شهر: الكمية بتتسجل في (فواتير الإيجار) على النقلة، مش في خانة الوزن.'); }   // حساب المورد المقطوع له معنى مع حساب العميل بالكمية فقط
    // الكمية الفعلية بعد التحميل (في الحساب بالكمية): اللي يسجلها غير صاحب الاعتماد تستنى اعتماد مدير التشغيل أو مدير الحسابات أو الإدارة، وما تدخلش الفاتورة قبلها
    if (K.calcBasis(full) && !K.isPeriodic(full) && 'tons' in out && (existing ? !sameNum(out.tons, existing.tons) : out.tons != null)) { const boss = qtyBoss(u, ex || full), who = u.name || u.username;
      if (ex && ex._qty_ok && K.calcBasis(existing) && !boss) throw forbid('الكمية الفعلية معتمدة. تعديلها لمدير التشغيل أو مدير الحسابات أو الإدارة.');
      Object.assign(out, out.tons == null ? { qty_review: null, qty_by: null, qty_at: null, qty_review_by: null, qty_review_at: null, qty_review_note: null } : { qty_review: boss ? M.QTY_OK : M.QTY_WAIT, qty_by: who, qty_at: D.now(), qty_review_by: boss ? who : null, qty_review_at: boss ? K.todayISO() : null, qty_review_note: null }); Object.assign(full, out); }
    // تصنيف العميل ونسبة الضريبة يتثبتوا على النقلة وقت إنشائها
    const cp = comp.maps.par.get(of_.client);
    if (!existing) { if (!full.c_class) out.c_class = full.c_class = K.classOf(cp) || null; if (full.c_vat_rate == null) out.c_vat_rate = full.c_vat_rate = +comp.S.vat_rate; }
    const tc = full.c_class || K.classOf(cp); const flex = K.FLEX_CLASSES.includes(tc);
    // ضريبة القيمة المضافة: اختيارية لكل العملاء، والحسابات هي اللي تأكدها بعد الفاتورة النهائية (الكمية الفعلية معتمدة). بتتحسب على إجمالي الفاتورة
    if ('c_vat' in out && (out.c_vat || '') !== ((existing && existing.c_vat) || '')) {
      if (out.c_vat === 'نعم') { if (full.c_rate == null || full.c_rate === '') throw bad('سجّل سعر العميل (النولون) قبل تأكيد الضريبة');
        if (K.calcBasis(full) && !K.isPeriodic(full) && !(ex && ex._qty_ok && !('tons' in out))) throw bad('الضريبة بتتأكد بعد الفاتورة النهائية: الكمية الفعلية بعد التحميل لازم تتسجل وتتعتمد الأول.');
        if (ex && ex._det_wait) throw bad('على النقلة عطلة بانتظار الاعتماد. تتعتمد أو تترفض قبل تأكيد الضريبة (الفاتورة النهائية).');
        out.c_vat_by = u.name || u.username; out.c_vat_at = existing ? K.todayISO() : full.start_date; }
      else { out.c_vat_by = out.c_vat === 'لا' ? (u.name || u.username) : null; out.c_vat_at = null; }
      Object.assign(full, out); }
    // العملات: ما تتغيرش وعلى النقلة فلوس (دفعات / عُهد / فواتير إيجار معتمدة). العمولة بعملة مختلفة عن حساب العميل = مبلغ مش نسبة
    { const cu = (r, k) => K.curOf(r && r[k]); const kOf = (r) => K.curOf((r && r.k_cur) || (r && r.c_cur));
      if (existing && (cu(full, 'c_cur') !== cu(existing, 'c_cur') || cu(full, 's_cur') !== cu(existing, 's_cur') || kOf(full) !== kOf(existing))) {
        if (ex && (ex._clinked > 0 || ex._klinked > 0 || ex._slinked > 0 || ex._others > 0)) throw bad('على النقلة دفعات مسجلة. الغِ قيود الدفعات أولاً قبل تغيير العملة.');
        if (ex && (nz(ex.c_custody) || nz(ex.s_custody))) throw bad('على النقلة عُهد سارية. الغِها أولاً قبل تغيير العملة.');
        if (ex && ex._bills.length) throw bad('على النقلة فواتير إيجار معتمدة. الغِها أولاً قبل تغيير العملة.'); }
      if (kOf(full) !== cu(full, 'c_cur') && nz(full.commission_pct)) throw bad('عملة العمولة غير عملة حساب العميل: اكتب العمولة مبلغ (مش نسبة من النولون).'); }
    const setsComm = (('commission' in out) && nz(out.commission)) || (('commission_pct' in out) && nz(out.commission_pct));
    if (setsComm && tc === 'شركة') throw bad('العميل (شركة): العمولة من ضمن النولون. اكتب النولون شامل العمولة وسيب خانات العمولة فاضية. العمولة المنفصلة للمقاول والمكتب والفرد.');
    if (existing && 'c_class' in out && tc === 'شركة' && (nz(full.commission) || nz(full.commission_pct))) throw bad('النقلة عليها عمولة منفصلة. شيل العمولة الأول قبل تحويل التصنيف إلى شركة.');
    if (nz(full.commission) && nz(full.commission_pct)) throw bad('اكتب العمولة مبلغ أو نسبة من النولون، مش الاتنين مع بعض');
    // الإلغاء بسبب، ولا إلغاء وعلى النقلة فلوس
    if (full.status === 'ملغاة' && (!existing || existing.status !== 'ملغاة')) {
      if (!String(full.cancel_reason || '').trim()) throw bad('اكتب سبب الإلغاء');
      if (ex && (ex._clinked > 0 || ex._slinked > 0 || ex._others > 0)) throw bad('فيه دفعات مسجلة على النقلة. الغِ قيود الدفعات أولاً من صفحة الحسابات.');
      if (ex && ex._settled) throw bad('النقلة معتمدة للصرف للمورد. الإدارة تلغي اعتماد التسوية أولاً.');
      if (ex && ex._rent_all.some(b => b._on || b._wait)) throw bad('على النقلة فواتير إيجار. الغِها أو ارفضها أولاً من (فواتير الإيجار).');
      if (ex && (nz(ex.c_custody) || nz(ex.s_custody))) throw bad('على النقلة عُهد سارية. الغِ العُهد أولاً من سجل العُهد.');
    }
    // بعد اعتماد التسوية حساب المورد يتقفل
    if (ex && ex._settled) {
      const LOCK = ['tons', 'qty_plan', 's_rate', 's_overnight', 's_det_rate', 'det_free_load', 'det_free_unload', 'det_free_load_s', 'det_free_unload_s', 's_road', 's_tip', 's_office'];
      if (['det_on', 'calc', 's_calc'].some(k => k in out && (out[k] || '') !== (existing[k] || ''))) throw bad('النقلة معتمدة للصرف وحساب المورد اتقفل. لو فيه تصحيح، الإدارة تلغي اعتماد التسوية أولاً.');
      if (LOCK.some(k => k in out && !sameNum(out[k], existing[k]))) throw bad('النقلة معتمدة للصرف وحساب المورد اتقفل. لو فيه تصحيح، الإدارة تلغي اعتماد التسوية أولاً.');
      if ('status' in out && !K.FIN_OP.has(out.status)) throw bad('النقلة معتمدة للصرف ولا ترجع لحالة قبل التسليم');
    }
    if (t && (!existing || full.truck !== existing.truck)) { out.supplier_snap = t.supplier || null; out.owner1_snap = t.owner1 || null; out.owner2_snap = t.owner2 || null; }   // تثبيت مورد وملاك الشاحنة على العملية
  }
  if (e === 'ledger') {
    if (existing && existing.void === 'نعم') throw bad('القيد ملغى ولا يُعدَّل');
    const p = comp.maps.par.get(full.party); const isCl = full.type === 'فاتورة عميل' || M.PAY_C.includes(full.type); const isInv = ['فاتورة عميل', 'فاتورة مورد'].includes(full.type); const isWht = M.WHT_TYPES.includes(full.type);
    // ضريبة المستحق اليدوي تتثبت عند التسجيل: الافتراضي للعميل الشركة أو الفرد فقط، وبدون ضريبة للمورد والمقاول والمكتب
    if (!existing && isInv && full.vat_rate == null) out.vat_rate = full.vat_rate = 0;   // الضريبة على المستحق اليدوي اختيارية لكل العملاء: بتتكتب نسبتها صراحةً لو مطلوبة
    if (!isInv && nz(full.vat_rate)) throw bad('الضريبة للمستحقات اليدوية فقط، وليست للدفعات');
    if (p && isCl && !p.type.startsWith('عميل')) throw bad('هذا النوع من الحركات للعملاء فقط'); if (p && !isCl && p.type.startsWith('عميل')) throw bad('هذا النوع من الحركات للموردين/البروكر/الملاك فقط');
    if (['تحصيل من عميل', 'سداد لمورد'].includes(full.type) && !full.method) throw bad('اختر طريقة الدفع');
    // الخصم الضريبي: المبلغ يتكتب، أو يتحسب من (المبلغ الخاضع × النسبة). قيد غير نقدي فمفيش طريقة دفع
    if (isWht) { if (full.method) throw bad('الخصم الضريبي قيد غير نقدي: سيب طريقة الدفع فاضية');
      if (nz(full.wht_rate) && !(+full.wht_rate > 0 && +full.wht_rate < 1)) throw bad('نسبة الخصم الضريبي: اكتب نسبة أقل من 100%');
      if (nz(full.wht_base) && !(+full.wht_base > 0)) throw bad('المبلغ الخاضع للخصم لازم يكون أكبر من صفر');
      if ((full.net == null || full.net === '') && nz(full.wht_base) && nz(full.wht_rate)) out.net = full.net = K.mul(full.wht_base, full.wht_rate);
      if (nz(full.wht_base) && +full.net > +full.wht_base) throw bad('مبلغ الخصم أكبر من المبلغ الخاضع له'); }
    else if (nz(full.wht_base) || nz(full.wht_rate)) throw bad('المبلغ الخاضع ونسبة الخصم لقيود الخصم الضريبي فقط');
    if (!(+full.net > 0)) throw bad('المبلغ لازم يكون أكبر من صفر (لتصحيح قيد: الغِه بسبب وسجّل قيد جديد)');
    if (full.operation && ['فاتورة عميل', 'فاتورة مورد'].includes(full.type) && !(existing && existing.merged)) { const o = comp.maps.ops.get(full.operation); if (o && (full.party === o.client || full.party === o.supplier)) throw bad('مستحق النقلة بيتحسب لوحده من بيانات العملية (النولون والإضافات والخصومات). سجّل هنا الدفعات فقط.'); }
    // العملة: الحركة المربوطة بنقلة بتاخد عملة حساب الطرف عليها (العميل: عملة حسابه أو عملة العمولة لو مختلفة. المورد: عملة حسابه). غير المربوطة: أي عملة من القائمة (الفاضي = جنيه)
    if (!existing && full.operation) { const o9 = comp.maps.ops.get(full.operation); if (o9) { const mine = isCl ? [o9.c_cur, ...(o9._kx ? [o9.k_cur] : [])] : full.party === o9.supplier ? [o9.s_cur] : null;
        if (mine) { if (!full.currency) { if (mine[0] !== M.BASE_CUR) out.currency = full.currency = mine[0]; } else if (!mine.includes(K.curOf(full.currency))) throw bad(`النقلة ${o9.code} حسابها مع الطرف ده بعملة (${mine.join(' / ')}). سجّل الحركة بنفس العملة.`); } } }
    if (full.operation) { const o = comp.maps.ops.get(full.operation); if (!o) throw bad('كود العملية غير موجود'); const cl = o.client, sp = o.supplier; if (isCl && full.party !== cl) throw bad(`العملية ${o.code} تخص العميل ${cl}`); if (!isCl && ![sp, o._o1, o._o2, o.broker].includes(full.party)) throw bad(`الطرف ${full.party} ليس من أطراف العملية ${o.code}`);
      if (!existing && o.status === 'ملغاة') throw bad(`العملية ${o.code} ملغاة ولا تُسجَّل عليها حركات`);
      // دفعات المورد على النقلة مسموحة من أول ما السيارة تتضاف (دفعة مقدمة / تحت الحساب / آخر دفعة): قبل اعتماد التسوية بتبان في كشفه رصيد مدين لحد ما فاتورته تتعتمد
      if (full.offer && full.offer !== o.offer) throw bad(`النقلة ${o.code} تبع أمر الشغل ${o.offer || '—'} مش ${full.offer}`);
      if (!full.offer && o.offer) out.offer = full.offer = o.offer; }
    // الدفعة على أمر الشغل كله: للعميل صاحب الأمر، أو لمورد/مالك على نقلة من نقلاته
    if (full.offer && (!existing || full.offer !== existing.offer)) { const f = comp.maps.off.get(full.offer); if (!f) throw bad('كود أمر الشغل غير موجود');
      if (!full.operation && f.status !== 'تم الاتفاق') throw bad(`العرض ${f.code} مش أمر شغل (حالته ${f.status || '—'})`);
      if (isCl && full.party !== f.client) throw bad(`أمر الشغل ${f.code} يخص العميل ${f.client}`);
      if (!isCl && !full.operation && !comp.R.operations.some(o => o.offer === f.code && [o.supplier, o._o1, o._o2, o.broker].includes(full.party))) throw bad(`الطرف ${full.party} مش على أي نقلة في أمر الشغل ${f.code}. ضيف السيارة الأول، وبعدها سجّل الدفعة.`);
      if (!existing && !full.operation && isCl && !full.currency && f.currency !== M.BASE_CUR) out.currency = full.currency = f.currency; }
  }
  if (e === 'projects' && !existing) out.created_by_name = u.name || u.username;
  EX.rules(e, out, full, existing, u, bad, forbid);
  CLM.rules(e, out, full, existing, u, bad, forbid, comp);
  require('./rent').rules(e, out, full, existing, u, bad, forbid, comp);
  require('./tax').rules(e, out, full, existing, u, bad, forbid, comp);
  // ---- موافقة الإدارة ----
  if (!existing) AP.stampNew(e, out, u, opts.source);
  if (e === 'offers') {
    // العميل الجديد مش شرط لاعتماد العرض: اعتماده بعد الموافقة على عرض السعر وقبل التشغيل (بياناته الكاملة بتتطلب عند التشغيل مش التسعير)
    const apv = 'approval' in out ? out.approval : (existing ? existing.approval : null);
    if (full.status === 'تم الاتفاق' && (!existing || existing.status !== 'تم الاتفاق') && apv === AP.PENDING) throw bad('العرض لسه مستني موافقة الإدارة. بعد الموافقة يتحول لأمر شغل.');
  }
  if (e === 'operations' && existing && !AP.isApproved(existing) && 'status' in out && !['جاري التنفيذ', 'ملغاة'].includes(out.status) && out.status !== existing.status) throw bad(existing.approval === AP.NO ? 'العملية مرفوضة من الإدارة' : 'العملية لسه مستنية موافقة الإدارة، ومش هتتحرك قبلها');
  return { out, full, after };
}

// سجل التفاوض على سعر العرض (لا يُعدَّل ولا يُمسح)
function logPrice(offer, x, u) { D.db.prepare('INSERT INTO offer_prices(offer,price,side,channel,reason,final,by,by_name,at) VALUES(?,?,?,?,?,?,?,?,?)').run(offer, x.price, x.side, x.channel || null, x.reason || null, x.final ? 1 : 0, u.username, u.name || u.username, D.now()); PL.add(PL.CLI, x.side, offer, { price: x.price, via: x.channel, by: u.name || u.username, final: x.final }); D.bump(); }
// لوحة التحكم بعد حذف ما لا يراه دور المستخدم (تستخدمها الصفحة والمساعد)
function dashboardFor(u) {
  // كل قسم يشوف أرقام شغله فقط
  const d = K.dashboard(SC.top(u) ? null : SC.scopedR(u)); if (!SC.top(u)) delete d.employees; if (!EX.isFin(u)) delete d.expenses; if (!canSeeFin(u)) { delete d.finance; delete d.top_balances; delete d.payment_methods; if (d.crm) delete d.crm.pipeline_value; }
  if (u.role === 'sales' && d.finance) { const fx = (d.finance.fx || []).map(x => ({ cur: x.cur, sales: x.sales, receivable: x.receivable })).filter(x => x.sales || x.receivable); d.finance = Object.fromEntries(['sales', 'invoiced_clients', 'receivable', 'overdue_clients', 'client_credits', 'over_credit', 'warn_credit'].filter(k => k in d.finance).map(k => [k, d.finance[k]])); d.finance.fx = fx; }   // السيلز: جانب العميل فقط، بالجنيه وبكل عملة
  const rl = M.entities.leads.read.includes(u.role), ri = M.entities.interactions.read.includes(u.role);
  if (!ri && !rl) delete d.crm; else if (!rl) { d.crm = { idle_clients: d.crm.idle_clients, followups: d.crm.followups.filter(x => x.kind === 'عميل'), overdue: d.crm.followups.filter(x => x.kind === 'عميل' && x.status === 'متأخرة').length, today: d.crm.followups.filter(x => x.kind === 'عميل' && x.status === 'اليوم').length }; }
  return d;
}

// ---------- routes ----------
async function api(req, res, url) {
  const p = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean).map(decodeURIComponent); const method = req.method;
  const ip = clientIp(req);
  if (p[0] === 'health') return send(res, 200, { ok: true });
  if (p[0] === 'sheet-export' && method === 'GET') { if (X.throttled()) throw new HttpErr(429, 'محاولات كثيرة'); if (!X.keyOk(req.headers['x-sync-key'])) { X.noteFail(); throw new HttpErr(401, 'مفتاح الربط غير صحيح'); } return send(res, 200, X.build()); }
  if (await require('./backup').publicRoute({ req, res, p, method, send, readBody, HttpErr, ip })) return;   // النسخة الاحتياطية لجوجل درايف: التوثيق بمفتاح النسخ فقط
  if (await require('./site').publicRoute({ req, res, p, method, send, readBody, ip })) return;
  if (await require('./intlprice').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, ip })) return;   // أسعار النقل الدولي من الشيت + الحجز من الموقع   // أرقام الموقع الحقيقية + عدّاد الاستخدام
  if (p[0] === 'public' && method === 'GET') { const S = D.getSettings(); return send(res, 200, { company_name: S.company_name, brand_name: S.brand_name || S.company_name, emergency_whatsapp: S.emergency_whatsapp || '', company_address: S.company_address || '', company_phone: S.company_phone || '', company_hours: S.company_hours || '', google_client_id: S.google_client_id || '', truck_types: (S.lists && S.lists.truck_types) || [], signup_docs: OB.DEFAULT_DOCS }); }
  if (await TR.publicRoute({ req, res, p, method, send, readBody, ip })) return;   // صفحة السائق: الرابط نفسه هو المفتاح
  if (method !== 'GET' && req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
  if (await OB.publicRoute({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession })) return;   // إنشاء حساب / دخول بجوجل
  // ---- حاسبة التسعير الاسترشادي بالشرائح: عامة قبل الدخول، وكاملة بتفاصيلها للموظفين اللي بيشوفوا الأسعار ----
  if (p[0] === 'pricing') {
    const cfg = PR.get(); const usr = getUser(req); const staff = !!usr && !usr.must_change && ![PT.ROLE, DR.ROLE, OB.ROLE, AG.ROLE].includes(usr.role) && canSeeFin(usr);
    if (p[1] === 'options' && method === 'GET') return send(res, 200, PR.publicOptions(cfg));
    if (p[1] === 'quote' && method === 'POST') {
      if (!staff) { if (!cfg.enabled || !cfg.public_on) throw nf('الحاسبة غير متاحة حالياً'); if (TR.tooMany('quote|' + ip, 40)) throw new HttpErr(429, 'محاولات كثيرة، انتظر دقيقة'); }
      const b = await readBody(req, staff ? 200000 : 5000); const use = staff && EX.isMgr(usr) && b.draft ? PR.clean(b.draft, bad) : cfg;   // الإدارة تجرّب الشرائح قبل الحفظ
      const q = PR.quote(use, b, bad); return send(res, 200, staff ? q : PR.publicQuote(cfg, q));
    }
    if (!usr) throw new HttpErr(401, 'سجّل الدخول'); if (!staff) throw forbid();
    if (!p[1] && method === 'GET') return send(res, 200, { config: cfg, places: PR.placeNames(cfg), round_steps: PR.ROUND_STEPS, can_edit: EX.isMgr(usr) });
    if (!p[1] && method === 'PUT') { if (!EX.isMgr(usr)) throw forbid('تعديل التسعير للإدارة فقط'); const c = PR.clean(await readBody(req, 200000), bad); D.setSetting('pricing', c); D.audit(usr.username, 'pricing', 'settings', '', { tiers: c.tiers, weight_tiers: c.weight_tiers, fuel: c.fuel, public_on: c.public_on, enabled: c.enabled }); return send(res, 200, { ok: true }); }
    if (p[1] === 'reset' && method === 'POST') { if (!EX.isMgr(usr)) throw forbid('تعديل التسعير للإدارة فقط'); return send(res, 200, { config: PR.defaults() }); }
    throw nf();
  }
  if (p[0] === 'login' && method === 'POST') {
    const b = await readBody(req); const raw = String(b.username || '').trim().toLowerCase().slice(0, 120); const un = OB.phoneNorm(raw) || raw;   // رقم الموبايل يُقبل بأي صيغة
    if (throttled(ip, un)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
    const u = D.db.prepare('SELECT * FROM users WHERE username=?').get(un);
    if (!u || !u.hash || !D.checkPw(String(b.password || ''), u.salt, u.hash)) { noteFail(ip, un); throw new HttpErr(401, 'اسم المستخدم أو كلمة المرور غير صحيحة'); }
    if (!u.active) throw new HttpErr(403, OB.loginBlockReason(u) || PT.loginBlockReason(u) || 'الحساب معطّل. تواصل مع الشركة.');
    if (EX.FEATURES.twofa && u.totp_enabled) { if (!b.code) return send(res, 401, { error: 'أدخل كود التحقق من تطبيق الأكواد', need2fa: true }); if (!EX.check2fa(u, b.code)) { noteFail(ip, un); return send(res, 401, { error: 'كود التحقق غير صحيح', need2fa: true }); } }
    fails.delete(ip + '|' + un); D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id); D.audit(u.username, 'login', 'users', u.username);
    return send(res, 200, { ok: true }, { 'Set-Cookie': newSession(u.id) });
  }
  const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول');
  if (p[0] === 'logout' && method === 'POST') { D.db.prepare('DELETE FROM sessions WHERE token=?').run(u.token); return send(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' }); }
  if (p[0] === 'meta') return send(res, 200, metaFor(u));
  if (u.must_change && p[0] !== 'password') return send(res, 403, { error: 'لازم تغيّر كلمة المرور المؤقتة أولاً', must_change: true });
  if (p[0] === 'prefs' && method === 'PUT') { const b = await readBody(req); const cur = prefsOf(u); for (const [k, ok] of Object.entries(PREFS)) if (k in b) { if (!ok.includes(b[k])) throw bad('قيمة غير صحيحة'); cur[k] = b[k]; } D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(cur), u.id); return send(res, 200, { ok: true, prefs: cur }); }
  if (await NT.route({ req, res, p, method, u, send, readBody, bad, nf })) return;   // الإشعارات لكل أنواع الحسابات
  if (u.role === PT.ROLE && !['password', 'portal'].includes(p[0])) throw forbid();   // حساب الطرف لا يصل إلا لمسارات البوابة
  if (u.role === DR.ROLE && !['password', 'driver'].includes(p[0])) throw forbid();   // حساب السائق لا يصل إلا لتطبيق السائق
  if (u.role === OB.ROLE && !['password', 'me'].includes(p[0])) throw forbid();       // حساب تحت المراجعة: بياناته ومستنداته فقط
  if (u.role === AG.ROLE && !['password', 'agent'].includes(p[0])) throw forbid();    // وكيل ديزل: صفحته بس
  const ctx = { req, res, url, p, method, u, send, readBody, bad, forbid, nf, prepare };
  if (await PT.route(ctx)) return;
  if (await DR.route(ctx)) return;
  if (await OB.route(ctx)) return;
  if (await AG.route(ctx)) return;
  if (await AP.route(ctx)) return;
  if (EX.FEATURES.twofa && D.getSettings().require_2fa && !u.totp_enabled && !['2fa', 'password'].includes(p[0])) return send(res, 403, { error: 'لازم تفعّل التحقق بخطوتين أولاً', must2fa: true });
  if (p[0] === 'sheet-key') { if (u.role !== 'admin') throw forbid(); if (method === 'POST') { const k = X.rotateKey(); D.audit(u.username, 'sheet_key_rotate', 'settings', ''); return send(res, 200, { key: k }); } return send(res, 200, { key: X.getKey(true) }); }
  if (p[0] === 'dashboard') return send(res, 200, dashboardFor(u));
  // ---- عدّادات القائمة الجانبية في طلب واحد: السيرفر يعدّ من السجلات اللي المستخدم يراها، بدل ما المتصفح يحمّل كل القوائم مع كل تنقل ----
  if (p[0] === 'pills' && method === 'GET') {
    const c = K.computeAll(); const E = M.entities; const can = (e) => !!E[e] && E[e].read.includes(u.role); const rows = (e) => can(e) ? c.R[e].filter(r => EX.canSeeRow(e, r, u)) : null; const out = {};
    const boss = SC.moneyBoss(u), appr = SC.approves(u), mgr = EX.isMgr(u), apOps = !!(appr && (appr.all || appr.operations)); const cnt = (e, f) => { const l = rows(e); return l ? l.filter(f).length : null; }; const put = (k, v) => { if (v != null) out[k] = v; };
    put('supplier_change_requests', cnt('supplier_change_requests', r => r.status === 'قيد المراجعة'));
    put('tasks', cnt('tasks', x => (!!u.employee && x.assignee === u.employee && ['جديدة', 'قيد التنفيذ'].includes(x.status)) || (x.status === 'بانتظار الاعتماد' && (mgr || (x.created_by === u.username && x.assignee !== u.employee)))));
    if (appr) out.approvals = AP.count(u);
    if (SC.top(u) || u.lead || u.hr_officer) { const n = HR.pendingCount(u); if (n) out.leaves = n; }   // طلبات إجازة مستنية موافقته
    if (QT.caps(u)) out.quotes = QT.count(u);
    if (can('offers') && can('operations') && E.operations.create.includes(u.role)) { const by = new Map(); for (const o of rows('operations')) by.set(o.offer, (by.get(o.offer) || 0) + 1);
      out.workorders = rows('offers').filter(f => f.status === 'تم الاتفاق' && (f.approval || 'معتمد') === 'معتمد' && (+f.trucks_needed > 0 ? +f.trucks_needed : 1) > Math.max(by.get(f.code) || 0, +f.ops_count || 0)).length; }
    if (boss) put('custody', cnt('custody', x => x.state === 'بانتظار الاعتماد'));
    if (can('operations') && (boss || apOps)) { const ops = rows('operations'); out.operations = (boss ? ops.filter(o => o.settle_status === 'جاهز للتسوية').length : 0) + (apOps ? ops.filter(o => o.det_status === 'بانتظار الاعتماد').length : 0) + ops.filter(o => o._qty_wait).length; }
    if (can('rent_bills')) { const n = (boss ? cnt('rent_bills', x => x.state === M.RB_WAIT) : 0) + (E.rent_bills.create.includes(u.role) && can('operations') ? rows('operations').filter(o => o.rent_status === M.RENT_DUE).length : 0); put('rent_bills', n); }
    if (boss) { put('expenses', cnt('expenses', x => x.status === 'بانتظار الاعتماد')); put('shortages', cnt('shortages', x => x.status === 'بانتظار القرار')); }
    if (mgr) put('incidents', cnt('incidents', x => !['تم الحل', 'مغلق بدون حل'].includes(x.status)));
    return send(res, 200, out);
  }
  if (p[0] === 'statement' && p[1]) { if (!M.FINANCE.includes(u.role) && u.role !== 'sales') throw forbid(); if (!SC.seeCode('parties', p[1], u)) throw nf('الطرف غير موجود'); const s = K.statement(p[1], url.searchParams.get('cur')); if (!s) throw nf('الطرف غير موجود'); return send(res, 200, s); }
  if (p[0] === 'password' && method === 'POST') { const b = await readBody(req); const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); if (!row.hash) throw bad('حسابك بيدخل بجوجل ومالوش كلمة مرور'); if (!D.checkPw(String(b.old || ''), row.salt, row.hash)) throw bad('كلمة المرور الحالية غير صحيحة'); if (String(b.new || '').length < 8) throw bad('كلمة المرور الجديدة 8 أحرف على الأقل'); if (String(b.new) === String(b.old)) throw bad('كلمة المرور الجديدة لازم تكون مختلفة عن الحالية'); const h = D.hashPw(b.new); D.db.prepare('UPDATE users SET salt=?,hash=?,must_change=0 WHERE id=?').run(h.salt, h.hash, u.id); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u.token); D.audit(u.username, 'password', 'users', u.username); return send(res, 200, { ok: true }); }

  // ---- admin: users / settings / audit ----
  if (p[0] === 'users') {
    if (u.role !== 'admin') throw forbid();
    if (method === 'GET') return send(res, 200, D.db.prepare("SELECT id,username,name,role,active,employee,hr_officer,totp_enabled,created_at FROM users WHERE role NOT IN ('portal','driver','applicant','agent') ORDER BY id").all());
    const b = await readBody(req);
    if (method === 'POST') { const un = String(b.username || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw bad('اسم المستخدم: حروف إنجليزية وأرقام فقط (3-30)'); if (!M.ROLES[b.role]) throw bad('الدور غير صحيح'); if (String(b.password || '').length < 8) throw bad('كلمة المرور 8 أحرف على الأقل'); if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(un)) throw bad('اسم المستخدم موجود'); const h = D.hashPw(b.password); if (b.employee && !D.getRow('employees', b.employee)) throw bad('كود الموظف غير موجود'); const ins = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,employee,hr_officer,created_at) VALUES(?,?,?,?,?,?,?,?)').run(un, b.name || un, b.role, h.salt, h.hash, b.employee || null, b.hr_officer ? 1 : 0, D.now()); const emp = b.employee || HR.ensureEmployee(D.db.prepare('SELECT * FROM users WHERE id=?').get(Number(ins.lastInsertRowid)), u.username); D.audit(u.username, 'create', 'users', un, { employee: emp, hr_officer: !!b.hr_officer }); return send(res, 200, { ok: true, employee: emp }); }
    if (method === 'PUT' && p[1]) { const t = D.db.prepare("SELECT * FROM users WHERE id=? AND role NOT IN ('portal','driver','applicant','agent')").get(+p[1]); if (!t) throw nf(); if ('employee' in b && b.employee && !D.getRow('employees', b.employee)) throw bad('كود الموظف غير موجود'); if (b.role && !M.ROLES[b.role]) throw bad('الدور غير صحيح'); if (t.id === u.id && (b.active === 0 || (b.role && b.role !== 'admin'))) throw bad('لا يمكنك تعطيل نفسك أو تغيير دورك'); D.db.prepare('UPDATE users SET name=?,role=?,active=?,employee=?,hr_officer=? WHERE id=?').run(b.name ?? t.name, b.role ?? t.role, b.active === undefined ? t.active : (b.active ? 1 : 0), 'employee' in b ? (b.employee || null) : t.employee, 'hr_officer' in b ? (b.hr_officer ? 1 : 0) : (t.hr_officer ? 1 : 0), t.id); if (b.password) { if (String(b.password).length < 8) throw bad('كلمة المرور 8 أحرف على الأقل'); const h = D.hashPw(b.password); D.db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(h.salt, h.hash, t.id); D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); } if (b.active === 0) D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); if (b.reset_2fa) D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL WHERE id=?').run(t.id); D.bump(); D.audit(u.username, 'update', 'users', t.username, { role: b.role, active: b.active, pw: !!b.password, employee: b.employee, hr_officer: 'hr_officer' in b ? !!b.hr_officer : undefined, reset_2fa: !!b.reset_2fa }); return send(res, 200, { ok: true }); }
    throw nf();
  }
  if (p[0] === 'settings' && method === 'PUT') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid(); const b = await readBody(req);
    const numIn = (raw) => (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) && Number.isFinite(+raw) ? +raw : NaN;   // الخانة الفارغة ليست صفراً
    if ('vat_rate' in b) { const v = numIn(b.vat_rate); if (!(v >= 0 && v < 1)) throw bad('نسبة الضريبة: اكتب رقم بين 0 و 1 (مثال 0.14). الخانة لا تُترك فارغة.'); D.setSetting('vat_rate', v); }
    for (const k of ['wht_client_rate', 'wht_supplier_rate']) if (k in b) { const v = numIn(b[k]); if (!(v >= 0 && v < 1)) throw bad('نسبة الخصم الضريبي: اكتب رقم بين 0 و 1 (مثال 0.03 يعني 3%)'); D.setSetting(k, v); }
    if ('alert_days' in b) { const v = Math.trunc(numIn(b.alert_days)); if (!(v >= 0 && v <= 365)) throw bad('أيام التنبيه 0-365'); D.setSetting('alert_days', v); }
    if ('idle_days' in b) { const v = Math.trunc(numIn(b.idle_days)); if (!(v >= 1 && v <= 365)) throw bad('أيام الخمول 1-365'); D.setSetting('idle_days', v); }
    if ('credit_warn' in b) { const v = numIn(b.credit_warn); if (!(v > 0 && v <= 1)) throw bad('حد التحذير بين 0 و 1'); D.setSetting('credit_warn', v); }
    if ('quote_commission_pct' in b) { const v = numIn(b.quote_commission_pct); if (!(v >= 0 && v <= 1)) throw bad('عمولة ديزل على عروض الموردين: اكتب نسبة بين 0 و 1 (مثال 0.1 يعني 10%)'); D.setSetting('quote_commission_pct', v); }
    if ('quote_cancel_minutes' in b) { const v = Math.trunc(numIn(b.quote_cancel_minutes)); if (!(v >= 0 && v <= 1440)) throw bad('مهلة انسحاب المورد بالدقايق من 0 إلى 1440'); D.setSetting('quote_cancel_minutes', v); }
    if ('company_name' in b) D.setSetting('company_name', String(b.company_name).slice(0, 120));
    for (const k of ['company_address', 'company_phone', 'company_tax_id', 'company_cr', 'company_hours']) if (k in b) D.setSetting(k, String(b[k] || '').trim().slice(0, 200));
    for (const k of ['waybill_terms', 'agreement_terms']) if (k in b) D.setSetting(k, String(b[k] || '').replace(/\r/g, '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 4000));
    if ('brand_name' in b) { const bn = String(b.brand_name || '').trim().slice(0, 40); if (!bn) throw bad('اسم الموقع لا يكون فارغاً'); D.setSetting('brand_name', bn); }
    if ('emergency_whatsapp' in b) { const w = EX.waNumber(b.emergency_whatsapp); if (w === null) throw bad('رقم واتساب الطوارئ غير صحيح. اكتبه بالأرقام فقط، مثال: 01012345678'); D.setSetting('emergency_whatsapp', w); }
    if ('google_client_id' in b) { if (u.role !== 'admin') throw forbid('إعداد الدخول بجوجل لمدير النظام فقط'); const g = String(b.google_client_id || '').trim(); if (g && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(g)) throw bad('معرّف جوجل غير صحيح. لازم ينتهي بـ .apps.googleusercontent.com'); D.setSetting('google_client_id', g); }
    if ('require_2fa' in b && EX.FEATURES.twofa) { if (u.role !== 'admin') throw forbid(); D.setSetting('require_2fa', !!b.require_2fa); }
    if (b.lists) { const cur = D.getSettings().lists; for (const k of Object.keys(M.DEFAULT_LISTS)) if (Array.isArray(b.lists[k])) { const v = [...new Set(b.lists[k].map(x => String(x).trim()).filter(Boolean))]; if (!v.length) throw bad('القائمة لا تكون فارغة'); if (k === 'currencies' && v[0] !== M.BASE_CUR) { const i = v.indexOf(M.BASE_CUR); if (i > 0) v.splice(i, 1); v.unshift(M.BASE_CUR); } cur[k] = v; } D.setSetting('lists', cur); }
    D.audit(u.username, 'settings', 'settings', '', b); return send(res, 200, { ok: true });
  }
  if (p[0] === 'audit') { const q = url.searchParams; if (u.role !== 'admin' && !(q.get('code') && EX.isMgr(u) && M.entities[q.get('entity')] && M.entities[q.get('entity')].read.includes(u.role))) throw forbid('سجل التدقيق لمدير النظام فقط'); const rows = q.get('code') ? D.db.prepare('SELECT * FROM audit WHERE entity=? AND code=? ORDER BY id DESC LIMIT 200').all(q.get('entity'), q.get('code')) : D.db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 300').all(); return send(res, 200, rows); }

  // ---- المرحلة 1: مرفقات / مهام / مصروفات / صفحة الطرف ----
  if (await EX.route({ req, res, url, p, method, u, send, readBody, HttpErr, bad, forbid, nf, visibleRow, canSeeFin })) return;
  if (await CLM.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, canSeeFin })) return;
  if (await require('./rating').route({ res, url, p, method, u, send, forbid, nf })) return;        // تقييم القوة والالتزام
  if (await require('./analysis').route({ res, p, method, u, send, forbid })) return;                  // تحليل الأسعار والأرباح
  if (await QT.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./workorder').route({ res, p, method, u, send, forbid, nf })) return;            // حساب أمر الشغل + تقرير الربحية للإدارة
  if (await PL.route({ req, res, url, p, method, u, send, forbid, nf })) return;
  if (await SQ.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // عروض الأسعار للعملاء (المبيعات)
  if (await require('./site').route({ res, p, method, u, send, forbid })) return;   // استخدام الموقع العام (للإدارة)
  if (await require('./activity').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // نشاطات وتذكيرات الفرص والمهام
  if (await HR.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // شؤون الموظفين: الراتب والمؤثرات والترحيل والحضور والإجازات
  if (await require('./journal').route({ res, url, p, method, u, send, forbid })) return;
  if (await require('./statements').route({ res, url, p, method, u, send, forbid })) return;   // القوائم المالية
  if (await require('./tax').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./backup').route({ req, res, url, p, method, u, send, forbid })) return;
  if (await require('./rent').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, visibleRow })) return;
  if (await AS.route({ res, url, p, method, u, send, nf, canSeeFin })) return;   // المساعد الداخلي: بحث / أسئلة جاهزة / دليل خطوات
  if (await TR.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // التتبع المباشر على الخريطة

  // ---- supplier change requests (custom) ----
  if (p[0] === 'supplier_change_requests') {
    const def = M.entities.supplier_change_requests; if (!def.read.includes(u.role)) throw forbid();
    if (method === 'GET') return send(res, 200, K.computeAll().R.supplier_change_requests.filter(r => EX.canSeeRow('supplier_change_requests', r, u)).map(r => visibleRow('supplier_change_requests', r, u)));
    if (method === 'POST' && !p[1]) {
      if (!def.create.includes(u.role)) throw forbid(); const b = await readBody(req); const c = K.computeAll(); const t = c.maps.trk.get(b.truck); if (!t) throw bad('الشاحنة غير موجودة');
      const ns = c.maps.par.get(b.new_supplier); if (!ns || ns.type !== 'مورد') throw bad('المورد الجديد غير صحيح'); if (!AP.isApproved(ns)) throw bad('المورد الجديد لسه مش معتمد من الإدارة'); if (ns.code === t.supplier) throw bad('هذا هو المورد الحالي بالفعل'); if (!String(b.reason || '').trim()) throw bad('اكتب سبب التغيير');
      if (c.R.supplier_change_requests.some(r => r.truck === t.code && r.status === 'قيد المراجعة')) throw bad('يوجد طلب قيد المراجعة لهذه الشاحنة بالفعل');
      const code = D.insert('supplier_change_requests', { truck: t.code, new_supplier: ns.code, reason: b.reason.trim(), status: 'قيد المراجعة', requested_by: u.name || u.username, old_supplier: t.supplier }, u.username); return send(res, 200, { code });
    }
    if (method === 'POST' && p[1] && ['approve', 'reject'].includes(p[2])) {
      if (!(['admin', 'executive'].includes(u.role) || (u.role === 'data' && u.lead))) throw forbid('الموافقة للإدارة ومدير الموردين والأسطول'); const c = K.computeAll(); const r = c.R.supplier_change_requests.find(x => x.code === p[1]); if (!r) throw nf(); if (r.status !== 'قيد المراجعة') throw bad('تم البت في الطلب بالفعل');
      D.tx(() => { if (p[2] === 'approve') { const t = c.maps.trk.get(r.truck); const ns = c.maps.par.get(r.new_supplier); if (!ns || !AP.isApproved(ns)) throw bad('المورد الجديد غير معتمد من الإدارة'); const act = c.R.operations.filter(o => o.truck === r.truck && ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)); if (act.length) throw bad(`الشاحنة في عملية جارية (${act[0].code})، أنهِها أولاً`); D.update('trucks', r.truck, { supplier: r.new_supplier }, u.username); D.audit(u.username, 'supplier_change', 'trucks', r.truck, { from: t.supplier, to: r.new_supplier, request: r.code }); }
        D.update('supplier_change_requests', r.code, { status: p[2] === 'approve' ? 'موافق عليه' : 'مرفوض', decided_by: u.name || u.username, decided_at: K.todayISO() }, u.username); });
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- CRM: تحويل عميل محتمل إلى عميل ----
  if (p[0] === 'leads' && p[1] && p[2] === 'convert' && method === 'POST') {
    if (!M.entities.leads.update.includes(u.role) || !M.entities.parties.create.includes(u.role)) throw forbid();
    const b = await readBody(req); if (!['عميل مباشر', 'عميل باطن'].includes(b.type)) throw bad('اختر نوع العميل (مباشر أو باطن)');
    const ex = D.getRow('leads', p[1]); if (!ex || !SC.seeRow('leads', ex, u)) throw nf(); if (ex.client) throw bad(`تم تحويله بالفعل إلى ${ex.client}`); if (ex.stage === 'مفقودة') throw bad('هذا العميل المحتمل مصنّف (مفقودة)، غيّر المرحلة أولاً');
    const code = leadToClient(ex, b.type, u);
    return send(res, 200, { code });
  }

  // ---- سجل التفاوض على سعر العرض ----
  if (p[0] === 'offers' && p[1] && p[2] === 'prices') {
    const def = M.entities.offers; if (!def.read.includes(u.role) || !canSeeFin(u)) throw forbid(); const of_ = D.getRow('offers', p[1]); if (!of_ || !SC.seeRow('offers', of_, u)) throw nf('العرض غير موجود');
    if (method === 'GET') return send(res, 200, D.db.prepare('SELECT id,price,side,channel,reason,final,by_name,at FROM offer_prices WHERE offer=? ORDER BY id').all(of_.code));
    if (method === 'POST') {   // رد العميل بسعر مقابل: يتسجل في السجل ولا يغيّر سعر العرض
      if (!def.update.includes(u.role)) throw forbid(); const b = await readBody(req); const price = coerce({ t: 'money', l: 'السعر' }, b.price); if (!(price > 0)) throw bad('اكتب السعر اللي طلبه العميل');
      const channel = b.channel ? String(b.channel) : null; if (channel && !M.FIXED.contact_types.includes(channel)) throw bad('وسيلة التواصل غير صحيحة');
      D.tx(() => { logPrice(of_.code, { price, side: 'رد العميل', channel, reason: String(b.reason || '').trim().slice(0, 300) }, u); D.audit(u.username, 'price_counter', 'offers', of_.code, { price, channel }); });
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- مراحل الرحلة (Timeline): أحداث الرحلة من سجل التدقيق، من غير مبالغ — لأي حد يقدر يشوف العمليات ----
  if (p[0] === 'operations' && p[1] && p[2] === 'events' && method === 'GET') {
    if (!M.entities.operations.read.includes(u.role)) throw forbid(); const o = D.getRow('operations', p[1]); if (!o || !SC.seeRow('operations', o, u)) throw nf('العملية غير موجودة');
    const names = new Map(D.db.prepare('SELECT username, name FROM users').all().map(r => [r.username, r.name || r.username]));
    const like = '%"operation":"' + o.code.replace(/[%_"]/g, '') + '"%';
    const rows = D.db.prepare("SELECT at, user, action, entity, code, detail FROM audit WHERE (entity='operations' AND code=?) OR (entity IN ('custody','shortages','incidents') AND detail LIKE ?) ORDER BY id").all(o.code, like);
    const ST = { 'تم التحميل': 'load', 'في الطريق': 'road', 'تم التسليم': 'deliver', 'مقفلة مالياً': 'close', 'ملغاة': 'cancel', 'جاري التنفيذ': 'start' }; const out = [];
    for (const r of rows) { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {} const ev = (kind, text) => out.push({ at: r.at, by: names.get(r.user) || r.user, kind, text });
      if (r.entity === 'operations') {
        if (r.action === 'create') ev('open', 'فتح الرحلة');
        else if (r.action === 'update') { if (d.status) ev(ST[d.status] || 'status', 'الحالة: ' + d.status); if (d.truck || d.driver) ev('swap', d.truck && d.driver ? 'تغيير الشاحنة والسائق' : d.truck ? 'تغيير الشاحنة' : 'تغيير السائق'); if (d.trailer_code) ev('swap', 'تغيير المقطورة'); if (d.qty_review && d.tons != null) ev('doc', 'تسجيل الكمية الفعلية بعد التحميل: ' + d.tons); }
        else if (r.action === 'quantity_approve') ev('ok', 'اعتماد الكمية الفعلية' + (d.qty != null ? ': ' + d.qty + (d.unit ? ' ' + d.unit : '') : '')); else if (r.action === 'quantity_reject') ev('bad', 'رفض الكمية الفعلية');
        else if (r.action === 'approval_approve') ev('ok', 'موافقة الإدارة'); else if (r.action === 'approval_reject') ev('bad', 'رفض الإدارة');
        else if (/^client_tr/.test(r.action)) ev(/reject/.test(r.action) ? 'bad' : 'ok', /reject/.test(r.action) ? 'العميل رفض السيارة' : 'العميل وافق على السيارة');
        else if (r.action === 'attach') ev(d.kind === K.POD_KIND ? 'pod' : 'doc', (d.kind === K.POD_KIND ? 'رفع إثبات التسليم' : 'رفع مستند') + (d.kind && d.kind !== K.POD_KIND ? ': ' + d.kind : ''));
        else if (r.action === 'settle') ev('settle', 'اعتماد تسوية المورد'); else if (r.action === 'unsettle') ev('bad', 'إلغاء اعتماد التسوية');
        else if (r.action === 'track_link_create' || r.action === 'track_link_renew') ev('track', 'إنشاء رابط التتبع للسائق'); else if (r.action === 'track_link_stop') ev('track', 'إيقاف رابط التتبع');
      } else if (r.action === 'create') ev(r.entity === 'custody' ? 'custody' : r.entity === 'shortages' ? 'short' : 'incident', r.entity === 'custody' ? 'تسجيل عهدة' : r.entity === 'shortages' ? 'بلاغ عجز' : 'تسجيل نزاع / حادث');
      else if (/^shortage_(approve|reject|void)$/.test(r.action)) ev('short', { shortage_approve: 'اعتماد قرار العجز', shortage_reject: 'رفض بلاغ العجز', shortage_void: 'إلغاء قرار العجز' }[r.action]);
      else if (r.action === 'void' && r.entity === 'custody') ev('custody', 'إلغاء عهدة');
      else if (r.action === 'custody_approve') ev('custody', 'الحسابات اعتمدت العهدة'); else if (r.action === 'custody_reject') ev('custody', 'الحسابات رفضت العهدة'); }
    const tp = D.db.prepare('SELECT MIN(ts) a, MAX(ts) b, COUNT(*) n FROM track_points WHERE operation=?').get(o.code);
    if (tp && tp.n) { out.push({ at: new Date(tp.a).toISOString(), by: '', kind: 'track', text: 'أول موقع من السائق' }); if (tp.n > 1) out.push({ at: new Date(tp.b).toISOString(), by: '', kind: 'track', text: 'آخر موقع من السائق' }); }
    out.sort((a, b) => String(a.at).localeCompare(String(b.at))); return send(res, 200, out);
  }

  // ---- العطلات: الأوبريشن يسجل أيام الانتظار في التحميل والتعتيق، ومدير التشغيل (أو الإدارة) يعتمد. بعد الاعتماد تدخل حساب العميل والمورد ----
  //   POST /api/operations/<code>/detention            { load_days, unload_days, note }
  //   POST /api/operations/<code>/detention/approve    |  /reject { note }
  if (p[0] === 'operations' && p[1] && p[2] === 'detention' && method === 'POST') {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة'); const b = await readBody(req); const who = u.name || u.username; const boss = SC.canApprove(u, 'operations', o);
    if (!AP.isApproved(o)) throw bad(`النقلة ${o.code} لسه مستنية موافقة الإدارة`); if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`); if (o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو فيه تصحيح.`);
    if (o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. الإدارة تلغي اعتماد التسوية أولاً.`);
    const tellParties = (dc, dsp) => { const body = (days) => `اتسجّل ${days} يوم عطلة على الرحلة ${o.code} (${o.from_place || ''} ← ${o.to_place || ''}).`; if (dc > 0) NT.safe(() => NT.notify(NT.party(o.client), { title: 'عطلة على رحلتك', body: body(dc), url: '/client/#/shipment/' + o.code, tag: 'det-' + o.code })); if (dsp > 0) NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'عطلة على رحلتك', body: body(dsp), url: '/supplier/#/shipment/' + o.code, tag: 'det-' + o.code })); };
    if (!p[3]) {
      if (!['admin', 'executive', 'operations'].includes(u.role)) throw forbid('تسجيل العطلات للتشغيل والإدارة');
      if (o._det_on && !boss) throw forbid('العطلة معتمدة. مدير التشغيل هو اللي يعدّلها أو يلغيها.');
      const day = (v, l) => { const s = String(v ?? '').trim(); if (s === '') return 0; const n = Number(s); if (!Number.isFinite(n) || n < 0 || n > 60 || Math.round(n * 2) !== n * 2) throw bad(`${l}: اكتب عدد الأيام (صفر إلى 60، ويُقبل نصف يوم)`); return n; };
      const ld = day(b.load_days, 'أيام الانتظار في التحميل'), ud = day(b.unload_days, 'أيام الانتظار في التعتيق'); const note = String(b.note || '').trim().slice(0, 300); const none = ld === 0 && ud === 0;
      if (none && !o.det_status) throw bad('اكتب أيام الانتظار في التحميل أو التعتيق');
      const dd = K.detDays(o, ld, ud), ds = K.detDays(o, ld, ud, 's');
      const patch = none ? { det_load_days: null, det_unload_days: null, det_note: null, det_review: null, det_by: null, det_at: null, det_review_by: null, det_review_at: null, det_review_note: null }
        : { det_load_days: ld, det_unload_days: ud, det_note: note || null, det_by: who, det_at: D.now(), det_review: boss ? M.DET_OK : M.DET_WAIT, det_review_by: boss ? who : null, det_review_at: boss ? K.todayISO() : null, det_review_note: null };
      D.tx(() => { D.update('operations', o.code, patch, u.username); D.audit(u.username, none ? 'detention_clear' : 'detention', 'operations', o.code, none ? null : { load_days: ld, unload_days: ud, days: dd.total, days_supplier: ds.total, status: patch.det_review }); });
      if (!none && !boss) NT.safe(() => NT.notify(NT.staffExact(['ops_mgr', 'admin', 'executive']), { title: 'عطلة بانتظار الاعتماد', body: `${who} سجّل ${dd.total} يوم عطلة محتسب على النقلة ${o.code}. اعتمدها أو ارفضها.`, url: '/staff/#/operations/' + o.code, tag: 'det-' + o.code }));
      if (!none && boss) tellParties(dd.total, ds.total);
      return send(res, 200, { ok: true, status: patch.det_review, days: none ? 0 : dd.total });
    }
    if (['approve', 'reject'].includes(p[3])) {
      if (!boss) throw forbid('اعتماد العطلات لمدير التشغيل والإدارة'); if (!o._det_wait) throw bad('مفيش عطلة بانتظار الاعتماد على النقلة دي');
      const note = String(b.note || '').trim().slice(0, 300); if (p[3] === 'reject' && !note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.update('operations', o.code, { det_review: p[3] === 'approve' ? M.DET_OK : M.DET_NO, det_review_by: who, det_review_at: K.todayISO(), det_review_note: p[3] === 'reject' ? note : null }, u.username); D.audit(u.username, 'detention_' + p[3], 'operations', o.code, { days: o.det_days, note: note || undefined }); });
      const row = D.db.prepare('SELECT id FROM users WHERE active=1 AND (name=? OR username=?)').get(o.det_by || '', o.det_by || ''); if (row && row.id !== u.id) NT.safe(() => NT.notify([row.id], { title: p[3] === 'approve' ? 'العطلة اتعتمدت' : 'العطلة اترفضت', body: p[3] === 'approve' ? `عطلة النقلة ${o.code} (${o.det_days} يوم) اتعتمدت ودخلت الحساب.` : `عطلة النقلة ${o.code}: ${note}`, url: '/staff/#/operations/' + o.code, tag: 'det-' + o.code }));
      if (p[3] === 'approve') tellParties(o.det_days, o.det_days_s);
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- الكمية الفعلية بعد التحميل: التسجيل من خانة (الوزن / العدد الفعلي) على النقلة، والاعتماد أو الرفض هنا ----
  //   POST /api/operations/<code>/quantity/approve  |  /reject { note }
  if (p[0] === 'operations' && p[1] && p[2] === 'quantity' && ['approve', 'reject'].includes(p[3]) && method === 'POST') {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة'); const b = await readBody(req); const who = u.name || u.username; const ok = p[3] === 'approve';
    if (!qtyBoss(u, o)) throw forbid('اعتماد الكمية الفعلية لمدير التشغيل أو مدير الحسابات أو الإدارة'); if (!o._qty_wait) throw bad('مفيش كمية بانتظار الاعتماد على النقلة دي');
    if (o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. الإدارة تلغي اعتماد التسوية أولاً.`);
    const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب الرفض'); const unit = K.calcUnit(o);
    D.tx(() => { D.update('operations', o.code, { qty_review: ok ? M.QTY_OK : M.QTY_NO, qty_review_by: who, qty_review_at: K.todayISO(), qty_review_note: ok ? null : note }, u.username); D.audit(u.username, 'quantity_' + p[3], 'operations', o.code, { qty: o.tons, unit, plan: o.qty_plan ?? undefined, note: note || undefined }); });
    const row = D.db.prepare('SELECT id FROM users WHERE active=1 AND (name=? OR username=?)').get(o.qty_by || '', o.qty_by || ''); if (row && row.id !== u.id) NT.safe(() => NT.notify([row.id], { title: ok ? 'الكمية الفعلية اتعتمدت' : 'الكمية الفعلية اترفضت', body: ok ? `كمية النقلة ${o.code} (${o.tons} ${unit}) اتعتمدت ودخلت الحساب.` : `كمية النقلة ${o.code}: ${note}`, url: '/staff/#/operations/' + o.code, tag: 'qty-' + o.code }));
    if (ok) { const body = `الكمية الفعلية بعد التحميل على الرحلة ${o.code} (${o.from_place || ''} ← ${o.to_place || ''}): ${o.tons} ${unit}.`; NT.safe(() => NT.notify(NT.party(o.client), { title: 'الكمية الفعلية لرحلتك', body, url: '/client/#/shipment/' + o.code, tag: 'qty-' + o.code })); NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'الكمية الفعلية لرحلتك', body, url: '/supplier/#/shipment/' + o.code, tag: 'qty-' + o.code })); }
    return send(res, 200, { ok: true });
  }

  // ---- تسوية المورد: اعتماد النقلة للصرف (الحسابات)، وإلغاء الاعتماد (الإدارة) ----
  if (p[0] === 'operations' && p[1] && ['settle', 'unsettle'].includes(p[2]) && method === 'POST') {
    const o = K.computeAll().maps.ops.get(p[1]); if (!o) throw nf('العملية غير موجودة'); const b = await readBody(req);
    if (p[2] === 'settle') {
      if (!SC.moneyBoss(u)) throw forbid('اعتماد التسوية لمدير الحسابات ومدير النظام فقط');
      if (o._periodic) throw bad('النقلة دي إيجار بفاتورة كل شهر: مستحق المورد بيدخل رصيده مع اعتماد كل فاتورة إيجار، ومفيش تسوية واحدة للنقلة.');
      if (o._settled) throw bad('النقلة معتمدة للصرف بالفعل'); if (!o._due) throw bad('النقلة ملغاة أو لسه مش معتمدة من الإدارة');
      if (o._det_wait) throw bad('على النقلة عطلة بانتظار اعتماد مدير التشغيل. تتعتمد أو تترفض قبل التسوية.');
      if (o._qty_wait) throw bad('الكمية الفعلية بعد التحميل بانتظار الاعتماد. تتعتمد أو تترفض قبل التسوية.');
      if (o.settle_status !== K.ST.ready) throw bad(`لا يمكن اعتماد التسوية الآن: ${o.settle_status}. المطلوب: تسليم الرحلة + نولون المورد + رفع إثبات التسليم${K.calcBasis(o) ? ' + اعتماد الكمية الفعلية بعد التحميل' : ''}.`);
      D.tx(() => { D.update('operations', o.code, { settled: 'نعم', settled_by: u.name || u.username, settled_at: K.todayISO() }, u.username); D.audit(u.username, 'settle', 'operations', o.code, { supplier: o.supplier, amount: o.sinv }); });
      return send(res, 200, { ok: true, amount: o.sinv });
    }
    if (u.role !== 'admin') throw forbid('إلغاء اعتماد التسوية لمدير النظام فقط'); if (!o._settled) throw bad('النقلة غير معتمدة للصرف');
    const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب إلغاء اعتماد التسوية');
    if (o._slinked > 0) throw bad('فيه دفعات مسجلة للمورد على النقلة. الغِ قيودها أولاً من صفحة الحسابات.');
    D.tx(() => { D.update('operations', o.code, { settled: null, settled_by: null, settled_at: null }, u.username); D.audit(u.username, 'unsettle', 'operations', o.code, { reason }); });
    return send(res, 200, { ok: true });
  }

  // ---- إلغاء قيد مالي: القيد لا يُحذف، يُلغى بسبب ويفضل في السجل ----
  if (p[0] === 'ledger' && p[1] && p[2] === 'void' && method === 'POST') {
    if (!SC.moneyBoss(u)) throw forbid('إلغاء القيد لمدير الحسابات ومدير النظام فقط'); const r = D.getRow('ledger', p[1]); if (!r) throw nf('القيد غير موجود'); if (r.void === 'نعم') throw bad('القيد ملغى بالفعل');
    const b = await readBody(req); const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (reason.length < 3) throw bad('اكتب سبب إلغاء القيد');
    D.tx(() => { D.update('ledger', r.code, { void: 'نعم', void_reason: reason, void_by: u.name || u.username, void_at: K.todayISO() }, u.username); D.audit(u.username, 'void', 'ledger', r.code, { reason, type: r.type, party: r.party, net: r.net }); });
    return send(res, 200, { ok: true });
  }

  // ---- الأرشيف: السجل المؤرشف بيختفي من القوايم (ويتشاف من زرار الأرشيف)، لمدير النظام والمديرين ----
  if (p[0] === 'archive' && method === 'POST') { const b = await readBody(req); const ae = M.entities[b.e]; const code = String(b.code || '');
    if (!ae || ae.custom || !ae.read.includes(u.role)) throw forbid(); if (u.role !== 'admin' && !EX.isMgr(u)) throw forbid('الأرشفة لمدير النظام والمديرين بس'); if (!D.getRow(b.e, code)) throw nf();
    if (b.on === false) D.db.prepare('DELETE FROM archived WHERE ref_e=? AND ref_code=?').run(b.e, code); else D.db.prepare('INSERT OR REPLACE INTO archived(ref_e,ref_code,at,by) VALUES(?,?,?,?)').run(b.e, code, new Date().toISOString(), u.name || u.username);
    D.audit(u.username, b.on === false ? 'unarchive' : 'archive', b.e, code, {}); D.bump(); return send(res, 200, { ok: true }), true; }
  // ---- generic CRUD ----
  const e = p[0]; const def = M.entities[e]; if (!def || def.custom) throw nf('مسار غير موجود'); if (!def.read.includes(u.role)) throw forbid();
  const comp = K.computeAll();
  const hideRow = (r) => !EX.canSeeRow(e, r, u);
  const arch = new Set(D.db.prepare('SELECT ref_code c FROM archived WHERE ref_e=?').all(e).map(x => x.c)); const withArch = (r, v) => (arch.has(r.code) ? Object.assign(v, { _arch: 1 }) : v);   // _arch: السجل مؤرشف
  if (method === 'GET' && !p[1]) return send(res, 200, comp.R[e].filter(r => !hideRow(r)).map(r => withArch(r, visibleRow(e, r, u))));
  if (method === 'GET' && p[1]) { const r = comp.R[e].find(x => x.code === p[1]); if (!r || hideRow(r)) throw nf(); return send(res, 200, withArch(r, visibleRow(e, r, u))); }
  if (method === 'POST' && p[1] === 'import') {
    if (!def.create.includes(u.role) || def.system) throw forbid(); const b = await readBody(req, 10e6); const rows = Array.isArray(b.rows) ? b.rows : []; if (!rows.length || rows.length > 3000) throw bad('الملف فارغ أو أكبر من 3000 صف');
    const report = { created: 0, errors: [] }; const dry = !!b.dry;
    D.tx(() => { rows.forEach((row, i) => { try { const { out, after } = prepare(e, row, u, null); if (!dry) { const c = D.insert(e, out, u.username); if (after) after(c); } report.created++; } catch (err) { if (!(err instanceof HttpErr)) throw err; report.errors.push({ row: i + 2, msg: err.message }); } }); if (dry || report.errors.length) { /* rollback by throwing */ throw Object.assign(new Error('rollback'), { report }); } });
    return send(res, 200, report);
  }
  if (method === 'POST') {
    if (!def.create.includes(u.role) || def.system) throw forbid(); const b = await readBody(req); const { out, full, after } = prepare(e, b, u, null);
    const ntl = e === 'trucks' ? newTrailerFor(b, u, full) : null;
    const code = D.tx(() => { if (ntl) out.trailer = D.insert('trailers', ntl, u.username); const c = D.insert(e, out, u.username); if (after) after(c); if (ntl) D.audit(u.username, 'trailer_new', 'trailers', out.trailer, { truck: c, plate: ntl.plate }); return c; });
    if (ntl) return send(res, 200, { code, trailer: out.trailer });
    if (e === 'operations' && out.qty_review === M.QTY_WAIT) qtyAsk(u, code, out.tons, K.calcUnit(full));
    if (e === 'rent_bills') { if (out.review === M.RB_WAIT) NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']), { title: 'فاتورة إيجار بانتظار الاعتماد', body: `${u.name || u.username} سجّل فاتورة إيجار على النقلة ${out.operation} عن الفترة ${out.from_date} ← ${out.to_date}. اعتمدها أو ارفضها.`, url: '/staff/#/rent_bills/' + code, tag: code })); else { const o = K.computeAll().maps.ops.get(out.operation); if (o) require('./rent').announce(o, Object.assign({ code }, out)); } }
    if (e === 'custody' && out.review === K.CU_WAIT) NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']), { title: 'عهدة بانتظار الاعتماد', body: `${u.name || u.username} سجّل عهدة ${out.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(out.operation); return o9 ? (out.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} على النقلة ${out.operation}. اعتمدها أو ارفضها.`, url: '/staff/#/custody/' + code, tag: code }));
    return send(res, 200, { code });
  }
  if (method === 'PUT' && p[1]) {
    if (!def.update.includes(u.role)) throw forbid(); const ex = D.getRow(e, p[1]); if (!ex || hideRow(ex)) throw nf(); const b = await readBody(req);
    let conv = null; if (e === 'leads' && b.stage === 'تم الفوز' && !ex.client) { if (!M.entities.parties.create.includes(u.role)) throw forbid('تحويل العميل المحتمل لعميل محتاج صلاحية تسجيل العملاء'); if (ex.stage === 'مفقودة' && !('stage' in b)) throw bad('غيّر المرحلة أولاً'); conv = ['عميل مباشر', 'عميل باطن'].includes(b.client_type) ? b.client_type : 'عميل مباشر'; delete b.stage; }   // التحويل لعميل تلقائي لما المرحلة تبقى (تم الفوز)
    delete b.client_type; const { out, after } = prepare(e, b, u, ex);
    const patch = {}; for (const k of Object.keys(out)) if (String(ex[k] ?? '') !== String(out[k] ?? '')) patch[k] = out[k];
    let ntl = null; if (e === 'trucks' && b.new_trailer) { if (ex.trailer && !('trailer' in patch)) throw bad('القاطرة مربوطة بمقطورة بالفعل. افصلها الأول وبعدين ضيف المقطورة الجديدة.'); ntl = newTrailerFor(b, u, Object.assign({}, ex, out)); }
    D.tx(() => { if (ntl) { patch.trailer = D.insert('trailers', ntl, u.username); D.audit(u.username, 'trailer_new', 'trailers', patch.trailer, { truck: p[1], plate: ntl.plate }); } if (Object.keys(patch).length) { D.update(e, p[1], patch, u.username); } if (after) after(p[1]); });
    if (e === 'operations' && patch.qty_review === M.QTY_WAIT) qtyAsk(u, p[1], out.tons, K.calcUnit(Object.assign({}, ex, out)));
    if (conv) { const c = leadToClient(D.getRow('leads', p[1]), conv, u); return send(res, 200, { ok: true, changed: Object.keys(patch).concat('stage'), client: c }); }
    return send(res, 200, { ok: true, changed: Object.keys(patch) });
  }
  if (method === 'DELETE' && p[1]) {
    // السجلات المالية والتشغيلية لا تُحذف: تُلغى بسبب وتفضل في السجل
    if (e === 'ledger') throw bad('القيود المالية لا تُحذف. استخدم (إلغاء القيد) مع كتابة السبب، والقيد يفضل ظاهر في السجل.');
    if (e === 'operations') throw bad('العمليات لا تُحذف. غيّر الحالة إلى (ملغاة) مع كتابة سبب الإلغاء.');
    if (!def.del.includes(u.role)) throw forbid('الحذف لمدير النظام فقط'); const ex = D.getRow(e, p[1]); if (!ex) throw nf();
    if (e === 'expenses' && ex.status === 'معتمد') throw bad('المصروف المعتمد لا يُحذف. استخدم (إلغاء المصروف) مع كتابة السبب.');
    if (e === 'offers' && D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE offer=?').get(p[1]).c) throw bad('لا يمكن حذف طلب عليه عروض أسعار موردين. غيّر حالته إلى (ملغي) بدلاً من الحذف.');
    if (e === 'parties' && D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE supplier=?').get(p[1]).c) throw bad('لا يمكن الحذف: المورد عليه عروض أسعار مسجّلة. غيّر الحالة إلى غير نشط بدلاً من الحذف.');
    if (e === 'parties') { const n = D.db.prepare('SELECT COUNT(*) c FROM operations WHERE supplier_snap=? OR owner1_snap=? OR owner2_snap=?').get(p[1], p[1], p[1]).c; if (n) throw bad(`لا يمكن الحذف: الطرف مورد أو مالك في ${n} عملية. غيّر الحالة إلى غير نشط بدلاً من الحذف.`); }
    for (const [oe, od] of Object.entries(M.entities)) for (const f of od.fields) if (f.ref === e && !f.computed) { const n = D.db.prepare(`SELECT COUNT(*) c FROM "${oe}" WHERE "${f.k}"=?`).get(p[1]).c; if (n) throw bad(`لا يمكن الحذف: مرتبط بـ ${n} سجل في (${od.title}). غيّر الحالة إلى غير نشط بدلاً من الحذف.`); }
    D.tx(() => { D.remove(e, p[1], u.username); if (e === 'offers') D.db.prepare('DELETE FROM offer_prices WHERE offer=?').run(p[1]); }); EX.removeAttachmentsFor(e, p[1]); return send(res, 200, { ok: true });
  }
  throw nf();
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };
// أربعة تطبيقات تُثبَّت كلٌّ بأيقونته من مسارها: /client/ و /supplier/ و /driver/ و /staff/ (نفس الواجهة، تتكيف حسب الحساب)
const APPS = { client: 'العملاء', supplier: 'الموردين', driver: 'السائقين', staff: 'الموظفين', agent: 'الوكلاء' };
const brand = () => { const S0 = D.getSettings(); return String(S0.brand_name || '').trim() || String(S0.company_name || '').trim().split(/\s+/)[0] || 'النظام'; };
function manifest(app) {
  return { id: `/${app}/`, name: `${brand()} — ${APPS[app]}`, short_name: `${brand()} ${APPS[app]}`, start_url: `/${app}/`, scope: `/${app}/`, display: 'standalone', orientation: 'portrait', dir: 'rtl', lang: 'ar', background_color: '#F3F8FA', theme_color: '#0B2240',
    icons: [{ src: `/icons/${app}-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: `/icons/${app}-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: `/icons/${app}-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
}
const SEC = (driver) => ({ 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': driver ? 'no-referrer' : 'strict-origin-when-cross-origin', 'Permissions-Policy': 'geolocation=(self)',
  // الخريطة تحمّل صورها من OpenStreetMap، وزر الدخول بجوجل يحمَّل من accounts.google.com
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org" });
function serveStatic(req, res, url) {
  const pth = url.pathname; const seg = pth.split('/')[1];
  if (SEO.redirect(req, res, url)) return;   // الموقع العام على الدومين الأساسي (diziel.app) بعد ما يتوصّل
  if (SEO.handle(req, res, url, SEC)) return;   // صفحات الموقع العامة لمحركات البحث + robots.txt و sitemap.xml و llms.txt
  if (pth === '/' || pth === '/index.html') { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'] })); return res.end(SEO.homeHtml(SEO.baseOf(req), fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'))); }
  const mf = pth.match(/^\/app-manifest\/([a-z]+)\.json$/); if (mf && APPS[mf[1]]) { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'application/manifest+json; charset=utf-8' })); return res.end(JSON.stringify(manifest(mf[1]))); }
  if (APPS[seg] && pth === '/' + seg) { res.writeHead(302, { Location: `/${seg}/` }); return res.end(); }
  const app = APPS[seg] && pth === `/${seg}/` ? seg : null;
  if (app) {   // واجهة التطبيق بعنوانه وأيقونته
    const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replace('<!--manifest-->', `<link rel="manifest" href="/app-manifest/${app}.json">`).replace(/\/icons\/site-/g, `/icons/${app}-`).replace(/<title>[^<]*<\/title>/, `<title>${esc(brand())} — ${APPS[app]}</title>`).replace('<meta name="theme-color"', '<meta name="robots" content="noindex">\n<meta name="theme-color"');
    res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'] })); return res.end(html);
  }
  if (pth === '/apps' || pth === '/apps/' || pth === '/apps.html') { res.writeHead(301, { Location: 'https://play.google.com/store/apps/details?id=com.diziel.app' }); return res.end(); }   // تطبيق واحد على جوجل بلاي للكل؛ الموظفين بيثبّتوا الويب اب من جوا النظام
  const driver = /^\/t\/[A-Za-z0-9_-]{24,64}$/.test(pth);   // صفحة السائق: نفس الملف لكل الروابط
  let f = driver ? '/track.html' : pth === '/' ? '/index.html' : pth; const full = path.normalize(path.join(PUB, f));
  if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  const longLived = url.searchParams.has('v') && /\.(js|css)$/.test(f) ? 'public, max-age=31536000, immutable' : /^\/(vendor|fonts|icons)\//.test(f) ? 'public, max-age=604800' : null;   // ملف برقم نسخة: يتخزن في المتصفح سنة. خطوط وأيقونات ومكتبة الخريطة: أسبوع
  res.writeHead(200, Object.assign(SEC(driver), { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' }, longLived ? { 'Cache-Control': longLived } : {}, f === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}));
  fs.createReadStream(full).pipe(res);
}
// تحويل عميل محتمل لعميل: عميل جديد بنفس البيانات، والعروض والتواصل والتعليقات بتتنقل له
function leadToClient(ex, type, u) {
  return D.tx(() => {
      const np = { name: ex.name, type: type, phone: ex.phone, contact: ex.contact, address: ex.address, reg_date: K.todayISO(), status: 'نشط', sales_emp: ex.sales_emp, notes: ex.notes }; AP.stampNew('parties', np, u); ID.canonize('parties', np); ID.check('parties', np, null, K.computeAll(), bad, { skip: { leads: ex.code } });
      const c = D.insert('parties', np, u.username);
      D.update('leads', ex.code, { client: c, stage: 'تم الفوز' }, u.username);
      D.db.prepare('UPDATE sales_quotes SET client=? WHERE lead=? AND client IS NULL').run(c, ex.code);   // عروض الأسعار (المبيعات) بتنتقل للعميل الجديد
      const offs = D.db.prepare('UPDATE offers SET client=? WHERE lead=? AND client IS NULL').run(c, ex.code).changes;   // عروض الفرصة بتتنقل للعميل الجديد
      D.db.prepare("UPDATE comments SET ref_e='parties', ref_code=? WHERE ref_e='leads' AND ref_code=?").run(c, ex.code);
      const moved = D.db.prepare('UPDATE interactions SET party=?, lead=NULL WHERE lead=?').run(c, ex.code).changes; D.bump(); D.audit(u.username, 'lead_convert', 'leads', ex.code, { client: c, interactions_moved: moved, offers_moved: offs });
      return c;
    });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try { if (url.pathname.startsWith('/api/')) await api(req, res, url); else serveStatic(req, res, url); }
  catch (err) {
    if (err && err.report) return send(res, 200, err.report);
    if (err instanceof HttpErr) return send(res, err.status, { error: err.message });
    if (err && /UNIQUE/.test(String(err.message))) return send(res, 400, { error: 'القيمة مكررة' });
    console.error(err); send(res, 500, { error: 'خطأ داخلي في الخادم' });
  }
});
if (require.main === module) {
  const pw = D.ensureAdmin(); require('./hr').backfill();   // كل مستخدم ليه موظف
  if (pw) console.log(`\n=== تم إنشاء مستخدم admin ===\nكلمة المرور: ${pw}\n(غيّرها بعد أول دخول)\n`);
  server.listen(PORT, () => console.log(`Server on :${PORT}  data=${D.DATA_DIR}`));
  D.backup(); setInterval(() => D.backup(), 24 * 3600 * 1000).unref(); require('./activity').start();   // تذكيرات النشاطات كل دقيقة
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { server };
