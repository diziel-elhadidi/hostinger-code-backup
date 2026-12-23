"use strict";
// ============================================================================
// SETTINGS-INVALID-MODE-SILENT-FALLBACK — القيمة الغلط ماتعديش بصمت
//   node test/settings-invalid-mode.test.js
// ============================================================================
const path = require('node:path');
const C = require(path.join(__dirname, '..', 'collect'));
const SA = require(path.join(__dirname, '..', 'setaudit'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

let store = { collect: { service_stop_mode: 'Block', service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 6 } };
const writes = [];
C.setDb({ db: null, getSettings: () => store, setSetting: (k, v) => { writes.push([k, v]); store[k] = v; }, noTest: () => '' });

SA._reset();
const c1 = C.cfg();
ok(c1.service_stop_mode === 'warn', '(١) «Block» مش قيمة معروفة => الحارس بيقف على الافتراضي warn', c1.service_stop_mode);
ok(SA.keys().indexOf('collect.service_stop_mode') >= 0, '(١) السقوط للافتراضي اتسجل (setaudit) — مش صامت', JSON.stringify(SA.keys()));

store = { collect: { service_stop_mode: 'block' } };
SA._reset();
const c2 = C.cfg();
ok(c2.service_stop_mode === 'block', '(٢) «block» قيمة معروفة وبتتقرا زي ما هي', c2.service_stop_mode);
ok(SA.keys().indexOf('collect.service_stop_mode') < 0, '(٢) مفيش سقوط مسجّل لقيمة سليمة', JSON.stringify(SA.keys()));

writes.length = 0;
let err = null;
try { C.saveSettings({ service_stop_mode: 'Block' }, { username: 'admin' }); } catch (e) { err = e; }
ok(!!err && err.status === 400, '(٣) كتابة «Block» بترجع 400', err && (err.status + ' ' + err.message));
ok(!!err && err.code === 'COLLECT_SETTINGS_INVALID', '(٣) كود الخطأ معروف', err && err.code);
ok(writes.length === 0, '(٣) القيمة الغلط ماتخزنتش', JSON.stringify(writes));
ok(String(err && err.message).indexOf('warn') >= 0 && String(err && err.message).indexOf('block') >= 0, '(٣) الرسالة بتقول المسموح', err && err.message);

writes.length = 0;
const r = C.saveSettings({ service_stop_mode: 'off' }, { username: 'admin' });
ok(r && r.settings && r.settings.service_stop_mode === 'off', '(٤) «off» بتتخزن', JSON.stringify(r && r.settings));
ok(writes.length === 1, '(٤) كتابة واحدة حصلت', JSON.stringify(writes.map(w => w[0])));

writes.length = 0;
const r2 = C.saveSettings({ service_stop_mode: '' }, { username: 'admin' });
ok(r2 && r2.settings && r2.settings.service_stop_mode === 'off', '(٥) الفاضي مابيغيّرش الوضع الحالي', JSON.stringify(r2 && r2.settings));

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK settings-invalid-mode — كل الفحوص خضراء');
