'use strict';
const { clientIp } = require('./netip');
// تطبيق السائق: السائق يدخل بحسابه (رقم موبايله) فيرى رحلته الحالية، يشارك موقعه، ويحدّث مراحل الرحلة.
//   /api/driver/home | points | status     للسائق نفسه (role = driver). السائق يُؤخذ من الجلسة دائماً.
//   /api/driver-accounts                   للإدارة والأوبريشن: إنشاء حساب للسائق أو تعطيله أو إصدار كلمة مرور جديدة
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const PT = require('./portal');

const ROLE = 'driver';
// p54h41: المالك يقدر يبقى سائق بنفس حساب البوابة — الربط من drivers.user_id مش من الدور
const myDriver = (u) => { if (!u) return null; if (u.role === ROLE) { const _r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return _r ? String(_r.code) : (u.party || null); } if (u.role !== 'portal') return null;   // وضع السائق لحسابات البوابة بس — ربط حساب موظف بسجل سائق مرفوض في الكود مش في المراجعة
  const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — مش قايمة ولا عدّاد
// مستندات اختيارية للسواقين (قرار محمد 5 ديسمبر 2026): بتتطلب من كل السواقين، لكن مفيش حاجة بتتقفل لو ناقصة
const OPT_DOCS = ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'];
const DOC_KINDS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'صورة', ...OPT_DOCS];
// 2026-12-16 (قرار محمد عبر Main): التأشيرة مطلوبة للنقل الدولي بس (بتوقف بدء النقلة)، وتحليل المخدرات اختياري وبيرفع درجة التوثيق.
//   الميتا بتتبعت للشاشة عشان العلامات تظهر على النوعين من غير ما الشاشة تعرف الأسماء بنفسها.
const DOC_META = {
  'تأشيرة': { required_for_intl: true, boosts_rating: false, tag: 'مطلوب للدولي' },
  'شهادة تحليل مخدرات': { required_for_intl: false, boosts_rating: true, tag: 'اختياري — بيرفع التوثيق' }
};
const docMeta = (k) => DOC_META[k] || { required_for_intl: false, boosts_rating: false, tag: 'اختياري' };
for (const [c, ty] of [['expiry', 'TEXT'], ['review', 'TEXT'], ['review_by', 'TEXT'], ['review_at', 'TEXT'], ['review_note', 'TEXT']]) if (!D.db.prepare('PRAGMA table_info(attachments)').all().some(x => x.name === c)) D.db.exec(`ALTER TABLE attachments ADD COLUMN ${c} ${ty}`);
const alertDays = () => { const a = Number(K.computeAll().S.alert_days); return Number.isFinite(a) ? a : 30; };
const dayDiff = (iso) => Math.floor((Date.parse(iso + 'T00:00:00Z') - Date.parse(K.todayISO() + 'T00:00:00Z')) / 864e5);
const expState = (iso, ad) => { if (!iso) return 'none'; const n = dayDiff(iso); return n < 0 ? 'expired' : n <= ad ? 'soon' : 'valid'; };   // نفس قاعدة انتهاء التراخيص: أقل من صفر منتهي، حتى أيام التنبيه قرب ينتهي
const okDate = (v) => { const s = String(v || '').trim(); if (!s) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s + 'T00:00:00Z')) || s < '2000-01-01' || s > '2100-12-31') return null; return s; };
const docOut = (r, ad) => ({ id: r.id, kind: r.kind, name: r.name, created_at: r.created_at, created_by: r.created_by, expiry: r.expiry || null, state: expState(r.expiry, ad), days: r.expiry ? dayDiff(r.expiry) : null, review: r.review || null, review_note: r.review_note || '', review_by: r.review_by || null, review_at: r.review_at || null });
const drvDocs = (code) => D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by,expiry,review,review_by,review_at,review_note FROM attachments WHERE entity='drivers' AND ref_code=? ORDER BY id DESC").all(String(code || ''));
const optItems = (code) => { const ad = alertDays(); const all = drvDocs(code); return OPT_DOCS.map(k => { const r = all.find(x => x.kind === k); return { kind: k, optional: !docMeta(k).required_for_intl, meta: docMeta(k), doc: r ? docOut(r, ad) : null }; }); };
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
const SG = require('./stages');   // 2026-12-14: مراحل الرحلة ١٥ — أزرار السواق الخمسة تيجي من هنا
// PH-19 (بطاقتا 2 و7، قرار Main): «في الطريق» مش بيتفتح للسائق لو للرحلة عهدة وما أكدش استلامها. التأكيد = custody-confirm بمرحلة «قبل التحرك» أو «بعد التحميل».
const CUST_OK_STAGES = ['قبل التحرك', 'بعد التحميل'];
const custReq = (o) => o.has_custody === 'نعم' || !!D.db.prepare("SELECT 1 FROM custody WHERE 1=1" + D.noTest('custody') + " AND operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' LIMIT 1").get(o.code);
const custOk = (o) => { let l = []; try { l = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {} return Array.isArray(l) && l.some(x => x && CUST_OK_STAGES.includes(x.stage)); };
const canManage = (u) => EX.isMgr(u) || u.role === 'operations';
const podOk = (o) => K.FIN_OP.has(o.status) && !o._settled;   // إثبات التسليم يُرفع بعد التسليم وقبل قفل حساب الرحلة
// ---- ربط السائق بالشاحنة (p54h38): السائق يطلب، صاحب الشاحنة أو مدير الأسطول يوافق ----
const LK_OPEN = "('pending','active')";
const lkCurrent = (code) => D.db.prepare(`SELECT * FROM driver_links WHERE driver=? AND status IN ${LK_OPEN} ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, id DESC LIMIT 1`).get(code);
const lkCard = (c, r) => { const t = c.maps.trk.get(r.truck) || {}; const p = c.maps.par.get(r.party || '') || {};
  return { id: r.id, status: r.status, truck: { code: r.truck, head_plate: t.head_plate || '', type: t.type || '', tons: t.tons ?? null, region: p.address || '' }, note: r.note || '', at: r.requested_at || r.decided_at || r.ended_at || null, end_reason: r.end_reason || '', driver_name: r._dn || '' }; };   // بيانات الشاحنة بس قبل الموافقة: مفيش أي بيانات شخصية عن المالك
const lkTrip = (o) => K.ACTIVE.has(o.status);   // رحلة جارية = فك الربط محتاج موافقة الأدمن
const lkBusy = (c, link) => c.R.operations.some(o => o.driver === link.driver && o.truck === link.truck && lkTrip(o));
const lkUnlinkOf = (id) => D.db.prepare("SELECT * FROM driver_unlinks WHERE link=? AND status IN ('pending','admin_pending') ORDER BY id DESC LIMIT 1").get(+id);
const lkEnd = (link, by, reason) => D.db.prepare("UPDATE driver_links SET status='ended', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(by, D.now(), String(reason || '').slice(0, 200) || 'فك الربط', link.id);
const lkPartyUsers = (code) => D.db.prepare("SELECT id FROM users WHERE active=1 AND party=? AND role IN ('client','supplier')").all(String(code || '')).map(r => r.id);
const tripView = (c, o, pl) => { const of_ = c.maps.off.get(o.offer) || {}; const _fp = (pl && (pl.get(String(o.from_place_id || '')) || pl.get(String(o.from_place || '')))) || null, _tp = (pl && (pl.get(String(o.to_place_id || '')) || pl.get(String(o.to_place || '')))) || null; const st = o.status === 'مقفلة مالياً' ? 'تم التسليم' : o.status; const i = STAGES.indexOf(st);
  // أزرار السواق الخمسة من السيرفر (stage/label/done/enabled) — التطبيق يرسمها من الرد بدل ما تكون مكتوبة فيه
  const dno = SG.stageNoOf(o); const _sd = new Set(); try { for (const _r of SG.view(o.code)) _sd.add(_r.stage); } catch (e) {}
  const dlist = SG.DRIVER_STAGES.map((n) => ({ stage: n, name: SG.NAMES[n], label: SG.DRIVER_LABELS[n] || SG.NAMES[n], done: dno >= n || _sd.has(n), recorded: _sd.has(n), current: dno === n, enabled: !_sd.has(n) && dno < n && dno >= (SG.PREV[n] || 1) }));
  const didx = dlist.reduce((a, x, k) => (dno >= x.stage ? k : a), -1);
  let cc = []; try { cc = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {}
  return { code: o.code, truck: o.truck || '', truck_plate: ((c && c.maps && c.maps.trk && c.maps.trk.get(o.truck)) || {}).head_plate || '', start_date: o.start_date, from_place: o.from_place || '', to_place: o.to_place || '', from_place_name: (_fp && _fp.name) || o.from_place || '', to_place_name: (_tp && _tp.name) || o.to_place || '', from_lat: _fp && _fp.lat != null ? _fp.lat : null, from_lng: _fp && _fp.lng != null ? _fp.lng : null, to_lat: _tp && _tp.lat != null ? _tp.lat : null, to_lng: _tp && _tp.lng != null ? _tp.lng : null, cargo: of_.cargo || '', tons: o.tons ?? of_.tons ?? null, plate: o.plate || '', status: st, stage: i, stage_no: dno, stage_index: didx, driver_stages: dlist, cancelled: o.status === 'ملغاة', next: i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null, delivery_date: o.delivery_date || null, pod: o._pod || 0, can_pod: podOk(o), waiting_client: !!(o.client_ok && o.client_ok !== 'موافق'),
    has_custody: (o.has_custody === 'نعم' || +o.c_custody > 0 || +o.s_custody > 0) ? 'نعم' : 'لا', custody_required: custReq(o), custody_confirmed: custOk(o), custody_hint: o.custody_hint ?? null, custody_confirms: Array.isArray(cc) ? cc : [], need_waybill: o.need_waybill || 'لا', waybill_status: o.waybill_status || (o.need_waybill === 'نعم' ? 'مطلوبة' : 'غير مطلوبة'), load_weight: o.load_weight ?? null, unload_weight: o.unload_weight ?? null, weight_diff: o.weight_diff ?? null,
    det: K.detView(o, 'supplier', false, true), calc: K.calcView(o), stageEventsActive: (() => { try { const _D = require('./driver-stage-events'); _D.ensureSchema(D.db); return _D.isActive(D.db, o.code); } catch (e) { return false; } })() }; };
// 2026-12-16 (main): بيانات حساب السواق بنفس شكل portal/me بالحرف — التطبيق بيقرا profile/party/security
// فمش بيفرق بين المسارين، والسواق مالوش صف في parties فمسار البوابة بيرفضه.
function driverMe(u) {
  const c = K.computeAll();
  const d = c.maps.drv.get(myDriver(u)) || {};
  const ur = D.db.prepare('SELECT name,username,phone,email,last_login,totp_enabled FROM users WHERE id=?').get(u.id) || {};
  const sess = D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=? AND expires>?').get(u.id, Date.now()).c;
  return {
    profile: { name: ur.name || d.name || '', username: ur.username || u.username, phone: ur.phone || d.phone || '', email: ur.email || '', address: d.address || '', contact: '' },
    party: { name: d.name || '', code: d.code || String(u.party || ''), kind: 'driver', verified: String(d.approval || '') === 'معتمد', approval: d.approval || '' },
    social: { facebook: '', instagram: '', linkedin: '', whatsapp: '' },
    security: { last_login: ur.last_login || null, twofa: !!ur.totp_enabled, sessions: sess }
  };
}

function context(u) { const c = K.computeAll(); const d = c.maps.drv.get(myDriver(u)); if (!d) return null; const ops = c.R.operations.filter(o => o.driver === d.code && AP.isApproved(o)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id); return { c, d, ops, cur: (ops.find(o => TR.ACTIVE.includes(o.status) && (!o.client_ok || o.client_ok === 'موافق')) || ops.find(o => TR.ACTIVE.includes(o.status)) || null) }; }   // PH-19: رحلة مستنية موافقة العميل ما تقفلش باقي رحلات السائق (كانت أحدث رحلة هي اللي بتتحدد وبتمنع الباقي)
const accRow = (r) => ({ id: r.id, username: r.username, active: !!r.active, must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at });

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (await require('./dwell').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: العطلة — علامات السواق
  if (await require('./weigh').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: الميزان
  // 2026-12-15: حالة البضاعة — إقرار الشحن (مرة واحدة، قبل التحرك) وإقرار التسليم
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && p[3] === 'cargo-condition') {
    const CC = require('./cargocond');
    const _o = D.db.prepare('SELECT code,driver FROM operations WHERE code=?').get(String(p[2]));
    if (!_o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
    const _dc = (() => { try { if (u.role === 'driver') return String(u.party || ''); const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; } })();
    if (_dc && String(_o.driver || '') !== _dc) throw forbid('النقلة دي مش على حسابك. افتح «رحلاتي» واختار نقلة من القايمة.');
    if (method === 'GET') return send(res, 200, CC.view(_o.code)), true;
    const _b = (await readBody(req, 4000)) || {};
    try { return send(res, 200, CC.record({ op: _o.code, phase: _b.phase, condition: _b.condition, note: _b.note, user: u.username })), true; }
    catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 409) return send(res, 409, { error: e.message, code: 'ALREADY_RECORDED' }), true; if (e.status === 400) return send(res, 400, { error: e.message, code: e.code || null }), true; throw bad(e.message); }
  }
  const OA = require('./opsaccept');
  if (p[0] === 'driver') {
    if (!myDriver(u)) throw forbid('هذه الصفحة لحسابات السائقين فقط'); const x = context(u); if (!x) throw nf('السائق المرتبط بالحساب غير موجود'); const { c, d, ops, cur } = x;
    // 2026-12-16 (main): بيانات السواق وأجهزته — بنفس شكل portal/me وportal/sessions
    if (method === 'GET' && !p[2] && p[1] === 'me') return send(res, 200, driverMe(u)), true;
    if (method === 'GET' && !p[2] && p[1] === 'sessions') return send(res, 200, require('./devices').list(u.id, u.token)), true;
    if (p[1] === 'ops' && p[2] && p[3] === 'accept' && method === 'POST') {   // قبول/رفض السواق للرحلة (قرار محمد 2026-12-07)
      let ba = {}; try { ba = (await readBody(req, 4000)) || {}; } catch (e) { ba = {}; }
      try { const ra = OA.decideDriver(u, d.code, String(p[2]).trim(), ba.ok === true, ba.note); return send(res, 200, ra), true; }
      catch (e) { if (e.status === 403) throw forbid(e.message); if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
    if (p[1] === 'sos' && p[2] === 'ping' && method === 'POST') {   // 2026-12-15: تحديث موقع التنبيه كل دقيقة لحد الإقفال
      if (TR.tooMany('drvsos-ping|' + u.id, 90)) return send(res, 429, { error: 'محاولات كثيرة، استنى دقيقة وجرّب تاني' }), true;
      let bp = {}; try { bp = (await readBody(req, 20000)) || {}; } catch (e) { bp = {}; }
      return send(res, 200, require('./drvsos').ping(u, d, bp)), true;
    }
    if (p[1] === 'sos' && method === 'GET') return send(res, 200, require('./drvsos').mine(u, d.code)), true;   // 2026-12-15: تنبيهي المفتوح
    if (p[1] === 'sos' && method === 'POST') {   // زرار الطوارئ: تنبيه + حادث مفتوح + توزيع فوري (drvsos)
      if (TR.tooMany('drvsos|' + u.id, 5)) return send(res, 429, { error: 'محاولات كثيرة، استنى دقيقة وجرّب تاني' }), true;
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/sos', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس التنبيه، مفيش استغاثة ولا حادث تاني
      let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { b = {}; }
      const out = require('./drvsos').create({ u: u, d: d, cur: cur, b: b, ip: clientIp(req), ua: req.headers['user-agent'] });
      IDM.save(u.id, 'driver/sos', _ik, out);
      return send(res, 200, out), true;
    }
    // 2026-12-16 (قرار محمد عبر Main): السواق بيعلّم النقلة إن مستند مرحلة ناقص — العمليات تشوفها شارة، والفلاج بيختفي أول ما الإثبات يترفع
    if (p[1] === 'stage-flag' && method === 'POST') {
      const IDM = require('./idem'); const b = (await readBody(req, 8000)) || {};
      const _ik = IDM.keyOf(req) || String(b.client_event_id || '').trim().slice(0, 120);
      if (_ik) { const _pr = IDM.prior(u.id, 'driver/stage-flag', _ik); if (_pr) return send(res, 200, IDM.replay(_pr)), true; }
      const _code = String(b.code || '').trim(); if (!_code) throw bad('اكتب كود النقلة');
      const _o = (ops || []).find((o) => String(o.code) === _code) || D.db.prepare('SELECT code, driver, status FROM operations WHERE code=?').get(_code);
      if (!_o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
      if (String(_o.driver || '') !== String(d.code)) throw forbid('النقلة دي مش على حسابك.');
      const reason = String(b.reason || '').trim(); if (reason.length < 3) throw bad('اكتب سبب المستند الناقص (3 حروف على الأقل)');
      const out = require('./docflag').set(_code, { kind: b.kind, stage: b.stage, reason: reason, by: u.username, client_event_id: b.client_event_id || _ik });
      try { D.audit(u.username, 'stage_flag', 'operations', _code, { kind: out.kind, stage: out.stage, reason: reason }); } catch (e) {}
      if (_ik) IDM.save(u.id, 'driver/stage-flag', _ik, out);
      return send(res, 200, out), true;
    }
    if (p[1] === 'money' && method === 'GET') {   // «فلوسي»: العهدة والإكرامية من بنود الرحلات الحقيقية — مفيش أرقام ثابتة ولا «تجريبي»
      const r2 = (n) => Math.round((+n || 0) * 100) / 100;
      const done = ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status)).slice(0, 40);
      const trips = done.map(o => {
        const custody = r2((c.R.custody || []).filter(x => x.operation === o.code && x.state === 'سارية').reduce((t, x) => t + (+x.amount || 0), 0));
        const tip = r2(+o.s_tip || 0);
        return { code: o.code, date: o.delivery_date || o.start_date || '', route: (o.from_place || '—') + ' ← ' + (o.to_place || '—'), status: o.status, custody, tip_client: 0, tip_company: 0, tip_total: tip };
      });
      const tot = trips.reduce((a, t) => ({ custody: a.custody + t.custody, tip: a.tip + t.tip_total }), { custody: 0, tip: 0 });
      const note = trips.length
        ? 'آخر ' + trips.length + ' رحلة مسلّمة على حسابك. العهدة جزء من حساب العربية مش أجرتك، والإكرامية بند مسجّل على الرحلة.'
        : 'مفيش رحلات مسلّمة على حسابك لحد دلوقتي، فالأرقام صفر. أول رحلة تتسلم هتظهر هنا.';
      return send(res, 200, { trips, totals: { custody: r2(tot.custody), tip_client: 0, tip_company: 0, tip_total: r2(tot.tip) }, note }), true;
    }
    if (p[1] === 'home' && method === 'GET') {
      const _plc = (() => { const m = new Map(); try { for (const r of D.db.prepare('SELECT code, name, lat, lng FROM places').all()) m.set(String(r.code), r); } catch (e) {} return m; })();
      const month = c.today.slice(0, 7);
      const invites = D.db.prepare('SELECT di.*, p.name AS party_name, a.name AS agent_name FROM driver_invites di LEFT JOIN parties p ON p.code=di.party LEFT JOIN agents a ON a.code=di.agent WHERE di.driver=? ORDER BY di.id DESC LIMIT 20').all(d.code);
      const lk = lkCurrent(d.code);
      return send(res, 200, { driver: { code: d.code, name: d.name, driver_code: d.driver_code || d.code, username: d.display_handle || '' }, link: lk ? lkCard(c, lk) : null, link_history: D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status IN ('ended','withdrawn') ORDER BY id DESC LIMIT 10").all(d.code).map(r => lkCard(c, r)), company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', sos_phone: c.S.sos_phone || '', every: TR.SEND_EVERY,
        current: cur ? Object.assign(tripView(c, cur, _plc), { live: TR.live(cur.code, true), accept: OA.view(cur, 'driver', d.code), stage_events_active: (() => { try { const _D = require('./driver-stage-events'); _D.ensureSchema(D.db); return _D.isActive(D.db, cur.code); } catch (e) { return false; } })(),
          stage_clock: (() => { try { return require('./driver-stage-events').stageTimesFor(D.db, cur.code); } catch (e) { return { source: null, times: {}, skew_s: {}, warn: [] }; } })(),
          weigh: (() => { try { const WM = require('./weighmatch'); const d = WM.diffOf(cur); const st = d.out === true ? 'pending_approval' : (d.out === false ? 'ok' : 'no_data');
            return { tolerance: d.tol, load_kg: d.load, unload_kg: d.unload, diff_kg: d.diff, allowed_kg: d.allowed, state: st, label: st === 'pending_approval' ? 'مستنية موافقة' : (st === 'ok' ? 'مطابقة' : 'لسه مفيش وزن') }; } catch (e) { return null; } })() }) : null, history: ops.filter(o => o !== cur).slice(0, 30).map(o => Object.assign(tripView(c, o, _plc), { accept: OA.view(o, 'driver', d.code) })),
        invites, stats: { total: ops.filter(o => o.status !== 'ملغاة').length, month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length } }), true;
    }
    if (p[1] === 'points' && method === 'POST') {
      if (TR.tooMany('drv|' + u.id, 40)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/points', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس الدفعة، مفيش نقاط مكررة
      if (!cur) return send(res, 200, { ok: true, ended: true, saved: 0 }), true;
      const b = await readBody(req, 20000); const _out = { ok: true, saved: TR.savePoints(cur.code, b.points), every: TR.SEND_EVERY }; IDM.save(u.id, 'driver/points', _ik, _out); return send(res, 200, _out), true;
    }
    // 2026-12-15: أحداث المراحل الستة (العطلة) من تطبيق السواق: مسار جديد جنب driver/status، ومرحلة واحدة بتكتب على الرحلة (STAGE_EVENTS_ACTIVE)
    if (p[1] === 'stage-event' || p[1] === 'stage-times') {
      const DSE = require('./driver-stage-events'); DSE.ensureSchema(D.db);
      const _q = (() => { try { return new URL(String(req.url || ''), 'http://x').searchParams; } catch (e) { return new URLSearchParams(); } })();
      const _body = method === 'POST' ? ((await readBody(req, 30e6)) || {}) : null;
      const _code = String((_body ? _body.trip_code : _q.get('code')) || '').trim();
      if (!_code) throw bad('مفيش كود رحلة');
      const _raw = D.db.prepare('SELECT code, driver, status, driver_ok, owner_ok, price_mode, truck FROM operations WHERE code=?').get(_code);
      if (!_raw) throw nf('الرحلة غير موجودة');
      const _mine = ops.find(x2 => x2.code === _code);
      if (!_mine) throw forbid('الرحلة دي مش على حسابك');
      if (method === 'GET' && p[1] === 'stage-times') { const o2 = DSE.handleStageTimes(D.db, _code); return send(res, o2.status, Object.assign({ stage_events_active: DSE.isActive(D.db, _code) }, o2.json)), true; }
      if (method !== 'POST') throw nf();
      if (['تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(_raw.status || ''))) throw bad('الرحلة دي اتقفلت، مفيش أحداث جديدة عليها');
      if (method === 'POST') { const _blk = OA.startBlock(_raw); if (_blk) throw bad(_blk); }
      if (!DSE.isActive(D.db, _code)) { const e = bad('الرحلة دي لسه على مسار الأزرار القديم (driver/status)'); e.status = 409; e.extra = { code: 'STAGE_EVENTS_NOT_ACTIVE' }; throw e; }
      if (TR.tooMany('drvse|' + u.id, 120)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const _out = DSE.handleStageEvent(D.db, _body, { actor: u.username, saveFile: (meta, buf) => {
        const pl = _body.payload || {}; const f = EX.storeUpload(pl.name || 'photo.jpg', pl.data, bad, ['.jpg', '.jpeg', '.png']);
        // الأنواع الموجودة بس (شاشات المستندات بتعرض SHIPMENT_KINDS): صورة البضاعة = «صورة»، والبوليصة الموقّعة = «بوليصة شحن». المرحلة والخانة في الملاحظة.
        const kind = meta.slot === 'bol' ? 'بوليصة شحن' : 'صورة';
        D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('operations', _code, kind, f.name, f.mime, f.size, f.stored, 'من تطبيق السواق (أحداث المراحل) — ' + _body.stage + ' — ' + (meta.slot === 'bol' ? 'بوليصة موقّعة' : 'صورة بضاعة'), D.now(), u.username, 'driver_app', _body.captured_at || null, pl.lat != null ? +pl.lat : null, pl.lng != null ? +pl.lng : null);
        return f.stored;
      } });
      if (_out.status === 200 && _out.json && _out.json.deduped === false) { try { D.audit(u.username, 'stage_event', 'operations', _code, { stage: _body.stage, kind: _body.kind || 'stage', action: _body.action }); D.bump(); } catch (e) {} }
      if (_out.status === 409 && _out.json && _out.json.code) { try { D.audit(u.username, 'stage_event_blocked', 'operations', _code, { stage: _body.stage, code: _out.json.code }); } catch (e) {} }
      return send(res, _out.status, _out.json), true;
    }
    if (p[1] === 'status' && method === 'POST') {
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/status', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس المرحلة، مفيش تقدّم مزدوج
      // 2026-12-15: الرحلة على مسار الأحداث الجديد = مرحلة واحدة بتكتب عليها. الطلبات القديمة والطابور القديم بيتصدّوا بكود ثابت عشان التطبيق يسيبها.
      if (cur) { try { if (require('./driver-stage-events').isActive(D.db, cur.code)) return send(res, 409, { error: 'الرحلة دي على مسار الأحداث الجديد في التطبيق. حدّث التطبيق وسجّل المراحل من الشاشة الجديدة.', error_en: 'This trip uses the new stage-event flow. Update the app and record stages from the new screen.', code: 'STAGE_EVENTS_ACTIVE' }), true; } catch (e) {} }
      if (!cur) throw bad('لا توجد رحلة جارية'); const b = await readBody(req); const i = STAGES.indexOf(cur.status); const to = STAGES[i + 1];
      // موجة ١: المرحلة بتتغيّر على النقلة اللي في إيد السواق بس — كود غلط = رفض
      const asked = String(b.code || '').trim();
      // H4 (2026-12-16): كود الرحلة مش على حساب السواق = 403، وعلى حسابه بس مش الجارية = 409 (التطبيق بيفرّق بالكود ويخرّج الصف من الطابور برسالة)
      if (asked && asked !== String(cur.code)) {
        if (!ops.some(x2 => x2.code === asked)) { try { D.audit(u.username, 'stage_trip_not_yours', 'operations', asked, { to: b.to }); } catch (e) {} return send(res, 403, { error: 'الرحلة دي مش على حسابك.', code: 'TRIP_NOT_YOURS' }), true; }
        return send(res, 409, { error: 'الرحلة اللي في إيدك اتغيّرت. حدّث الصفحة.', code: 'TRIP_NOT_CURRENT' }), true;
      }
      if (!asked) { try { D.audit(u.username, 'stage_no_code', 'operations', cur.code, null); } catch (e) {} }
      if (!to || b.to !== to) return send(res, 409, { error: 'تغيّرت حالة الرحلة من مكان آخر. حدّث الصفحة.', code: 'STAGE_MISMATCH' }), true;
      if (to === 'تم التحميل') { const _lp = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind='صور التحميل'").get(cur.code).c; if (!_lp) throw bad('قبل ما تسجّل التحميل: صوّر الشحنة وهي بتتحمل — صورة واحدة كفاية. من زرار «صورة التحميل» في الرحلة، وبعدها اضغط تم التحميل.'); }   // 2026-12-13 (محمد): صورة التحميل إجبارية
      // EX-098 (2026-12-12): المراحل مش بتعدي قبل قبول السواق وموافقة مالك الشاحنة — نفس بوابة opsaccept
      if (String(cur.driver_ok || '') === 'لا') throw bad('انت رفضت الرحلة دي. كلّم غرفة التشغيل قبل أي حركة.');
      if (String(cur.owner_ok || '') === 'لا' && String(cur.price_mode || '').trim() === 'بانتظار موافقة المورد على السعر') throw bad('المورد رفض السعر. كلّم غرفة التشغيل.');
      if (!OA.PAST_START.includes(String(cur.status || '')) && String(cur.price_mode || '').trim() === 'بانتظار موافقة المورد على السعر' && OA.isThirdParty(cur.truck) && String(cur.owner_ok || '') !== 'نعم') throw bad('الرحلة بانتظار موافقة المورد على السعر — مش هتبدأ قبل ما يوافق.');
      if (!OA.PAST_START.includes(String(cur.status || '')) && String(cur.driver_ok || '') !== 'نعم') throw bad('لازم تقبل الرحلة الأول من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة.');
      if (cur.client_ok && cur.client_ok !== 'موافق') throw bad(cur.client_ok === 'مرفوض' ? 'العميل رفض الشاحنة. انتظر تعليمات الشركة.' : 'الرحلة في انتظار موافقة العميل على الشاحنة.');
      if (to === 'في الطريق' && custReq(cur) && !custOk(cur)) { const e = bad('أكّد استلام العهدة الأول، وبعدها تقدر تتحرك. اضغط «أكدت استلام العهدة» في نفس الشاشة.'); e.extra = { need_custody_confirm: true, code: cur.code, stage: 'قبل التحرك' }; throw e; }
      // بند 494: شرط حساب سعر العميل قبل تثبيت مرحلة التحميل.
      if (to === 'تم التحميل' && K.clientTotal(cur) == null) {
        const error = bad('سعر العميل مش محسوب على الرحلة دي. مش هينفع تتسجل «تم التحميل» قبل ما التسعير يتحدد. كلّم التسعير أو غرفة التشغيل.');
        error.extra = { need_client_price: true, code: cur.code, stage: 'تم التحميل' };
        throw error;
      }
      const patch = { status: to }; if (to === 'تم التسليم' && !cur.delivery_date) patch.delivery_date = K.todayISO();
      D.tx(() => D.update('operations', cur.code, patch, u.username)); try { require('./stages').rec(cur.code, { 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13 }[to], { user: u.username, role: u.role }); } catch (e) { console.error('stage rec', e.message); } require('./notify').tripStage(cur.code, to, u); const _tv = tripView(c, Object.assign({}, cur, { status: to })); const _out = { ok: true, status: to, stage_no: _tv.stage_no, stage_index: _tv.stage_index, driver_stages: _tv.driver_stages }; IDM.save(u.id, 'driver/status', _ik, _out); return send(res, 200, _out), true;
    }
    if (p[1] === 'profile-docs' && method === 'GET') return send(res, 200, { docs: drvDocs(d.code).map(r => Object.assign(r, { state: expState(r.expiry, alertDays()) })), kinds: DOC_KINDS, optional_kinds: OPT_DOCS, kinds_meta: DOC_KINDS.map(k => Object.assign({ kind: k }, docMeta(k))), items: optItems(d.code) }), true;
    if (p[1] === 'profile-docs' && method === 'POST') {   // رفع/استبدال مستند لسجل السائق (مسار منفصل عن مستندات الرحلات) (نفس جدول مرفقات السائق، والقديم يفضل سجل)
      if (TR.tooMany('drvdocs|' + u.id, 12)) throw bad('محاولات كتير. استنى دقيقة وجرّب تاني.');
      const b = await readBody(req, 12e6);
      const kind = DOC_KINDS.includes(b.kind) ? b.kind : null; if (!kind) { const e = bad('اختار نوع المستند من القائمة. المسموح: ' + DOC_KINDS.join(' / ')); e.code = 'KIND_NOT_ALLOWED'; e.en = 'Choose a document type from the list. Allowed: Driving licence / ID or commercial register / Photo / Drug test certificate / Criminal record / Entry permit / Visa.'; throw e; }
      const expiry = okDate(b.expiry); if (expiry === null) throw bad('تاريخ الانتهاء لازم يكون بالشكل 2027-03-31');
      const SRC = require('./imgsrc'); const _sm = SRC.meta(b);
      const UP = require('./uploads'); UP.checkExt(b.name, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf'], bad); const _sha = UP.hashOfB64(b.data);
      const _dup = _sha ? UP.findByHash(_sha, d.code) : null;
      if (_dup && _dup.attachment_id) return send(res, 200, { ok: true, id: _dup.attachment_id, duplicate: true, sha256: _sha, message: 'الصورة دي مرفوعة قبل كده على ملفك — استخدمنا نفس المرفق بدل ما نعمل نسخة تانية.' }), true;
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
      let _chk = null;
      try { const _abs = require('node:path').join(EX.FILES_DIR, f.stored); _chk = SRC.verify(_abs, kind, _sm.source, d.code); SRC.checkSize(_abs, f.size, kind, false); }
      catch (e) { try { require('node:fs').unlinkSync(require('node:path').join(EX.FILES_DIR, f.stored)); } catch (e2) {} throw e; }
      const prev = D.db.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code=? AND kind=? ORDER BY id DESC LIMIT 1").get(d.code, kind);
      const id = D.tx(() => { const r = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,expiry,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('drivers', d.code, kind, f.name, f.mime, f.size, f.stored, prev ? 'استبدال للمرفق #' + prev.id : 'رفع من وضع السائق', D.now(), u.username, expiry || null, _sm.source, _sm.shot_at, _sm.lat, _sm.lng);
        SRC.remember(_chk && _chk.phash, kind, d.code, Number(r.lastInsertRowid));
        try { require('./uploads').remember(_sha, d.code, 'drivers', d.code, Number(r.lastInsertRowid)); D.db.prepare('UPDATE attachments SET sha256=? WHERE id=?').run(_sha, Number(r.lastInsertRowid)); } catch (e) {}
        D.audit(u.username, prev ? 'driver_docs_replace' : 'driver_docs_upload', 'drivers', d.code, { kind, name: f.name, id: Number(r.lastInsertRowid), replaced: prev ? prev.id : undefined, expiry: expiry || undefined, source: _sm.source }); return Number(r.lastInsertRowid); });
      D.bump(); return send(res, 200, { ok: true, id, replaced: prev ? prev.id : null, sha256: _sha, source: _sm.source }), true;
    }
    if (p[1] === 'load-photo' && method === 'POST') {
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/load-photo', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = صورة تحميل واحدة   // 2026-12-13 (محمد): رفع صورة التحميل — شرط مرحلة «تم التحميل»
      if (TR.tooMany('drvload|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const b = await readBody(req, 12e6); const o = ops.find(x2 => x2.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
      if (!['جاري التنفيذ', 'تم التحميل'].includes(String(o.status || ''))) throw bad('صورة التحميل بتترفع قبل تأكيد التحميل بس');
      const n = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind='صور التحميل'").get(o.code).c;
      if (n >= 6) throw bad('تم رفع الحد الأقصى من صور التحميل لهذه الرحلة');
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.pdf']);
      D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, 'صور التحميل', f.name, f.mime, f.size, f.stored, 'من تطبيق السائق', D.now(), u.username);
      D.audit(u.username, 'attach', 'operations', o.code, { name: f.name, kind: 'صور التحميل', size: f.size }); D.bump(); return send(res, 200, { ok: true, load_photos: n + 1 }), true;
    }
    if (p[1] === 'pod' && method === 'POST') {   // السائق يرفع صورة إثبات التسليم (إيصال الاستلام الموقّع)
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/pod', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = مرفق واحد بس، مفيش صورة مكررة
      if (TR.tooMany('drvpod|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const b = await readBody(req, 12e6); const o = ops.find(x2 => x2.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
      if (!podOk(o)) throw bad(o._settled ? 'حساب الرحلة اتقفل ومش محتاج مستندات تانية' : 'ارفع إثبات التسليم بعد تأكيد التسليم');
      if (o._pod >= 6) throw bad('تم رفع الحد الأقصى من الصور لهذه الرحلة');
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.pdf']);
      D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, K.POD_KIND, f.name, f.mime, f.size, f.stored, 'من تطبيق السائق', D.now(), u.username);
      D.audit(u.username, 'attach', 'operations', o.code, { name: f.name, kind: K.POD_KIND, size: f.size }); D.bump(); const _out = { ok: true, pod: o._pod + 1 }; IDM.save(u.id, 'driver/pod', _ik, _out); return send(res, 200, _out), true;
    }
    if (p[1] === 'note' && method === 'POST') {   // 2026-12-15 (طلب محمد): ملاحظة من السواق على النقلة — تروح لغرفة التشغيل
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/note', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur;
      if (!o) throw nf('الرحلة غير موجودة');
      const note = String(b.note || '').trim().slice(0, 500);
      if (note.length < 2) throw bad('اكتب الملاحظة الأول');
      D.db.exec("CREATE TABLE IF NOT EXISTS driver_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, driver TEXT, note TEXT NOT NULL, at TEXT NOT NULL, by TEXT)");
      const id = Number(D.db.prepare('INSERT INTO driver_notes(operation,driver,note,at,by) VALUES(?,?,?,?,?)').run(o.code, d.code, note, D.now(), u.username).lastInsertRowid);
      D.audit(u.username, 'driver_note', 'operations', o.code, { id, note: note.slice(0, 200) });
      const NT = require('./notify');
      NT.safe(() => { const ids = new Set(NT.staffExact(['ops_mgr', 'operations', 'admin'])); NT.notify([...ids], { title: 'ملاحظة من السواق', title_en: 'Note from the driver', body: `النقلة ${o.code}: ${note.slice(0, 120)}`, body_en: `Trip ${o.code}: ${note.slice(0, 120)}`, url: '/staff/#/operations/' + o.code, tag: 'dnote-' + id }); });
      const _out = { ok: true, id }; IDM.save(u.id, 'driver/note', _ik, _out);
      return send(res, 200, _out), true;
    }
    if (p[1] === 'custody-confirm' && method === 'POST') {
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur; if (!o) throw nf('الرحلة غير موجودة');
      const VALID = ['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'];
      const stage = VALID.includes(b.stage) ? b.stage : null; if (!stage) throw bad('اختار مرحلة تأكيد العهدة');
      let list = []; try { list = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {} if (!Array.isArray(list)) list = [];
      const note = String(b.note || '').trim().slice(0, 200) || null;
      list.push({ stage, at: D.now(), note, by: u.username });
      D.tx(() => { D.update('operations', o.code, { custody_confirms: JSON.stringify(list) }, u.username); D.audit(u.username, 'driver_custody_confirm', 'operations', o.code, { stage, note }); });
      return send(res, 200, { ok: true, custody_confirms: list }), true;
    }
    if (p[1] === 'waybill' && method === 'POST') {
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur; if (!o) throw nf('الرحلة غير موجودة');
      const st = ['مع السائق', 'تم تسليمها للعميل'].includes(b.status) ? b.status : null; if (!st) throw bad('حالة البوليصة غير صحيحة');
      D.tx(() => { D.update('operations', o.code, { waybill_status: st }, u.username); D.audit(u.username, 'driver_waybill', 'operations', o.code, { status: st }); });
      if (st === 'تم تسليمها للعميل') {
        const NT = require('./notify');
        NT.safe(() => {
          const ids = new Set(NT.staffExact(['ops_mgr', 'admin']));
          for (const pc of [o.client, o.supplier, o._o1, o._o2].filter(Boolean)) for (const usr of D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(pc)) ids.add(usr.id);
          NT.notify([...ids], { title: 'تم تسليم البوليصة للعميل', title_en: 'Bill of lading delivered to the client', body: `السائق أكّد تسليم أصل البوليصة للرحلة ${o.code}.`, body_en: `The driver confirmed handing the original bill of lading to the client for trip ${o.code}.`, tag: 'wb-' + o.code });
        });
      }
      return send(res, 200, { ok: true, waybill_status: st }), true;
    }
    if (p[1] === 'weights' && method === 'POST') {
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur; if (!o) throw nf('الرحلة غير موجودة');
      const patch = {};
      // موجة ١: وزن السواق ميتقبلش من غير مستند ميزان على النقلة
      const tk = (() => { try { return D.db.prepare('SELECT * FROM weigh_tickets WHERE operation=?').get(String(o.code).trim().toUpperCase()); } catch (e) { return null; } })();
      const hasPhoto = (side) => {
        if (tk && tk[side + '_photo']) return true;
        try { return !!D.db.prepare('SELECT 1 FROM weigh_parts WHERE operation=? AND side=? AND photo IS NOT NULL LIMIT 1').get(String(o.code), side); } catch (e) { return false; }
      };
      if (b.load_weight != null && b.load_weight !== '') { const v = +b.load_weight; if (!(v > 0 && v <= 500)) throw bad('وزن التحميل غير صحيح'); patch.load_weight = K.round2(v); }
      if (b.unload_weight != null && b.unload_weight !== '') { const v = +b.unload_weight; if (!(v >= 0 && v <= 500)) throw bad('وزن التفريغ غير صحيح'); patch.unload_weight = K.round2(v); }
      if (!Object.keys(patch).length) throw bad('اكتب وزن التحميل أو وزن التفريغ');
      if (patch.load_weight != null && !hasPhoto('load')) throw bad('وزن التحميل محتاج صورة تذكرة الميزان الأول — صوّر التذكرة من شاشة الوزن، وبعدها سجّل الرقم.');
      if (patch.unload_weight != null && !hasPhoto('unload')) throw bad('وزن التفريغ محتاج صورة تذكرة الميزان الأول — صوّر التذكرة من شاشة الوزن، وبعدها سجّل الرقم.');
      const lw = patch.load_weight ?? o.load_weight, uw = patch.unload_weight ?? o.unload_weight;
      const diff = lw != null && uw != null ? K.round2(K.N(lw) - K.N(uw)) : null;
      D.tx(() => { D.update('operations', o.code, patch, u.username); D.audit(u.username, 'driver_weights', 'operations', o.code, Object.assign({}, patch, diff != null ? { diff } : {})); });
      if (diff != null && diff > 0) {
        const NT = require('./notify');
        NT.safe(() => {
          const ids = new Set(NT.staffExact(['ops_mgr', 'acc_mgr', 'admin']));
          for (const pc of [o.client, o.supplier, o._o1, o._o2].filter(Boolean)) for (const usr of D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(pc)) ids.add(usr.id);
          for (const agCode of [d.agent, o.supplier && c.maps.par.get(o.supplier)?.agent].filter(Boolean)) {
            const ag = D.db.prepare('SELECT user_id FROM agents WHERE code=? AND user_id IS NOT NULL').get(agCode);
            if (ag) ids.add(ag.user_id);
          }
          NT.notify([...ids], { title: 'تنبيه عجز وزن في الرحلة', title_en: 'Weight shortage alert', body: `النقلة ${o.code}: التحميل ${lw} طن، التفريغ ${uw} طن (عجز ${diff} طن).`, body_en: `Trip ${o.code}: load ${lw} t, unload ${uw} t (short by ${diff} t).`, url: '/staff/#/operations/' + o.code, tag: 'wdiff-' + o.code });
        });
      }
      return send(res, 200, { ok: true, load_weight: lw ?? null, unload_weight: uw ?? null, weight_diff: diff }), true;
    }
    if (p[1] === 'invites' && method === 'GET') {
      const rows = D.db.prepare('SELECT di.*, p.name AS party_name, a.name AS agent_name FROM driver_invites di LEFT JOIN parties p ON p.code=di.party LEFT JOIN agents a ON a.code=di.agent WHERE di.driver=? ORDER BY di.id DESC LIMIT 50').all(d.code);
      return send(res, 200, { invites: rows }), true;
    }
    if (p[1] === 'invites' && p[2] && ['accept', 'reject'].includes(p[3]) && method === 'POST') {
      const inv = D.db.prepare('SELECT * FROM driver_invites WHERE id=? AND driver=?').get(+p[2], d.code); if (!inv) throw nf('الدعوة غير موجودة');
      if (inv.status !== 'بانتظار الرد') throw bad('تم الرد على الدعوة بالفعل');
      const st = p[3] === 'accept' ? 'مقبول' : 'مرفوض';
      D.tx(() => {
        D.db.prepare('UPDATE driver_invites SET status=?, decided_at=? WHERE id=?').run(st, D.now(), inv.id);
        if (p[3] === 'accept' && inv.agent && !d.agent) D.update('drivers', d.code, { agent: inv.agent }, u.username);
        D.audit(u.username, 'driver_invite_' + p[3], 'drivers', d.code, { invite_id: inv.id, party: inv.party || undefined, agent: inv.agent || undefined });
      });
      return send(res, 200, { ok: true, status: st }), true;
    }
    if (p[1] === 'link') {
      if (method === 'GET' && !p[2]) {
        const lk = lkCurrent(d.code);
        const hist = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status IN ('ended','withdrawn') ORDER BY id DESC LIMIT 20").all(d.code);
        const rq = lk ? lkUnlinkOf(lk.id) : null;
        return send(res, 200, { link: lk ? Object.assign(lkCard(c, lk), { unlink: rq ? { id: rq.id, side: rq.by_side, reason: rq.reason, admin_needed: !!rq.admin_needed } : null, busy: lkBusy(c, lk) }) : null, history: hist.map(r => lkCard(c, r)), can_request: !lk }), true;
      }
      if (method === 'GET' && p[2] === 'trucks') {   // الشاحنات المتاحة: اللوحة والنوع والحمولة والمنطقة بس
        const q = String(url.searchParams.get('q') || '').trim().toUpperCase().replace(/\s+/g, '');
        const busy = new Set(D.db.prepare("SELECT truck FROM driver_links WHERE status='active'").all().map(r => r.truck));
        const list = c.R.trucks.filter(t => AP.isApproved(t) && !busy.has(t.code)).filter(t => !q || String(t.head_plate || '').toUpperCase().replace(/\s+/g, '').includes(q) || t.code.toUpperCase() === q).slice(0, 30)
          .map(t => { const pt = c.maps.par.get(t.supplier || t.owner1 || '') || {}; return { code: t.code, head_plate: t.head_plate || '', type: t.type || '', tons: t.tons ?? null, region: pt.address || '' }; });
        return send(res, 200, { trucks: list }), true;
      }
      if (method === 'POST' && !p[2]) {
        if (TR.tooMany('drvlink|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
        if (!AP.isApproved(d) || d.status === 'غير نشط') throw bad('حسابك لسه مستني اعتماد الإدارة أو غير نشط');
        if (D.db.prepare(`SELECT 1 FROM driver_links WHERE driver=? AND status IN ${LK_OPEN}`).get(d.code)) throw bad('عندك طلب أو رابط شغال بالفعل. اسحب طلبك الأول لو عايز تغيّر الشاحنة.');
        const b = await readBody(req); const q = String(b.truck || b.plate || '').trim(); if (!q) throw bad('اكتب لوحة الشاحنة');
        const key = q.toUpperCase().replace(/\s+/g, '');
        const t = c.R.trucks.find(x => x.code.toUpperCase() === key || String(x.head_plate || '').toUpperCase().replace(/\s+/g, '') === key);
        if (!t) throw nf('الشاحنة مش موجودة. راجع اللوحة أو كلم صاحب الشاحنة.');
        if (!AP.isApproved(t)) throw bad('الشاحنة لسه بانتظار اعتماد الإدارة');
        if (D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active'").get(t.code)) throw bad('الشاحنة دي مربوطة بسائق تاني دلوقتي');
        const note = String(b.note || '').trim().slice(0, 200) || null; const party = t.supplier || t.owner1 || null;
        const id = Number(D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at) VALUES(?,?,?,'pending',?,?,?)").run(d.code, t.code, party, note, u.username, D.now()).lastInsertRowid);
        D.audit(u.username, 'driver_link_request', 'drivers', d.code, { id, truck: t.code, party: party || undefined });
        // p54h42: صاحب الشاحنة اللي بيسوقها بنفسه — موافقته على طلبه تلقائية، وبنسجل طلب وموافقة في سطرين منفصلين
        const pm = u.role === 'portal' ? PT.permsOf(u) : null;
        const selfOwner = !!pm && pm.owner === true && party && String(u.party) === String(party);
        if (selfOwner) {
          D.db.prepare("UPDATE driver_links SET status='active', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), id);
          D.audit(u.username, 'driver_link_self_approved', 'drivers', d.code, { id, truck: t.code, party, self: true, note: 'المالك وافق على طلبه بنفسه (self)' });
          return send(res, 200, { ok: true, id, status: 'active', self_approved: true }), true;
        }
        const ids = lkPartyUsers(party); const NT = require('./notify');
        if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب ربط سائق', body: `${require('./notifytext').cleanName(d.name) || 'سواق'} طلب يتربط بالشاحنة ${t.head_plate || t.code}.`, url: '/client/#/drivers', tag: 'drvlink-' + id }));
        return send(res, 200, { ok: true, id }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'unlink') {   // السائق يطلب فك الربط
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=? AND status='active'").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        if (lkUnlinkOf(lk.id)) throw bad('فيه طلب فك مفتوح بالفعل على الربط ده');
        const b = await readBody(req); const reason = String(b.reason || '').trim().slice(0, 200); if (!reason) throw bad('اكتب سبب الفك');
        const busy = lkBusy(c, lk); const id = Number(D.db.prepare("INSERT INTO driver_unlinks(link,by_side,by_user,reason,status,admin_needed,created_at) VALUES(?,'driver',?,?, 'pending',?,?)").run(lk.id, u.username, reason, busy ? 1 : 0, D.now()).lastInsertRowid);
        D.audit(u.username, 'driver_unlink_request', 'drivers', d.code, { link: lk.id, truck: lk.truck, admin_needed: busy ? 1 : 0 });
        const NT = require('./notify');
        if (busy) { const ids = NT.staffExact(['admin', 'ops_mgr']); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب فك ربط أثناء رحلة جارية', body: `${d.name} طلب فك الربط بالشاحنة ${lk.truck} وفيه رحلة جارية. القرار مستني موافقتك.`, url: '/staff/#/drivers', tag: 'drvunlink-' + id })); }
        else { const ids = lkPartyUsers(lk.party); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب فك ربط', body: `${d.name} طلب فك الربط بالشاحنة ${lk.truck}: ${reason}`, url: '/client/#/drivers', tag: 'drvunlink-' + id })); }
        return send(res, 200, { ok: true, id, admin_needed: busy ? 1 : 0 }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'unlink-approve') {   // السائق يوافق على فك طلبه المالك
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=? AND status='active'").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        const rq = lkUnlinkOf(lk.id); if (!rq || rq.by_side !== 'party') throw bad('مفيش طلب فك من صاحب الشاحنة');
        if (rq.admin_needed) { D.db.prepare("UPDATE driver_unlinks SET status='admin_pending', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id); D.audit(u.username, 'driver_unlink_agreed', 'drivers', d.code, { link: lk.id, waiting: 'admin' }); return send(res, 200, { ok: true, waiting: 'admin' }), true; }
        D.tx(() => { D.db.prepare("UPDATE driver_unlinks SET status='approved', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id); lkEnd(lk, u.username, rq.reason); });
        D.audit(u.username, 'driver_unlink_approved', 'drivers', d.code, { link: lk.id, truck: lk.truck });
        return send(res, 200, { ok: true, status: 'ended' }), true;
      }
      if (method === 'DELETE' && p[2] && p[3] === 'unlink') {   // إلغاء طلب الفك
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=?").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        const rq = lkUnlinkOf(lk.id); if (!rq || rq.by_side !== 'driver') throw bad('مفيش طلب فك من عندك');
        D.db.prepare("UPDATE driver_unlinks SET status='cancelled', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id);
        D.audit(u.username, 'driver_unlink_cancel', 'drivers', d.code, { link: lk.id }); return send(res, 200, { ok: true }), true;
      }
      if (method === 'DELETE' && p[2]) {   // سحب الطلب قبل القبول (بند 9): يختفي من عند السائق والشاحنة تبقى متاحة
        const r = D.db.prepare('SELECT * FROM driver_links WHERE id=? AND driver=?').get(+p[2], d.code); if (!r) throw nf('الطلب غير موجود');
        if (r.status !== 'pending') throw bad('الطلب اتقرر فيه خلاص ومش ممكن تسحبه');
        D.db.prepare("UPDATE driver_links SET status='withdrawn', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, D.now(), 'سحبه السائق', r.id);
        D.audit(u.username, 'driver_link_withdraw', 'drivers', d.code, { id: r.id, truck: r.truck });
        const ids = lkPartyUsers(r.party); const NT = require('./notify');
        if (ids.length) NT.safe(() => NT.notify(ids, { title: 'سائق سحب طلب الربط', body: `${d.name} سحب طلبه على الشاحنة ${r.truck}.`, url: '/client/#/drivers', tag: 'drvlink-' + r.id }));
        return send(res, 200, { ok: true }), true;
      }
    }
    throw nf();
  }
  if (p[0] === 'driver-links') {   // 2026-12-11 (EX-000020): ربط السواق بالعربيات من شاشة الموظفين — الجدول كان بيتكتب من تطبيق السواق وبوابة المورد بس
    const MGRS = ['admin', 'executive', 'data', 'fleet_mgr', 'ops_mgr', 'operations'];
    if (!MGRS.includes(require('./roles').gateRole(u)) && !require('./perms').can(u, 'drivers', 'view')) throw forbid('ربط السواق بالعربيات لمدير الأسطول أو التشغيل أو الإدارة');
    if (method === 'GET') {
      const rows = D.db.prepare("SELECT id,driver,truck,status,note,requested_by,requested_at,decided_by,decided_at,ended_at,end_reason FROM driver_links ORDER BY id DESC LIMIT 800").all();
      return send(res, 200, { rows }), true;
    }
    if (method === 'POST' && !p[1]) {
      const b = await readBody(req); const dc = String(b.driver || '').trim(), tc = String(b.truck || '').trim();
      if (!dc || !tc) throw bad('اختار السواق والعربية');
      const dr = D.db.prepare('SELECT code,name,is_archived FROM drivers WHERE code=?').get(dc); if (!dr) throw nf('السواق غير موجود');
      if (dr.is_archived) throw bad('السواق مؤرشف — رجّعه من الأرشيف الأول');
      const tr = D.db.prepare('SELECT code,head_plate,is_archived FROM trucks WHERE code=?').get(tc); if (!tr) throw nf('العربية غير موجودة');
      if (tr.is_archived) throw bad('العربية مؤرشفة — رجّعها من الأرشيف الأول');
      if (D.db.prepare("SELECT 1 FROM driver_links WHERE driver=? AND status='active'").get(dc)) throw bad('السواق ده مربوط بعربية بالفعل — افك الربط الأول');
      if (D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active'").get(tc)) throw bad('العربية دي مربوطة بسواق تاني — افك الربط الأول');
      const now = D.now();
      require('./actionlog').log({ action: 'create', entity: 'driver_links', entity_id: dc + ':' + tc, after: { driver: dc, truck: tc, status: 'active' }, username: u.username });
      const id = Number(D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at,decided_by,decided_at) VALUES(?,?,?,'active',?,?,?,?,?)").run(dc, tc, null, String(b.note || '').slice(0, 200), u.username, now, u.username, now).lastInsertRowid);
      D.audit(u.username, 'driver_link_create', 'driver_links', dc + ':' + tc, { truck: tc });
      return send(res, 200, { ok: true, id }), true;
    }
    if (method === 'POST' && p[1] && p[2] === 'end') {
      const b = await readBody(req); const reason = String(b.reason || '').trim();
      if (reason.length < 3) throw bad('اكتب سبب فك الربط (٣ أحرف على الأقل)');
      const lk = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(+p[1]); if (!lk) throw nf('الربط غير موجود');
      if (lk.status !== 'active') throw bad('الربط ده مش نشط');
      require('./actionlog').log({ action: 'update', entity: 'driver_links', entity_id: lk.driver + ':' + lk.truck, before: { status: lk.status }, after: { status: 'ended' }, username: u.username });
      D.db.prepare("UPDATE driver_links SET status='ended', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, D.now(), reason.slice(0, 200), +p[1]);
      D.audit(u.username, 'driver_link_end', 'driver_links', lk.driver + ':' + lk.truck, { reason });
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  if (p[0] === 'driver-accounts') {
    if (!canManage(u)) throw forbid('حسابات السائقين للإدارة وموظفي الأوبريشن');
    if (p[1] === 'docs') {   // مستندات السواقين للموظفين: قايمة، ومراجعة (اعتماد/رفض) بسجل تدقيق
      const SC = require('./scope');
      if (method === 'GET' && !p[2]) {
        const c = K.computeAll(); const ad = alertDays(); const one = url.searchParams.get('driver');
        const list = [...c.maps.drv.values()].filter(d => (!one || d.code === one) && d.status !== 'غير نشط' && SC.see('drivers', d, u));
        const rows = D.db.prepare("SELECT id,ref_code,kind,name,created_at,created_by,expiry,review,review_by,review_at,review_note FROM attachments WHERE entity='drivers' AND kind IN (" + OPT_DOCS.map(() => '?').join(',') + ') ORDER BY id DESC').all(...OPT_DOCS);
        const latest = new Map(); for (const r of rows) { const k = r.ref_code + '|' + r.kind; if (!latest.has(k)) latest.set(k, r.id); }
        const byId = new Map(rows.map(r => [r.id, r]));
        return send(res, 200, { kinds: DOC_KINDS, kinds_meta: DOC_KINDS.map(k => Object.assign({ kind: k }, docMeta(k))), alert_days: ad, drivers: list.map(d => ({ code: d.code, name: d.name || d.code, phone: d.phone || '', items: OPT_DOCS.map(k => { const id = latest.get(d.code + '|' + k); return { kind: k, optional: !docMeta(k).required_for_intl, meta: docMeta(k), doc: id ? docOut(byId.get(id), ad) : null }; }) })) }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'expiry') {   // الموظف يسجّل أو يعدّل تاريخ انتهاء المستند (يغذي التنبيه الأصفر/الأحمر)
        const b = await readBody(req); const a = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='drivers'").get(+p[2]); if (!a || !DOC_KINDS.includes(a.kind)) throw nf('المستند غير موجود');
        const d = K.computeAll().maps.drv.get(a.ref_code); if (!d || !SC.see('drivers', d, u)) throw nf('المستند غير موجود');
        const ex = okDate(b.expiry); if (ex === null) throw bad('تاريخ الانتهاء لازم يكون بالشكل 2027-03-31');
        D.tx(() => { D.db.prepare('UPDATE attachments SET expiry=? WHERE id=?').run(ex || null, a.id); D.audit(u.username, 'driver_docs_expiry', 'drivers', a.ref_code, { id: a.id, kind: a.kind, from: a.expiry || null, to: ex || null }); });
        D.bump(); return send(res, 200, { ok: true, expiry: ex || null }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'review') {
        const b = await readBody(req); const a = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='drivers'").get(+p[2]); if (!a || !DOC_KINDS.includes(a.kind)) throw nf('المستند غير موجود');
        const d = K.computeAll().maps.drv.get(a.ref_code); if (!d || !SC.see('drivers', d, u)) throw nf('المستند غير موجود');
        const st = b.status === 'ok' ? 'معتمد' : b.status === 'no' ? 'مرفوض' : null; if (!st) throw bad('اختار اعتماد أو رفض');
        const note = String(b.note || '').trim().slice(0, 200); if (st === 'مرفوض' && note.length < 3) throw bad('اكتب سبب الرفض');
        D.tx(() => { D.db.prepare('UPDATE attachments SET review=?, review_by=?, review_at=?, review_note=? WHERE id=?').run(st, u.username, D.now(), st === 'مرفوض' ? note : null, a.id); D.audit(u.username, 'driver_docs_review', 'drivers', a.ref_code, { id: a.id, kind: a.kind, result: st, note: note || undefined }); });
        D.bump(); return send(res, 200, { ok: true, review: st }), true;
      }
      throw nf();
    }
    if (method === 'GET') { const code = url.searchParams.get('driver') || ''; return send(res, 200, { accounts: D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, code).map(accRow) }), true; }
    const b = await readBody(req);
    if (method === 'POST' && !p[1]) {
      const d = K.computeAll().maps.drv.get(String(b.driver || '')); if (!d || !require('./scope').see('drivers', d, u)) throw bad('السائق غير موجود'); if (!AP.isApproved(d)) throw bad('السائق لسه مستني موافقة الإدارة'); if (d.status === 'غير نشط') throw bad('السائق غير نشط');
      const phone = OB.phoneNorm(d.phone); if (!phone) throw bad('سجّل رقم موبايل صحيح للسائق أولاً (اسم المستخدم هو رقم موبايله)');
      if (D.db.prepare('SELECT 1 FROM users WHERE role=? AND party=?').get(ROLE, d.code)) throw bad('السائق له حساب بالفعل');
      if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(phone)) throw require('./msgs').err('DRIVER_PHONE_TAKEN', { phone }, bad);
      const pw = PT.tempPassword(); const h = D.hashPw(pw);
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,phone,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)').run(phone, d.name, ROLE, h.salt, h.hash, d.code, phone, D.now()).lastInsertRowid;
      D.audit(u.username, 'driver_account_create', 'drivers', d.code, { username: phone }); return send(res, 200, { id: Number(id), username: phone, password: pw }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
    }
    if (method === 'PUT' && p[1]) {
      const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(+p[1], ROLE); if (!t) throw nf('الحساب غير موجود'); const out = { ok: true }; const log = {};
      if ('active' in b) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) require('./authtok').purgeUser(t.id); log.active = !!b.active; }
      if (b.reset) { const pw = PT.tempPassword(); const h = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); require('./authtok').endSessions(t.id); out.password = pw; out.username = t.username; log.reset = true; }
      D.audit(u.username, 'driver_account_update', 'drivers', t.party, Object.assign({ username: t.username }, log)); return send(res, 200, out), true;
    }
    throw nf();
  }
  return false;
}
module.exports = { route, ROLE, canManage, driverMe };
