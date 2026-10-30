'use strict';
// تطبيق السائق: السائق يدخل بحسابه (رقم موبايله) فيرى رحلته الحالية، يشارك موقعه، ويحدّث مراحل الرحلة.
//   /api/driver/home | points | status     للسائق نفسه (role = driver). السائق يُؤخذ من الجلسة دائماً.
//   /api/driver-accounts                   للإدارة والأوبريشن: إنشاء حساب للسائق أو تعطيله أو إصدار كلمة مرور جديدة
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const PT = require('./portal');

const ROLE = 'driver';
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
const canManage = (u) => EX.isMgr(u) || u.role === 'operations';
const podOk = (o) => K.FIN_OP.has(o.status) && !o._settled;   // إثبات التسليم يُرفع بعد التسليم وقبل قفل حساب الرحلة
const tripView = (c, o) => { const of_ = c.maps.off.get(o.offer) || {}; const st = o.status === 'مقفلة مالياً' ? 'تم التسليم' : o.status; const i = STAGES.indexOf(st);
  return { code: o.code, start_date: o.start_date, from_place: o.from_place || '', to_place: o.to_place || '', cargo: of_.cargo || '', tons: o.tons ?? of_.tons ?? null, plate: o.plate || '', status: st, stage: i, cancelled: o.status === 'ملغاة', next: i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null, delivery_date: o.delivery_date || null, pod: o._pod || 0, can_pod: podOk(o), waiting_client: !!(o.client_ok && o.client_ok !== 'موافق'), det: K.detView(o, 'supplier', false, true), calc: K.calcView(o) }; };
function context(u) { const c = K.computeAll(); const d = c.maps.drv.get(u.party); if (!d) return null; const ops = c.R.operations.filter(o => o.driver === d.code && AP.isApproved(o)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id); return { c, d, ops, cur: ops.find(o => TR.ACTIVE.includes(o.status)) || null }; }
const accRow = (r) => ({ id: r.id, username: r.username, active: !!r.active, must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at });

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'driver') {
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات السائقين فقط'); const x = context(u); if (!x) throw nf('السائق المرتبط بالحساب غير موجود'); const { c, d, ops, cur } = x;
    if (p[1] === 'home' && method === 'GET') {
      const month = c.today.slice(0, 7);
      return send(res, 200, { driver: { code: d.code, name: d.name }, company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', every: TR.SEND_EVERY,
        current: cur ? Object.assign(tripView(c, cur), { live: TR.live(cur.code, true) }) : null, history: ops.filter(o => o !== cur).slice(0, 30).map(o => tripView(c, o)),
        stats: { total: ops.filter(o => o.status !== 'ملغاة').length, month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length } }), true;
    }
    if (p[1] === 'points' && method === 'POST') {
      if (TR.tooMany('drv|' + u.id, 40)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
      if (!cur) return send(res, 200, { ok: true, ended: true, saved: 0 }), true;
      const b = await readBody(req, 20000); return send(res, 200, { ok: true, saved: TR.savePoints(cur.code, b.points), every: TR.SEND_EVERY }), true;
    }
    if (p[1] === 'status' && method === 'POST') {
      if (!cur) throw bad('لا توجد رحلة جارية'); const b = await readBody(req); const i = STAGES.indexOf(cur.status); const to = STAGES[i + 1];
      if (!to || b.to !== to) throw bad('الرحلة اتحدّثت من مكان تاني. حدّث الصفحة.');
      if (cur.client_ok && cur.client_ok !== 'موافق') throw bad(cur.client_ok === 'مرفوض' ? 'العميل رفض السيارة. استنى تعليمات الشركة.' : 'الرحلة مستنية موافقة العميل على السيارة.');
      const patch = { status: to }; if (to === 'تم التسليم' && !cur.delivery_date) patch.delivery_date = K.todayISO();
      D.tx(() => D.update('operations', cur.code, patch, u.username)); return send(res, 200, { ok: true, status: to }), true;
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
