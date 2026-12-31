'use strict';
// STAFF-APP-WASM-MIME — تطبيق الستاف (Flutter) بيطلب canvaskit.wasm من /app/staff/.
//   السيرفر كان بيرد application/octet-stream (خريطة MIME محلية من غير .wasm)،
//   والمتصفح بيرفض WebAssembly.instantiateStreaming مع nosniff ⇒ الشاشة فاضية.
//   الدليل هنا: سيرفر حقيقي + http.request حقيقي على المنفذ + الملف الحقيقي.
const http = require('node:http'), path = require('node:path'), crypto = require('node:crypto');
const U = require('./_uiharness.js');
U.makeEnv('wasmmime');
const D = require('../db'); const { server } = require('../server');

let pass = 0, bad = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  [' + extra + ']' : '')); } else { bad++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); } };

function cols(t) { return new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name)); }
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; }
function get(port, p, cookie) {
  return new Promise((resolve) => {
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: cookie ? { cookie } : {} }, (rs) => {
      const chunks = []; rs.on('data', c => chunks.push(c)); rs.on('end', () => resolve({ status: rs.statusCode, headers: rs.headers, len: Buffer.concat(chunks).length }));
    });
    rq.on('error', e => resolve({ status: 0, headers: {}, len: 0, err: String(e.message) }));
    rq.end();
  });
}

(async () => {
  const h = D.hashPw('pw-wasm-mime');
  const uid = ins('users', { username: 'melhadidi', name: 'محمد', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'melhadidi@diziel-staff.com' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: D.th(tok), user_id: uid, expires: Date.now() + 86400000 });
  const cookie = 'sid=' + tok;

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const wasmRel = '/app/staff/canvaskit/chromium/canvaskit.wasm';
  const onDisk = path.join(__dirname, '..', 'public', 'app', 'staff', 'canvaskit', 'chromium', 'canvaskit.wasm');

  const r1 = await get(port, wasmRel, cookie);
  ok('GET ' + wasmRel + ' → 200', r1.status === 200, 'status=' + r1.status + (r1.err ? ' ' + r1.err : ''));
  ok('Content-Type = application/wasm', String(r1.headers['content-type'] || '') === 'application/wasm', String(r1.headers['content-type'] || '(none)'));
  ok('الحجم = حجم الملف على القرص', r1.len > 1000 && r1.len === require('node:fs').statSync(onDisk).size, r1.len + 'B');
  ok('مش octet-stream', String(r1.headers['content-type'] || '').indexOf('octet-stream') < 0);

  const r2 = await get(port, '/app/staff/canvaskit/chromium/canvaskit.js', cookie);
  ok('canvaskit.js → text/javascript', r2.status === 200 && /javascript/.test(String(r2.headers['content-type'] || '')), r2.status + ' ' + r2.headers['content-type']);

  const r3 = await get(port, '/app/staff/', cookie);
  ok('/app/staff/ → 200 html', r3.status === 200 && /text\/html/.test(String(r3.headers['content-type'] || '')), r3.status + ' ' + r3.headers['content-type']);

  const r4 = await get(port, '/app/staff/flutter_bootstrap.js', cookie);
  ok('flutter_bootstrap.js → javascript', r4.status === 200 && /javascript/.test(String(r4.headers['content-type'] || '')), r4.status + ' ' + r4.headers['content-type']);

  try { server.close(); } catch (e) {}
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
