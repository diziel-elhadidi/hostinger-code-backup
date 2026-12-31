'use strict';
// ============================================================================
// PARTY-APPROVALS-NEVER-RECORDED — البند: «owner_ok وclient_ok وdriver_ok = ٠ في ٢٦ نقلة».
//   القياس المطلوب (main ٣١ ديسمبر): على **نقلة جديدة**، مش على القديمة.
//   الفحص بينشئ نقلة على عربية مالك، وبينادي مسار موافقة المالك الحقيقي (opsaccept.decideOwner —
//   نفس اللي portal.js:1823 بيناديه)، وبيقيس إن الموافقة اتكتبت على النقلة وفي التدقيق.
//   node test/PARTY-APPROVALS-NEVER-RECORDED.test.js
// ============================================================================
const H = require('./_evharness').boot('partyappr');
const D = H.D;
const OA = require('../opsaccept');
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

// مالك عربية + عربيته + نقلة جديدة عليه بانتظار موافقته
H.ins('parties', { code: 'OW-PA', name: 'مالك عربية إثبات', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', client_class: 'فرد', phone: '01000000881', national_id: '29001010000091', created_at: D.now() });
H.ins('trucks', { code: 'TR-PA', head_plate: 'ط ص TR-PA', type: 'تريلا ستارة', body_type: 'ستائر', status: 'متاحة', owner1: 'OW-PA', approval: 'معتمد', created_at: D.now() });
const uid = H.user('pa_owner', 'portal', { party: 'OW-PA' });
H.ins('operations', { code: 'OP-PA-1', truck: 'TR-PA', driver: null, status: 'جاري التنفيذ', start_date: '2026-12-31', c_rate: 5000, s_rate: 4000, c_cur: 'EGP', s_cur: 'EGP', price_mode: 'بانتظار موافقة المورد على السعر', client_ok: 'موافق', client_ok_at: D.now(), created_at: D.now() });
try { D.bump(); } catch (e) {}

const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
const before = D.db.prepare('SELECT owner_ok, owner_ok_at, owner_ok_by FROM operations WHERE code=?').get('OP-PA-1');
ok(!before || !before.owner_ok, 'قبل الموافقة: owner_ok فاضي على النقلة الجديدة', JSON.stringify(before));

let res = null, err = null;
try { res = OA.decideOwner(u, 'OW-PA', 'OP-PA-1', true, null); } catch (e) { err = e; }
ok(!err, 'موافقة المالك عدّت من المسار الحقيقي', err ? String(err.message) : JSON.stringify(res));
const after = D.db.prepare('SELECT owner_ok, owner_ok_at, owner_ok_by FROM operations WHERE code=?').get('OP-PA-1');
ok(after && String(after.owner_ok) === 'نعم', 'owner_ok اتكتب على النقلة = نعم', JSON.stringify(after));
ok(after && !!after.owner_ok_at && !!after.owner_ok_by, 'مين وامتى اتسجلوا', after && (after.owner_ok_by + ' · ' + after.owner_ok_at));
const aud = D.db.prepare("SELECT * FROM audit WHERE action='op_owner_ok' AND code='OP-PA-1'").all();
ok(aud.length >= 1, 'الموافقة مسجّلة في التدقيق (op_owner_ok)', 'rows=' + aud.length);
const st = OA.stateOf(D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-PA-1'));
ok(st === 'pending_driver', 'بعد موافقة المالك الحالة بقت «بانتظار قبول السواق»', st);

H.done(null, { pass: PASS.length, fail: FAIL.length });
