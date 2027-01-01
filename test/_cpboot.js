// حهاز مشترك لتيستات خطط النقل — DB في الذاكرة زي test/contractplans-2660.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create } = require('../contractplans.js');
function boot() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, type TEXT, name_ar TEXT, active INTEGER DEFAULT 1)");
  db.exec("INSERT INTO parties (code,type,name_ar) VALUES ('C1','عميل مباشر','شركة النيل'),('K1','عميل باطن','مقاول الصحراء')");
  const audited = []; let seq = 0;
  const clock = { t: '2026-12-29T09:00:00.000Z' };
  const cp = create({
    db, now: () => clock.t,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }),
    settings: () => ({ payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'شيك'] }),
    insertOffer: () => { seq += 1; return 'OF-' + String(seq).padStart(4, '0'); },
    guard: () => { },
  });
  cp.ensure();
  return { db, cp, audited, clock };
}
const base = {
  name: 'نقل رمل', entity_kind: 'مصنع', entity_name: 'مصنع النيل',
  from_place: 'الصالحية الجديدة', to_place: 'العاشر من رمضان', cargo: 'رمل', truck_type: 'تريلا فرش',
  contractor: 'K1', total_qty: 50, qty_unit: 'نقلة', agreed_price: 4200,
  start_date: '2027-01-01', end_date: '2027-03-31',
  schedule: [{ due_date: '2027-01-15', amount: 210000, method: 'تحويل بنكي' }],
};
function active(cp, extra) {
  const p = cp.create('C1', Object.assign({}, base, extra || {}), 'client1');
  cp.approve('C1', p.id, 'staff', 'ops1');
  return cp.start('C1', p.id, 'ops1');
}
module.exports = { boot, base, active };
