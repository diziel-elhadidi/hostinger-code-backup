'use strict';
const SK = require('./statuskeys');   // STATUS-KEYED-ON-CODE (١ يناير ٢٠٢٧): المقارنة على معنى الحالة مش رسم حروفها
const { clientIp } = require('./netip');
// تطبيق السائق: السائق يدخل بحسابه (رقم موبايله) فيرى رحلته الحالية، يشارك موقعه، ويحدّث مراحل الرحلة.
//   /api/driver/home | points | status     للسائق نفسه (role = driver). السائق يُؤخذ من الجلسة دائماً.
//   /api/driver-accounts                   للإدارة والأوبريشن: إنشاء حساب للسائق أو تعطيله أو إصدار كلمة مرور جديدة
const M = require('./meta'); const D = require('./db'); const CF = require('./custodyflow'); const K = require('./compute'); const EX = require('./extras'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const PT = require('./portal');
// WP-13: العهدة — مكان ووقت وإقرارات وبوابة التحرك (custodyflow)

const ROLE = 'driver';
// DRIVER-PAY-VISIBLE (١ يناير ٢٠٢٧): مستحقات السواق في بوابته تظهر **بس** لو المالك أظهرها له من إدارة
//   عربيته (driver_links.pay_visible). الافتراضي مخفي: غياب القرار = مخفي، مش ظاهر.
let _payColOk = false;
function ensurePayCol() { if (_payColOk) return; try { D.db.exec('ALTER TABLE driver_links ADD COLUMN pay_visible INTEGER NOT NULL DEFAULT 0'); } catch (e) { } _payColOk = true; }
function payVisible(driverCode) { try { ensurePayCol(); return !!D.db.prepare("SELECT 1 FROM driver_links WHERE driver=? AND status='active' AND pay_visible=1 LIMIT 1").get(String(driverCode || '')); } catch (e) { return false; } }
// p54h41: المالك يستطيع أن يكون سائقًا بنفس حساب البوابة — الربط من drivers.user_id لا من الدور
// وضع السائق لحسابات البوابة فقط — ربط حساب موظف بسجل سائق مرفوض في الكود لا في المراجعة
const myDriver = (u) => { if (!u) return null; if (u.role === ROLE) { const _r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return _r ? String(_r.code) : (u.party || null); } if (u.role !== 'portal') return null;
  const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
// مستندات اختيارية للسائقين (قرار محمد 5 ديسمبر 2026): تُطلب من كل السائقين، لكن لا شيء يُقفل لو ناقصة
const OPT_DOCS = ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'];
// بند 384/495 (الموانع): «تأمين» بند جديد — جزء من ثلاثية رخصة/سجل/تأمين المطلوبة قبل أول نقلة (drvgate.js).
const DOC_KINDS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', 'صورة', ...OPT_DOCS];
// بند 495 (الموانع — إصلاح عيب): شاشة مراجعة الموظفين (driver-accounts/docs) كانت بتسرد وتعتمد OPT_DOCS بس —
// يعني «رخصة قيادة» و«بطاقة / سجل تجاري» (والتأمين الجديد) كانت بترفع من السواق بس مستحيل تتعتمد أو تترفض
// (404 "المستند غير موجود" لو حد حاول). REVIEW_DOCS بتضيفهم لشاشة المراجعة الرسمية.
const REVIEW_DOCS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', ...OPT_DOCS];
// DOC-REVIEW-CANON (٣٠ ديسمبر ٢٠٢٦): المطابقة بعد التطبيع — «تأمين» = «التأمين»، و«صورة» = «صورة العربية — أمامي».
// كان `REVIEW_DOCS.includes(a.kind)` بيرجّع ٤٠٤ للمستند الموجود لأن المخزّن بياخد صيغة docscore.
const AK = require('./attachkinds');
const _docCanon = (k) => { try { return AK.canonKind(k, null) || String(k || ''); } catch (e) { return String(k || ''); } };
const REVIEW_CANON = new Set(REVIEW_DOCS.map(_docCanon));
const _isReviewKind = (k) => REVIEW_CANON.has(_docCanon(k));
for (const [c, ty] of [['expiry', 'TEXT'], ['review', 'TEXT'], ['review_by', 'TEXT'], ['review_at', 'TEXT'], ['review_note', 'TEXT']]) if (!D.db.prepare('PRAGMA table_info(attachments)').all().some(x => x.name === c)) D.db.exec(`ALTER TABLE attachments ADD COLUMN ${c} ${ty}`);
const alertDays = () => { const a = Number(K.computeAll().S.alert_days); return Number.isFinite(a) ? a : 30; };
const dayDiff = (iso) => Math.floor((Date.parse(iso + 'T00:00:00Z') - Date.parse(K.todayISO() + 'T00:00:00Z')) / 864e5);
const expState = (iso, ad) => { if (!iso) return 'none'; const n = dayDiff(iso); return n < 0 ? 'expired' : n <= ad ? 'soon' : 'valid'; };   // نفس قاعدة انتهاء التراخيص: أقل من صفر منتهي، حتى أيام التنبيه قرب ينتهي
const okDate = (v) => { const s = String(v || '').trim(); if (!s) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s + 'T00:00:00Z')) || s < '2000-01-01' || s > '2100-12-31') return null; return s; };
const docOut = (r, ad) => ({ id: r.id, kind: r.kind, name: r.name, created_at: r.created_at, created_by: r.created_by, expiry: r.expiry || null, state: expState(r.expiry, ad), days: r.expiry ? dayDiff(r.expiry) : null, review: r.review || null, review_note: r.review_note || '', review_by: r.review_by || null, review_at: r.review_at || null });
const drvDocs = (code) => D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by,expiry,review,review_by,review_at,review_note FROM attachments WHERE entity='drivers' AND ref_code=? ORDER BY id DESC").all(String(code || ''));
const optItems = (code) => { const ad = alertDays(); const all = drvDocs(code); return OPT_DOCS.map(k => { const r = all.find(x => x.kind === k); return { kind: k, optional: true, doc: r ? docOut(r, ad) : null }; }); };
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
const SG = require('./stages');   // 2026-12-14: مراحل الرحلة ١٥ — أزرار السواق الخمسة تيجي من هنا
// PH-19 (بطاقتا 2 و7، قرار Main): «في الطريق» لا يُفتح للسائق لو للرحلة عهدة ولم يؤكد استلامها. التأكيد = custody-confirm بمرحلة «قبل التحرك» أو «بعد التحميل».
const CUST_OK_STAGES = ['قبل التحرك', 'بعد التحميل'];
const custReq = (o) => o.has_custody === 'نعم' || !!D.db.prepare("SELECT 1 FROM custody WHERE 1=1" + D.noTest('custody') + " AND operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' LIMIT 1").get(o.code);
const custOk = (o) => { let l = []; try { l = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {} return Array.isArray(l) && l.some(x => x && CUST_OK_STAGES.includes(x.stage)); };
const canManage = (u) => EX.isMgr(u) || u.role === 'operations';
// UI-014 (2026-12-22): كان POD ممنوع قبل «تم التسليم»، و«تم التسليم» ممنوع قبل POD (stages.js:129) — حلقة مقفولة.
// بقى الرفع مسموح والرحلة في الطريق/متحمّلة، والسقف المالي زي ما هو: مفيش رفع بعد قفل الحساب.
const POD_EARLY = ['تم التحميل', 'في الطريق'];
const podOk = (o) => (K.FIN_OP.has(o.status) || POD_EARLY.includes(String(o.status || ''))) && !o._settled;
// ---- ربط السائق بالشاحنة (p54h38): السائق يطلب، صاحب الشاحنة أو مدير الأسطول يوافق ----
const LK_OPEN = "('pending','active')";
const lkCurrent = (code) => D.db.prepare(`SELECT * FROM driver_links WHERE driver=? AND status IN ${LK_OPEN} ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, id DESC LIMIT 1`).get(code);
const lkCard = (c, r) => { const t = c.maps.trk.get(r.truck) || {}; const p = c.maps.par.get(r.party || '') || {};
  return { id: r.id, status: r.status, truck: { code: r.truck, head_plate: t.head_plate || '', type: t.type || '', tons: t.tons ?? null, region: p.address || '' }, note: r.note || '', at: r.requested_at || r.decided_at || r.ended_at || null, end_reason: r.end_reason || '', driver_name: r._dn || '' }; };   // بيانات الشاحنة فقط قبل الموافقة: لا أي بيانات شخصية عن المالك
const lkTrip = (o) => K.ACTIVE.has(o.status);   // رحلة جارية = فك الربط يحتاج موافقة الأدمن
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
    has_custody: (o.has_custody === 'نعم' || +o.c_custody > 0 || +o.s_custody > 0) ? 'نعم' : 'لا', custody_required: custReq(o), custody_confirmed: custOk(o), custody_ack_text: (() => { try { return require('./custodyack').ackTextInfo(); } catch (e) { return null; } })(), custody_hint: o.custody_hint ?? null, custody_confirms: Array.isArray(cc) ? cc : [], custody_state: (() => { try { return CF.summary(o.code); } catch (e) { return null; } })(), need_waybill: o.need_waybill || 'لا', waybill_status: o.waybill_status || (o.need_waybill === 'نعم' ? 'مطلوبة' : 'غير مطلوبة'), load_weight: o.load_weight ?? null, unload_weight: o.unload_weight ?? null, weight_diff: o.weight_diff ?? null,
    // UI-015 (2026-12-22): الشاشة كانت بتقرا can_load_photo/load_photos ومش بيوصلوا من السيرفر أبدًا
    load_photos: (() => { try { return require('./loadphotos').count(o.code); } catch (e) { return 0; } })(),   // DRIVER-PHOTO-TWO-PATHS-SILENT: بيعدّ المكانين (المرفق + أحداث المراحل)
    recv_name: o.recv_name || '', recv_sign: o.recv_sign || '',   // TRIP-13: إقرار استلام المستلم — الشاشة تعرف مسجل ولا ناقص
    can_load_photo: ['جاري التنفيذ', 'تم التحميل'].includes(String(o.status || '')),
    load_arrived_at: o.load_arrived_at || null, load_done_at: o.load_done_at || null,
    det: (() => { try { return require('./dwell').driverDet(o); } catch (e) { return K.detView(o, 'supplier', false, true); } })(), calc: K.calcView(o), stageEventsActive: (() => { try { const _D = require('./driver-stage-events'); _D.ensureSchema(D.db); return _D.isActive(D.db, o.code); } catch (e) { return false; } })() }; };
// 2026-12-16 (main): بيانات حساب السائق بنفس شكل portal/me بالحرف — التطبيق يقرأ profile/party/security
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

function context(u) { const c = K.computeAll(); const d = c.maps.drv.get(myDriver(u)); if (!d) return null; const ops = c.R.operations.filter(o => o.driver === d.code && AP.isApproved(o)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id); return { c, d, ops, cur: (ops.find(o => TR.ACTIVE.includes(o.status) && (!o.client_ok || o.client_ok === 'موافق')) || ops.find(o => TR.ACTIVE.includes(o.status)) || null) }; }   // PH-19: رحلة منتظرة موافقة العميل لا تقفل باقي رحلات السائق (كانت أحدث رحلة هي التي تُحدد وبتمنع الباقي)
const accRow = (r) => ({ id: r.id, username: r.username, active: !!r.active, must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at });

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (await require('./dwell').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: العطلة — علامات السواق
  if (await require('./weigh').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: الميزان
  // 2026-12-15: حالة البضاعة — إقرار الشحن (مرة واحدة، قبل التحرك) وإقرار التسليم
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && p[3] === 'cargo-condition') {
    // IDOR-CARGO-CONDITION (٢ يناير ٢٠٢٧، الفحص الأمني): البراونش ده كان **قبل** بوابة `myDriver(u)` اللي تحت،
    //   والفحص جوّاه كان `if (_dc && ...)` — أي حساب مش سواق (أو سواق من غير صف في drivers) بيطلع `_dc`
    //   فاضية فالشرط بيتخطّى بالكامل، وcargocond.js مالوش أي فلتر تاني (view/record بـWHERE code=? بس).
    //   النتيجة: أي حساب مسجّل يقرا ويكتب حالة بضاعة أي نقلة بكودها. البوابة بقت هنا، والشرط **fail-closed**:
    //   مفيش كود سواق ⇒ رفض، ومش مجرد «مش متساوي».
    const CC = require('./cargocond');
    const _drv = myDriver(u);
    if (!_drv) throw forbid('هذه الصفحة لحسابات السائقين فقط');
    const _o = D.db.prepare('SELECT code,driver FROM operations WHERE code=?').get(String(p[2]));
    if (!_o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
    if (String(_o.driver || '') !== String(_drv)) throw forbid('هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.');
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
    // DRIVER-ACCEPT-BODY-ONLY-OK (٤٠٢٥): التطبيق بينادي POST /api/driver/accept والكود في الـbody،
    // والسيرفر كان عنده /api/driver/ops/<code>/accept بس ⇒ ٤٠٤ لكل ضغطة «قبول» من التطبيق.
    // نفس المعالج (OA.decideDriver) مش نسخة تانية، والمسار القديم شغال زي ما هو.
    if (p[1] === 'accept' && !p[2] && method === 'POST') {
      let ba = {}; try { ba = (await readBody(req, 4000)) || {}; } catch (e) { ba = {}; }
      const _oc = String(ba.code || ba.trip_code || ba.op || ba.operation || '').trim();
      if (!_oc) throw bad('اكتب كود الرحلة في code — أو استخدم POST /api/driver/ops/<code>/accept');
      try { const ra = OA.decideDriver(u, d.code, _oc, ba.ok === true, ba.note); return send(res, 200, ra), true; }
      catch (e) { if (e.status === 403) throw forbid(e.message); if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
    if (p[1] === 'arrive-load' && method === 'POST') {   // UI-017 (2026-12-22): الشاشة كانت بتنادي مسار مش موجود ⇒ 404 ووقت الوصول مش بيتسجل
      let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { b = {}; }
      const _code = String(b.code || b.trip_code || '').trim();
      if (!_code) throw bad('لا يوجد كود رحلة');
      const o2 = ops.find((x2) => x2.code === _code);
      if (!o2) throw forbid('هذه الرحلة ليست على حسابك');
      if (!['جاري التنفيذ', 'تم التحميل'].includes(String(o2.status || ''))) throw bad('تسجيل الوصول متاح بعد ما تبدأ الرحلة وقبل ما تأكد التحميل');
      if (o2.load_arrived_at) return send(res, 200, { ok: true, already: true, load_arrived_at: o2.load_arrived_at }), true;
      const _at = new Date().toISOString();
      // UI-017 (2026-12-25): كان بيكتب load_time_source — عمود مش على برود ولا في schema.sql ⇒ 500 لكل ضغطة «وصلت للتحميل»
      D.tx(() => D.update('operations', _code, { load_arrived_at: _at }, u.username));
      // STAGE-ARRIVE-LOAD-MISMATCH (٢ يناير ٢٠٢٧): المسار ده (زي أي نسخة قديمة من التطبيق بتناديه) كان بيكتب وقت
      //   الوصول **بس** من غير ما يسجّل المرحلة ٧، فالشاشة تقول «تم» وstageguard يرفض «تم التحميل» بعدها.
      //   على مسار الأحداث الجديد بقى يسجّل المرحلة ٧ كمان (نفس stages.rec بتاعة المكتب) — إحنا مش بنقفل المسار
      //   عشان التطبيقات القديمة ماتقعش، بنخلّيه يكتب الصح. مفيش ازدواج: الفحص بـhas قبل التسجيل.
      let _stage7 = false;
      try {
        const DSE7 = require('./driver-stage-events');
        if (DSE7.isActive(D.db, _code)) {
          const SG7 = require('./stages');
          if (!SG7.has(_code, 7)) { SG7.rec(_code, 7, { user: u.username, role: 'driver', event_at: _at, reason: 'من driver/arrive-load (المسار القديم)' }); _stage7 = true; D.bump(); }
        }
      } catch (e7) { try { require('./auditfail').write({ action: 'arrive_load_stage7_failed', entity: 'operations', entity_id: _code }, e7); } catch (x) { } }
      try { D.audit(u.username, 'arrive_load', 'operations', _code, { at: _at, lat: (+b.lat || null), lng: (+b.lng || null), stage7: _stage7 }); } catch (e) {}
      return send(res, 200, { ok: true, load_arrived_at: _at, stage7: _stage7 }), true;
    }
    // TRIP-13 / UJ-LOAD-27 (٢ يناير ٢٠٢٧، قرار محمد): إقرار استلام المستلم — الاسم في operations.recv_name،
    //   والتوقيع **مرفق** بنوع «توقيع المستلم» في نفس جدول attachments (نفس حماية أدلة التسليم)،
    //   والمرجع في operations.recv_sign. مفيش تعديل بعد الحفظ: المحاولة التانية بترفض.
    if (p[1] === 'receiver' && method === 'POST') {
      if (TR.tooMany('drvrecv|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const b = (await readBody(req, require('./uploadlimits').BODY_MAX)) || {};
      const o = ops.find((x2) => x2.code === String(b.code || '').trim()); if (!o) throw nf('الرحلة غير موجودة');
      const nm = String(b.name || '').trim().slice(0, 120);
      if (!nm) throw bad('اكتب اسم المستلم — إجباري لإقرار الاستلام');
      const row = D.db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code=?').get(o.code) || {};
      if (row.recv_sign) throw bad('إقرار الاستلام متسجل بالفعل على هذه النقلة — مابيتعدلش بعد الحفظ.');
      if (!String(b.data || '').trim()) throw bad('التوقيع مطلوب — ارسم توقيع المستلم قبل الحفظ');
      const f = EX.storeUpload(b.sign_name || 'recv-sign.png', b.data, bad, ['.png', '.jpg', '.jpeg']);
      D.tx(() => {
        D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, 'توقيع المستلم', f.name, f.mime, f.size, f.stored, 'إقرار استلام — المستلم: ' + nm, D.now(), u.username);
        D.update('operations', o.code, { recv_name: nm, recv_sign: f.stored }, u.username);
      });
      D.audit(u.username, 'receiver_ack', 'operations', o.code, { name: nm, stored: f.stored });
      return send(res, 200, { ok: true, recv_name: nm, recv_sign: f.stored }), true;
    }
    if (p[1] === 'sos' && p[2] === 'ping' && method === 'POST') {   // 2026-12-15: تحديث موقع التنبيه كل دقيقة لحد الإقفال
      if (TR.tooMany('drvsos-ping|' + u.id, 90)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة وحاول مرة أخرى' }), true;
      let bp = {}; try { bp = (await readBody(req, 20000)) || {}; } catch (e) { bp = {}; }
      return send(res, 200, require('./drvsos').ping(u, d, bp)), true;
    }
    if (p[1] === 'sos' && method === 'GET') return send(res, 200, require('./drvsos').mine(u, d.code)), true;   // 2026-12-15: تنبيهي المفتوح
    if (p[1] === 'sos' && method === 'POST') {   // زرار الطوارئ: تنبيه + حادث مفتوح + توزيع فوري (drvsos)
      if (TR.tooMany('drvsos|' + u.id, 5)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة وحاول مرة أخرى' }), true;
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/sos', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس التنبيه، لا استغاثة ولا حادث آخر
      let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { b = {}; }
      const out = require('./drvsos').create({ u: u, d: d, cur: cur, b: b, ip: clientIp(req), ua: req.headers['user-agent'] });
      IDM.save(u.id, 'driver/sos', _ik, out);
      return send(res, 200, out), true;
    }
    if (p[1] === 'money' && method === 'GET') {   // «فلوسي»: العهدة والإكرامية من بنود الرحلات الحقيقية — لا أرقام ثابتة ولا «تجريبي»
      // DRIVER-PAY-VISIBLE: مفيش أرقام قبل ما المالك يظهرها على العربية. الرفض هنا مش في الشاشة بس —
      //   أي طلب مباشر على المسار بيرجع 403، فالبيانات نفسها ما بتوصلش للعميل.
      if (!payVisible(d.code)) { const _e = forbid('مستحقاتك مش ظاهرة دلوقتي — المالك هو اللي يقرر إظهارها من إدارة عربيته.'); _e.code = 'PAY_HIDDEN'; throw _e; }
      const r2 = (n) => Math.round((+n || 0) * 100) / 100;
      const done = ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status)).slice(0, 40);
      const trips = done.map(o => {
        const custody = r2((c.R.custody || []).filter(x => x.operation === o.code && x.state === 'سارية').reduce((t, x) => t + (+x.amount || 0), 0));
        const tip = r2(+o.s_tip || 0);
        return { code: o.code, date: o.delivery_date || o.start_date || '', route: (o.from_place || '—') + ' ← ' + (o.to_place || '—'), status: o.status, custody, tip_client: 0, tip_company: 0, tip_total: tip };
      });
      const tot = trips.reduce((a, t) => ({ custody: a.custody + t.custody, tip: a.tip + t.tip_total }), { custody: 0, tip: 0 });
      const note = trips.length
        ? 'آخر ' + trips.length + ' رحلة مسلّمة على حسابك. العهدة جزء من حساب المركبة لا أجرتك، والإكرامية بند مسجّل على الرحلة.'
        : 'لا توجد رحلات مُسلَّمة على حسابك حتى الآن، فالأرقام صفر. وستظهر أول رحلة تُسلَّم هنا.';
      return send(res, 200, { trips, totals: { custody: r2(tot.custody), tip_client: 0, tip_company: 0, tip_total: r2(tot.tip) }, note }), true;
    }
    if (p[1] === 'home' && method === 'GET') {
      const _plc = (() => { const m = new Map(); try { for (const r of D.db.prepare('SELECT code, name, lat, lng FROM places').all()) m.set(String(r.code), r); } catch (e) {} return m; })();
      const month = c.today.slice(0, 7);
      const invites = D.db.prepare('SELECT di.*, p.name AS party_name, a.name AS agent_name FROM driver_invites di LEFT JOIN parties p ON p.code=di.party LEFT JOIN agents a ON a.code=di.agent WHERE di.driver=? ORDER BY di.id DESC LIMIT 20').all(d.code);
      const lk = lkCurrent(d.code);
      return send(res, 200, { driver: { code: d.code, name: d.name, driver_code: d.driver_code || d.code, username: d.display_handle || '' }, pay: { visible: payVisible(d.code) }, link: lk ? lkCard(c, lk) : null, link_history: D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status IN ('ended','withdrawn') ORDER BY id DESC LIMIT 10").all(d.code).map(r => lkCard(c, r)), company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', sos_phone: c.S.sos_phone || '', every: TR.SEND_EVERY,
        current: cur ? Object.assign(tripView(c, cur, _plc), { live: TR.live(cur.code, true), accept: OA.view(cur, 'driver', d.code), stage_events_active: (() => { try { const _D = require('./driver-stage-events'); _D.ensureSchema(D.db); return _D.isActive(D.db, cur.code); } catch (e) { return false; } })(),
          stage_clock: (() => { try { return require('./driver-stage-events').stageTimesFor(D.db, cur.code); } catch (e) { return { source: null, times: {}, skew_s: {}, warn: [] }; } })(),
          weigh: (() => { try { const WM = require('./weighmatch'); const d = WM.diffOf(cur); const st = d.out === true ? 'pending_approval' : (d.out === false ? 'ok' : 'no_data');
            return { tolerance: d.tol, load_kg: d.load, unload_kg: d.unload, diff_kg: d.diff, allowed_kg: d.allowed, state: st, label: st === 'pending_approval' ? 'مستنية موافقة' : (st === 'ok' ? 'مطابقة' : 'لا يوجد وزن بعد') }; } catch (e) { return null; } })() }) : null, history: ops.filter(o => o !== cur).slice(0, 30).map(o => Object.assign(tripView(c, o, _plc), { accept: OA.view(o, 'driver', d.code) })),
        // UI-148 (قرار محمد ٢٥ ديسمبر): السيرفر كان بيختار رحلة جارية واحدة والباقي — حتى الجديدة المستنية قبولك —
        //   كان بيتحط تحت «السابقة» من غير زرار قبول. دلوقتي المستني قبولك بيتبعت في قايمة لوحدها مع زرار.
        waiting: (() => { try { return ops.filter((o) => (!cur || o.code !== cur.code) && String(o.driver || '') === String(d.code) && !TR.ACTIVE.includes(o.status)).map((o) => Object.assign(tripView(c, o, _plc), { accept: OA.view(o, 'driver', d.code) })).filter((o) => o.accept && o.accept.can_act); } catch (e) { return []; } })(),
        invites, stats: { total: ops.filter(o => o.status !== 'ملغاة').length, month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length } }), true;
    }
    if (p[1] === 'points' && method === 'POST') {
      if (TR.tooMany('drv|' + u.id, 40)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/points', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس الدفعة، لا نقاط مكررة
      if (!cur) return send(res, 200, { ok: true, ended: true, saved: 0 }), true;
      const b = await readBody(req, 20000); const _out = { ok: true, saved: TR.savePoints(cur.code, b.points), every: TR.SEND_EVERY }; IDM.save(u.id, 'driver/points', _ik, _out); return send(res, 200, _out), true;
    }
    // 2026-12-15: أحداث المراحل الستة (العطلة) من تطبيق السواق: مسار جديد جنب driver/status، ومرحلة واحدة بتكتب على الرحلة (STAGE_EVENTS_ACTIVE)
    if (p[1] === 'stage-event' || p[1] === 'stage-times') {
      const DSE = require('./driver-stage-events'); DSE.ensureSchema(D.db);
      const _q = (() => { try { return new URL(String(req.url || ''), 'http://x').searchParams; } catch (e) { return new URLSearchParams(); } })();
      const _body = method === 'POST' ? ((await readBody(req, 30e6)) || {}) : null;
      const _code = String((_body ? _body.trip_code : _q.get('code')) || '').trim();
      if (!_code) throw bad('لا يوجد كود رحلة');
      const _raw = D.db.prepare('SELECT code, driver, status, driver_ok, owner_ok, price_mode, truck FROM operations WHERE code=?').get(_code);
      if (!_raw) throw nf('الرحلة غير موجودة');
      const _mine = ops.find(x2 => x2.code === _code);
      if (!_mine) throw forbid('هذه الرحلة ليست على حسابك');
      if (method === 'GET' && p[1] === 'stage-times') { const o2 = DSE.handleStageTimes(D.db, _code); return send(res, o2.status, Object.assign({ stage_events_active: DSE.isActive(D.db, _code) }, o2.json)), true; }
      if (method !== 'POST') throw nf();
      if (['تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(_raw.status || ''))) throw bad('هذه الرحلة أُقفلت، ولا أحداث جديدة عليها');
      if (method === 'POST') { const _blk = OA.startBlock(_raw); if (_blk) throw bad(_blk); }
      if (!DSE.isActive(D.db, _code)) { const e = bad('هذه الرحلة ما زالت على مسار الأزرار القديم (driver/status)'); e.status = 409; e.extra = { code: 'STAGE_EVENTS_NOT_ACTIVE' }; throw e; }
      if (TR.tooMany('drvse|' + u.id, 120)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const _out = DSE.handleStageEvent(D.db, _body, { actor: u.username, saveFile: (meta, buf) => {
        const pl = _body.payload || {}; const f = EX.storeUpload(pl.name || 'photo.jpg', pl.data, bad, ['.jpg', '.jpeg', '.png']);
        // الأنواع الموجودة بس (شاشات المستندات بتعرض SHIPMENT_KINDS): صورة البضاعة = «صورة»، والبوليصة الموقّعة = «بوليصة شحن». المرحلة والخانة في الملاحظة.
        const kind = meta.slot === 'bol' ? 'بوليصة شحن' : 'صورة';
        D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('operations', _code, kind, f.name, f.mime, f.size, f.stored, 'من تطبيق السواق (أحداث المراحل) — ' + _body.stage + ' — ' + (meta.slot === 'bol' ? 'بوليصة موقّعة' : 'صورة بضاعة'), D.now(), u.username, 'driver_app', _body.captured_at || null, pl.lat != null ? +pl.lat : null, pl.lng != null ? +pl.lng : null);
        return f.stored;
      } });
      // 2026-12-28 (بند DRIVER-STAGE-EVENTS-SILENT-CATCH): كان catch فاضي — لو التدقيق وقع،
      //   الحدث يتسجل في op_stage_events ومحدش يعرف إن سطر التدقيق ضاع. بقى بيطلع في auditfail.
      if (_out.status === 200 && _out.json && _out.json.deduped === false) { try { D.audit(u.username, 'stage_event', 'operations', _code, { stage: _body.stage, kind: _body.kind || 'stage', action: _body.action }); D.bump(); } catch (e) { try { require('./auditfail').write({ action: 'stage_event', entity: 'operations', entity_id: _code, username: u.username, detail: { stage: _body.stage, kind: _body.kind || 'stage' } }, e); } catch (x) { } } }
      if (_out.status === 409 && _out.json && _out.json.code) { try { D.audit(u.username, 'stage_event_blocked', 'operations', _code, { stage: _body.stage, code: _out.json.code }); } catch (e) { try { require('./auditfail').write({ action: 'stage_event_blocked', entity: 'operations', entity_id: _code, username: u.username, detail: { stage: _body.stage, code: _out.json.code } }, e); } catch (x) { } } }
      return send(res, _out.status, _out.json), true;
    }
    // UI-017 (2026-12-23): الويب المنشور بينادي `driver/arrive-load` وماكانش موجود.
    // alias على نفس منطق `driver/status` بالحرف — نفس البوابات ونفس رسالة
    // الـ٤٠٩ لو النقلة على مسار الأحداث الجديد، مش مسار موازي بمنطق مكرر.
    const _arriveAlias = p[1] === 'arrive-load';
    if ((p[1] === 'status' || _arriveAlias) && method === 'POST') {
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/status', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس المرحلة، لا تقدّم مزدوج
      // 2026-12-15: الرحلة على مسار الأحداث الجديد = مرحلة واحدة يُكتب عليها. الطلبات القديمة والطابور القديم يُرَدّان بكود ثابت حتى يتركها التطبيق.
      if (cur) { let _act = true; try { _act = require('./driver-stage-events').isActive(D.db, cur.code); } catch (e2) { _act = true; try { require('./auditfail').write({ action: 'stage_path_check_failed', entity: 'operations', entity_id: cur.code }, e2); } catch (x) {} }
        if (_act) {
          // UI-149 (٣١ ديسمبر ٢٠٢٦): الويب مفيهوش شاشة المسار الجديد. لو الضغطة ليها **نفس** المرحلة
          // في المسار الجديد (تم التحميل ⇒ load_end · تم التسليم ⇒ unload_end) بنسجّل نفس حدث المرحلة
          // بدل ما السواق يتعطل بـ٤٠٩ «حدّث التطبيق» — مفيش حدث مخترع ولا مصدر تاني للحقيقة.
          // اللي مالوش مكافئ حرفي بيرجع ٤٠٩ زي ما هو.
          const _DSE = require('./driver-stage-events');
          const _stMap = _DSE.legacyStatusStage(STAGES[STAGES.indexOf(cur.status) + 1]);
          // TRIP-13: «تم التسليم» مابيتمّش من غير إقرار استلام المستلم (اسم + توقيع محفوظ كدليل)
          if (_stMap === 'unload_end') {
            const _ra = D.db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code=?').get(cur.code) || {};
            if (!String(_ra.recv_name || '').trim()) { const _e = bad('اكتب اسم المستلم في «إقرار استلام المستلم» قبل تسجيل التسليم'); _e.extra = { code: 'RECV_NAME_REQUIRED' }; throw _e; }
            if (!String(_ra.recv_sign || '').trim()) { const _e = bad('توقيع المستلم مطلوب قبل تسجيل التسليم — ارسمه في «إقرار استلام المستلم»'); _e.extra = { code: 'RECV_SIGN_REQUIRED' }; throw _e; }
          }
          if (_stMap) {
            let _evOut;
            try {
              _evOut = _DSE.handleStageEvent(D.db, { client_event_id: 'web-' + _ik, trip_code: cur.code, stage: _stMap, kind: 'stage', action: 'ok', captured_at: new Date().toISOString() }, { actor: u.username });
            } catch (e3) { _evOut = null; try { require('./auditfail').write({ action: 'web_stage_map_failed', entity: 'operations', entity_id: cur.code, detail: { stage: _stMap } }, e3); } catch (x) { } }
            if (_evOut) {
              try { D.audit(u.username, 'stage_event', 'operations', cur.code, { stage: _stMap, kind: 'stage', action: 'ok', via: 'web_legacy_status' }); D.bump(); } catch (e4) { }
              // TRIP-06/TRIP-10 (٢ يناير ٢٠٢٧): الحدث كان بيتكتب في driver_stage_events بس، ومرحلة المكتب
              //   (op_stage_events) وحالة النقلة ماكانوش بيتحركوا — فالسواق يسجّل «اتحركت» والنقلة تفضل زي ما هي
              //   في شاشة الأوبريشن والتتبع. بقى: نفس اللي المسار القديم بيعمله (stages.rec + تحديث الحالة)،
              //   بشرط عدم التكرار (لو المرحلة متسجلة بالفعل مش بنكتبها تاني).
              try {
                const SGm = require('./stages');
                const _oS = _DSE.OFFICE_STAGE_OF ? _DSE.OFFICE_STAGE_OF[_stMap] : null;
                if (_oS && !SGm.has(cur.code, _oS)) SGm.rec(cur.code, _oS, { user: u.username, role: u.role, lat: null, lng: null, reason: 'من مسار أحداث المراحل (web)' });
              } catch (e5) { try { require('./auditfail').write({ action: 'stage_office_sync_failed', entity: 'operations', entity_id: cur.code }, e5); } catch (x) { } }
              { const _to2 = STAGES[STAGES.indexOf(cur.status) + 1];
                if (_to2 && _to2 !== cur.status && ['تم التحميل', 'في الطريق', 'تم التسليم'].includes(_to2)) {
                  try { D.tx(() => D.update('operations', cur.code, { status: _to2 }, u.username)); } catch (e6) { }
                } }
              return send(res, _evOut.status, _evOut.json), true;
            }
          }
          return send(res, 409, { error: 'هذه الرحلة على مسار الأحداث الجديد في التطبيق. حدّث التطبيق وسجّل المراحل من الشاشة الجديدة.', error_en: 'This trip uses the new stage-event flow. Update the app and record stages from the new screen.', code: 'STAGE_EVENTS_ACTIVE' }), true;
        } }
      if (!cur) throw bad('لا توجد رحلة جارية'); const b = await readBody(req); const i = STAGES.indexOf(cur.status); const to = STAGES[i + 1];
      //       موجة ١: المرحلة تتغير على النقلة التي في يد السائق فقط — كود خطأ = رفض
      const asked = String(b.code || '').trim();
      if (asked && asked !== String(cur.code)) throw bad('تغيّرت الرحلة التي بيدك. حدّث الصفحة.');
      if (!asked) { try { D.audit(u.username, 'stage_no_code', 'operations', cur.code, null); } catch (e) {} }
      // الـalias بيحسب المرحلة بنفسه (الويب القديم مابيبعتش `to`)، والباقي زي ما هو.
      if (!to || (!_arriveAlias && b.to !== to)) throw bad('تغيّرت حالة الرحلة من مكان آخر. حدّث الصفحة.');
      if (to === 'تم التحميل') { const _lp = require('./loadphotos').count(cur.code); if (!_lp) throw bad('قبل ما تسجّل التحميل: صوّر الشحنة وهي بتتحمل — صورة واحدة كفاية. من زرار «صورة التحميل» أو من صور مرحلة التحميل في الرحلة، وبعدها اضغط تم التحميل.'); }   // 2026-12-13 (محمد): صورة التحميل إجبارية · DRIVER-PHOTO-TWO-PATHS-SILENT: البوابة بتقرا المسارين
      // EX-098 (2026-12-12): المراحل لا تعدي قبل قبول السائق وموافقة مالك الشاحنة — نفس بوابة opsaccept
      if (String(cur.driver_ok || '') === 'لا') throw bad('أنت رفضت هذه الرحلة. تواصل مع غرفة التشغيل قبل أي حركة.');
      if (String(cur.owner_ok || '') === 'لا' && String(cur.price_mode || '').trim() === 'بانتظار موافقة المورد على السعر') throw bad('المورد رفض السعر. كلّم غرفة التشغيل.');
      if (!OA.PAST_START.includes(String(cur.status || '')) && String(cur.price_mode || '').trim() === 'بانتظار موافقة المورد على السعر' && OA.isThirdParty(cur.truck) && String(cur.owner_ok || '') !== 'نعم') throw bad('الرحلة بانتظار موافقة المورد على السعر — لن تبدأ قبل أن يوافق.');
      if (!OA.PAST_START.includes(String(cur.status || '')) && String(cur.driver_ok || '') !== 'نعم') throw bad('يجب قبول الرحلة أولًا من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة.');
      if (cur.client_ok && cur.client_ok !== 'موافق') throw bad(cur.client_ok === 'مرفوض' ? 'العميل رفض الشاحنة. انتظر تعليمات الشركة.' : 'الرحلة في انتظار موافقة العميل على الشاحنة.');

      // سجل عهدة ساري · مكان ووقت العهدة · إقرار السواق · تفويض لو اللي أقر مفوَّض · إقرار العميل
      if (to === 'في الطريق') {
        // 2026-12-22: بوابة العهدة من custodyack (قرار محمد ١٩ ديسمبر: إقرار مزدوج — العميل أقر بالدفع والسواق أقر بالاستلام).
        // custodyack كانت موجودة ومربوطة في التيست ومحدش بيستخدمها في مسار السواق؛ البوابة القديمة كانت custodyflow لوحدها.
        const _caRow = D.db.prepare('SELECT * FROM operations WHERE code=?').get(cur.code) || cur;
        // أمر-١٩٣/١ (محمد، ٢٣ ديسمبر ٢٠٢٦ ٢:٠٠ ص): القفل اتحوّل warn — الشرط باقي واللوج بيقول مين الناقص.
        // نص بند CUSTODY-ACK-SCREEN بيطلب «يرجع يمنع»؛ التعارض مرفوع لـ main للمراجعة، والسلوك الحالي زي القرار.
        // ٢٨ ديسمبر ٢٠٢٦ (محمد، قرار ٧:٤٧م): «إقرار العميل والسواق قبل التحرك يمنع التحرك (مش تحذير)».
        // ده بيقلب أمر-١٩٣/١ (٢٣ ديسمبر) اللي كان بيحوّله warn — والتحويل ده بقى **منع** برسالة
        // بتسمّي الطرف الناقص، وصف تدقيق باسم custody_ack_block_move (مش warn).
        if (!require('./custodyack').bothOk(_caRow)) {
          const _miss = require('./custodyack').missingSide(_caRow);
          // CUSTODYACK-SWALLOWED-AUDIT (٢٨ ديسمبر ٢٠٢٦، main ١٠:١٥م): كان `catch (e) {}` — يعني منع تحرك
          // بسبب العهدة يقدر يعدّي **من غير أي أثر**. دلوقتي فشل كتابة التدقيق بيتسجل في auditfail
          // (نفس مسار custodyack.js:100) والمنع بيفضل منع. مفيش رقم بيتغيّر — تسجيل بس.
          try { D.audit(u && u.username, 'custody_ack_block_move', 'operations', cur.code, { missing: _miss, policy: 'block', to: 'في الطريق' }); }
          catch (e) { try { require('./auditfail').write({ action: 'custody_ack_block_move', entity: 'operations', entity_id: cur.code, username: u && u.username, detail: { missing: _miss, policy: 'block' } }, e); } catch (x) {} }
          const _e = bad('التحرك ممنوع قبل الإقرار المزدوج على العهدة — الناقص: ' + _miss + '. يجب أن يقر العميل بالدفع والسواق يقر بالاستلام الأول.');
          _e.extra = { custody_ack: { missing: _miss, both_ok: false }, code: cur.code, stage: 'قبل التحرك' };
          throw _e;
        }
        const _g = CF.gate(cur.code); if (!_g.ok) { const _first = _g.conditions.find((x) => !x.ok) || {};
        const _msg = _first.key === 'driver_ack' ? 'أكّد استلام العهدة الأول، وبعدها تقدر تتحرك. اضغط «أكدت استلام العهدة» في نفس الشاشة.' : ('مش هتتحرك من التحميل قبل شروط بوابة العهدة: ' + _g.blocked.join(' · '));
        const e = bad(_msg); e.extra = { custody_gate: _g, need_custody_confirm: _first.key === 'driver_ack', code: cur.code, stage: 'قبل التحرك' }; throw e; } }
      // TRIP-AGREE-GATE (قرار محمد ٢٨ ديسمبر ٢٨٤٩٦٩٠٩٧): مفيش «في الطريق» قبل ما العميل يأكد اتفاق الأرقام في التطبيق
      if (to === 'في الطريق') { const _ag = require('./tripagree').startGate(cur.code); if (!_ag.ok) { const _e = bad(_ag.reason); _e.extra = { agree_gate: _ag, code: cur.code }; throw _e; } }
      // TRIP-13 / UJ-LOAD-27: إقرار استلام المستلم (اسم + توقيع) شرط لإتمام «تم التسليم»
      if (to === 'تم التسليم') {
        const _ra = D.db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code=?').get(cur.code) || {};
        if (!String(_ra.recv_name || '').trim()) { const _e = bad('اكتب اسم المستلم في «إقرار استلام المستلم» قبل تسجيل التسليم'); _e.extra = { code: 'RECV_NAME_REQUIRED' }; throw _e; }
        if (!String(_ra.recv_sign || '').trim()) { const _e = bad('توقيع المستلم مطلوب قبل تسجيل التسليم — ارسمه في «إقرار استلام المستلم»'); _e.extra = { code: 'RECV_SIGN_REQUIRED' }; throw _e; }
      }
      // UJ-MOVE-GATE-WIRE (2026-12-22): مسار السائق كان بيعدي من غير بوابة المقدم — نفس الحارس المشترك
      // اللي على مسار الإدارة في stages.js، مش نسخة تانية من المنطق.
      if (to === 'في الطريق') require('./paygate').guardMove(cur.code, u, b);
      // UJ-LOAD-GATE-WIRE: نفس بوابة الدفع قبل «تم التحميل» — مسار السائق كان بيعدي من غيرها
      if (to === 'تم التحميل') require('./paygate').guard(cur.code, u, b);
      // بند 494 (2026-12-17): مفيش «تم التحميل» من غير سعر عميل محسوب — حاجز عند المصدر
      if (to === 'تم التحميل' && K.clientTotal(cur) == null) { const e = bad('سعر العميل مش محسوب على الرحلة دي. مش هينفع تتسجل «تم التحميل» قبل ما التسعير يتحدد. كلّم التسعير أو غرفة التشغيل.'); e.extra = { need_client_price: true, code: cur.code, stage: 'تم التحميل' }; throw e; }
      // 2026-12-19 (مراجعة أمنية — بند ٩): المسار القديم كان بيسجل «تم التسليم» بلا إثبات — نفس بوابة المراحل.
      if (to === 'تم التسليم') { const _S = require('./stages'); const _dp = _S.deliveryProofOk(cur.code); if (!_dp.ok) throw bad(_dp.why); const _wb = _S.weightBlock(cur.code); if (!_wb.ok) throw bad(_wb.why); }
      const patch = { status: to }; if (to === 'تم التسليم' && !cur.delivery_date) patch.delivery_date = K.todayISO();
      D.tx(() => D.update('operations', cur.code, patch, u.username)); try { require('./stages').rec(cur.code, { 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13 }[to], { user: u.username, role: u.role }); } catch (e) { console.error('stage rec', e.message); } require('./notify').tripStage(cur.code, to, u); const _tv = tripView(c, Object.assign({}, cur, { status: to })); const _out = { ok: true, status: to, stage_no: _tv.stage_no, stage_index: _tv.stage_index, driver_stages: _tv.driver_stages }; IDM.save(u.id, 'driver/status', _ik, _out); return send(res, 200, _out), true;
    }
    if (p[1] === 'profile-docs' && method === 'GET') return send(res, 200, { docs: drvDocs(d.code).map(r => Object.assign(r, { state: expState(r.expiry, alertDays()) })), kinds: DOC_KINDS, optional_kinds: OPT_DOCS, items: optItems(d.code), enforce: (() => { try { return require('./docsgate').enforce(); } catch (e) { return true; } })() }), true;
    if (p[1] === 'profile-docs' && method === 'POST') {   // رفع/استبدال مستند لسجل السائق (مسار منفصل عن مستندات الرحلات) (نفس جدول مرفقات السائق، والقديم يبقى سجلًا)
      if (TR.tooMany('drvdocs|' + u.id, 12)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
      const b = await readBody(req, require('./uploadlimits').BODY_MAX);   // UI-152: نفس حد الواجهة (٢٠ ميجا للملف)
      const kind = DOC_KINDS.includes(b.kind) ? b.kind : null; if (!kind) { const e = bad('اختار نوع المستند من القائمة. المسموح: ' + DOC_KINDS.join(' / ')); e.code = 'KIND_NOT_ALLOWED'; e.en = 'Choose a document type from the list. Allowed: Driving licence / ID or commercial register / Insurance / Photo / Drug test certificate / Criminal record / Entry permit / Visa.'; throw e; }
      const expiry = okDate(b.expiry); if (expiry === null) throw bad('تاريخ الانتهاء يجب أن يكون بالشكل ٢٠٢٧-٠٣-٣١');
      const SRC = require('./imgsrc'); const _sm = SRC.meta(b);
      const UP = require('./uploads'); UP.checkExt(b.name, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf'], bad); const _sha = UP.hashOfB64(b.data);
      const _dup = _sha ? UP.findByHash(_sha, d.code) : null;
      if (_dup && _dup.attachment_id) return send(res, 200, { ok: true, id: _dup.attachment_id, duplicate: true, sha256: _sha, message: 'هذه الصورة مرفوعة من قبل على ملفك — استخدمنا المرفق نفسه بدل إنشاء نسخة أخرى.' }), true;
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
      const b = await readBody(req, require('./uploadlimits').BODY_MAX); const o = ops.find(x2 => x2.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
      if (!['جاري التنفيذ', 'تم التحميل'].includes(String(o.status || ''))) throw bad('صورة التحميل بتترفع قبل تأكيد التحميل فقط');
      const n = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind='صور التحميل'").get(o.code).c;
      if (n >= 6) throw bad('تم رفع الحد الأقصى من صور التحميل لهذه الرحلة');
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.pdf']);
      D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, 'صور التحميل', f.name, f.mime, f.size, f.stored, 'من تطبيق السائق', D.now(), u.username);
      D.audit(u.username, 'attach', 'operations', o.code, { name: f.name, kind: 'صور التحميل', size: f.size }); D.bump(); return send(res, 200, { ok: true, load_photos: n + 1 }), true;
    }
    // DRIVER-STAGE-GATE-REASON-ONLY-AFTER-CLICK (٢ يناير ٢٠٢٧، قاعدة محمد: «كل شرط منع يظهر قبل الضغط
    //   كسبب مقفول»): نفس منطق لوحة أسباب المنع في شاشة الأوبريشن، لكن لمراحل السواق. describe فقط —
    //   بيقرا نفس الشروط اللي مسار الكتابة بيقراها (stageguard · PREV · بوابة العهدة · إقرار المستلم ·
    //   سعر العميل) وبيرجّع لكل مرحلة: مسجلة؟ متاحة؟ ولا مقفولة وليه. مفيش كتابة ولا تغيير حالة.
    if (p[1] === 'stages' && p[2] === 'gates' && method === 'GET') {
      const SGg = require('./stages'); const NUMg = { 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12, 13: 13 };
      const _OPENg = require('./statuses').OPEN_OP_STATUSES;
      const _dcg = String((d && (d.code || d)) || '');
      const o = D.db.prepare('SELECT code,status,client_ok FROM operations WHERE driver=?' + D.noTest('operations') + ' AND status IN (?,?,?) ORDER BY start_date DESC, rowid DESC LIMIT 1').get(_dcg, _OPENg[0], _OPENg[1], _OPENg[2]);
      if (!o) return send(res, 200, { ok: true, code: null, stages: [] }), true;
      const need = { 7: 'جاري التنفيذ', 8: 'جاري التنفيذ', 10: 'تم التحميل', 12: 'في الطريق', 13: 'في الطريق' };
      const ra = D.db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code=?').get(o.code) || {};
      // DRIVER-FIRST-STAGE-LOCKED-CIRCULAR (٢ يناير ٢٠٢٧): أحداث السواق بتتكتب في driver_stage_events بأسماء
      //   (depart_load …) مش في op_stage_events، فـ`SGg.has` ماكانتش شايفاها ⇒ المرحلة تتسجل والسيرفر يرد ٢٠٠
      //   والزرار اللي بعدها يفضل مقفول. الحكم بقى على المصدرين (نفس خريطة OFFICE_STAGE_OF).
      const _evs = (() => { try { return new Set(D.db.prepare('SELECT DISTINCT stage FROM driver_stage_events WHERE trip_code=?').all(o.code).map((r) => String(r.stage))); } catch (e) { return new Set(); } })();
      const _doneBy = (n) => { if (SGg.has(o.code, n)) return true; try { const map = require('./driver-stage-events').OFFICE_STAGE_OF || {}; return Object.keys(map).some((k) => Number(map[k]) === Number(n) && _evs.has(k)); } catch (e) { return false; } };
      const out = SGg.DRIVER_STAGES.map((st) => {
        const label = SGg.DRIVER_LABELS[st] || SGg.NAMES[st];
        const done = _doneBy(st);
        let why = '';
        if (!done) {
          if (o.client_ok && !require('./statuskeys').isApproved(o.client_ok)) why = 'الرحلة في انتظار موافقة العميل على الشاحنة.';
          else if (need[st] && String(o.status || '') !== need[st]) why = 'المرحلة دي بعد ما النقلة تبقى «' + need[st] + '».';
          else if (!_doneBy(SGg.PREV[st])) {   // DRIVER-FIRST-STAGE-LOCKED-CIRCULAR: مرحلة مكتبية = المكتب يسجلها، مش «سجّلها انت»
            const _pv = SGg.PREV[st]; const _office = !SGg.DRIVER_STAGES.includes(_pv);
            why = _office ? ('المرحلة «' + SGg.NAMES[_pv] + '» يسجلها المكتب — كلّم التشغيل قبل ما تسجّل «' + (SGg.DRIVER_LABELS[st] || SGg.NAMES[st]) + '».')
              : ('لازم تسجّل «' + (SGg.DRIVER_LABELS[_pv] || SGg.NAMES[_pv]) + '» الأول.'); }
          if (!why) { try { const g = require('./stageguard').check(o.code, st, { mode: 'driver' }); if (!g.ok) why = String(g.why || 'شرط المرحلة ناقص.'); } catch (e) { } }
          if (!why && st === 8) { try { if (require('./compute').clientTotal(o) == null) why = 'سعر العميل غير محسوب على هذه الرحلة — التسعير لازم يتحدد الأول.'; } catch (e) { } }
          if (!why && st === 10) { try { const g2 = require('./custodyflow').gate(o.code); if (!g2.ok) why = 'شروط بوابة العهدة ناقصة: ' + (g2.blocked || []).join(' · '); } catch (e) { } }
          if (!why && st === 13) {
            if (!String(ra.recv_name || '').trim()) why = 'اكتب اسم المستلم في «إقرار استلام المستلم» الأول.';
            else if (!String(ra.recv_sign || '').trim()) why = 'توقيع المستلم مطلوب في «إقرار استلام المستلم» الأول.';
          }
        }
        return { stage: st, label: label, done: !!done, ok: !done && !why, why: why || null };
      });
      return send(res, 200, { ok: true, code: o.code, status: o.status || '', stages: out }), true;
    }
    if (p[1] === 'pod' && method === 'POST') {   // السائق يرفع صورة إثبات التسليم (إيصال الاستلام الموقّع)
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'driver/pod', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = مرفق واحد فقط، لا صورة مكررة
      if (TR.tooMany('drvpod|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const b = await readBody(req, require('./uploadlimits').BODY_MAX); const o = ops.find(x2 => x2.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
      if (!podOk(o)) throw bad(o._settled ? 'حساب الرحلة اتقفل ومش محتاج مستندات تانية' : 'ارفع إثبات التسليم بعد تأكيد التسليم');
      if (o._pod >= 6) throw bad('تم رفع الحد الأقصى من الصور لهذه الرحلة');
      // SIGN-POD-NOT-LINKED-TO-CLOSE (٢ يناير ٢٠٢٧): إثبات التسليم من السواق بقى يمرّ على **نفس** pflow.pod
      //   اللي البورتال بيستخدمها — بتكتب المرفق وتحدد proof_doc_id/closed_at. قبل كده كان بيكتب مرفق
      //   على جنب من غير ما يلمس القفل، فالنقلة تفضل مفتوحة للأبد رغم إن الإثبات مرفوع.
      //   الكتابة اليدوية اتشالت (مسار كتابة واحد) عشان مايبقاش فيه مرفقين لنفس الصورة.
      const PF = require('./pflow');
      const _res = PF.pod({ code: o.code, status: o.status }, 'سواق', u.username,
        { name: b.name, data: b.data, note: 'من تطبيق السائق' },
        (nm, dt) => EX.storeUpload(nm, dt, bad, ['.jpg', '.jpeg', '.png', '.pdf']),
        (by, action, entity, id, detail) => D.audit(by, action, entity, id, detail),
        K.POD_KIND, 'driver-app');
      if (_res && _res.locked) { const _l = { ok: true, pod: o._pod, locked: true, closed_at: _res.closed_at, note: 'الرحلة مقفولة بالفعل — الإثبات مسجل' }; IDM.save(u.id, 'driver/pod', _ik, _l); return send(res, 200, _l), true; }
      D.bump(); const _out = { ok: true, pod: o._pod + 1, closed_at: _res.closed_at || null, proof_doc_id: _res.doc || null }; IDM.save(u.id, 'driver/pod', _ik, _out); return send(res, 200, _out), true;
    }
    // BOL-DRIVER (٢٩ ديسمبر ٢٠٢٦، أمر محمد): السواق يقرا بوليصة نقلته ويوقّعها من حسابه.
    if (p[1] === 'bol' && method === 'GET' && p[2] !== 'print') {
      const _q = new URL(req.url, 'http://x'); const code = String(_q.searchParams.get('code') || (cur && cur.code) || '').trim();
      const o = ops.find((x2) => x2.code === code); if (!o) throw nf('الرحلة غير موجودة');
      const BOL = require('./bol');
      const rows = (BOL.listByOp ? BOL.listByOp(code) : []) || [];
      const b = rows.find((r) => r && r.status === 'valid') || rows[0] || null;
      if (!b) throw nf('مفيش بوليصة صادرة على الرحلة دي لسه');
      const sn = typeof b.snapshot === 'string' ? JSON.parse(b.snapshot) : (b.snapshot || {});
      const full = BOL.get ? (BOL.get(b.id) || b) : b;
      const sigs = (full.signatures || []).filter((z) => z && z.role === 'driver').map((z) => ({ name: z.signer_name, at: z.signed_at, method: z.method }));
      return send(res, 200, { bol_no: b.bol_no, version: b.version, status: b.status, issued_at: b.issued_at, verify_code: b.verify_code || '',
        from_place: (sn.route || {}).from_place || '', to_place: (sn.route || {}).to_place || '', cargo: (sn.cargo || {}).desc || '', tons: (sn.cargo || {}).tons != null ? (sn.cargo || {}).tons : null,
        plate: (sn.truck || {}).plate || '', receiver: (sn.parties && sn.parties.receiver) || null, agent: (sn.parties && sn.parties.agent) || null,
        print_url: '/api/driver/bol/print?code=' + encodeURIComponent(code), signed: sigs, can_sign: sigs.length === 0 }), true;
    }
    if (p[1] === 'bol' && p[2] === 'print' && method === 'GET') {   // BOL-DRIVER: نسخة السائق للقراءة/الطباعة
      const _q = new URL(req.url, 'http://x'); const code = String(_q.searchParams.get('code') || (cur && cur.code) || '').trim();
      const o = ops.find((x2) => x2.code === code); if (!o) throw nf('الرحلة غير موجودة');
      const BOL = require('./bol'); const rows = (BOL.listByOp ? BOL.listByOp(code) : []) || [];
      const b = rows.find((r) => r && r.status === 'valid') || rows[0] || null; if (!b) throw nf('مفيش بوليصة صادرة على الرحلة دي لسه');
      const full = BOL.get ? (BOL.get(b.id) || b) : b;
      const html = BOL.printHtml(Object.assign({}, full, { signatures: full.signatures || [] }), 'driver', { gate: false });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(html), true;
    }
    if (p[1] === 'bol' && p[2] === 'sign' && method === 'POST') {   // BOL-DRIVER: توقيع السواق على البوليصة
      const bd = await readBody(req, 4000); const code = String((bd && bd.code) || (cur && cur.code) || '').trim();
      const o = ops.find((x2) => x2.code === code); if (!o) throw nf('الرحلة غير موجودة');
      const BOL = require('./bol'); const rows = (BOL.listByOp ? BOL.listByOp(code) : []) || [];
      const b = rows.find((r) => r && r.status === 'valid') || rows[0] || null; if (!b) throw nf('مفيش بوليصة صادرة على الرحلة دي لسه');
      const nm = String((bd && bd.name) || d.name || '').trim(); if (!nm) throw bad('اكتب اسم الموقّع');
      const out = BOL.sign(b.id, { role: 'driver', signerName: nm, method: 'تطبيق السواق' }, u.username);
      return send(res, 200, { ok: true, bol_no: out && out.bol_no, signed_by: nm, at: D.now() }), true;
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
      NT.safe(() => { const ids = new Set(NT.staffExact(['ops_mgr', 'operations', 'admin'])); NT.notify([...ids], { title: 'ملاحظة من السواق', title_en: 'Note from the driver', body: `النقلة ${o.code}: ${note.slice(0, 120)}`, body_en: `Trip ${o.code}: ${note.slice(0, 120)}`, url: '/staff/#/operations/' + o.code, tag: 'dnote-' + id , type: 'trip'}); });
      const _out = { ok: true, id }; IDM.save(u.id, 'driver/note', _ik, _out);
      return send(res, 200, _out), true;
    }
    if (p[1] === 'custody-confirm' && method === 'POST') {
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur; if (!o) throw nf('الرحلة غير موجودة');
      const VALID = ['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'];
      const stage = VALID.includes(b.stage) ? b.stage : null; if (!stage) throw bad('اختار مرحلة تأكيد العهدة');
      let list = []; try { list = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {} if (!Array.isArray(list)) list = [];
      const note = String(b.note || '').trim().slice(0, 200) || null;
      // قرار محمد ٢٠٢٦-١٢-٢٣: الإقرار بيتسجل بس لما السواق يشوف النص ويأكده في الشاشة —
      // نسخة النص + بصمتها لازم ييجوا من الشاشة، وبنرفض قبل أي كتابة لو مش مطابقين.
      const _ackTx = (b.ack_text_version || b.ack_text_hash) ? require('./custodyack').checkAckText({ version: b.ack_text_version, hash: b.ack_text_hash }) : null;
      // WEB-CUSTODY-ACK-MISSING-TEXT-VERSION-HASH: لو الشاشة بعتت من غير نسخة النص، الإقرار مايتسجلش
      // وده مش بيبان للسواق. بنسجّله في التدقيق كمراقبة (مش منع) عشان أي عميل بيبعت ناقص يبان بالاسم.
      if (!_ackTx) { try { D.audit(u.username, 'custody_ack_text_missing', 'operations', o.code, { stage, from: 'driver/custody-confirm' }); } catch (e) {} }
      const _at = D.now();
      list.push({ stage, at: _at, note, by: u.username, text_version: _ackTx ? _ackTx.version : null, text_hash: _ackTx ? _ackTx.hash : null });
      let _ack = null; let stage9 = false;
      D.tx(() => { D.update("operations", o.code, { custody_confirms: JSON.stringify(list) }, u.username); D.audit(u.username, 'driver_custody_confirm', 'operations', o.code, { stage, note });
        // WP-13: الإقرار يتسجل في custody_acks بمكانه ووقته (مكان/وقت الوصول للتحميل لو مش مبعوتين)
        _ack = CF.recordDriverAck(o.code, { stage, note, at: _at, by_user: u.username, lat: b.lat, lng: b.lng });
        // WP-09 (TRIP-09): إقرار استلام العهدة بعد التحميل يسجّل مرحلة العهدة (٩) في سجل الرحلة
        if (SK.norm(stage) === SK.norm('بعد التحميل')) { try { stage9 = SG.markCustody(o.code, { user: u.username, role: u.role, event_at: _at, reason: 'إقرار السائق باستلام العهدة بعد التحميل' }); } catch (e) {} } });
      CF.sync(o.code);
      // 2026-12-22: نفس الإقرار يتسجل في custodyack (custody_driver_ack) — الإقرار المزدوج اللي بيتحقق منه البوابة.
      // 2026-12-23 (قرار محمد): مايتسجلش غير بالنسخة والبصمة اللي جايين من شاشة النص — مش إقرار تلقائي.
      if (_ackTx) require('./custodyack').driverAck({ op: o.code, user: u, note, photo_id: b.photo_id, text_version: _ackTx.version, text_hash: _ackTx.hash, ip: (req.socket && req.socket.remoteAddress) || null });
      return send(res, 200, { ok: true, custody_confirms: list, stage9, custody_ack_recorded: !!_ackTx, ack: _ack ? { at: _ack.at, stage: _ack.stage, place: _ack.place } : null, gate: CF.gate(o.code) }), true;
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
          NT.notify([...ids], { title: 'تم تسليم البوليصة للعميل', title_en: 'Bill of lading delivered to the client', body: `السائق أكّد تسليم أصل البوليصة للرحلة ${o.code}.`, body_en: `The driver confirmed handing the original bill of lading to the client for trip ${o.code}.`, tag: 'wb-' + o.code , type: 'doc'});
        });
      }
      return send(res, 200, { ok: true, waybill_status: st }), true;
    }
    // UI-016 (2026-12-23): بلاغ عطل/حادث من السواق. الويب بينادي `driver/incident`
    // والراوت ماكانش موجود خالص (٤٠٤). `driver/sos` طوارئ مش بلاغ، و`portal/reports`
    // للعميل — فده مسار جديد بيسجّل في نفس جدول `incidents` زي portal.js.
    if (p[1] === 'incident' && method === 'POST') {
      const b = (await readBody(req, 20000)) || {};
      const type = String(b.type || 'عطل أو حادث').trim().slice(0, 60) || 'عطل أو حادث';
      const details = String(b.details || '').trim().slice(0, 1000);
      if (details.length < 5) throw bad('اكتب ما حدث (٥ حروف على الأقل) — التشغيل لازم يفهم المشكلة.');
      const op = String(b.code || b.operation || (cur && cur.code) || '').trim();
      let row = null;
      if (op) {
        // جدول `operations` مافيهوش عمود `client` (العميل على العرض: offers.client).
        // الاستعلام القديم كان بيرمي ٥٠٠ "no such column: client" — التيست هو اللي كشفه.
        row = D.db.prepare('SELECT code, driver FROM operations WHERE code=?').get(op);
        if (!row) throw nf('النقلة غير موجودة');
        if (String(row.driver || '') !== String(u.party || '')) throw forbid('البلاغ على نقلاتك وحدها.');
      }
      let clientCode = '';
      if (op) {
        try { const of = D.db.prepare('SELECT client FROM offers WHERE code=(SELECT offer FROM operations WHERE code=?)').get(op); clientCode = (of && of.client) || ''; } catch (e) {}
      }
      const who = 'من التطبيق: ' + (u.name || u.username);
      const open = D.db.prepare("SELECT COUNT(*) c FROM incidents WHERE reported_by=? AND status='مفتوح'").get(who).c;
      if (open >= 20) throw bad('عندك بلاغات كتير مفتوحة. فريق ديزل هيرد عليها الأول.');
      const code = D.tx(() => D.insert('incidents', { date: K.todayISO(), type, status: 'مفتوح', title: (type + (op ? ' • ' + op : '') + (u.name ? ' • ' + u.name : '')).slice(0, 120), operation: op || null, party: clientCode || u.party || null, details, reported_by: who }, u.username));
      const NT = require('./notify');
      NT.safe(() => {
        const ids = new Set(NT.staffExact(['ops_mgr', 'operations', 'admin']));
        NT.notify([...ids], { title: 'بلاغ من سواق', title_en: 'Report from a driver', body: `النقلة ${op || '—'}: ${details.slice(0, 120)}`, body_en: `Trip ${op || '—'}: ${details.slice(0, 120)}`, url: '/staff/#/incidents', tag: code, type: 'incident' });
      });
      return send(res, 200, { ok: true, code }), true;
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
      // WEIGHT-SHORTAGE-MESSAGE-UNIT (١ يناير ٢٠٢٧): العمود operations.load_weight **بالكيلو** (portal.js:793
      // بيسمّيه weight_kg، وweighmatch بيكتبه من صافي تذاكر الميزان بالكيلو، وصف التيست فيه 15000).
      // الحد القديم ٥٠٠ كان بيرفض أي حمل فوق نص طن لو الوحدة كيلو — بقى ٥٠٠٫٠٠٠ (٥٠٠ طن سقف تعقّل).
      if (b.load_weight != null && b.load_weight !== '') { const v = +b.load_weight; if (!(v > 0 && v <= 500000)) throw bad('وزن التحميل غير صحيح (بالكيلوجرام)'); patch.load_weight = K.round2(v); }
      if (b.unload_weight != null && b.unload_weight !== '') { const v = +b.unload_weight; if (!(v >= 0 && v <= 500000)) throw bad('وزن التفريغ غير صحيح (بالكيلوجرام)'); patch.unload_weight = K.round2(v); }
      if (!Object.keys(patch).length) throw bad('اكتب وزن التحميل أو وزن التفريغ');
      if (patch.load_weight != null && !hasPhoto('load')) throw bad('وزن التحميل يحتاج صورة تذكرة الميزان الأول — صوّر التذكرة من شاشة الوزن، وبعدها سجّل الرقم.');
      if (patch.unload_weight != null && !hasPhoto('unload')) throw bad('وزن التفريغ يحتاج صورة تذكرة الميزان الأول — صوّر التذكرة من شاشة الوزن، وبعدها سجّل الرقم.');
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
          NT.notify([...ids], { title: 'تنبيه عجز وزن في الرحلة', title_en: 'Weight shortage alert', body: `النقلة ${o.code}: التحميل ${lw} طن، التفريغ ${uw} طن (عجز ${diff} طن).`, body_en: `Trip ${o.code}: load ${lw} t, unload ${uw} t (short by ${diff} t).`, url: '/staff/#/operations/' + o.code, tag: 'wdiff-' + o.code , type: 'trip'});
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
        if (!AP.isApproved(d) || d.status === 'غير نشط') throw bad('حسابك في انتظار اعتماد الإدارة أو غير نشط');
        if (D.db.prepare(`SELECT 1 FROM driver_links WHERE driver=? AND status IN ${LK_OPEN}`).get(d.code)) throw bad('لديك طلب أو ارتباط قائم بالفعل. اسحب طلبك أولًا إذا أردت تغيير الشاحنة.');
        const b = await readBody(req); const q = String(b.truck || b.plate || '').trim(); if (!q) throw bad('اكتب لوحة الشاحنة');
        const key = q.toUpperCase().replace(/\s+/g, '');
        const t = c.R.trucks.find(x => x.code.toUpperCase() === key || String(x.head_plate || '').toUpperCase().replace(/\s+/g, '') === key);
        if (!t) throw nf('الشاحنة غير موجودة. راجع اللوحة أو تواصل مع صاحب الشاحنة.');
        if (!AP.isApproved(t)) throw bad('الشاحنة في انتظار اعتماد الإدارة');
        if (D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active'").get(t.code)) throw bad('هذه الشاحنة مرتبطة بسائق آخر الآن');
        const note = String(b.note || '').trim().slice(0, 200) || null; const party = t.supplier || t.owner1 || null;
        const id = Number(D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at) VALUES(?,?,?,'pending',?,?,?)").run(d.code, t.code, party, note, u.username, D.now()).lastInsertRowid);
        D.audit(u.username, 'driver_link_request', 'drivers', d.code, { id, truck: t.code, party: party || undefined });
        // p54h42: صاحب الشاحنة الذي يسوقها بنفسه — موافقته على طلبه تلقائية، ونسجل طلبًا وموافقة في سطرين منفصلين
        const pm = u.role === 'portal' ? PT.permsOf(u) : null;
        const selfOwner = !!pm && pm.owner === true && party && String(u.party) === String(party);
        if (selfOwner) {
          D.db.prepare("UPDATE driver_links SET status='active', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), id);
          D.audit(u.username, 'driver_link_self_approved', 'drivers', d.code, { id, truck: t.code, party, self: true, note: 'المالك وافق على طلبه بنفسه (self)' });
          return send(res, 200, { ok: true, id, status: 'active', self_approved: true }), true;
        }
        const ids = lkPartyUsers(party); const NT = require('./notify');
        if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب ربط سائق', body: `${require('./notifytext').cleanName(d.name) || 'سواق'} طلب يتربط بالشاحنة ${t.head_plate || t.code}.`, url: '/client/#/drivers', tag: 'drvlink-' + id , type: 'drivers'}));
        return send(res, 200, { ok: true, id }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'unlink') {   // السائق يطلب فك الربط
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=? AND status='active'").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        if (lkUnlinkOf(lk.id)) throw bad('يوجد طلب فك مفتوح بالفعل على هذا الارتباط');
        const b = await readBody(req); const reason = String(b.reason || '').trim().slice(0, 200); if (!reason) throw bad('اكتب سبب الفك');
        const busy = lkBusy(c, lk); const id = Number(D.db.prepare("INSERT INTO driver_unlinks(link,by_side,by_user,reason,status,admin_needed,created_at) VALUES(?,'driver',?,?, 'pending',?,?)").run(lk.id, u.username, reason, busy ? 1 : 0, D.now()).lastInsertRowid);
        D.audit(u.username, 'driver_unlink_request', 'drivers', d.code, { link: lk.id, truck: lk.truck, admin_needed: busy ? 1 : 0 });
        const NT = require('./notify');
        if (busy) { const ids = NT.staffExact(['admin', 'ops_mgr']); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب فك ربط أثناء رحلة جارية', body: `${d.name} طلب فك الربط بالشاحنة ${lk.truck} وفيه رحلة جارية. القرار مستني موافقتك.`, url: '/staff/#/drivers', tag: 'drvunlink-' + id , type: 'drivers'})); }
        else { const ids = lkPartyUsers(lk.party); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب فك ربط', body: `${d.name} طلب فك الربط بالشاحنة ${lk.truck}: ${reason}`, url: '/client/#/drivers', tag: 'drvunlink-' + id , type: 'drivers'})); }
        return send(res, 200, { ok: true, id, admin_needed: busy ? 1 : 0 }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'unlink-approve') {   // السائق يوافق على فك طلبه المالك
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=? AND status='active'").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        const rq = lkUnlinkOf(lk.id); if (!rq || rq.by_side !== 'party') throw bad('لا طلب فك من صاحب الشاحنة');
        if (rq.admin_needed) { D.db.prepare("UPDATE driver_unlinks SET status='admin_pending', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id); D.audit(u.username, 'driver_unlink_agreed', 'drivers', d.code, { link: lk.id, waiting: 'admin' }); return send(res, 200, { ok: true, waiting: 'admin' }), true; }
        D.tx(() => { D.db.prepare("UPDATE driver_unlinks SET status='approved', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id); lkEnd(lk, u.username, rq.reason); });
        D.audit(u.username, 'driver_unlink_approved', 'drivers', d.code, { link: lk.id, truck: lk.truck });
        return send(res, 200, { ok: true, status: 'ended' }), true;
      }
      if (method === 'DELETE' && p[2] && p[3] === 'unlink') {   // إلغاء طلب الفك
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND driver=?").get(+p[2], d.code); if (!lk) throw nf('الربط غير موجود');
        const rq = lkUnlinkOf(lk.id); if (!rq || rq.by_side !== 'driver') throw bad('لا يوجد طلب فك منك');
        D.db.prepare("UPDATE driver_unlinks SET status='cancelled', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), rq.id);
        D.audit(u.username, 'driver_unlink_cancel', 'drivers', d.code, { link: lk.id }); return send(res, 200, { ok: true }), true;
      }
      if (method === 'DELETE' && p[2]) {   // سحب الطلب قبل القبول (بند 9): يختفي من عند السائق والشاحنة تبقى متاحة
        const r = D.db.prepare('SELECT * FROM driver_links WHERE id=? AND driver=?').get(+p[2], d.code); if (!r) throw nf('الطلب غير موجود');
        if (r.status !== 'pending') throw bad('تم البتّ في الطلب ولا يمكن سحبه');
        D.db.prepare("UPDATE driver_links SET status='withdrawn', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, D.now(), 'سحبه السائق', r.id);
        D.audit(u.username, 'driver_link_withdraw', 'drivers', d.code, { id: r.id, truck: r.truck });
        const ids = lkPartyUsers(r.party); const NT = require('./notify');
        if (ids.length) NT.safe(() => NT.notify(ids, { title: 'سائق سحب طلب الربط', body: `${d.name} سحب طلبه على الشاحنة ${r.truck}.`, url: '/client/#/drivers', tag: 'drvlink-' + r.id , type: 'drivers'}));
        return send(res, 200, { ok: true }), true;
      }
    }
    return false;   // DRIVER-ROUTER-SWALLOWS-NAMESPACE (2026-12-22): كان throw nf() فبيبلع كل راوتر متسجل بعده على /driver/* (custodyack كان dead code)
  }
  if (p[0] === 'driver-links') {   // 2026-12-11 (EX-000020): ربط السواق بالعربيات من شاشة الموظفين — الجدول كان بيتكتب من تطبيق السواق وبوابة المورد بس
    const MGRS = ['admin', 'executive', 'data', 'fleet_mgr', 'ops_mgr', 'operations'];
    if (!MGRS.includes(u.role) && !require('./perms').can(u, 'drivers', 'view')) throw forbid('ربط السواق بالعربيات لمدير الأسطول أو التشغيل أو الإدارة');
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
      if (D.db.prepare("SELECT 1 FROM driver_links WHERE driver=? AND status='active'").get(dc)) throw bad('هذا السائق مرتبط بشاحنة بالفعل — افكك الارتباط أولًا');
      if (D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active'").get(tc)) throw bad('هذه الشاحنة مرتبطة بسائق آخر — افكك الارتباط أولًا');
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
      if (lk.status !== 'active') throw bad('هذا الارتباط غير نشط');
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
        const rows = D.db.prepare("SELECT id,ref_code,kind,name,created_at,created_by,expiry,review,review_by,review_at,review_note FROM attachments WHERE entity='drivers' ORDER BY id DESC").all().filter((r) => _isReviewKind(r.kind));   // DOC-REVIEW-CANON: الفلترة بالكود بعد التطبيع
        const latest = new Map(); for (const r of rows) { const k = r.ref_code + '|' + r.kind; if (!latest.has(k)) latest.set(k, r.id); }
        const byId = new Map(rows.map(r => [r.id, r]));
        return send(res, 200, { kinds: REVIEW_DOCS, alert_days: ad, drivers: list.map(d => ({ code: d.code, name: d.name || d.code, phone: d.phone || '', items: REVIEW_DOCS.map(k => { const id = latest.get(d.code + '|' + k); return { kind: k, optional: OPT_DOCS.includes(k), doc: id ? docOut(byId.get(id), ad) : null }; }) })) }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'expiry') {   // الموظف يسجّل أو يعدّل تاريخ انتهاء المستند (يغذي التنبيه الأصفر/الأحمر)
        const b = await readBody(req); const a = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='drivers'").get(+p[2]); if (!a || !_isReviewKind(a.kind)) throw nf('المستند غير موجود');
        const d = K.computeAll().maps.drv.get(a.ref_code); if (!d || !SC.see('drivers', d, u)) throw nf('المستند غير موجود');
        const ex = okDate(b.expiry); if (ex === null) throw bad('تاريخ الانتهاء يجب أن يكون بالشكل ٢٠٢٧-٠٣-٣١');
        D.tx(() => { D.db.prepare('UPDATE attachments SET expiry=? WHERE id=?').run(ex || null, a.id); D.audit(u.username, 'driver_docs_expiry', 'drivers', a.ref_code, { id: a.id, kind: a.kind, from: a.expiry || null, to: ex || null }); });
        D.bump(); return send(res, 200, { ok: true, expiry: ex || null }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'review') {
        const b = await readBody(req); const a = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='drivers'").get(+p[2]); if (!a || !_isReviewKind(a.kind)) throw nf('المستند غير موجود');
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
      const d = K.computeAll().maps.drv.get(String(b.driver || '')); if (!d || !require('./scope').see('drivers', d, u)) throw bad('السائق غير موجود'); if (!AP.isApproved(d)) throw bad('السائق لا يزال في انتظار موافقة الإدارة'); if (d.status === 'غير نشط') throw bad('السائق غير نشط');
      const phone = OB.phoneNorm(d.phone); if (!phone) throw bad('سجّل رقم موبايل صحيح للسائق أولًا (اسم المستخدم هو رقم موبايله)');
      if (D.db.prepare('SELECT 1 FROM users WHERE role=? AND party=?').get(ROLE, d.code)) throw bad('السائق له حساب بالفعل');
      if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(phone)) throw require('./msgs').err('DRIVER_PHONE_TAKEN', { phone }, bad);
      const pw = PT.tempPassword(); const h = D.hashPw(pw);
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,phone,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)').run(phone, d.name, ROLE, h.salt, h.hash, d.code, phone, D.now()).lastInsertRowid;
      try { require('./persons').onAccountCreated({ username: phone, entity: 'drivers', entity_code: d.code, role: 'سائق' }); } catch (e) { }   // persons-link-hook
      D.audit(u.username, 'driver_account_create', 'drivers', d.code, { username: phone }); return send(res, 200, { id: Number(id), username: phone, password: pw }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
    }
    if (method === 'PUT' && p[1]) {
      const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(+p[1], ROLE); if (!t) throw nf('الحساب غير موجود'); const out = { ok: true }; const log = {};
      if ('active' in b) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) require('./authtok').endSessions(t.id); log.active = !!b.active; }
      if (b.reset) { const pw = PT.tempPassword(); const h = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); require('./authtok').endSessions(t.id); out.password = pw; out.username = t.username; log.reset = true; }
      D.audit(u.username, 'driver_account_update', 'drivers', t.party, Object.assign({ username: t.username }, log)); return send(res, 200, out), true;
    }
    throw nf();
  }
  return false;
}
// 2026-12-21 (تدقيق): كانت podpolicy.js بتنادي dr.ownsOp وهي مش موجودة — الشرط كان بيتخطى بصمت
// (متغطي بـtypeof)، فالسواق كان يقدر يسجّل إثبات تسليم على نقلة مش بتاعته.
function ownsOp(u, o) {
  const dc = String(myDriver(u) || '').trim();
  const od = String((o && o.driver) || '').trim();
  return !!(dc && od && dc === od);
}
module.exports = { route, ROLE, canManage, driverMe, ownsOp, ensurePayCol, payVisible };
