'use strict';
// اختبار حقول الميتا الناقصة وتصدير التدقيق ومفتاح الشيت:
//   UJ-VENDOR-09 (161) · UJ-CLIENT-09 (205) · UJ-LOAD-13 (266) · UJ-RP-10 (367)
//   node test/uj-161-205-266-367.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os'); const Module = require('node:module');
let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(String(g) === String(w), label, `متوقع ${w} · طلع ${g}`);
function stub(file, exports) {
  const p = require.resolve(file);
  const m = new Module(p); m.filename = p; m.loaded = true; m.exports = exports; require.cache[p] = m;
}

const M = require('../meta');
const fld = (ent, k) => M.entities[ent].fields.find((f) => f.k === k) || null;
const visible = (ent, k) => { const f = fld(ent, k); return !!f && !f.hidden; };   // نفس فلتر /api/meta في server.js

// ---------- UJ-VENDOR-09 (161): trucks ----------
ok(visible('trucks', 'owner_name'), 'UJ-VENDOR-09: owner_name في تعريف trucks وبيوصل في /api/meta');
ok(visible('trucks', 'agent'), 'UJ-VENDOR-09: agent في تعريف trucks وبيوصل في /api/meta');
ok(fld('trucks', 'owner_name').computed === true, 'UJ-VENDOR-09: owner_name حقل محسوب (مش بيتكتب من الفورم)');
ok(fld('trucks', 'agent').noform === true, 'UJ-VENDOR-09: agent للعرض بس (noform)');

// ---------- UJ-CLIENT-09 (205): operations ----------
for (const k of ['client_ok_by', 'owner_ok', 'driver_ok']) ok(visible('operations', k), 'UJ-CLIENT-09: ' + k + ' في تعريف operations وبيوصل في /api/meta');
ok(fld('operations', 'owner_ok').badge && fld('operations', 'owner_ok').badge['نعم'], 'UJ-CLIENT-09: owner_ok ليه بادج نعم/لا');

// ---------- UJ-LOAD-13 (266): weigh_requested_at ----------
const w = fld('operations', 'weigh_requested_at');
ok(!!w, 'UJ-LOAD-13: weigh_requested_at متعرّف في operations');
ok(w && w.hidden !== true, 'UJ-LOAD-13: مش مخفي — بقى بيوصل في /api/meta');
ok(w && w.noform === true, 'UJ-LOAD-13: لسه مش في الفورم (noform)');

// ---------- لا انحدار في عدد الحقول الظاهرة ----------
ok(M.entities.trucks.fields.filter((f) => !f.hidden).length >= 78, 'trucks: ٧٨ حقل ظاهر على الأقل (كان ٧٦)');
ok(M.entities.operations.fields.filter((f) => !f.hidden).length >= 201, 'operations: ٢٠١ حقل ظاهر على الأقل (كان ١٩٧)');

// ---------- UJ-RP-10 (367): CSV سجل التدقيق ----------
const fakeRows = [
  { at: '2026-12-21T00:01:00Z', user: 'admin1', action: 'login', entity: 'users', code: 'admin1', detail: 'a,b"c' },
  { at: '2026-12-21T00:02:00Z', user: 'op1', action: 'update', entity: 'operations', code: 'OP-1', detail: null }
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uj367-'));
stub('../db', { db: { prepare: () => ({ all: () => fakeRows }) }, DATA_DIR: tmp });
stub('../cairoday', { todayISO: () => '2026-12-21' });
const AC = require('../auditcsv');
const out = AC.build();
eq(out.count, 2, 'UJ-RP-10: التصدير بيقرأ صفوف التدقيق');
eq(out.filename, 'audit-2026-12-21.csv', 'UJ-RP-10: اسم الملف بالتاريخ');
ok(out.csv.startsWith('\uFEFF'), 'UJ-RP-10: CSV فيه BOM عشان الإكسل العربي');
ok(/"a,b""c"/.test(out.csv), 'UJ-RP-10: الخلايا اللي فيها فاصلة أو علامة تنصيص بتتهرّب');
eq(out.csv.split('\r\n').length, 3, 'UJ-RP-10: سطر عنوان + سطرين');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/p\[0\] === 'audit-export' && method === 'GET'/.test(server), 'UJ-RP-10: server.js فيه معالج GET للـaudit-export');
ok(/require\('\.\/auditcsv'\)/.test(server), 'UJ-RP-10: المعالج بيستخدم auditcsv');

// ---------- UJ-RP-10 (367ب): مفتاح الشيت يتعمل أول تشغيل ----------
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'uj367b-'));
stub('../db', { DATA_DIR: tmp2 });
stub('../meta', { entities: {} });
stub('../compute', {});
delete require.cache[require.resolve('../sheet-export')];
const X = require('../sheet-export');
const keyFile = path.join(tmp2, 'sheet-sync.key');
ok(fs.existsSync(keyFile), 'UJ-RP-10: المفتاح اتعمل أول تشغيل من غير ما المالك يفتح /api/sheet-key');
const real = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '';
ok(real.length >= 32, 'UJ-RP-10: المفتاح طوله ٣٢ حرف على الأقل', String(real.length));
ok(X.keyOk(real) === true, 'UJ-RP-10: المفتاح الصح بيعدي');
ok(X.keyOk('wrong-key') === false, 'UJ-RP-10: المفتاح الغلط بيترفض');
ok(typeof X.keyOk('') === 'boolean', 'UJ-RP-10: الرد بوليان — المفتاح نفسه مش بيرجع في أي رد');
eq(fs.statSync(keyFile).mode & 0o777, 0o600, 'UJ-RP-10: ملف المفتاح مقفول على المالك (600)');

console.log(fails ? `\nFAILED (${fails})` : '\nكل الاختبارات نجحت');
process.exit(fails ? 1 : 0);
