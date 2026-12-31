'use strict';
// 404-SOFTFIX — صفحة ٤٠٤ كانت بتتقدّم بحالة 200 (soft 404) لما حد يفتح /404.html مباشرة،
//   والزاحف بيسجّلها كصفحة عادية. المطلوب: /404.html ترد 404 + noindex، والمسارات الغلط تفضل 404،
//   والرئيسية تفضل 200.
const http = require('node:http'), crypto = require('node:crypto');
const U = require('./_uiharness.js'); U.makeEnv('nf404');
const D = require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const get = (port, p, hdrs) => new Promise((r) => { const rq = http.request({ host: '127.0.0.1', port, path: p, headers: hdrs || {} }, (rs) => { const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => r({ st: rs.statusCode, robots: rs.headers['x-robots-tag'] || '', len: Buffer.concat(c).length })); }); rq.on('error', e => r({ st: 0, err: e.message })); rq.end(); });
(async () => {
  const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
  const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
  const h = D.hashPw('pw-404');
  const uid = ins('users', { username: 'admin404', name: 'مدير', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0 });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });
  const ck = { cookie: 'sid=' + tok };
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const a = await get(port, '/404.html', ck);
  ok('/404.html بترد 404 مش 200', a.st === 404, 'status=' + a.st);
  ok('/404.html عليها noindex', /noindex/.test(a.robots), a.robots || '(مفيش)');
  const b = await get(port, '/404.html', Object.assign({ 'accept-encoding': 'gzip' }, ck));
  ok('نفس الحالة مع gzip (مسار الضغط)', b.st === 404, 'status=' + b.st);
  const anon = await get(port, '/404.html');
  ok('زائر مجهول مش بياخد 200 على /404.html', anon.st !== 200, 'status=' + anon.st);
  const c = await get(port, '/nope-xyz-404');
  ok('مسار مش موجود → 404', c.st === 404, 'status=' + c.st);
  const d = await get(port, '/');
  ok('الرئيسية لسه 200', d.st === 200, 'status=' + d.st);
  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
