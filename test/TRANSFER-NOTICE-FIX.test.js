'use strict';
// ============================================================================
// TRANSFER-NOTICE-FIX — إشعار التحويلة يوصل حتى لو مفيش واقعة مسجلة على النقلة.
//   الفحص بينشئ نقلة من غير أي incident، ويطلب تحويلة، ويقيس إن الإشعار اتسجل
//   لمجموعة التشغيل — يعني الإشعار مش معلّق على وجود واقعة.
//   node test/TRANSFER-NOTICE-FIX.test.js
// ============================================================================
const H = require('./_evharness').boot('trnotice');
const D = H.D;
const TD = require('../tripdiversion');
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

H.ins('places', { code: 'PL-TN-A', name: 'القاهرة', city: 'القاهرة' });
H.ins('places', { code: 'PL-TN-B', name: 'أسيوط', city: 'أسيوط' });
H.ins('places', { code: 'PL-TN-C', name: 'سوهاج', city: 'سوهاج' });
const opsUid = H.user('tn_ops', 'operations', { employee: 'EMP-TN' });
H.user('tn_mgr', 'ops_mgr', {});
H.ins('operations', { code: 'OP-TN-1', truck: null, driver: null, status: 'تم التحميل', start_date: '2026-12-30', from_place_id: 'PL-TN-A', to_place_id: 'PL-TN-B', to_place: 'أسيوط', c_rate: 9000, s_rate: 7000, c_cur: 'EGP', s_cur: 'EGP', is_test: 0, created_at: D.now() });
try { D.bump(); } catch (e) {}

const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(opsUid);
const incBefore = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM incidents').get().c; } catch (e) { return 0; } })();
ok(incBefore === 0, 'مفيش أي واقعة مسجلة على النقلة قبل التحويلة', 'incidents=' + incBefore);

let r = null, err = null;
try { r = TD.request({ op: 'OP-TN-1', to_place: 'سوهاج', km_added: 120, note: 'تحويلة لطلب العميل', u }); } catch (e) { err = e; }
ok(!err, 'طلب التحويلة اتسجل من غير واقعة', err ? String(err.message) : JSON.stringify(r).slice(0, 120));

const notif = (() => { try { return D.db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 10').all(); } catch (e) { return []; } })();
const hit = notif.filter((n) => /تحويلة/.test(String(n.title || n.body || '')));
ok(hit.length >= 1, 'إشعار «طلب تحويلة» اتسجل لمجموعة التشغيل', 'rows=' + hit.length + ' ' + JSON.stringify(hit[0] || {}).slice(0, 140));
const aud = D.db.prepare("SELECT * FROM audit WHERE action='diversion_request' AND code='OP-TN-1'").all();
ok(aud.length >= 1, 'الطلب مسجّل في التدقيق (diversion_request)', 'rows=' + aud.length);

H.done(null, { pass: PASS.length, fail: FAIL.length });
