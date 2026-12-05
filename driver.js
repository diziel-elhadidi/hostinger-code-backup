'use strict';
// تطبيق السائق: السائق يدخل بحسابه (رقم موبايله) فيرى رحلته الحالية، يشارك موقعه، ويحدّث مراحل الرحلة.
//   /api/driver/home | points | status     للسائق نفسه (role = driver). السائق يُؤخذ من الجلسة دائماً.
//   /api/driver-accounts                   للإدارة والأوبريشن: إنشاء حساب للسائق أو تعطيله أو إصدار كلمة مرور جديدة
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const PT = require('./portal');

// ===== حساب السائق الموسّع (main 2026-12-05): دفعات الإصلاح وحساب العربية =====
// عربيات السائق: المربوطة بيه برابط فعّال + اللي ساقها في رحلات معتمدة
function myTrucks(c, d) {
  const set = new Set();
  for (const r of D.db.prepare("SELECT truck FROM driver_links WHERE driver=? AND status='active'").all(d.code)) set.add(String(r.truck));
  for (const o of c.R.operations) if (o.driver === d.code && AP.isApproved(o) && o.status !== 'ملغاة') set.add(String(o.truck));
  return set;
}
const REPAIR_STATUS = ['غير مدفوع', 'مدفوع جزئيًا', 'مدفوع']; const REPAIR_PAID = 'مدفوع';
const EXP_CATS = ['وقود', 'صيانة', 'إطارات', 'قطع غيار', 'رسوم طريق', 'تأمين وتراخيص', 'مرتب سائق', 'غسيل وتشحيم', 'غرامات', 'أخرى'];
const INC_CATS = ['إيراد خارجي', 'أخرى'];
const cats = (kind) => { const S = D.getSettings() || {}; const l = kind === 'expense' ? S.car_expense_categories : S.car_income_categories; return Array.isArray(l) && l.length ? l : kind === 'expense' ? EXP_CATS : INC_CATS; };
// الجداول الجديدة بتتعمل مرة واحدة عند التشغيل (مافيش عمود جديد على drivers أو trucks)
try {
  D.db.exec(`CREATE TABLE IF NOT EXISTS repair_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, driver_code TEXT, truck_code TEXT, date TEXT, workshop TEXT, description TEXT, amount REAL, paid_amount REAL DEFAULT 0, status TEXT, created_at TEXT);
    CREATE INDEX IF NOT EXISTS repair_payments_drv ON repair_payments(driver_code, truck_code);
    CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT);
    CREATE INDEX IF NOT EXISTS car_entries_truck ON car_entries(truck, date);`);
  { const have = new Set(D.db.prepare('PRAGMA table_info(repair_payments)').all().map(r => r.name)); if (!have.has('paid_amount')) D.db.exec('ALTER TABLE repair_payments ADD COLUMN paid_amount REAL DEFAULT 0'); }
} catch (e) { console.error('driver: table create failed', e && e.message); }

const ROLE = 'driver';
// p54h41: المالك يقدر يبقى سائق بنفس حساب البوابة — الربط من drivers.user_id مش من الدور
const myDriver = (u) => { if (!u) return null; if (u.role === ROLE) return u.party; if (u.role !== 'portal') return null;   // وضع السائق لحسابات البوابة بس — ربط حساب موظف بسجل سائق مرفوض في الكود مش في المراجعة
  const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };
const DOC_KINDS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'صورة'];
const drvDocs = (code) => D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by FROM attachments WHERE entity='drivers' AND ref_code=? ORDER BY id DESC").all(String(code || ''));
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
// PH-19 (بطاقتا 2 و7، قرار Main): «في الطريق» مش بيتفتح للسائق لو للرحلة عهدة وما أكدش استلامها. التأكيد = custody-confirm بمرحلة «قبل التحرك» أو «بعد التحميل».
const CUST_OK_STAGES = ['قبل التحرك', 'بعد التحميل'];
const custReq = (o) => o.has_custody === 'نعم' || !!D.db.prepare("SELECT 1 FROM custody WHERE operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' LIMIT 1").get(o.code);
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
const tripView = (c, o) => { const of_ = c.maps.off.get(o.offer) || {}; const st = o.status === 'مقفلة مالياً' ? 'تم التسليم' : o.status; const i = STAGES.indexOf(st);
  let cc = []; try { cc = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch {}
  return { code: o.code, start_date: o.start_date, from_place: o.from_place || '', to_place: o.to_place || '', cargo: of_.cargo || '', tons: o.tons ?? of_.tons ?? null, plate: o.plate || '', status: st, stage: i, cancelled: o.status === 'ملغاة', next: i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null, delivery_date: o.delivery_date || null, pod: o._pod || 0, can_pod: podOk(o), waiting_client: !!(o.client_ok && o.client_ok !== 'موافق'),
    has_custody: o.has_custody || 'لا', custody_required: custReq(o), custody_confirmed: custOk(o), custody_hint: o.custody_hint ?? null, custody_confirms: Array.isArray(cc) ? cc : [], need_waybill: o.need_waybill || 'لا', waybill_status: o.waybill_status || (o.need_waybill === 'نعم' ? 'مطلوبة' : 'غير مطلوبة'), load_weight: o.load_weight ?? null, unload_weight: o.unload_weight ?? null, weight_diff: o.weight_diff ?? null,
    det: K.detView(o, 'supplier', false, true), calc: K.calcView(o) }; };
function context(u) { const c = K.computeAll(); const d = c.maps.drv.get(myDriver(u)); if (!d) return null; const ops = c.R.operations.filter(o => o.driver === d.code && AP.isApproved(o)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id); return { c, d, ops, cur: (ops.find(o => TR.ACTIVE.includes(o.status) && (!o.client_ok || o.client_ok === 'موافق')) || ops.find(o => TR.ACTIVE.includes(o.status)) || null) }; }   // PH-19: رحلة مستنية موافقة العميل ما تقفلش باقي رحلات السائق (كانت أحدث رحلة هي اللي بتتحدد وبتمنع الباقي)
// سبب انتهاء رفع النقاط لما مفيش رحلة جارية. لو التطبيق بعت trip (حتى فاضي) فهو المرجع: completed لو الرحلة دي خلصت أو اتلغت، غير كده no_trip. لو ما بعتش (نسخة قديمة) نعتبرها completed لو للسائق تسليم النهارده.
const DONE_ST = ['تم التسليم', 'مقفلة مالياً', 'ملغاة'];
const endReason = (ops, trip, today, sent) => { if (sent) { const t = trip ? ops.find(o => o.code === String(trip)) : null; return t && DONE_ST.includes(t.status) ? 'completed' : 'no_trip'; } return ops.some(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && o.delivery_date === today) ? 'completed' : 'no_trip'; };
const accRow = (r) => ({ id: r.id, username: r.username, active: !!r.active, must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at });

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'driver') {
    if (!myDriver(u)) throw forbid('هذه الصفحة لحسابات السائقين فقط'); const x = context(u); if (!x) throw nf('السائق المرتبط بالحساب غير موجود'); const { c, d, ops, cur } = x;
    if (p[1] === 'home' && method === 'GET') {
      const month = c.today.slice(0, 7);
      const invites = D.db.prepare('SELECT di.*, p.name AS party_name, a.name AS agent_name FROM driver_invites di LEFT JOIN parties p ON p.code=di.party LEFT JOIN agents a ON a.code=di.agent WHERE di.driver=? ORDER BY di.id DESC LIMIT 20').all(d.code);
      const lk = lkCurrent(d.code);
      return send(res, 200, { driver: { code: d.code, name: d.name }, link: lk ? lkCard(c, lk) : null, link_history: D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status IN ('ended','withdrawn') ORDER BY id DESC LIMIT 10").all(d.code).map(r => lkCard(c, r)), company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', every: TR.SEND_EVERY,
        current: cur ? Object.assign(tripView(c, cur), { live: TR.live(cur.code, true) }) : null, history: ops.filter(o => o !== cur).slice(0, 30).map(o => tripView(c, o)),
        invites, stats: { total: ops.filter(o => o.status !== 'ملغاة').length, month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length } }), true;
    }
    if (p[1] === 'points' && method === 'POST') {
      if (TR.tooMany('drv|' + u.id, 40)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      if (!cur) { const nb = await readBody(req, 20000).catch(() => ({})); return send(res, 200, { ok: true, ended: true, reason: endReason(ops, nb && nb.trip, c.today, !!nb && Object.prototype.hasOwnProperty.call(nb, 'trip')), saved: 0 }), true; }   // reason: completed = رحلة السائق خلصت، no_trip = مفيش رحلة شغالة (التطبيق يفضل جاهز)
      const b = await readBody(req, 20000); return send(res, 200, { ok: true, saved: TR.savePoints(cur.code, b.points), every: TR.SEND_EVERY }), true;
    }
    if (p[1] === 'status' && method === 'POST') {
      if (!cur) throw bad('لا توجد رحلة جارية'); const b = await readBody(req); const i = STAGES.indexOf(cur.status); const to = STAGES[i + 1];
      if (!to || b.to !== to) throw bad('الرحلة اتحدّثت من مكان تاني. حدّث الصفحة.');
      if (cur.client_ok && cur.client_ok !== 'موافق') throw bad(cur.client_ok === 'مرفوض' ? 'العميل رفض السيارة. استنى تعليمات الشركة.' : 'الرحلة مستنية موافقة العميل على السيارة.');
      if (to === 'في الطريق' && custReq(cur) && !custOk(cur)) { const e = bad('أكّد استلام العهدة الأول، وبعدها تقدر تتحرك. اضغط «أكدت استلام العهدة» في نفس الشاشة.'); e.extra = { need_custody_confirm: true, code: cur.code, stage: 'قبل التحرك' }; throw e; }
      const patch = { status: to }; if (to === 'تم التسليم' && !cur.delivery_date) patch.delivery_date = K.todayISO();
      D.tx(() => D.update('operations', cur.code, patch, u.username)); require('./notify').tripStage(cur.code, to, u); return send(res, 200, { ok: true, status: to }), true;
    }
    if (p[1] === 'profile-docs' && method === 'GET') return send(res, 200, { docs: drvDocs(d.code), kinds: DOC_KINDS }), true;
    if (p[1] === 'profile-docs' && method === 'POST') {   // رفع/استبدال مستند لسجل السائق (مسار منفصل عن مستندات الرحلات) (نفس جدول مرفقات السائق، والقديم يفضل سجل)
      if (TR.tooMany('drvdocs|' + u.id, 12)) throw bad('محاولات كتير. استنى دقيقة وجرّب تاني.');
      const b = await readBody(req, 12e6);
      const kind = DOC_KINDS.includes(b.kind) ? b.kind : null; if (!kind) throw bad('اختار نوع المستند: رخصة قيادة أو بطاقة/سجل أو صورة');
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
      const prev = D.db.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code=? AND kind=? ORDER BY id DESC LIMIT 1").get(d.code, kind);
      const id = D.tx(() => { const r = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('drivers', d.code, kind, f.name, f.mime, f.size, f.stored, prev ? 'استبدال للمرفق #' + prev.id : 'رفع من وضع السائق', D.now(), u.username);
        D.audit(u.username, prev ? 'driver_docs_replace' : 'driver_docs_upload', 'drivers', d.code, { kind, name: f.name, id: Number(r.lastInsertRowid), replaced: prev ? prev.id : undefined }); return Number(r.lastInsertRowid); });
      D.bump(); return send(res, 200, { ok: true, id, replaced: prev ? prev.id : null }), true;
    }
    if (p[1] === 'pod' && method === 'POST') {   // السائق يرفع صورة إثبات التسليم (إيصال الاستلام الموقّع)
      if (TR.tooMany('drvpod|' + u.id, 10)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      const b = await readBody(req, 12e6); const o = ops.find(x2 => x2.code === String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
      if (!podOk(o)) throw bad(o._settled ? 'حساب الرحلة اتقفل ومش محتاج مستندات تانية' : 'ارفع إثبات التسليم بعد تأكيد التسليم');
      if (o._pod >= 6) throw bad('تم رفع الحد الأقصى من الصور لهذه الرحلة');
      const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.pdf']);
      D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('operations', o.code, K.POD_KIND, f.name, f.mime, f.size, f.stored, 'من تطبيق السائق', D.now(), u.username);
      D.audit(u.username, 'attach', 'operations', o.code, { name: f.name, kind: K.POD_KIND, size: f.size }); D.bump(); return send(res, 200, { ok: true, pod: o._pod + 1 }), true;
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
          NT.notify([...ids], { title: 'تم تسليم البوليصة للعميل', body: `السائق أكّد تسليم أصل البوليصة للرحلة ${o.code}.`, tag: 'wb-' + o.code });
        });
      }
      return send(res, 200, { ok: true, waybill_status: st }), true;
    }
    if (p[1] === 'weights' && method === 'POST') {
      const b = await readBody(req); const o = ops.find(x2 => x2.code === String(b.code || '')) || cur; if (!o) throw nf('الرحلة غير موجودة');
      const patch = {};
      if (b.load_weight != null && b.load_weight !== '') { const v = +b.load_weight; if (!(v > 0 && v <= 500)) throw bad('وزن التحميل غير صحيح'); patch.load_weight = K.round2(v); }
      if (b.unload_weight != null && b.unload_weight !== '') { const v = +b.unload_weight; if (!(v >= 0 && v <= 500)) throw bad('وزن التفريغ غير صحيح'); patch.unload_weight = K.round2(v); }
      if (!Object.keys(patch).length) throw bad('اكتب وزن التحميل أو وزن التفريغ');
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
          NT.notify([...ids], { title: 'تنبيه عجز وزن في الرحلة', body: `النقلة ${o.code}: التحميل ${lw} طن، التفريغ ${uw} طن (عجز ${diff} طن).`, url: '/staff/#/operations/' + o.code, tag: 'wdiff-' + o.code });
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
        if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب ربط سائق', body: `${d.name} طلب يتربط بالشاحنة ${t.head_plate || t.code}.`, url: '/client/#/drivers', tag: 'drvlink-' + id }));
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
    // ===== دفعات الإصلاح وحساب العربية (main 2026-12-05) =====
    if (p[1] === 'repair-payments') {
      const mine = myTrucks(c, d);
      if (method === 'GET' && !p[2]) {
        const plate = (t) => (c.maps.trk.get(String(t)) || {}).head_plate || '';
        const payments = D.db.prepare('SELECT * FROM repair_payments WHERE driver_code=? ORDER BY date DESC, id DESC LIMIT 500').all(d.code)
          .filter(r => mine.has(String(r.truck_code)))
          .map(r => { const amt = K.round2(r.amount); const pv = +r.paid_amount || 0; return { id: r.id, truck: r.truck_code, plate: plate(r.truck_code), date: r.date, workshop: r.workshop || '', description: r.description || '', amount: amt, paid_amount: r.status === REPAIR_PAID && !pv ? amt : K.round2(pv), status: r.status }; });
        const amount = K.round2(payments.reduce((a, x2) => a + (+x2.amount || 0), 0));
        const paid = K.round2(payments.reduce((a, x2) => a + (+x2.paid_amount || 0), 0));
        return send(res, 200, { payments, total: { amount, paid, due: K.round2(amount - paid) }, statuses: REPAIR_STATUS }), true;
      }
      if (method === 'POST' && !p[2]) {
        if (TR.tooMany('drvrep|' + u.id, 30)) return send(res, 429, { error: 'محاولات كتير. استنى دقيقة وجرّب تاني.' }), true;
        const b = await readBody(req);
        const truck = String(b.truck || '').trim(); if (!truck) throw bad('اختار العربية'); if (!mine.has(truck)) throw forbid('العربية دي مش على حسابك');
        const date = String(b.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('التاريخ لازم يكون بصيغة YYYY-MM-DD');
        const workshop = String(b.workshop || '').trim().slice(0, 80); if (!workshop) throw bad('اكتب اسم الورشة');
        const description = String(b.description || '').trim().slice(0, 200) || null;
        const amount = +b.amount; if (!(amount > 0 && amount < 1e9)) throw bad('المبلغ لازم يكون أكبر من صفر');
        const status = REPAIR_STATUS.includes(String(b.status || '')) ? String(b.status) : null; if (!status) throw bad('الحالة لازم تكون: غير مدفوع أو مدفوع جزئيًا أو مدفوع');
        const paidIn = b.paid_amount === undefined || b.paid_amount === null || b.paid_amount === '' ? (status === REPAIR_PAID ? amount : 0) : +b.paid_amount;
        if (!(paidIn >= 0 && paidIn <= amount)) throw bad('المدفوع لازم يكون بين صفر وقيمة الفاتورة');
        const id = Number(D.db.prepare('INSERT INTO repair_payments(user_id,driver_code,truck_code,date,workshop,description,amount,paid_amount,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(u.id, d.code, truck, date, workshop, description, K.round2(amount), K.round2(paidIn), status, D.now()).lastInsertRowid);
        D.audit(u.username, 'repair_payment_add', 'trucks', truck, { id, amount: K.round2(amount), status });
        return send(res, 201, { id }), true;
      }
    }
    if (p[1] === 'car-account' && method === 'GET') {
      const mine = myTrucks(c, d);
      const entries = D.db.prepare('SELECT * FROM car_entries WHERE void=0').all().filter(e => mine.has(String(e.truck)));
      const trucks = c.R.trucks.filter(t => mine.has(String(t.code))).map(t => {
        const es = entries.filter(e => String(e.truck) === String(t.code));
        const manual = K.round2(es.filter(e => e.kind === 'income').reduce((a, e) => a + (+e.amount || 0), 0));
        const by_category = {}; for (const e of es.filter(e => e.kind === 'expense')) { const k2 = e.category || 'أخرى'; by_category[k2] = K.round2((by_category[k2] || 0) + (+e.amount || 0)); }
        const exp = K.round2(Object.values(by_category).reduce((a, b) => a + b, 0));
        const trips = ops.filter(o => String(o.truck) === String(t.code) && o.status !== 'ملغاة').length;
        const income = manual;
        return { truck: t.code, plate: t.head_plate || '', type: t.type || '', income: { from_diziel: 0, diziel_trips: trips, external: 0, manual, total: income }, expenses: { total: exp, by_category }, profit: K.round2(income - exp), profit_per_trip: trips ? K.round2((income - exp) / trips) : null };
      });
      const total = trucks.reduce((a, t) => ({ income: K.round2(a.income + t.income.total), expenses: K.round2(a.expenses + t.expenses.total), profit: K.round2(a.profit + t.profit) }), { income: 0, expenses: 0, profit: 0 });
      return send(res, 200, { trucks, total, categories: { expense: cats('expense'), income: cats('income') }, note: 'حسابك الخاص على العربية. دخل ديزل بيظهر صفر لحد ما يبقى ليك سعر مقطوع لكل رحلة.' }), true;
    }
    if (p[1] === 'car-entries') {
      const mine = myTrucks(c, d);
      if (method === 'GET' && !p[2]) {
        const entries = D.db.prepare('SELECT * FROM car_entries WHERE void=0 ORDER BY date DESC, id DESC LIMIT 500').all()
          .filter(e => mine.has(String(e.truck)))
          .map(e => ({ id: e.id, truck: e.truck, kind: e.kind, category: e.category || '', amount: K.round2(e.amount), date: e.date, note: e.note || '', can_void: e.by_kind === 'driver' && String(e.by_code) === String(d.code) }));
        return send(res, 200, { entries, categories: { expense: cats('expense'), income: cats('income') } }), true;
      }
      if (method === 'POST' && !p[2]) {
        if (TR.tooMany('drvent|' + u.id, 60)) return send(res, 429, { error: 'محاولات كتير. استنى دقيقة وجرّب تاني.' }), true;
        const b = await readBody(req);
        const truck = String(b.truck || '').trim(); if (!truck) throw bad('اختار العربية'); if (!mine.has(truck)) throw forbid('العربية دي مش على حسابك');
        const kind = b.kind === 'income' ? 'income' : b.kind === 'expense' ? 'expense' : null; if (!kind) throw bad('اختار إيراد أو مصروف');
        const category = String(b.category || '').trim().slice(0, 40); if (!cats(kind).includes(category)) throw bad('اختار البند من القايمة');
        const amount = +b.amount; if (!(amount > 0 && amount < 1e9)) throw bad('المبلغ لازم يكون أكبر من صفر');
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : K.todayISO();
        const note = String(b.note || '').trim().slice(0, 200) || null;
        const id = Number(D.db.prepare('INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at,void) VALUES(?,?,?,?,?,?,?,?,?,0)').run(truck, kind, category, K.round2(amount), date, note, 'driver', d.code, D.now()).lastInsertRowid);
        D.audit(u.username, 'car_entry_add', 'trucks', truck, { id, kind, category, amount: K.round2(amount) });
        return send(res, 201, { id }), true;
      }
      if (method === 'POST' && p[2] && p[3] === 'void') {
        const e = D.db.prepare('SELECT * FROM car_entries WHERE id=?').get(+p[2]);
        if (!e || !mine.has(String(e.truck))) throw nf('القيد غير موجود');
        if (e.void) throw bad('القيد ملغي بالفعل');
        if (!(e.by_kind === 'driver' && String(e.by_code) === String(d.code))) throw forbid('تقدر تلغي القيود اللي سجلتها بنفسك بس');
        const b = await readBody(req); const reason = String(b.reason || '').trim().slice(0, 200); if (reason.length < 3) throw bad('اكتب سبب الإلغاء');
        D.db.prepare('UPDATE car_entries SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=? AND void=0').run(reason, 'driver:' + d.code, D.now(), e.id);
        D.audit(u.username, 'car_entry_void', 'trucks', e.truck, { id: e.id, reason });
        return send(res, 200, { ok: true }), true;
      }
    }
    throw nf();
  }
  if (p[0] === 'driver-accounts') {
    if (!canManage(u)) throw forbid('حسابات السائقين للإدارة وموظفي الأوبريشن');
    if (method === 'GET') { const code = url.searchParams.get('driver') || ''; return send(res, 200, { accounts: D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, code).map(accRow) }), true; }
    const b = await readBody(req);
    if (method === 'POST' && !p[1]) {
      const d = K.computeAll().maps.drv.get(String(b.driver || '')); if (!d || !require('./scope').see('drivers', d, u)) throw bad('السائق غير موجود'); if (!AP.isApproved(d)) throw bad('السائق لسه مستني موافقة الإدارة'); if (d.status === 'غير نشط') throw bad('السائق غير نشط');
      const phone = OB.phoneNorm(d.phone); if (!phone) throw bad('سجّل رقم موبايل صحيح للسائق أولاً (اسم المستخدم هو رقم موبايله)');
      if (D.db.prepare('SELECT 1 FROM users WHERE role=? AND party=?').get(ROLE, d.code)) throw bad('السائق له حساب بالفعل');
      if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(phone)) throw bad(`الرقم ${phone} مسجّل على حساب آخر`);
      const pw = PT.tempPassword(); const h = D.hashPw(pw);
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,phone,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)').run(phone, d.name, ROLE, h.salt, h.hash, d.code, phone, D.now()).lastInsertRowid;
      D.audit(u.username, 'driver_account_create', 'drivers', d.code, { username: phone }); return send(res, 200, { id: Number(id), username: phone, password: pw }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
    }
    if (method === 'PUT' && p[1]) {
      const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(+p[1], ROLE); if (!t) throw nf('الحساب غير موجود'); const out = { ok: true }; const log = {};
      if ('active' in b) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); log.active = !!b.active; }
      if (b.reset) { const pw = PT.tempPassword(); const h = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); out.password = pw; out.username = t.username; log.reset = true; }
      D.audit(u.username, 'driver_account_update', 'drivers', t.party, Object.assign({ username: t.username }, log)); return send(res, 200, out), true;
    }
    throw nf();
  }
  return false;
}
module.exports = { route, ROLE, canManage };
