'use strict';
// ============================================================================
// UJ-NOTIF-07 — لوحة الشحنات: إشعار النقلة الجديدة للمالك/السواق بيسكت.
//   الفحص بينشر حمل حقيقي على لوحة الشحنات، ويتأكد إن إشعار «حمل متاح لعربيتك» اتسجل
//   لمالك العربية المطابقة (مش ساكت)، وإن عربية مش مطابقة مابعتتلهوش.
//   node test/UJ-NOTIF-07.test.js
// ============================================================================
const H = require('./_evharness').boot('ujnotif07');
const D = H.D;
const LB = require('../loadboard');
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

H.ins('parties', { code: 'OW-LB', name: 'مالك مطابق', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', client_class: 'فرد', phone: '01000000611', created_at: D.now() });
H.ins('parties', { code: 'OW-LB2', name: 'مالك مش مطابق', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', client_class: 'فرد', phone: '01000000612', created_at: D.now() });
const uid = H.user('lb_owner', 'portal', { party: 'OW-LB' });
H.user('lb_owner2', 'portal', { party: 'OW-LB2' });
H.ins('trucks', { code: 'TR-LB', head_plate: 'ط ص LB', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, status: 'متاحة', owner1: 'OW-LB', approval: 'معتمد', created_at: D.now() });
H.ins('trucks', { code: 'TR-LB-SMALL', head_plate: 'ط ص LB2', type: 'نقل خفيف', body_type: 'صندوق', tons: 3, status: 'متاحة', owner1: 'OW-LB2', approval: 'معتمد', created_at: D.now() });
try { D.bump(); } catch (e) {}

let load = null, err = null;
try { load = LB.create({ from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 25, truck_type: 'تريلا ستارة' }, { username: 'lb_ops', role: 'operations' }); } catch (e) { err = e; }
ok(!err && !!load, 'الحمل اتنشر على اللوحة', err ? String(err.message) : JSON.stringify(load).slice(0, 120));

const notifs = (() => { try { return D.db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 20').all(); } catch (e) { return []; } })();
const mine = notifs.filter((n) => Number(n.user_id) === Number(uid));
ok(mine.length >= 1, 'إشعار المالك المطابق اتسجل (مش ساكت)', 'rows=' + mine.length + ' ' + JSON.stringify(mine[0] || {}).slice(0, 140));
ok(mine.some((n) => /حمل متاح|load is available/.test(String(n.title || '') + String(n.body || ''))), 'نص الإشعار بيقول «حمل متاح لعربيتك»', String((mine[0] || {}).title || ''));
const otherUid = D.db.prepare("SELECT id FROM users WHERE username='lb_owner2'").get();
const other = notifs.filter((n) => Number(n.user_id) === Number(otherUid && otherUid.id));
ok(other.length === 0, 'مالك العربية غير المطابقة مابعتتلهوش إشعار', 'n=' + other.length);

H.done(null, { pass: PASS.length, fail: FAIL.length });
