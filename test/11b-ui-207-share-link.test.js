'use strict';
// test/11b-ui-207-share-link.test.js — UI-207 (دفعة ١١-ب)
// العيب: صفحة المشاركة بتطلب GET /api/share/<آخر جزء من الرابط> ومفيش مسار عام كده — الصفحة دايمًا بتطلع خطأ.
// الإصلاح (قرار main): توكن عشوائي ٣٢ بايت · نقلة واحدة · قراءة بس · بفعل صريح من موظف · ٧ أيام · قابل للإلغاء
// · rate limit · ٤٠٤ للتوكن الغلط/المنتهي/الملغي · الرد ما فيهوش مستندات ولا أسعار ولا أرقام أشخاص.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (mod, exports) => { const p = require.resolve(path.join(__dirname, '..', mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), now: () => new Date().toISOString(), getSettings: () => ({ company_name: 'ديزل', company_phone: '01000000000' }) });

const SL = require('../sharelink');
SL.ensure();
mem.exec("CREATE TABLE IF NOT EXISTS operations(code TEXT PRIMARY KEY, offer TEXT, status TEXT, start_date TEXT, delivery_date TEXT, client_price REAL, supplier_price REAL, driver TEXT, client TEXT, truck TEXT, assigned_at TEXT)")
mem.exec("CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, action TEXT, entity TEXT, entity_id TEXT, details TEXT, code TEXT, detail TEXT)")
mem.exec("CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT, stage INTEGER, event_at TEXT, recorded_at TEXT, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER, void INTEGER DEFAULT 0)")
mem.exec("CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)")
mem.exec("CREATE TABLE IF NOT EXISTS offers(code TEXT PRIMARY KEY, from_place TEXT, to_place TEXT)")
mem.prepare("INSERT INTO offers(code,from_place,to_place) VALUES('OF-1','القاهرة','أسيوط')").run()
mem.prepare("INSERT INTO operations(code,offer,truck,status,start_date,delivery_date,client_price,supplier_price,driver,client) VALUES('OP-1','OF-1','TRK-9','في الطريق','2026-12-24',NULL,15000,12000,'DRV-9','CL-3')").run();

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const throws = (fn, code, label) => { let e = null; try { fn(); } catch (x) { e = x; } ok(e && (!code || e.status === code), label, e && (e.status + ' ' + e.message)); };

// ١) الإنشاء بفعل صريح
const made = SL.create('OP-1', { username: 'ops1' });
ok(made.ok && made.token && made.token.length >= 40, 'توكن عشوائي طويل (٣٢ بايت base64url)', made.token && made.token.length);
ok(made.url === '/s/' + made.token, 'اللينك بيشاور على التوكن');
ok(Date.parse(made.expires_at) > Date.now() + 6 * 86400000, 'الصلاحية ٧ أيام افتراضيًا', made.expires_at);
ok(AUDITS.some((a) => a.a === 'share_link_create'), 'الإنشاء اتسجل في التدقيق');
const again = SL.create('OP-1', { username: 'ops1' });
ok(again.existing === true && again.token === made.token, 'مفيش توكنين ساريين لنفس النقلة');

// ٢) القراءة العامة
const d = SL.resolve(made.token, '1.2.3.4');
// SHARE-LINK-PUBNO: الرد العام بيعرض رقم التتبع العام (DZ…) مش كود النقلة الداخلي — التوقع القديم كان على الكود الداخلي
ok(d && d.code && !/^OP-/.test(String(d.code)), 'توكن صح بيقرا');
ok(d && d.from_place === 'القاهرة' && d.to_place === 'أسيوط' && d.status === 'في الطريق', 'من/إلى/الحالة ظاهرين');
const keys = Object.keys(d || {});
const allowed = ['company', 'code', 'from_place', 'to_place', 'status', 'date', 'delivered', 'delivery_date', 'stages', 'stage', 'whatsapp'];
ok(keys.every((k) => allowed.includes(k)), 'مفيش حقل برّه القايمة المسموحة', keys.filter((k) => !allowed.includes(k)));
for (const bad of ['client_price', 'supplier_price', 'driver', 'client', 'docs', 'pod', 'price']) ok(!(bad in (d || {})), 'الرد ما فيهوش «' + bad + '»');
ok(!JSON.stringify(d).includes('15000') && !JSON.stringify(d).includes('12000'), 'مفيش أسعار في الرد');
ok(!/DRV-9|CL-3/.test(JSON.stringify(d)), 'مفيش أكواد أشخاص في الرد');

// ٣) غلط / منتهي / ملغي = ٤٠٤ (null)
ok(SL.resolve('x'.repeat(43), '1.2.3.5') === null, 'توكن غلط → مفيش نتيجة (٤٠٤)');
mem.prepare("UPDATE share_links SET expires_at='2020-01-01T00:00:00Z' WHERE token=?").run(made.token);
ok(SL.resolve(made.token, '1.2.3.6') === null, 'توكن منتهي → مفيش نتيجة (٤٠٤)');
mem.prepare('UPDATE share_links SET expires_at=? WHERE token=?').run(new Date(Date.now() + 86400000).toISOString(), made.token);
ok(SL.resolve(made.token, '1.2.3.7') && true, 'رجع ساري بعد ما مدّينا التاريخ (تحضير لحالة الإلغاء)');
SL.revoke('OP-1', { username: 'ops1' });
ok(SL.resolve(made.token, '1.2.3.8') === null, 'توكن ملغي → مفيش نتيجة (٤٠٤)');
ok(AUDITS.some((a) => a.a === 'share_link_revoke'), 'الإلغاء اتسجل في التدقيق');
ok(SL.state('OP-1').active === false, 'الحالة بقت «مفيش لينك ساري»');

// ٤) rate limit
const made2 = SL.create('OP-1', { username: 'ops1' });
let limited = false;
for (let i = 0; i < SL.MAX_PER_MIN + 5; i++) { try { SL.resolve(made2.token, '9.9.9.9'); } catch (e) { if (e.status === 429) { limited = true; break; } } }
ok(limited, 'rate limit بيقفل بعد ' + SL.MAX_PER_MIN + ' قراءة في الدقيقة');

// ٥) الواجهة: زرار صريح + الصفحة العامة
const fs = require('node:fs');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'share.html'), 'utf8');
ok(/async function shareLinkDialog\(row\)/.test(APP), 'فيه شاشة لينك المشاركة في الواجهة');
ok(/onclick: \(\) => shareLinkDialog\(row\) \}, 'لينك مشاركة'\)/.test(APP), 'الزرار موجود على شاشة النقلة (مش بيتولّد لوحده)');
ok(/api\('share\/manage', \{ method: 'POST'/.test(APP) && /method: 'DELETE'/.test(APP), 'الإنشاء والإلغاء من نفس الشاشة');
ok(/fetch\('\/api\/share\/' \+ encodeURIComponent\(tok\)\)/.test(HTML), 'صفحة المشاركة بتقرا نفس المسار اللي بقى موجود');
ok(/\$\('note'\).textContent = 'رحلة ' \+ \(d\.code/.test(HTML), 'الصفحة بتعرض رقم النقلة');

console.log('\n11b-ui-207: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
