'use strict';
// ============================================================================
// إعدادات العهدة ما ترجعش افتراضي بصمت (أمر main ٢٠٢٦-١٢-٢٣)
// `custodyflow.cfg()` كان بيرجّع الافتراضي لأي قيمة غير صالحة **بصمت** — يعني مسار
// إقرار العهدة يتغيّر من غير ما حد يعرف. دلوقتي: (١) تتسجل في سجل الحركة مرة واحدة
// لكل قيمة، (٢) ترجع في cfg().invalid، (٣) الحفظ نفسه بيرفضها (server.js).
//   node test/custody-cfg-invalid.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const logs = []; const audits = [];
const D = {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  now: () => '2026-12-23T05:00:00Z', audit: (...a) => audits.push(a), bump: () => {},
  getSettings: () => ({}), noTest: () => '', update: () => {}, tx: (fn) => fn(), insert: () => null,
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };
const alP = require.resolve('../actionlog'); require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log: (x) => logs.push(x) } };

let CF;
try { CF = require('../custodyflow'); } catch (e) { console.log('✗ تحميل custodyflow.js فشل — ' + e.message); process.exit(1); }

// ---- ٢) إعدادات العهدة ما ترجعش افتراضي بصمت ----
const good = CF.cfg();
ok(Array.isArray(good.invalid) && good.invalid.length === 0, 'قيم سليمة/فاضية ⇒ مفيش invalid');
D.getSettings = () => ({ custody_client_ack_mode: 'pdf', custody_client_ack_signer: 'lawyer' });
logs.length = 0; audits.length = 0;
const bad = CF.cfg(); const badInv = Array.isArray(bad.invalid) ? bad.invalid : [];
ok(badInv.length === 2, 'قيمتين غلط ⇒ cfg().invalid فيها 2 (' + badInv.length + ')');
ok(bad.mode === CF.DEFAULTS.custody_client_ack_mode && bad.signer === CF.DEFAULTS.custody_client_ack_signer, 'البوابة لسه بتشتغل بالافتراضي (مش بتقع)');
ok(logs.some((l) => l.action === 'custody_setting_invalid'), 'القيمة الغلط اتسجلت في سجل الحركة');
ok(audits.some((a) => a[1] === 'custody_setting_invalid'), 'والقيمة الغلط اتسجلت في التدقيق كمان');
logs.length = 0; CF.cfg();
ok(logs.length === 0, 'نفس القيمة الغلط مايتسجلش تاني كل نداء (مرة واحدة)');
const SRV = R('server.js');
ok(/if \(_k === 'custody_client_ack_mode' && !require\('\.\/custodyflow'\)\.MODES\.includes\(v\)\) throw bad/.test(SRV), 'الحفظ بيرفض مسار إقرار غلط');
ok(/if \(_k === 'custody_client_ack_signer' && !require\('\.\/custodyflow'\)\.SIGNERS\.includes\(v\)\) throw bad/.test(SRV), 'الحفظ بيرفض «مين يقر» غلط');

console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
