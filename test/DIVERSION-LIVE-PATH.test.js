'use strict';
// ============================================================================
// DIVERSION-LIVE-PATH.test.js — «زرار التحويلة» في الشاشة شغال فعلًا؟
//   الشك في الجرد: diversions.js مالوش راوت، فالزرار ممكن يكون بايظ.
//   الفحص ده بيقيس المسار **الحي** اللي الزرار بينادي عليه:
//     app.js  → POST /api/operations/<code>/diversions   (tripdiversion.routeOp)
//     portal  → POST /api/portal/shipments/<code>/diversion[/confirm]
//   ويشغّل الدورة كاملة على قاعدة مؤقتة: طلب → تسعير → ٣ تأكيدات → اعتماد → الوجهة بتتغير والفرق
//   بيدخل حساب النقلة. لو أي خطوة وقعت، الزرار بايظ بغض النظر عن وجود موديول تاني.
//   التشغيل: node test/DIVERSION-LIVE-PATH.test.js
// ============================================================================
const path = require('path'), fs = require('fs');
const DIR = path.join(__dirname, '..', '.divlive');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
  ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
  isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
} };
const D = require('../db');
const TD = require('../tripdiversion');

let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : ''))); };
const cols = (tb) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
const ins = (tb, o) => { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return null; return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); };
const user = (name, role, party) => { const h = D.hashPw('pw-' + name); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email_verified: 1, phone_verified: 1, email: name + '@diziel.test', party: party || null }); return D.db.prepare('SELECT * FROM users WHERE username=?').get(name); };

// ---------- البيانات ----------
ins('parties', { code: 'CL-1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000000, phone: '01000000001' });
ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000002' });
ins('places', { code: 'PL-1', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
ins('places', { code: 'PL-2', name: 'الإسكندرية', kind: 'تنزيل', active: 1, lat: 31.2, lng: 29.9 });
ins('places', { code: 'PL-3', name: 'طنطا', kind: 'تنزيل', active: 1, lat: 30.78, lng: 31.0 });
ins('trucks', { code: 'TK-1', type: 'تريلا', owner1: 'OW-1', status: 'في الطريق', approval: 'معتمد', head_plate: 'ط ب ج 1234', tons: 40 });
ins('offers', { code: 'OF-1', client: 'CL-1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', price: 10000, date: D.now() });
// النقلة «بعد التحرك» — ده الشرط الوحيد اللي بيسمح بالتحويلة
ins('operations', { code: 'OP-1', offer: 'OF-1', status: 'تم التحميل', to_place_id: 'PL-2', truck: 'TK-1', driver: 'DR-1', c_cur: 'جنيه', s_cur: 'جنيه', c_div: 0, s_div: 0, is_test: 0, start_date: D.now() });
const ops = user('ops1', 'operations');
const admin = user('admin', 'admin');
const owner = user('own1', 'portal', 'OW-1');
const client = user('client1', 'portal', 'CL-1');
try { require('../notify'); } catch (e) {}

console.log('\n— الدورة الحية —');
let id = null;
try {
  const r1 = TD.request({ op: 'OP-1', to_place: 'طنطا', to_place_id: 'PL-3', km_added: 65, note: 'طريق مقفول', u: ops, role: 'operations' });
  id = r1.id;
  t('١) التشغيل سجّل طلب تحويلة (زي ما الزرار بيعمل)', !!id && r1.status === TD.ST.WAIT_PRICE, r1);
} catch (e) { t('١) التشغيل سجّل طلب تحويلة (زي ما الزرار بيعمل)', false, e.message); }
t('٢) الطلب اتخزن على النقلة في جدول التحويلات', !!id && TD.list('OP-1').length === 1);
try { TD.request({ op: 'OP-1', to_place: 'أسوان', u: ops, role: 'operations' }); t('٣) طلب تاني على نفس النقلة مرفوض', false); }
catch (e) { t('٣) طلب تاني على نفس النقلة مرفوض (#' + (e.status || '?') + ')', e.status === 409); }
try { TD.decide(id, true, { u: admin }); t('٤) الاعتماد قبل التسعير مرفوض', false); }
catch (e) { t('٤) الاعتماد قبل التسعير مرفوض', e.status === 409); }
try {
  const r2 = TD.price(id, { u: ops, c_amount: 2500, s_amount: 1800, km_added: 65, note: 'فرق مسافة' });
  t('٥) التشغيل سعّر: عميل ٢٥٠٠ / مورد ١٨٠٠', r2.status === TD.ST.WAIT_OK && +r2.c_amount === 2500 && +r2.s_amount === 1800, r2);
} catch (e) { t('٥) التشغيل سعّر: عميل ٢٥٠٠ / مورد ١٨٠٠', false, e.message); }
try { TD.decide(id, true, { u: admin }); t('٦) الاعتماد من غير الـ٣ تأكيدات مرفوض', false); }
catch (e) { t('٦) الاعتماد من غير الـ٣ تأكيدات مرفوض (وناقص: ' + String(e.message).slice(0, 40) + '…)', e.status === 409); }
t('٧) الوجهة لسه ما اتغيرتش قبل الاعتماد', (() => { const o = D.db.prepare("SELECT to_place_id FROM operations WHERE code='OP-1'").get(); return o.to_place_id === 'PL-2'; })());
try { TD.confirm(id, 'ops', { u: ops }); t('٨) تأكيد مسؤول التشغيل اتسجل', !!TD.list('OP-1')[0].ok_ops); } catch (e) { t('٨) تأكيد مسؤول التشغيل اتسجل', false, e.message); }
try { TD.confirm(id, 'owner', { u: owner }); t('٩) تأكيد مالك العربية اتسجل', !!TD.list('OP-1')[0].ok_owner); } catch (e) { t('٩) تأكيد مالك العربية اتسجل', false, e.message); }
try { TD.confirm(id, 'client', { u: client }); t('١٠) تأكيد العميل اتسجل', !!TD.list('OP-1')[0].ok_client); } catch (e) { t('١٠) تأكيد العميل اتسجل', false, e.message); }
try {
  const r3 = TD.decide(id, true, { u: admin });
  const o = D.db.prepare("SELECT to_place_id, c_div, s_div FROM operations WHERE code='OP-1'").get();
  t('١١) الاعتماد نفّذ: الوجهة بقت طنطا', r3.status === TD.ST.OK && o.to_place_id === 'PL-3', { st: r3.status, o });
  t('١٢) الفرق اتضاف على حساب النقلة (عميل ٢٥٠٠ · مورد ١٨٠٠)', +o.c_div === 2500 && +o.s_div === 1800, o);
} catch (e) { t('١١) الاعتماد نفّذ التحويلة', false, e.message); }
try { TD.decide(id, false, { u: admin, reason: 'بعد التنفيذ' }); t('١٣) مفيش اعتماد تاني بعد التنفيذ', false); }
catch (e) { t('١٣) مفيش اعتماد تاني بعد التنفيذ', e.status === 409); }

// ---------- التوصيل (إن الزرار بينادي المسار ده فعلًا) ----------
console.log('\n— التوصيل —');
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const srv = R('server.js'), app = R('public/app.js'), portal = R('portal.js');
// ٢ يناير ٢٠٢٧: diversions.js اتأرشف — بنقراه من مكانه الحالي (الجذر أو archive/) بدل مسار ثابت،
// عشان الفحص يفضل بيقيس الملف نفسه مش يموت لو الملف اتنقل.
const _root = path.join(__dirname, '..');
const _divPath = [path.join(_root, 'diversions.js'), path.join(_root, 'archive', 'diversions.js')].find((f) => fs.existsSync(f)) || '';
const div = _divPath ? fs.readFileSync(_divPath, 'utf8') : '';
t('١٤) server.js موصّل راوت التحويلات (tripdiversion.route + routeOp)', /require\('\.\/tripdiversion'\)\.route\(ctx\)/.test(srv) && /require\('\.\/tripdiversion'\)\.routeOp\(ctx\)/.test(srv));
t('١٥) بوابة العميل موصّلة: طلب تحويلة + تأكيد', /shipments'[\s\S]{0,80}'diversion'/.test(portal) && /diversion\/confirm/.test(portal) || /'diversion' && p\[4\] === 'confirm'/.test(portal));
t('١٦) زرار الشاشة بينادي نفس المسار بالوجهة والمسافة', /operations\/' \+ encodeURIComponent\(row\.code\) \+ '\/diversions'/.test(app) && /to_place: dest, km_added/.test(app));
t('١٧) diversions.js مالوش أي require في الإنتاج (نسخة تانية من نفس الفكرة)', !/(require\(|import)[^)]*['"][^'"]*\/?diversions(\.js)?['"]/.test(srv + app + portal) && /trip_diversions/.test(div));

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\nDIVERSION-LIVE-PATH: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
