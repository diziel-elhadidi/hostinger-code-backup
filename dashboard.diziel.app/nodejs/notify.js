'use strict';
// الإشعارات: مركز إشعارات داخل كل تطبيق (موظفين / عميل / مورد) + إشعارات الموبايل (Web Push) من غير أي مكتبات خارجية.
//   كل إشعار بيتسجل في جدول notifications للمستخدم، وبيتبعت كمان لكل جهاز فعّل عليه إشعارات الموبايل (push_subs).
//   التشفير حسب المعيار (RFC 8291 aes128gcm) والتوقيع VAPID (RFC 8292). المفاتيح بتتولد مرة واحدة وتتخزن في push_keys ولا تخرج من السيرفر.
//   GET  /api/notify            آخر الإشعارات + عدد غير المقروء + المفتاح العام للاشتراك
//   GET  /api/notify/count      عدد غير المقروء
//   POST /api/notify/read       { all:true } أو { id }
//   POST /api/notify/subscribe  { endpoint, keys:{ p256dh, auth } }     POST /api/notify/unsubscribe { endpoint }
//   POST /api/notify/test       إشعار تجربة لنفس المستخدم
const crypto = require('node:crypto'); const D = require('./db');
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|push\.apple\.com|notify\.windows\.com)$/i;   // السيرفر لا يبعت إلا لخدمات الإشعارات المعروفة
const TEST_HOST = process.env.PUSH_ALLOW_HOST || '';             // للاختبار المحلي فقط
const CONTACT = process.env.PUSH_CONTACT || 'https://diziel.app';
const b64u = (b) => Buffer.from(b).toString('base64url'); const unb = (s) => Buffer.from(String(s || ''), 'base64url');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();

function keys() {
  let r = D.db.prepare('SELECT * FROM push_keys WHERE id=1').get();
  if (!r) { const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }); const jwk = kp.privateKey.export({ format: 'jwk' }); D.db.prepare('INSERT INTO push_keys(id,public,private,created_at) VALUES(1,?,?,?)').run(b64u(Buffer.concat([Buffer.from([4]), unb(jwk.x), unb(jwk.y)])), JSON.stringify(jwk), D.now()); r = D.db.prepare('SELECT * FROM push_keys WHERE id=1').get(); }
  return { public: r.public, jwk: JSON.parse(r.private) };
}
function vapid(aud) { const k = keys(); const input = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }));
  const sig = crypto.sign('sha256', Buffer.from(input), { key: crypto.createPrivateKey({ key: k.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }); return `vapid t=${input}.${b64u(sig)}, k=${k.public}`; }
// RFC 8291: المحتوى بيتشفّر بمفتاح مشتق من مفتاح الجهاز (p256dh) وسرّه (auth)، فخدمة الإشعارات نفسها ما تقدرش تقراه
function encrypt(payload, p256dh, auth) {
  const ua = unb(p256dh), secret = unb(auth); const ecdh = crypto.createECDH('prime256v1'); const as = ecdh.generateKeys(); const shared = ecdh.computeSecret(ua);
  const ikm = hmac(hmac(secret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as, Buffer.from([1])])); const salt = crypto.randomBytes(16); const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16), nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce); const ct = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length; return Buffer.concat([head, as, ct]);
}
function endpointOk(ep) { let u; try { u = new URL(ep); } catch { return null; } if (TEST_HOST && u.hostname === TEST_HOST) return u; if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return null; return u; }
async function push(sub, data) {
  const u = endpointOk(sub.endpoint); if (!u) { D.db.prepare('DELETE FROM push_subs WHERE id=?').run(sub.id); return false; }
  try { const body = encrypt(Buffer.from(JSON.stringify(data)), sub.p256dh, sub.auth);
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapid(u.origin) }, body, signal: AbortSignal.timeout(10000) });
    if (r.status === 404 || r.status === 410) { D.db.prepare('DELETE FROM push_subs WHERE id=?').run(sub.id); return false; }                 // الجهاز لغى الاشتراك
    if (r.status >= 200 && r.status < 300) { D.db.prepare('UPDATE push_subs SET last_ok=?, fails=0 WHERE id=?').run(D.now(), sub.id); return true; }
    D.db.prepare('UPDATE push_subs SET fails=fails+1, last_err=? WHERE id=?').run(String(r.status), sub.id);
  } catch (e) { try { D.db.prepare('UPDATE push_subs SET fails=fails+1, last_err=? WHERE id=?').run(String(e && e.message || e).slice(0, 120), sub.id); } catch {} }
  try { D.db.prepare('DELETE FROM push_subs WHERE id=? AND fails>=25').run(sub.id); } catch {}
  return false;
}

// يسجّل الإشعار لكل مستخدم ويبعته لأجهزته. الإرسال للأجهزة في الخلفية: أي عطل فيه ما يأثرش على العملية نفسها.
function notify(userIds, n) {
  const ids = [...new Set((userIds || []).map(Number).filter(Boolean))]; if (!ids.length) return 0; const now = D.now();
  const title = String(n.title || '').slice(0, 90), body = String(n.body || '').slice(0, 220), url = String(n.url || '/').slice(0, 200), tag = n.tag ? String(n.tag).slice(0, 60) : null;
  const ins = D.db.prepare('INSERT INTO notifications(user_id,title,body,url,tag,at) VALUES(?,?,?,?,?,?)'); for (const id of ids) ins.run(id, title, body, url, tag, now);
  const subs = D.db.prepare(`SELECT * FROM push_subs WHERE user_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  if (subs.length) setImmediate(() => { for (const s of subs) push(s, { title, body, url, tag }).catch(() => {}); });
  if (Math.random() < 0.05) try { D.db.prepare("DELETE FROM notifications WHERE at < ?").run(new Date(Date.now() - 90 * 864e5).toISOString()); } catch {}   // الإشعارات الأقدم من 90 يوم
  return ids.length;
}
// المستلمون
const staffExact = (roles) => roles.length ? D.db.prepare(`SELECT id FROM users WHERE active=1 AND role IN (${roles.map(() => '?').join(',')})`).all(...roles).map(r => r.id) : [];
const staff = (roles) => staffExact(require('./scope').rolesWithLeads(roles));   // دور القسم بيشمل مدير القسم
function party(code, perm) { if (!code) return []; const PT = require('./portal'); return D.db.prepare("SELECT * FROM users WHERE role='portal' AND active=1 AND party=?").all(code).filter(r => !perm || PT.permsOf(r)[perm]).map(r => r.id); }
const safe = (fn) => { try { return fn(); } catch (e) { console.error('notify:', e && e.message); return 0; } };   // الإشعار ما يوقّعش العملية اللي طلبته

const unread = (u) => D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(u.id).c;
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, nf } = ctx; if (p[0] !== 'notify') return false;
  if (method === 'GET') { if (p[1] === 'count') return send(res, 200, { unread: unread(u) }), true; if (p[1]) throw nf();
    return send(res, 200, { unread: unread(u), items: D.db.prepare('SELECT id,title,body,url,at,read_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40').all(u.id), push_key: keys().public, devices: D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(u.id).c }), true; }
  if (method !== 'POST') throw nf(); const b = await readBody(req);
  if (p[1] === 'read') { const now = D.now(); if (b.all) D.db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(now, u.id); else D.db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND id=? AND read_at IS NULL').run(now, u.id, +b.id || 0); return send(res, 200, { ok: true, unread: unread(u) }), true; }
  if (p[1] === 'subscribe') { const ep = String(b.endpoint || ''); const k = b.keys || {}; if (ep.length > 1000 || !endpointOk(ep)) throw bad('عنوان الإشعارات غير مدعوم'); if (unb(k.p256dh).length !== 65 || unb(k.auth).length < 16 || unb(k.auth).length > 32) throw bad('بيانات الاشتراك غير صحيحة');
    D.db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,ua,created_at,fails) VALUES(?,?,?,?,?,?,0) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, ua=excluded.ua, fails=0').run(u.id, ep, String(k.p256dh), String(k.auth), String(req.headers['user-agent'] || '').slice(0, 160), D.now());
    if (D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(u.id).c > 12) D.db.prepare('DELETE FROM push_subs WHERE id IN (SELECT id FROM push_subs WHERE user_id=? ORDER BY id LIMIT 1)').run(u.id);
    return send(res, 200, { ok: true }), true; }
  if (p[1] === 'unsubscribe') { D.db.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').run(String(b.endpoint || ''), u.id); return send(res, 200, { ok: true }), true; }
  if (p[1] === 'test') { notify([u.id], { title: 'إشعار تجربة', body: 'الإشعارات شغالة على الجهاز ده.', url: String(b.url || '/').slice(0, 100), tag: 'test' }); return send(res, 200, { ok: true }), true; }
  throw nf();
}
// PH-03-F09 / PH-04-F02 / PH-12-F01: مراحل الرحلة للعميل والمورد والإدارة، ومستخدم جديد، وشاحنة مضافة
const STAGE_MSG = { 'تم التحميل': ['بدأت الرحلة', 'اتحمّلت الشاحنة وبدأت الرحلة'], 'في الطريق': ['الرحلة في الطريق', 'الشاحنة اتحركت وهي في الطريق'], 'تم التسليم': ['انتهت الرحلة', 'اتسلّمت الشحنة'] };
function tripStage(code, to, actor) { return safe(() => { const m = STAGE_MSG[to]; if (!m) return 0; const K = require('./compute'); const o = K.computeAll().maps.ops.get(code); if (!o) return 0;
  const ids = new Set([...staffExact(['ops_mgr', 'admin']), ...party(o.client), ...party(o.supplier)]); if (actor && actor.id) ids.delete(actor.id);
  return notify([...ids], { title: m[0], body: `الرحلة ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}.`, url: '/', tag: 'stage-' + code + '-' + to }); }); }
function newUser(row, actor) { return safe(() => { const ids = staffExact(['admin']).filter(id => !actor || id !== actor.id); return notify(ids, { title: 'مستخدم جديد', body: `اتضاف مستخدم (${row.username}) بدور ${row.role}.`, url: '/staff/#/users', tag: 'newuser-' + row.username }); }); }
function newTruck(code, plate, actor) { return safe(() => { const ids = staffExact(['admin', 'executive', 'fleet_mgr']).filter(id => !actor || id !== actor.id); return notify(ids, { title: 'شاحنة جديدة', body: `اتضافت الشاحنة ${code}${plate ? ' (' + plate + ')' : ''}.`, url: '/staff/#/trucks/' + encodeURIComponent(code), tag: 'newtruck-' + code }); }); }
function opDual(row, ev, actor, note) { return safe(() => {
  const code = row.code, left = String(note || row.approval_note || '').startsWith('DUAL|') ? ['exec', 'admin'].filter(x => !String(note || row.approval_note).slice(5).split(',').includes(x)) : [];
  const creator = D.db.prepare('SELECT id FROM users WHERE username=?').get(row.created_by);
  if (ev === 'created') { const ids = staffExact(['admin', 'executive']); return notify(ids, { title: 'نقلة جديدة بانتظار اعتمادك', body: `مدير الأوبريشن أنشأ النقلة ${code}. محتاجة اعتماد المدير التنفيذي والأدمن.`, url: '/staff/#/approvals', tag: 'opdual-' + code }); }
  if (ev === 'partial') { const ids = staffExact(left.map(x => x === 'admin' ? 'admin' : 'executive')); return notify(ids, { title: 'نقلة بانتظار اعتمادك', body: `${code}: اتعتمدت من ${actor.name || actor.username}. فاضل اعتمادك.`, url: '/staff/#/approvals', tag: 'opdual-' + code }); }
  if (creator) return notify([creator.id], { title: ev === 'done' ? 'النقلة اتعتمدت' : 'النقلة اترفضت', body: `${code}: ${ev === 'done' ? 'اكتمل اعتماد المدير التنفيذي والأدمن.' : 'رفضها ' + (actor.name || actor.username) + '.'}`, url: '/staff/#/operations', tag: 'opdual-' + code });
}); }
module.exports = { opDual, tripStage, newUser, newTruck, staffExact, route, notify, staff, party, safe, unread, keys };
