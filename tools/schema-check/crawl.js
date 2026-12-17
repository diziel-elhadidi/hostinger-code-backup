// node -r ./preload-net.js crawl.js <codeDir> <dataDir-copy> routes.txt <out.json> — GET على كل مسار بحساب admin، على نسخة من القاعدة بس
// v2 (2026-12-17): ما بيعلّقش أبدًا.
//  - السبب في v1: عند مهلة الطلب كان بيعمل q.destroy() من غير ما يحل الـPromise، فلو أي طلب (health أو login أو مسار) ما ردّش
//    الحلقة كانت بتستنى للأبد بـCPU = 0. دلوقتي المهلة بتحل الطلب بـstatus 0 «TIMEOUT» وبتكمل.
//  - مهلة لكل طلب (CRAWL_REQ_MS، افتراضي 20000) + مهلة كلية (CRAWL_TOTAL_MS، افتراضي 900000 = ١٥ دقيقة).
//    لو الكلية خلصت: بيكتب اللي خلص في out.json (partial:true) وبيخرج بكود 3 وبيطبع آخر خطوة ومسار كان مستنيه.
//  - كل خطوة بتتطبع STEP على stderr، وكل 50 مسار سطر تقدم.
//  - مفيش اعتماد على إن السيرفر يقفل: الخروج بـprocess.exit صريح.
// كودات الخروج: 0 خلص · 3 المهلة الكلية · 4 السيرفر ما قامش (listen) · 5 login فشل
const [codeDir, dataDir, routesF, outF] = process.argv.slice(2);
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
process.env.DATA_DIR = dataDir; process.env.DZ_STAGING_NO_JOBS = '1'; process.env.TZ = 'Africa/Cairo';
process.env.ADMIN_PASSWORD = 'chk-' + crypto.randomBytes(9).toString('hex'); process.env.DIZIEL_TEST_FAST_LOGIN = '1';   // كلمة سر admin بتتغير في النسخة بس (restore-drill)، مش في القاعدة الأصلية
const REQ_MS = +process.env.CRAWL_REQ_MS || 20000, TOTAL_MS = +process.env.CRAWL_TOTAL_MS || 900000;
const errs = []; const SCH = /no such (table|column)|has no column named|table \S+ has no column/i;
for (const k of ['error', 'warn', 'log']) { const o = console[k].bind(console); console[k] = (...a) => { const s = a.map(x => x && x.stack ? x.stack : String(x)).join(' '); if (SCH.test(s)) errs.push({ at: global.__p3cur || 'boot', msg: s.slice(0, 400) }); if (k === 'error') o(...a.map(x => String(x).slice(0, 300))); }; }
process.on('uncaughtException', e => { process.stderr.write('UNCAUGHT ' + String(e && e.stack || e).slice(0, 800) + '\n'); errs.push({ at: 'uncaught ' + (global.__p3cur || ''), msg: String(e && e.stack || e).slice(0, 400) }); });
process.on('unhandledRejection', e => { const s = String(e && e.stack || e); if (SCH.test(s)) errs.push({ at: 'rej ' + (global.__p3cur || ''), msg: s.slice(0, 400) }); });
const t0 = Date.now(); let step = 'boot'; const _st = (m) => { step = m; process.stderr.write('STEP ' + m + ' +' + (Date.now() - t0) + 'ms\n'); };
process.on('exit', c => process.stderr.write('EXIT ' + c + ' step=' + step + ' at=' + (global.__p3cur || '-') + '\n'));
const res = {}; let lg = { status: 0, body: '' }, list = [], timeouts = 0;
function dump(partial) { try { fs.writeFileSync(outF, JSON.stringify({ login: { status: lg.status, body: String(lg.body || '').slice(0, 200) }, count: list.length, done: Object.keys(res).length, partial: !!partial, step, waiting_on: partial ? (global.__p3cur || null) : null, timeouts, routes: res, schemaErrors: errs, blocked: [...new Set(global.__p3blocked || [])], ms: Date.now() - t0 })); } catch (e) { process.stderr.write('dump failed ' + e.message + '\n'); } }
const hard = setTimeout(() => { process.stderr.write('TOTAL TIMEOUT ' + TOTAL_MS + 'ms — step=' + step + ' waiting_on=' + (global.__p3cur || '-') + ' done=' + Object.keys(res).length + '/' + list.length + '\n'); dump(true); process.exit(3); }, TOTAL_MS);
const D = require(path.join(codeDir, 'db.js'));
_st('db loaded'); D.setSetting('twofa_gate_off', '1');
D.ensureAdmin(); _st('admin');
const { server } = require(path.join(codeDir, 'server.js')); _st('server loaded');
const M = require(path.join(codeDir, 'meta.js'));
const routes = new Set(fs.readFileSync(routesF, 'utf8').split(/\r?\n/).filter(Boolean));
for (const e of Object.keys(M.entities || {})) { routes.add(e); routes.add(e + '/1'); }
list = [...routes].sort();
function call(port, method, p, cookie, body) {
  return new Promise(r => {
    let done = false; const fin = (x) => { if (!done) { done = true; clearTimeout(tm); r(x); } };
    const data = body ? JSON.stringify(body) : null;
    const q = http.request({ host: '127.0.0.1', port, method, agent: false, path: '/api/' + p.split('/').map(encodeURIComponent).join('/'), headers: { 'content-type': 'application/json', 'x-requested-with': 'app', connection: 'close', ...(cookie ? { cookie } : {}), ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) } }, res2 => { let b = ''; res2.on('data', c => b += c); res2.on('end', () => fin({ status: res2.statusCode, headers: res2.headers, body: b })); res2.on('error', e => fin({ status: 0, headers: {}, body: 'ERR ' + e.message })); });
    const tm = setTimeout(() => { timeouts++; process.stderr.write('REQ TIMEOUT ' + method + ' ' + p + ' ' + REQ_MS + 'ms\n'); try { q.destroy(); } catch (e) {} fin({ status: 0, headers: {}, body: 'TIMEOUT ' + REQ_MS + 'ms' }); }, REQ_MS);
    q.on('error', e => fin({ status: 0, headers: {}, body: 'ERR ' + e.message }));
    if (data) q.write(data); q.end();
  });
}
function summ(b) { let j; try { j = JSON.parse(b); } catch (e) { return { kind: 'text', len: b.length, hash: crypto.createHash('md5').update(b.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, 'T')).digest('hex').slice(0, 8) }; }
  const keys = Array.isArray(j) ? 'array' : Object.keys(j || {}).sort().join(','); const err = j && typeof j === 'object' && !Array.isArray(j) ? j.error : undefined; return { kind: 'json', keys, len: Array.isArray(j) ? j.length : undefined, error: err }; }
const lt = setTimeout(() => { process.stderr.write('LISTEN TIMEOUT — server.listen ما نادتش الـcallback في 30 ثانية\n'); dump(true); process.exit(4); }, 30000);
server.on('error', e => { process.stderr.write('SERVER ERROR ' + e.message + '\n'); dump(true); process.exit(4); });
server.listen(0, '127.0.0.1', async () => {
  clearTimeout(lt); const port = server.address().port; _st('listening :' + port);
  global.__p3cur = 'health'; const h = await call(port, 'GET', 'health', null); _st('health ' + h.status);
  let T = ''; try { T = fs.readFileSync(path.join(codeDir, '.testgate-token'), 'utf8').trim(); } catch (e) {} const gate = T ? 'dzgate=' + crypto.createHmac('sha256', T).update('diziel-test-gate-v1').digest('hex') : '';
  global.__p3cur = 'login'; lg = await call(port, 'POST', 'login', gate, { username: 'admin', password: process.env.ADMIN_PASSWORD }); _st('login ' + lg.status);
  if (lg.status !== 200) { process.stderr.write('LOGIN FAILED ' + lg.status + ' ' + String(lg.body).slice(0, 200) + '\n'); dump(true); process.exit(5); }
  const sc = (lg.headers && lg.headers['set-cookie']) || []; const cookie = [gate, ...sc.map(x => x.split(';')[0])].filter(Boolean).join('; ');
  _st('routes 0/' + list.length);
  let i = 0;
  for (const r of list) { global.__p3cur = r; const a = await call(port, 'GET', r, cookie); const s = summ(a.body); if (SCH.test(a.body)) errs.push({ at: r, msg: a.body.slice(0, 300) }); res[r] = { status: a.status, ...s }; if (++i % 50 === 0) process.stderr.write('PROGRESS ' + i + '/' + list.length + ' +' + (Date.now() - t0) + 'ms\n'); }
  global.__p3cur = 'done'; _st('routes done');
  dump(false); clearTimeout(hard);
  process.stderr.write('DONE login ' + lg.status + ' routes ' + list.length + ' timeouts ' + timeouts + ' schemaErrors ' + errs.length + ' ms ' + (Date.now() - t0) + '\n');
  try { server.close(); if (server.closeAllConnections) server.closeAllConnections(); } catch (e) {}
  setTimeout(() => process.exit(0), 300);
});
