'use strict';
/* ============================================================================
   ownertruck.js — UJ-AQO-1: المالك بيسجّل عربيته بنفسه
   ----------------------------------------------------------------------------
   الشيت كان بيقول «إزاي بيدخل عربيته». اللي كان موجود: التسجيل من الموظف
   (meta.js: trucks.create = admin/executive/data) أو من الوكيل
   (appapi.js: own-trucks، مقفول على حسابات الوكيل). المالك نفسه مكانش ليه مسار.
   هنا المسار: تسجيل ← بيانات ← (الصور من truckphotos.js) ← مراجعة ← ربط سواق موثق
   (linking.js + assigngate.js) ← جاهزة للطلبات. المقطورة وحدة مستقلة (combination.js)
   والوحدة التشغيلية بكود واحد (truckunit.js).
   الحدود: الحساب لازم يكون مالك من الداتا (ownerself.ownerSelf) — مش من الدور.
   العربية بتتسجل «بانتظار الاعتماد» زي أي عربية (trucks.approvable)، ومابتدخلش الخدمة
   غير بعد المراجعة. الملكية بتتسجل في truck_owner_links عشان المالك يشوفها في بوابته.
   ============================================================================ */
const D = require('./db');
const OS = require('./ownerself');
const TU = require('./truckunit');
const ID = require('./identity');

const err = (msg, status) => { const e = new Error(msg); e.status = status || 400; return e; };

// الحارس: مالك من الداتا بس. بيرجّع كود طرف المالك.
function guard(u) {
  if (!OS.ownerSelf(u)) throw err('تسجيل العربية متاح لحساب المالك بس — حسابك مش مربوط بعربية ولا مسجل كمالك.', 403);
  const party = String(OS.partyOf(u) || '').trim();
  if (!party) throw err('حسابك مش مربوط بطرف مالك — راجع الإدارة.', 403);
  return party;
}

function validate(input) {
  const x = input || {};
  const plate = ID.canonPlate(String(x.head_plate || '').trim());
  if (!plate || ID.plateKey(plate).length < 3) throw err('اكتب لوحة العربية (٣ حروف/أرقام على الأقل).');
  const g = TU.typeGuard(x.type);
  if (!g.ok) throw err(g.message);
  const out = { head_plate: plate, type: g.type };
  for (const k of ['body_type', 'brand', 'model', 'year', 'tons', 'head_exp', 'insurance_exp', 'notes']) {
    const v = x[k]; if (v !== undefined && String(v).trim() !== '') out[k] = String(v).trim();
  }
  return out;
}

/* register — بحقن التبعيات (نفس نمط ownerconfirm.js): prepare/audit من برّه،
   فبيتختبر من غير سيرفر، والسيرفر بيمرّر نفس دالة التحقق اللي كل حفظ بيمشي عليها. */
function register({ u, input, prepare, audit }) {
  const party = guard(u);
  const v = validate(input);
  // مفيش ربط صامت: لو اللوحة موجودة، التسجيل بيقف بسبب مكتوب — مش بينقل العربية لحساب تاني
  let dup = null;
  try { dup = D.db.prepare('SELECT code FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND head_plate=?').get(v.head_plate); } catch (e) { dup = null; }
  if (dup) throw err('العربية دي مسجّلة بالفعل (' + dup.code + '). لو محتاج تنقل الملكية استخدم طلب نقل ملكية بسبب مكتوب.', 409);

  const p = (D.getRow ? D.getRow('parties', party) : null) || {};
  const data = Object.assign({ supplier: party, owner1: party }, v);
  if (p.phone) data.owner_phone = require('./identity').phoneKey(p.phone);
  if (p.name) data.owner_name = String(p.name);
  const actor = { role: 'data', username: u.username, name: u.name };
  const { out } = prepare('trucks', data, actor, null, { source: 'بوابة المالك' });
  const code = D.insert('trucks', out, u.username);

  // الملكية: صف نشط عشان البوابة تعرف المالك (sidegate/ownerself) والعربية تظهر في شاشته
  try {
    D.db.prepare(`INSERT INTO truck_owner_links(truck, owner_party, share_pct, status, requested_by_side, requested_by_user, requested_at, decided_by_user, decided_at, created_at, created_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(code, party, 100, 'نشط', 'owner', u.username, D.now(), u.username, D.now(), D.now(), u.username);
  } catch (e) {
    // الملكية جزء من التسجيل — لو فشلت، العربية ماتسيبش نص مسجلة
    try { D.db.prepare('DELETE FROM trucks WHERE code=?').run(code); } catch (e2) { /* مش هنبلع فوق ده */ }
    throw err('اتسجلت العربية بس ربط الملكية فشل — اترجعت. السبب: ' + ((e && e.message) || e), 500);
  }
  try { audit(u.username, 'owner_truck_register', 'trucks', code, { plate: v.head_plate, type: v.type, party }); } catch (e) { /* التدقيق مش شرط للتسجيل */ }
  return { code, plate: v.head_plate, type: v.type, status: out.status || null, needs_review: !!out.plate_needs_review, owner: party };
}

// POST /api/portal/my-trucks
async function route(ctx) {
  const { p, method, u, send, readBody, prepare } = ctx || {};
  if (!p || p[0] !== 'portal' || p[1] !== 'my-trucks') return false;
  if (method !== 'POST') { send(ctx.res, 405, { error: 'استخدم POST لتسجيل عربية' }); return true; }
  const body = await readBody();
  try { send(ctx.res, 200, register({ u, input: body, prepare, audit: D.audit })); }
  catch (e) { send(ctx.res, e.status || 400, { error: e.message }); }
  return true;
}

module.exports = { route, register, guard, validate };
