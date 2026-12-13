'use strict';
// مراحل الرحلة (١٤ مرحلة): سجل أحداث فوق حالة النقلة الخمسة. الحالة (operations.status) ما بتتغيرش من هنا،
// غير في المراحل 7 و9 و12 وبنفس مسار السواق القديم. المراحل 13 و14 مستنية قرار محمد، مش مبنية.
const D = require('./db');
const NAMES = { 1: 'طلب', 2: 'مراجعة الطلب', 3: 'قبول', 4: 'تحرك للتحميل', 5: 'في الطريق للتحميل', 6: 'وصول للتحميل', 7: 'تحميل', 8: 'عهدة', 9: 'تحرك للتسليم', 10: 'في الطريق للتسليم', 11: 'وصول للتسليم', 12: 'تفريغ', 13: 'تحصيل', 14: 'انتهاء' };
const DRIVER_LABELS = { 6: 'وصلت إلى موقع التحميل', 7: 'تم التحميل', 9: 'بدأت التحرك إلى موقع التسليم', 11: 'وصلت إلى موقع التسليم', 12: 'تم التسليم' };   // أسماء أزرار السواق — معتمدة من تدقيق النصوص
const DRIVER_STAGES = [6, 7, 9, 11, 12];            // خمس دسات للسواق في الرحلة (قرار محمد 66413233): وصل للتحميل · حمّل · بدأ التحرك للتسليم · وصل للتفريغ · فرّغ
const PREV = { 6: 3, 7: 6, 9: 7, 11: 9, 12: 11 };   // كل مرحلة بتتطلب اللي قبلها
const OFFICE = ['admin', 'executive', 'operations'];
const STATUS_OF = { 7: 'تم التحميل', 9: 'في الطريق', 12: 'تم التسليم' };   // المرحلة ← الحالة
const OFFLINE_MS = 3600e3;
D.db.exec(`CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS op_stage_events_op ON op_stage_events(op, stage);`);
const has = (op, st) => !!D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? AND stage=? AND void=0').get(op, st);
function rec(op, stage, o) { o = o || {}; const t = D.now(); const at = o.event_at || t;
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?)').run(op, stage, at, t, o.user || null, o.role || null, o.reason || null, o.approx ? 1 : 0, o.lat ?? null, o.lng ?? null);
  D.audit(o.user || 'system', 'stage_event', 'operations', op, { stage, name: NAMES[stage], event_at: at, reason: o.reason || undefined }); }
// تعبئة تقريبية من audit للنقلات القديمة (وقت التسجيل مش الفعلي، معلّمة approx)
// TEST-FILTER: تعبئة تقريبية للنقلات القديمة من سجل التدقيق — وظيفة تشغيل بتشتغل على كل الصفوف بقصد
function backfill() { let n = 0; const ops = D.db.prepare('SELECT code, offer FROM operations').all();
  for (const o of ops) { if (D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? LIMIT 1').get(o.code)) continue;
    const t = {}; const q = D.db.prepare("SELECT at FROM audit WHERE entity='offers' AND action='create' AND code=? ORDER BY id LIMIT 1").get(o.offer || ''); if (q) t[1] = q.at;
    for (const r of D.db.prepare("SELECT at, action, detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(o.code)) { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {}
      if (r.action === 'create' && !t[3]) t[3] = r.at; const s = (r.action === 'create' || r.action === 'update') ? d.status : null; const m = { 'تم التحميل': 7, 'في الطريق': 9, 'تم التسليم': 12 }[s]; if (m && !t[m]) t[m] = r.at; }
    for (const k of Object.keys(t)) { D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx) VALUES(?,?,?,?,?,?,?,1)').run(o.code, +k, t[k], D.now(), 'system', 'system', 'تعبئة من سجل التدقيق (تقريبي)'); n++; } }
  return n; }
const view = (op) => D.db.prepare('SELECT stage,event_at,recorded_at,by_user,by_role,reason,approx FROM op_stage_events WHERE op=? AND void=0 ORDER BY stage, id').all(op).map(r => Object.assign(r, { name: NAMES[r.stage] }));
const driverOf = (u) => { if (!u) return null; if (u.role === 'driver') return u.party; if (u.role !== 'portal') return null; const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };
const goodTime = (s, back) => { const t = Date.parse(s); if (!isFinite(t)) return null; const n = Date.now(); if (t > n + 120e3) return null; if (!back && n - t > OFFLINE_MS) return null; return new Date(t).toISOString(); };
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'driver' && p[1] === 'stage' && method === 'POST') {
    const dc = driverOf(u); if (!dc) throw forbid('هذه الصفحة لحسابات السائقين فقط');
    const b = await readBody(req, 4000); const st = +b.stage; if (!DRIVER_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const odo = (b.odo != null && isFinite(+b.odo) && +b.odo > 0) ? +b.odo : null;   // عداد الكيلومترات من السواق
    const o = D.db.prepare("SELECT code,status,client_ok,delivery_date FROM operations WHERE driver=?" + D.noTest('operations') + " AND status IN ('جاري التنفيذ','تم التحميل','في الطريق') ORDER BY start_date DESC, rowid DESC LIMIT 1").get(dc); if (!o) throw bad('لا توجد رحلة جارية');
    if (o.client_ok && o.client_ok !== 'موافق') throw bad('الرحلة في انتظار موافقة العميل على الشاحنة.');
    const need = { 6: 'جاري التنفيذ', 7: 'جاري التنفيذ', 9: 'تم التحميل', 11: 'في الطريق', 12: 'في الطريق' }[st];
    if (need && o.status !== need) throw bad('الرحلة اتحدّثت من مكان تاني. حدّث الصفحة.');
    if (!has(o.code, 3)) rec(o.code, 3, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
    if (has(o.code, st)) return send(res, 200, { ok: true, dup: true, stages: view(o.code) }), true;
    if (!has(o.code, PREV[st])) throw bad(`لازم تسجّل «${NAMES[PREV[st]]}» الأول.`);
    const at = goodTime(b.event_at || new Date().toISOString(), false); if (!at) throw bad('وقت الحدث غير صالح أو أقدم من ساعة. حدّث الصفحة.');
    const to = STATUS_OF[st];
    D.tx(() => {
      rec(o.code, st, { user: u.username, role: u.role, event_at: at, lat: isFinite(+b.lat) ? +b.lat : null, lng: isFinite(+b.lng) ? +b.lng : null });
      const patch = {}; if (to) { patch.status = to; if (st === 12 && !o.delivery_date) patch.delivery_date = new Date().toISOString().slice(0, 10); }
      if (st === 6 && odo != null) patch.odo_start = odo;
      if (st === 12 && odo != null) patch.odo_end = odo;
      if (Object.keys(patch).length) D.update('operations', o.code, patch, u.username);
      if (st === 12) require('./odo').settle(o.code);
    }); D.bump();
    if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} }
    return send(res, 200, { ok: true, status: to || o.status, stages: view(o.code) }), true; }
  if (p[0] === 'op-stages' && p[1] && method === 'GET') { const code = decodeURIComponent(p[1]); const o = D.db.prepare('SELECT code, driver FROM operations WHERE code=?' + D.noTest('operations')).get(code); if (!o) throw nf('الرحلة دي اتشالت أو اتقفلت — رجّع للطلبات');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    return send(res, 200, { code, names: NAMES, stages: view(code) }), true; }
  if (p[0] === 'op-stages' && p[1] === undefined && method === 'POST') {   // الأوبريشن/الأدمن: معاينة (2) أو تسجيل/تصحيح بأثر رجعي بسبب مكتوب
    if (!(u && OFFICE.includes(u.role))) throw forbid('غير مسموح: لا تملك صلاحية تعديل هذه المرحلة.'); const b = await readBody(req, 4000); const st = +b.stage; if (![2, 4, 5, 6, 10, 11].includes(st)) throw bad('مرحلة غير صالحة');
    const o = D.db.prepare('SELECT code,status FROM operations WHERE code=?' + D.noTest('operations')).get(String(b.code || '')); if (!o) throw nf('الرحلة دي اتشالت أو اتقفلت — رجّع للطلبات');
    const back = !!b.event_at; const why = String(b.reason || '').trim(); if (back && why.length < 3) throw bad('اكتب سبب التسجيل بأثر رجعي.');
    const at = b.event_at ? goodTime(b.event_at, true) : new Date().toISOString(); if (!at) throw bad('وقت الحدث غير صالح.');
    if (st > 2 && !has(o.code, PREV[st])) throw bad(`لازم «${NAMES[PREV[st]]}» تتسجل الأول.`); if (has(o.code, st)) throw bad('المرحلة دي متسجلة بالفعل.');
    D.tx(() => rec(o.code, st, { user: u.username, role: u.role, event_at: at, reason: why || null })); D.bump(); return send(res, 200, { ok: true, stages: view(o.code) }), true; }
  return false; }
module.exports = { route, rec, has, view, backfill, NAMES, DRIVER_LABELS, DRIVER_STAGES };
try { const n = module.exports.backfill(); if (n) console.log('stages backfill', n); } catch (e) { console.error('stages backfill', e.message); }
