'use strict';
// بند 85: مسافة الخط المستقيم بتتقبل وتتسجل distance_kind=straight بدل ما تترفض
const run = require('./_portal1217');
run(async ({ D, ok }) => {
  D.db.exec(`CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL, minutes REAL, source TEXT, computed_at TEXT, PRIMARY KEY (a_code, b_code))`);
  const PL = require('../places');
  const geo = require('../geo');
  const admin = { role: 'admin', username: 'qa-85', id: 1, employee: null };

  // مكانين بإحداثيات
  const ins = D.db.prepare("INSERT INTO places(code,name,addr_desc,kind,lat,lng,active,created_at) VALUES(?,?,?,?,?,?,1,?)");
  const c1 = 'PL-8581', c2 = 'PL-8582';
  for (const c of [c1, c2]) D.db.prepare('DELETE FROM places WHERE code=?').run(c);
  ins.run(c1, 'نقطة تحميل 85', 'عنوان', 'تحميل', 30.1, 31.2, new Date().toISOString());
  ins.run(c2, 'نقطة تنزيل 85', 'عنوان', 'تنزيل', 31.1, 32.2, new Date().toISOString());
  const op = D.insert('operations', { from_place_id: c1, to_place_id: c2, start_date: '2026-12-17', status: 'جاري التنفيذ', source: 'test' }, 'test');
  const opCode = typeof op === 'string' ? op : op.code;
  D.db.prepare('DELETE FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?)').run(c1, c2, c2, c1);

  const mk = (body) => ({
    req: {}, res: {}, url: new URL('http://x/api/places/road-distance'), p: ['places', 'road-distance'], method: 'POST', u: admin,
    send: (res, code, obj) => { mk.sent = { code, obj }; }, readBody: async () => body,
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: () => { const e = new Error('forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; },
  });

  // ١) المحرك بيرجّع خط مستقيم
  const orig = geo.roadKm;
  geo.roadKm = async () => ({ km: 150.5, straight_km: 115.8, kind: 'estimate' });
  let r;
  try { await PL.route(mk({ op: opCode })); r = mk.sent; }
  catch (e) { r = { code: 400, obj: { error: e.message } }; }
  ok(r && r.code === 200, 'الخط المستقيم اتقبل (مرفضش)', r);
  ok(r && r.obj && r.obj.source === 'straight', 'الرد بيقول source=straight', r && r.obj);
  const row1 = D.db.prepare('SELECT distance_km, distance_kind, distance_note FROM operations WHERE code=?').get(opCode);
  ok(row1 && +row1.distance_km === 150.5 && row1.distance_kind === 'straight', 'المسافة والنوع اتسجلوا على النقلة', row1);
  ok(r && r.obj && r.obj.straight_km === 115.8 && r.obj.diff_km === 34.7, 'الرد بيرجّع الخط المستقيم الخام والفرق', r && r.obj);
  ok(row1 && typeof row1.distance_note === 'string' && row1.distance_note.indexOf('الفرق 34.7 كم') >= 0 && row1.distance_note.indexOf('مفيش خصم') >= 0, 'سطر الفرق اتكتب على النقلة وفيه «مفيش خصم»', row1 && row1.distance_note);
  // مفيش خصم: أي عمود فلوس على النقلة ما اتغيّرش
  const moneyCols = D.db.prepare('PRAGMA table_info(operations)').all().map(c => c.name).filter(n => /^(price|amount|total|agreed|cost|fee)/.test(n));
  ok(moneyCols.length > 0, 'فيه أعمدة فلوس على العمليات نقدر نتأكد منها', moneyCols);
  if (moneyCols.length) {
    const before = D.db.prepare('SELECT ' + moneyCols.map(c => '"' + c + '"').join(',') + ' FROM operations WHERE code=?').get(opCode);
    D.db.prepare('DELETE FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?)').run(c1, c2, c2, c1);
    D.db.prepare('UPDATE operations SET distance_km=NULL, distance_kind=NULL, distance_note=NULL WHERE code=?').run(opCode);
    await PL.route(mk({ op: opCode }));
    const after = D.db.prepare('SELECT ' + moneyCols.map(c => '"' + c + '"').join(',') + ' FROM operations WHERE code=?').get(opCode);
    ok(JSON.stringify(before) === JSON.stringify(after), 'مفيش أي عمود فلوس اتغيّر بعد حساب الخط المستقيم', { before, after });
  }

  // ٢) مسافة طريق عادية لسه شغالة
  D.db.prepare('DELETE FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?)').run(c1, c2, c2, c1);
  D.db.prepare('UPDATE operations SET distance_km=NULL, distance_kind=NULL WHERE code=?').run(opCode);
  geo.roadKm = async () => ({ km: 160, kind: 'road' });
  let r2;
  try { await PL.route(mk({ op: opCode })); r2 = mk.sent; }
  catch (e) { r2 = { code: 400, obj: { error: e.message } }; }
  const row2 = D.db.prepare('SELECT distance_km, distance_kind, distance_note FROM operations WHERE code=?').get(opCode);
  ok(r2 && r2.code === 200 && row2.distance_kind === 'road' && +row2.distance_km === 160, 'مسار الطريق العادي ما اتكسرش', { r2, row2 });
  ok(row2 && row2.distance_note == null, 'مسافة الطريق مفيش عليها سطر فرق', row2 && row2.distance_note);

  // ٣) محرك بيرجّع صفر = لسه بيرفض
  D.db.prepare('DELETE FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?)').run(c1, c2, c2, c1);
  D.db.prepare('UPDATE operations SET distance_km=NULL, distance_kind=NULL WHERE code=?').run(opCode);
  geo.roadKm = async () => null;
  let r3;
  try { await PL.route(mk({ op: opCode })); r3 = mk.sent; }
  catch (e) { r3 = { code: e.status || 400, obj: { error: e.message } }; }
  ok(r3 && r3.code === 400, 'محرك مش راجع أي مسافة لسه بيرفض (مش بيخمّن)', r3);

  geo.roadKm = orig;
});
