'use strict';
// مستندات كل طرف (طلب المالك 27 نوفمبر 2026): كل واحد يشوف مستنداته، ومستندات الأطراف المعنية بشغله.
//   العميل:        على رحلاته: رخصة قيادة السواق، ترخيص وصور العربية والمقطورة، بوليصة الشحن وإثبات التسليم وصور الشحنة ومصروفات الطريق.
//                  (بطاقة الرقم القومي للسواق ما بتظهرش للعميل: بيانات شخصية)
//   صاحب العربية: كل مستندات عربياته ومقطوراته وسواقينه، ومستندات الشحنة على رحلاته.
//   السواق:        مستنداته هو، وترخيص وصور العربية والمقطورة على رحلاته، ومستندات الشحنة على رحلاته.
//   الكل:          مستندات ملفه هو (الطرف).   الإدارة: كل شيء من نظام الموظفين كما هي.
//   GET /api/portal/docs  و  GET /api/driver/docs          القائمة متجمّعة
//   GET /api/portal/docs/:id/file  و  /api/driver/docs/:id/file   الملف نفسه بعد التحقق من الصلاحية
const D = require('./db'); const K = require('./compute'); const DQ = require('./docreqs'); const AP = require('./approve'); const EX = require('./extras');

const KIND = { license: 'ترخيص', dl: 'رخصة قيادة', id: 'بطاقة / سجل تجاري', waybill: 'بوليصة شحن', pod: 'إثبات تسليم (POD)', invoice: 'إيصال / فاتورة', photo: 'صورة', road: 'مصروفات طريق', other: 'أخرى' };
const SHIPMENT_KINDS = [KIND.waybill, KIND.pod, KIND.photo, KIND.road];    // مستندات الشحنة التي تظهر لأطراف الرحلة (من غير فواتير الأسعار)
const VEHICLE_KINDS = [KIND.license, KIND.photo];                          // العربية والمقطورة للعميل والسواق
const SENSITIVE_DRIVER = ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'];   // مستندات السواق الحساسة: للسواق نفسه وللإدارة فقط، لا لصاحب العربية ولا العميل
const DRIVER_FOR_CLIENT = [KIND.dl];                                       // السواق للعميل: رخصة القيادة بس

const rows = (entity, codes) => { const c = [...new Set(codes.filter(Boolean))]; if (!c.length) return []; return D.db.prepare(`SELECT id, entity, ref_code, kind, name, size, note, created_at, issued_at, expires_at, uploaded_by, review_state FROM attachments WHERE entity=? AND ref_code IN (${c.map(() => '?').join(',')}) ORDER BY id DESC`).all(entity, ...c); };
const only = (list, kinds) => kinds ? list.filter(a => kinds.includes(a.kind)) : list;

// CLIENT-DOCS-GATE: الطرف بيرفع مستنده على ملفه هو، وكان النوع بيتسجل «أخرى» دايمًا —
// فمستند الهوية اللي بيرفعه العميل بنفسه مكانش بيسدّ بوابة الطلب. دلوقتي بيختار نوعه من قايمة مسموحة.
// نفس التلات أنواع اللي بوابة الطلب في reqquote.js بتقبلها — عشان اللي بيرفعه العميل يفتح البوابة
const SELF_KINDS = [KIND.id, 'بطاقة الرقم القومي', 'السجل التجاري', KIND.other];
function selfDocKind(b) {
  // UI-159 (قرار محمد ٢٥ ديسمبر): النوع كان نص حر — «رخصه» أو «رخصة» مش بتتطابق مع أنواع البوابة فالمستند مايتحسبش.
  //   بنوحّد النص العربي ونحوّله لنوع قياسي واحد قبل ما نقرر «أخرى».
  const DN = require('./docnorm');
  const k = String((b && b.kind) || '').trim();
  // CLIENT-DOC-TYPES: أنواع العميل المعتمدة (بطاقة المسؤول · سجل · ضريبية · رخصة تشغيل · مستند آخر) بتعدي زي ما هي.
  if (require('./docreqs').isClientKind(k)) return k;
  const c = DN.canon(k, b && b.note, b && b.name);
  if (require('./docreqs').isClientKind(c)) return c;
  if (c && SELF_KINDS.includes(c)) return c;
  if (c === DN.T.VEH) return KIND.license;
  if (c === DN.T.DL) return KIND.dl;
  if (c === DN.T.INS) return DN.T.INS;
  if (c === DN.T.WAY) return KIND.waybill;
  if (c === DN.T.POD) return KIND.pod;
  if (c === DN.T.ROAD) return KIND.road;
  return SELF_KINDS.includes(k) ? k : KIND.other;
}
// مستند الطرف (signup) الذي نُقل كـ«أخرى» وعنوانه في الملاحظة: نعرف نوعه من العنوان
const looksLike = (a, words) => words.some(w => String(a.note || '').includes(w) || String(a.name || '').includes(w));
// UI-159: التطابق بقى بتوحيد النص العربي — «رخصه» = «رخصة» = «ترخيص»، و«رخصه قياده» = «رخصة قيادة»
const isDriverLicense = (a) => a.kind === KIND.dl || require('./docnorm').canon(a.kind, a.note, a.name) === require('./docnorm').T.DL;
const isVehicleLicense = (a) => a.kind === KIND.license || require('./docnorm').canon(a.kind, a.note, a.name) === require('./docnorm').T.VEH;

function tripsOf(c, who) {   // الرحلات المعتمدة التي هذا الطرف جزء منها
  const ops = c.R.operations.filter(o => AP.isApproved(o) && o.status !== 'ملغاة');
  if (who.kind === 'client') return ops.filter(o => o.client === who.code);
  if (who.kind === 'supplier') return ops.filter(o => o.supplier === who.code);
  if (who.kind === 'owner') return ops.filter(o => o._o1 === who.code || o._o2 === who.code);
  if (who.kind === 'driver') return ops.filter(o => o.driver === who.code);
  if (who.kind === 'agent') return ops.filter(o => o.agent === who.code);   // 2026-12-30: رحلات الوكيل — بند (ب) من أمر main
  return [];
}

// القائمة كلها: [{ id, group, kind, name, note, at, size }] مع اسم المجموعة التي ستظهر في التطبيق
// اسم المكان من جدول الأماكن (الكود PL-xxx لو لقاه، وإلا القيمة زي ما هي)
const placeNm = (v) => { const x = String(v || '').trim(); if (!x) return ''; try { const r = D.db.prepare('SELECT name FROM places WHERE code=?').get(x); return (r && r.name) ? String(r.name) : x; } catch (e) { return x; } };
function listFor(who) {
  const c = K.computeAll(); const out = []; const seen = new Set();
  const push = (group, list, filter) => { for (const a of list) { if (filter && !filter(a)) continue; if (seen.has(a.id)) continue; seen.add(a.id); out.push({ id: a.id, group, kind: a.kind || KIND.other, name: a.name, note: a.note || '', at: a.created_at, size: a.size || null, entity: a.entity || null, ref_code: a.ref_code || null }); } };   // 2026-12-15: العارض يحتاج السجل المرجعي حتى يطبق المصفوفة على القائمة
  const trips = tripsOf(c, who);
  // ملفي أنا
  if (who.kind === 'driver') push('مستنداتي', rows('drivers', [who.code]));
  else if (who.kind === 'agent') push('مستنداتي', rows('agents', [who.code]).concat(rows('parties', [who.code])));   // 2026-12-30: مستندات الوكيل على سجله هو
  else push('مستنداتي', rows('parties', [who.code]).filter(a => a.kind !== 'إيصال تحويل من العميل' || who.kind === 'client'));
  // أسطولي (صاحب العربية)
  if (who.kind === 'supplier' || who.kind === 'owner') {
    const mineOwnD = require('./linking').ownerTruckSet(who.code);
    const trucks = c.R.trucks.filter(t => who.kind === 'supplier' ? t.supplier === who.code : mineOwnD.has(t.code));
    for (const t of trucks) push(`العربية ${t.head_plate || t.code}`, rows('trucks', [t.code]));
    const trailers = c.R.trailers.filter(t => t.supplier === who.code || t.owner === who.code || trucks.some(k => k.trailer === t.code));
    for (const t of trailers) push(`المقطورة ${t.plate || t.code}`, rows('trailers', [t.code]));
    const drv = new Set([...(c.maps.supDrivers.get(who.code) || []), ...trips.map(o => o.driver)]);
    for (const code of drv) { const d = c.maps.drv.get(code); if (d) push('السواق ' + (require('./notifytext').cleanName(d.name || '') || 'سواق'), rows('drivers', [code]), (a) => !SENSITIVE_DRIVER.includes(a.kind)); }
  }
  // رحلاتي
  for (const o of trips.slice(0, 60)) {
    // 2026-12-15 (قرار محمد): النص من الأماكن لا من الكود. الكود في group_code، والنص في group_label {ar,en}.
    const _from = placeNm(o.from_place), _to = placeNm(o.to_place);
    const label = 'رحلة ' + (_from || '—') + ' ← ' + (_to || '—');
    const label_en = 'Trip ' + (_from || '—') + ' → ' + (_to || '—');
    const groupMeta = { group_code: o.code, group_label: { ar: label, en: label_en } };
    push(label, only(rows('operations', [o.code]), SHIPMENT_KINDS));
    if (who.kind === 'supplier' || who.kind === 'owner') { push(label, rows('trucks', [o.truck])); push(label, rows('trailers', [o.trailer_code || o.trailer])); }   // عربية الرحلة حتى لو مسجّلة على حد تاني
    if (who.kind === 'client' || who.kind === 'driver') {
      push(label, rows('trucks', [o.truck]), (a) => a.kind === KIND.photo || LIC_KINDS.includes(String(a.kind || '')) || isVehicleLicense(a));
      push(label, rows('trailers', [o.trailer_code || o.trailer]), (a) => a.kind === KIND.photo || LIC_KINDS.includes(String(a.kind || '')) || isVehicleLicense(a));
    }
    // 2026-12-15 (قرار محمد): العميل يشوف رخصة السواق والرقم القومي طول الرحلة بس — الفلتر النهائي مصفوفة العارض
    if (who.kind === 'client' && o.driver) push(label, rows('drivers', [o.driver]), (a) => LIC_KINDS.includes(String(a.kind || '')) || isDriverLicense(a));
    if (who.kind === 'driver' && o.offer) push(label, rows('offers', [o.offer]), (a) => a.kind === KIND.photo);
    try {
      const bls = D.db.prepare("SELECT bol_no, op_code, status, issued_at FROM bols WHERE op_code=? AND status='valid'").all(o.code);
      for (const b of bls) {
        if (seen.has('bol:' + b.bol_no)) continue; seen.add('bol:' + b.bol_no);
        out.push(Object.assign({ id: 'bol:' + b.bol_no, group: label, kind: 'bol', name: 'بوليصة شحن ' + b.bol_no, bol_no: b.bol_no, op_code: b.op_code, date: String(b.issued_at || '').slice(0, 10), url: '/api/portal/bols/' + encodeURIComponent(b.bol_no) + '/print', protected: true }, groupMeta));
      }
    } catch (e) { }   // قرار محمد 2026-12-13: السائق يرى صور البضاعة التي صوّرها العميل
  }
  // 2026-12-15 (قرار محمد): كل عنصر في مجموعة رحلة يأخذ كود الرحلة والنص {ar,en} — النص من الأماكن لا من الكود
  const _tripMeta = new Map();
  for (const o of trips.slice(0, 60)) {
    const _f = placeNm(o.from_place), _t = placeNm(o.to_place);
    const _ar = 'رحلة ' + (_f || '—') + ' ← ' + (_t || '—');
    // 2026-12-15: الشاشة تعرض المسار (من/إلى) لا كود المكان: الاسم من جدول الأماكن، والكود بجانبه
    _tripMeta.set(_ar, { from_place: _f, to_place: _t, from_place_code: String(o.from_place || '').trim() || null, to_place_code: String(o.to_place || '').trim() || null, group_code: o.code, group_label: { ar: _ar, en: 'Trip ' + (_f || '—') + ' → ' + (_t || '—') } });
  }
  for (const _it of out) { const _m = _tripMeta.get(_it.group); if (_m) Object.assign(_it, _m); }
  return out;
}

// مرحلة (ب): أسماء الرخص بتختفي عن أي حد مالوش طلب موافق عليه (الاسم لوحده بيفضح وجود الرخصة)
const LIC_KINDS = require('./docacl').LICENSE_KINDS;
function visibleDocs(who, u) {
  const list = listFor(who);
  if (!u || u.role === 'admin' || require('./itperms').isOwner(u)) return list;
  const ok = new Set(D.db.prepare("SELECT attachment_id FROM document_access_requests WHERE requester_id=? AND status='approved' AND (expires_at IS NULL OR expires_at>datetime('now'))").all(u.id).map(r => r.attachment_id));
  return list.filter(a => !LIC_KINDS.includes(String(a.kind || '')) || ok.has(a.id) || require('./docacl').canViewDoc(a, u).ok);   // 2026-12-15 (قرار محمد): القايمة تتبع نفس مصفوفة العارض
}

function partyWho(u) { const PT = require('./portal'); const c = K.computeAll(); const p = c.maps.par.get(u.party); return p ? { kind: PT.kindOf(p), code: p.code, client_class: p.client_class || null } : null; }
function driverWho(u) { const c = K.computeAll(); const d = c.maps.drv.get(u.party); return d ? { kind: 'driver', code: d.code } : null; }
// 2026-12-30 (أمر main): الوكيل والسواق ليهم مستندات برضه — قبل كده docs.js كان بيرفضهم 403.
function agentWho(u) { try { const pc = String((u && u.party) || '').trim(); const row = D.db.prepare('SELECT code FROM agents WHERE code=? OR own_party=? OR user_id=? ORDER BY id LIMIT 1').get(pc, pc, (u && u.id) || 0); return row && row.code ? { kind: 'agent', code: row.code } : null; } catch (e) { return null; } }
// قرار الدور: مين صاحب المستندات على المسار ده. الوكيل والسواق بيدخلوا من مسار البوابة كمان (تطبيق واحد).
function resolveWho(u, isPortal, H) { const h = H || { partyWho, driverWho, agentWho }; if (!u) return null; const byRole = (r) => (r === 'portal' ? h.partyWho(u) : (r === 'agent' ? h.agentWho(u) : (r === 'driver' ? h.driverWho(u) : null))); return isPortal ? byRole(u.role) : (u.role === 'driver' ? h.driverWho(u) : (u.role === 'agent' ? h.agentWho(u) : (u.role === 'portal' ? h.partyWho(u) : null))); }

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, nf, forbid } = ctx;
  // مسارات تطبيقات الوكيل/المالك/السواق (منطق links.js و caracct.js): بتتنادى من هنا لأن portal.js بيمسك p[0] قبل أي موديول تاني
  // وقرار Main 2026-12-07 إن portal.js و server.js كتابة وكيل النشر بس.
  if (await require('./appapi').route(ctx)) return true;
  const isPortal = p[0] === 'portal' && p[1] === 'docs', isDriver = p[0] === 'driver' && p[1] === 'docs';
  if (!isPortal && !isDriver) return false;
  const who = resolveWho(u, isPortal);
  if (!who) throw forbid('المستندات لحسابات الأطراف والسواقين');
  // السواق يرفع من رحلته: صور الشحنة، والبوليصة، وإيصالات مصروفات الطريق
  if (method === 'POST' && isDriver && !p[2]) {
    const TR = require('./track'); if (TR.tooMany('drvdoc|' + u.id, 60)) { const e = new Error('محاولات كتير على رفع المستندات. استنى دقيقة وجرّب تاني.'); e.status = 429; e.code = 'RATE_LIMITED'; e.en = 'Too many document uploads. Wait a minute and try again.'; throw e; }
    const b = await readBody(req, 12e6); const kinds = [KIND.road, KIND.photo, KIND.waybill, KIND.pod]; const kind = kinds.includes(b.kind) ? b.kind : null; if (!kind) { const e = bad('اختار نوع المستند. المسموح: ' + kinds.join(' / ')); e.code = 'KIND_NOT_ALLOWED'; e.en = 'Choose a document type. Allowed: Road expenses / Photo / Waybill / Proof of delivery (POD).'; throw e; }
    const o = tripsOf(K.computeAll(), who).find(x => x.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
    if (o._settled) throw bad('أُغلق حساب الرحلة');
    const SRC = require('./imgsrc'); const _sm = SRC.meta(b); SRC.check(kind, _sm.source);
    const UP = require('./uploads'); UP.checkExt(b.name, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf'], bad); const _sha = UP.hashOfB64(b.data);
    const _dup = _sha ? UP.findByHash(_sha, o.code) : null;
    if (_dup && _dup.attachment_id) return send(res, 200, { ok: true, id: _dup.attachment_id, duplicate: true, sha256: _sha, message: 'هذا المستند مرفوع من قبل على النقلة نفسها — استخدمنا المرفق نفسه.' }), true;
    const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']); const note = String(b.note || '').trim().slice(0, 200);
    try { SRC.checkSize(require('node:path').join(EX.FILES_DIR, f.stored), f.size, kind, false); } catch (e) { try { require('node:fs').unlinkSync(require('node:path').join(EX.FILES_DIR, f.stored)); } catch (e2) {} throw e; }
    const amount = kind === KIND.road ? Number(b.amount) : null; const text = [kind === KIND.road && amount > 0 ? `المبلغ ${amount} ج.م` : '', note].filter(Boolean).join(' • ') || 'من تطبيق السائق';
    const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, kind, f.name, f.mime, f.size, f.stored, text, D.now(), u.username, _sm.source, _sm.shot_at, _sm.lat, _sm.lng).lastInsertRowid);
    try { UP.remember(_sha, o.code, 'operations', o.code, id); D.db.prepare('UPDATE attachments SET sha256=? WHERE id=?').run(_sha, id); } catch (e) {}
    D.audit(u.username, 'attach', 'operations', o.code, { name: f.name, kind, note: text, source: _sm.source, sha256: _sha }); D.bump();
    if ([KIND.waybill, KIND.pod, KIND.photo].includes(kind)) {
      const NT = require('./notify');
      NT.safe(() => {
        const c2 = K.computeAll(); const o2 = c2.maps.ops.get(o.code); const dr = o2 ? c2.maps.drv.get(o2.driver) : null;
        const ids = new Set();
        if (o2) {
          for (const pc of [o2.client, o2.supplier, o2._o1, o2._o2].filter(Boolean)) for (const usr of D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(pc)) ids.add(usr.id);
          for (const agCode of [dr && dr.agent, o2.supplier && c2.maps.par.get(o2.supplier)?.agent].filter(Boolean)) {
            const ag = D.db.prepare('SELECT user_id FROM agents WHERE code=? AND user_id IS NOT NULL').get(agCode);
            if (ag) ids.add(ag.user_id);
          }
        }
        NT.notify([...ids], { title: 'مستند جديد على الرحلة', title_en: 'New document on the trip', body: `السائق رفع (${kind}) على الرحلة ${o.code}.`, body_en: `Driver uploaded (${kind}) on trip ${o.code}.`, tag: 'doc-' + o.code + '-' + id , type: 'doc', url: '/driver/'});
      });
    }
    return send(res, 200, { ok: true, id }), true;
  }
  if (method === 'POST' && isPortal && !p[2]) {   // 2026-12-06: الطرف يرفع مستند على ملفه هو (يظهر في «مستنداتي»)
    const TR = require('./track'); if (TR.tooMany('pdoc|' + u.id, 60)) { const e = new Error('محاولات كتير على رفع المستندات. استنى دقيقة وجرّب تاني.'); e.status = 429; e.code = 'RATE_LIMITED'; e.en = 'Too many document uploads. Wait a minute and try again.'; throw e; }
    const b = await readBody(req, 9e6);
    // قرار محمد 2026-12-13: صور البضاعة التي يصوّرها العميل تُربط بالطلب نفسه (كود الطلب في b.code)، لا بملف الطرف
    const ocode = String(b.code || '').trim().toUpperCase();
    // CLIENT-DOC-TYPES (٢٩ ديسمبر ٢٠٢٦): النوع من القايمة المعتمدة في docreqs.js، والتواريخ بتتسجل مع الرفع.
    let ent = 'parties', ref = who.code, kind = selfDocKind(b);
    const _t = DQ.typeOf(kind);
    if (_t && _t.label) {
      const lbl = String(b.label || '').trim().slice(0, 80);
      if (!lbl) { const e = bad('اكتب اسم المستند الأول.'); e.code = 'DOC_LABEL_REQUIRED'; throw e; }
      b.note = (lbl + (b.note ? ' • ' + String(b.note).trim() : '')).slice(0, 200);
    }
    const _dt = DQ.dates(b, bad);
    if (ocode) {
      const cO = K.computeAll();
      const off = (cO.R.offers || []).find(x => String(x.code).toUpperCase() === ocode && String(x.client || '') === who.code);
      const op = off ? null : (cO.R.operations || []).find(x => String(x.code).toUpperCase() === ocode && String(x.client || '') === who.code);
      if (off) { ent = 'offers'; ref = off.code; kind = KIND.photo; }
      else if (op) { ent = 'operations'; ref = op.code; kind = KIND.photo; }
      else throw nf('الطلب ليس على حسابك');
      // قرار محمد 2026-12-13: حد أقصى ٦ صور للطلب الواحد
      const _already = D.db.prepare('SELECT COUNT(*) c FROM attachments WHERE entity=? AND ref_code=? AND kind=?').get(ent, ref, KIND.photo).c;
      if (_already >= 6) throw bad('الحد الأقصى ٦ صور للطلب. امسح صورة قديمة قبل ما ترفع غيرها.');
    }
    if (kind === KIND.photo) { const _raw = String(b.data || ''); const _b64 = _raw.includes(',') ? _raw.slice(_raw.indexOf(',') + 1) : _raw; const _bytes = Math.floor(_b64.length * 3 / 4) - (_b64.endsWith('==') ? 2 : _b64.endsWith('=') ? 1 : 0); if (_bytes > 5 * 1024 * 1024) throw bad('حجم الصورة أكبر من ٥ ميجا. اضغطها قبل الرفع.'); }
    const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
    const note = String(b.note || '').trim().slice(0, 200) || 'مرفوع من تطبيق العميل';
    const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,issued_at,expires_at,uploaded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(ent, ref, kind, f.name, f.mime, f.size, f.stored, note, D.now(), u.username, _dt.issued_at, _dt.expires_at, 'client').lastInsertRowid);
    D.audit(u.username, 'portal_doc_upload', ent, ref, { id, name: f.name, kind });
    return send(res, 200, { ok: true, id, entity: ent, code: ref, kind, issued_at: _dt.issued_at, expires_at: _dt.expires_at }), true;
  }
  if (method === 'POST' && isPortal && p[2] && p[3] === 'delete') {   // حذف مستند رفعه الطرف بنفسه
    const a = D.db.prepare("SELECT id,name,created_by FROM attachments WHERE id=? AND entity='parties' AND ref_code=?").get(+p[2], who.code);
    if (!a) throw nf('المستند غير موجود');
    if (String(a.created_by || '') !== String(u.username)) throw forbid('يمكنك حذف المستندات التي رفعتها فقط.');
    D.db.prepare('DELETE FROM attachments WHERE id=?').run(a.id);
    D.audit(u.username, 'portal_doc_delete', 'parties', who.code, { id: a.id, name: a.name });
    return send(res, 200, { ok: true }), true;
  }
  if (method !== 'GET') throw nf();
  if (!p[2]) { const mine = new Set(D.db.prepare("SELECT id FROM attachments WHERE entity='parties' AND ref_code=? AND created_by=?").all(who.code, u.username).map(r => r.id));
    let cargoPhotos = [];
    try { const cG = K.computeAll(); const codes = [...(cG.R.offers || []).filter(x => String(x.client || '') === who.code).map(x => x.code), ...(cG.R.operations || []).filter(x => String(x.client || '') === who.code).map(x => x.code)];
      if (codes.length) cargoPhotos = D.db.prepare('SELECT id,entity,ref_code,kind,name,size,created_at FROM attachments WHERE kind=? AND ref_code IN (' + codes.map(() => '?').join(',') + ') ORDER BY id DESC LIMIT 100').all(KIND.photo, ...codes); } catch (e) { cargoPhotos = []; }
    return send(res, 200, { cargo_photos: cargoPhotos, docs: visibleDocs(who, u).map(d => Object.assign({}, d, { mine: mine.has(d.id) })), types: DQ.TYPES.map(t => ({ ar: t.ar, en: t.en, required: !!t.required, pending_required: !!t.pending_required, expiry: !!t.expiry, label: !!t.label, party: t.party })), party_kind: (who && DQ.partyKindOf(who.client_class)) || null, required: DQ.requiredFor(who && who.client_class) }), true; }
  if (p[3] === 'file') {
    if (!visibleDocs(who, u).some(a => a.id === +p[2])) throw nf('المستند غير موجود');
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[2]); if (!a) throw nf('المستند غير موجود');
    // عارض المستندات المحمي (مرحلة أ): رخص السواقين والعربيات ممنوعة على غير صاحبها/الأدمن — 403 + سطر denied
    if (require('./docacl').legacyGate({ u, a, ip: (req.socket && req.socket.remoteAddress) || null, forbid, send, res })) return true;
    EX.sendStored(res, url, a.stored, a.name || 'file', nf); return true;
  }
  throw nf();
}

module.exports = { route, listFor, resolveWho, agentWho, tripsOf, KIND, SELF_KINDS, selfDocKind, SHIPMENT_KINDS, VEHICLE_KINDS, DRIVER_FOR_CLIENT };
