'use strict';
// test/entry-04.test.js — ٢٨ ديسمبر ٢٠٢٦ · ENTRY-04 «واتساب الشركة — مراجعة وتأكيد على الشاشة»
// المطلوب إثباته: رقم واتساب الشركة بيظهر للعميل على شاشته من إعدادات النظام (مش مكتوب في الكود)،
// وبيتغير من الإعدادات بس، وكل تغيير بيتسجل في التدقيق (ده دليل «المراجعة والتأكيد»).
// الدليل في الكود: server.js:350 (ميتا الحسابات الخارجية) · server.js:2024 (المسار العام) · server.js:3616 (حفظ الإعداد).
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('entry-04');
const H = harness();
const s = seed(D);
const { server } = require('../server');
const handle = server._events.request;
const { Readable } = require('node:stream');
const NUM = '+201000192313';

function call(who, method, p, body) {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = new Readable({ read() {} });
  req.method = method; req.url = '/api/' + p;
  req.headers = { host: '127.0.0.1', 'content-type': 'application/json', 'x-requested-with': 'app', 'content-length': String(payload.length) };
  if (jar[who]) req.headers.cookie = jar[who];
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
  req.push(payload.length ? payload : null); req.push(null);
  const chunks = []; let status = 0; const hdr = {};
  const res = { statusCode: 0, headersSent: false, finished: false };
  res.setHeader = (k, v) => { hdr[String(k).toLowerCase()] = v; }; res.getHeader = (k) => hdr[String(k).toLowerCase()];
  res.removeHeader = () => {}; res.getHeaders = () => hdr;
  res.writeHead = (c, h) => { status = c; res.statusCode = c; res.headersSent = true; if (h) for (const k of Object.keys(h)) hdr[k.toLowerCase()] = h[k]; return res; };
  res.write = (b) => { if (b) chunks.push(Buffer.from(b)); return true; };
  res.end = (b) => { if (b) chunks.push(Buffer.from(b)); res.finished = true; return res; };
  res.on = () => res; res.once = () => res; res.emit = () => false; res.removeListener = () => res;
  return Promise.resolve().then(() => handle(req, res)).then(() => {
    const sc = hdr['set-cookie']; if (sc) jar[who] = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split(';')[0]).join('; ');
    let j = null; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { j = null; }
    return { status: status || res.statusCode, json: j, text: Buffer.concat(chunks).toString('utf8') };
  }).catch((e) => ({ status: (e && e.status) || 500, json: null, text: String((e && e.message) || e) }));
}
const jar = {};
function mkUser(name, role, party) {
  const h = D.hashPw('pw-' + name);
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid);
  const tok = 'tok-' + name + '-' + Math.random().toString(36).slice(2);
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run(tok, id, new Date(Date.now() + 3600e3).toISOString(), new Date().toISOString());
  jar[name] = 'sid=' + tok;
  return id;
}

(async () => {
  mkUser('e4_admin', 'admin');
  mkUser('e4_client', 'portal', s.client);
  D.setSetting('emergency_whatsapp', NUM);
  D.setSetting('company_name', 'الشبكة العنكبوتية للنقل البري');
  D.bump();

  // ١) العميل بيشوف رقم واتساب الشركة على شاشته (ميتا حساب خارجي)
  const m = await call('e4_client', 'GET', 'meta');
  const shown = m.json && m.json.settings && m.json.settings.emergency_whatsapp;
  H.ok('رقم واتساب الشركة بيظهر لحساب العميل', String(shown || '') === NUM, JSON.stringify({ s: m.status, shown }));

  // ٢) المسار العام بيرجّعه كمان (صفحة الطلب قبل الدخول)
  const pub = await call(null, 'GET', 'public');
  H.ok('الرقم بيظهر في المسار العام', String((pub.json && pub.json.emergency_whatsapp) || '') === NUM, JSON.stringify({ s: pub.status, v: pub.json && pub.json.emergency_whatsapp }));

  // ٣) الرقم بييجي من الإعدادات مش مكتوب في الكود — تغييره بيغيّر اللي الشاشة بتعرضه
  D.setSetting('emergency_whatsapp', '+201111111111'); D.bump();
  const m2 = await call('e4_client', 'GET', 'meta');
  H.ok('تغيير الإعداد بيغيّر الرقم اللي العميل بيشوفه', String((m2.json && m2.json.settings && m2.json.settings.emergency_whatsapp) || '') === '+201111111111', JSON.stringify(m2.json && m2.json.settings && m2.json.settings.emergency_whatsapp));

  // ٤) كل تغيير للرقم بيتسجل في التدقيق (ده دليل «المراجعة والتأكيد» — مين غيّره وإمتى).
  //    ملاحظة: حفظ الإعدادات من الـAPI (`PUT /api/settings`، server.js:3600) مقفول بمنحة مالك لمدة ٣٠ يوم
  //    من شاشة صلاحيات IT — ده ضابط صلاحيات مش موضوع البند، فالمقاس هنا إن **التغيير نفسه مسجَّل**.
  const aud = D.db.prepare("SELECT action, entity, code FROM audit WHERE entity='settings' AND code='emergency_whatsapp' ORDER BY id DESC LIMIT 5").all();
  H.ok('كل تغيير لرقم واتساب الشركة متسجل في التدقيق', Array.isArray(aud) && aud.length >= 2 && aud.every((a) => a.action === 'setting_update'), JSON.stringify(aud));
  const guarded = await call('e4_admin', 'PUT', 'settings', { emergency_whatsapp: NUM });
  H.ok('تغيير الرقم من غير منحة مالك مرفوض (ضابط صلاحيات)', guarded.status === 403, JSON.stringify({ s: guarded.status, e: guarded.json && guarded.json.error }));
  H.done();
})();
