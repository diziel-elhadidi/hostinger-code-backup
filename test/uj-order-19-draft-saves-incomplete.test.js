'use strict';
// UJ-ORDER-19 (جزء المسودة) — «المسودة تُحفظ»: POST /api/portal/requests/draft كان بيرمي ٤٠٠
// «مكان التحميل مطلوب» في كل مرة (المسار بيمرّر مكانين فاضيين بالحرف).
// المطلوب: المسودة تتحفظ ناقصة، والمكانين يتحفظوا لو اتبعتوا، وترجع في شاشة الطلب بحالة «مسودة».
// التشغيل: node test/uj-order-19-draft-saves-incomplete.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-draft19-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Dr!pass1234';
function stub(rel, exports) { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) {} }
stub('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const C = 'C-DR19';
  ins('parties', { code: C, name: 'عميل مسودة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000007001', client_class: 'فرد', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: C, kind: 'بطاقة الرقم القومي', name: 'nid.jpg', mime: 'image/jpeg', size: 10, stored: 'x', review: 'معتمد', created_at: new Date().toISOString(), created_by: 'ops' });
  const U = Number(ins('users', { username: 'dr19_client', name: 'عميل مسودة', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: C, phone: '01000007001' }).lastInsertRowid);
  const T = ses(U, 'dr19');
  ok(!!D.db.prepare('SELECT 1 x FROM parties WHERE code=?').get(C), 'فيكستشر: الطرف موجود في القاعدة');

  console.log('== مسودة بالمكانين ==');
  const r1 = await call('POST', '/api/portal/requests/draft', T, { from_place: 'القاهرة', to_place: 'أسيوط' });
  const j1 = J(r1) || {};
  ok(r1.status === 200 && !!j1.code, 'المسودة بتتحفظ وترجع كود', { s: r1.status, b: String(r1.body).slice(0, 200) });
  ok(String(j1.status || '') === 'مسودة', 'الرد بيقول حالتها مسودة', j1.status);
  if (j1.code) {
    const row = D.db.prepare('SELECT code, status, from_place, to_place FROM offers WHERE code=?').get(j1.code);
    ok(!!row, 'صف المسودة موجود في offers', row);
    ok(row && String(row.status) === 'مسودة', 'حالة الصف «مسودة»', row && row.status);
    ok(row && String(row.from_place || '') === 'القاهرة' && String(row.to_place || '') === 'أسيوط', 'المكانين اللي اتبعتوا اتحفظوا', row);
    const g = await call('GET', '/api/portal/requests/' + j1.code, T);
    const gj = J(g) || {};
    ok(g.status === 200 && String(gj.status || '') === 'مسودة', 'شاشة الطلب بترجّع المسودة بحالة «مسودة»', { s: g.status, st: gj.status });
  }

  console.log('== مسودة من غير مكانين (ناقصة) ==');
  const r2 = await call('POST', '/api/portal/requests/draft', T, {});
  ok(r2.status === 200 && !!(J(r2) || {}).code, 'مسودة ناقصة بتتحفظ برضه', { s: r2.status, b: String(r2.body).slice(0, 200) });

  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
