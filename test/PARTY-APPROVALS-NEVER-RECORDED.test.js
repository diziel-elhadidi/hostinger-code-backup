'use strict';
// PARTY-APPROVALS-NEVER-RECORDED — بند: «موافقات الأطراف (المالك/العميل/السواق) مش بتتسجل خالص —
// owner_ok و client_ok و driver_ok = ٠ في ٢٦ نقلة». المطلوب: الإسناد بيفتح طلب موافقة العميل، والاعتماد بيتسجل.
const N = require('./_named')('PARTY-APPROVALS-NEVER-RECORDED');
const H = require('./_evharness').boot('partyappr');
const CA = require('../clientapprove');
(() => {
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'PA-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق بي إيه', phone: '01000003330', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const d0 = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { d0.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(op); } finally { d0.close(); }
  let afterErr = '';
  try { CA.afterAssign(op); } catch (e) { afterErr = String(e && e.message || e); }
  const row1 = H.D.db.prepare('SELECT client_ok, client_ok_at FROM operations WHERE code=?').get(op) || {};
  N.ok(!!String(row1.client_ok || ''), 'الإسناد بيسجّل حالة موافقة العميل (مش فاضية)', afterErr + ' ' + JSON.stringify(row1));
  let apprErr = '';
  try { CA.staffOnBehalf(op, { username: 'admin', role: 'admin' }, 'موافقة العميل بالتليفون'); } catch (e) { apprErr = String(e && e.message || e); }
  const row2 = H.D.db.prepare('SELECT client_ok, client_ok_by FROM operations WHERE code=?').get(op) || {};
  N.ok(String(row2.client_ok || '') === CA.APPROVED && !!String(row2.client_ok_by || ''), 'الاعتماد بيتسجل على النقلة (client_ok + مين اعتمد)', apprErr + ' ' + JSON.stringify(row2));
  N.done();
})();
