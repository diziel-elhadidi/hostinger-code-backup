// node -r ./preload-net.js crawl.js <codeDir> <dataDir-copy> routes.txt <out.json> — GET على كل مسار بحساب admin، على نسخة من القاعدة بس
// v2 (2026-12-17): ما بيعلّقش أبدًا.
//  - السبب في v1: عند مهلة الطلب كان بيعمل q.destroy() من غير ما يحل الـPromise، فلو أي طلب (health أو login أو مسار) ما ردّش
//    الحلقة كانت بتستنى للأبد بـCPU = 0. دلوقتي المهلة بتحل الطلب بـstatus 0 «TIMEOUT» وبتكمل.
//  - مهلة لكل طلب (CRAWL_REQ_MS، افتراضي 20000) + مهلة كلية (CRAWL_TOTAL_MS، افتراضي 900000 = ١٥ دقيقة).
//    لو الكلية خلصت: بيكتب اللي خلص في out.json (partial:true) وبيخرج بكود 3 وبيطبع آخر خطوة ومسار كان مستنيه.
//  - كل خطوة بتتطبع STEP على stderr، وكل 50 مسار سطر تقدم.
//  - مفيش اعتماد على إن السيرفر يقفل: الخروج بـprocess.exit صريح.
// كودات الخروج: 0 خلص · 3 المهلة الكلية · 4 السيرفر ما قامش (listen) · 5 login فشل
// v3: طريقة الوصول للسيرفر — CRAWL_TRANSPORT:
//   inproc (افتراضي) — مفيش سوكيت خالص: http.request بـcreateConnection على Duplex في الذاكرة، والسيرفر بياخده بـserver.emit('connection').
//                      نفس handle بتاع التطبيق بالحرف، بس من غير TCP ولا بروكسي. ده اللي بيقيس الشجرة.
//   unix             — سوكيت ملف (DATA_DIR/crawl-<pid>.sock).
//   tcp              — 127.0.0.1:<بورت عشوائي> (سلوك v2).
// CRAWL_BASE_URL=https://test.diziel.app — خيار مش بديل: بيضرب على المنشور مش على الشجرة. محتاج CRAWL_COOKIE (كوكي جلسة admin + dzgate)،
//   ومبيحمّلش db.js ولا server.js خالص.
// CRAWL_TRACE=1 — سطر لكل طلب وصل للتطبيق (IN) ولكل رد خرج (OUT)، وعند أي مهلة: الـhandles المفتوحة.
const [codeDir, dataDir, routesF, outF] = process.argv.slice(2);
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
process.env.DATA_DIR = dataDir; process.env.DZ_STAGING_NO_JOBS = '1'; process.env.TZ = 'Africa/Cairo';
process.env.ADMIN_PASSWORD = 'chk-' + crypto.randomBytes(9).toString('hex'); process.env.DIZIEL_TEST_FAST_LOGIN = '1';   // كلمة سر admin بتتغير في النسخة بس (restore-drill)، مش في القاعدة الأصلية
const REQ_MS = +process.env.CRAWL_REQ_MS || 20000, TOTAL_MS = +process.env.CRAWL_TOTAL_MS || 900000;
const errs = [], bodyText = []; const SCH = /no such (table|column)|has no column named|table \S+ has no column/i;
for (const k of ['error', 'warn', 'log']) { const o = console[k].bind(console); console[k] = (...a) => { const s = a.map(x => x && x.stack ? x.stack : String(x)).join(' '); if (SCH.test(s)) errs.push({ at: global.__p3cur || 'boot', msg: s.slice(0, 400) }); if (k === 'error') o(...a.map(x => String(x).slice(0, 300))); }; }
process.on('uncaughtException', e => { process.stderr.write('UNCAUGHT ' + String(e && e.stack || e).slice(0, 800) + '\n'); errs.push({ at: 'uncaught ' + (global.__p3cur || ''), msg: String(e && e.stack || e).slice(0, 400) }); });
process.on('unhandledRejection', e => { const s = String(e && e.stack || e); if (SCH.test(s)) errs.push({ at: 'rej ' + (global.__p3cur || ''), msg: s.slice(0, 400) }); });
const t0 = Date.now(); let step = 'boot'; const _st = (m) => { step = m; process.stderr.write('STEP ' + m + ' +' + (Date.now() - t0) + 'ms\n'); };
process.on('exit', c => process.stderr.write('EXIT ' + c + ' step=' + step + ' at=' + (global.__p3cur || '-') + '\n'));
const res = {}; let lg = { status: 0, body: '' }, list = [], timeouts = 0;
function dump(partial) { try { fs.writeFileSync(outF, JSON.stringify({ login: { status: lg.status, body: String(lg.body || '').slice(0, 200) }, count: list.length, done: Object.keys(res).length, partial: !!partial, step, waiting_on: partial ? (global.__p3cur || null) : null, timeouts, routes: res, schemaErrors: errs, schemaTextInOkBody: bodyText, blocked: [...new Set(global.__p3blocked || [])], ms: Date.now() - t0 })); } catch (e) { process.stderr.write('dump failed ' + e.message + '\n'); } }
const hard = setTimeout(() => { process.stderr.write('TOTAL TIMEOUT ' + TOTAL_MS + 'ms — step=' + step + ' waiting_on=' + (global.__p3cur || '-') + ' done=' + Object.keys(res).length + '/' + list.length + '\n'); dump(true); process.exit(3); }, TOTAL_MS);
const BASE = String(process.env.CRAWL_BASE_URL || '').replace(/\/+$/, ''); const TRANSPORT = BASE ? 'url' : (process.env.CRAWL_TRANSPORT || 'inproc'); const TRACE = process.env.CRAWL_TRACE === '1';
let server = null;
if (!BASE) {
  const D = require(path.join(codeDir, 'db.js'));
  _st('db loaded'); D.setSetting('twofa_gate_off', '1');
  D.ensureAdmin(); _st('admin');
  server = require(path.join(codeDir, 'server.js')).server; _st('server loaded transport=' + TRANSPORT);
  if (TRACE) server.prependListener('request', (rq, rs) => { const t = Date.now(); process.stderr.write('IN  ' + rq.method + ' ' + rq.url + '\n'); rs.on('finish', () => process.stderr.write('OUT ' + rs.statusCode + ' ' + rq.url + ' ' + (Date.now() - t) + 'ms\n')); });
}
const M = require(path.join(codeDir, 'meta.js'));
const routes = new Set(fs.readFileSync(routesF, 'utf8').split(/\r?\n/).filter(Boolean));
for (const e of Object.keys(M.entities || {})) { routes.add(e); routes.add(e + '/1'); }
list = [...routes].sort();
const { Duplex } = require('stream'); const https = require('https');
function duplexPair() {   // سوكيت وهمي في الذاكرة: اللي بيتكتب في طرف بيتقري من التاني
  const mk = () => { const d = new Duplex({ read() {}, write(c, e, cb) { d._peer.push(c); cb(); }, final(cb) { d._peer.push(null); cb(); } });
    Object.assign(d, { remoteAddress: '127.0.0.1', remotePort: 1, localAddress: '127.0.0.1', localPort: 0, encrypted: false, setTimeout() { return d; }, setNoDelay() { return d; }, setKeepAlive() { return d; }, ref() { return d; }, unref() { return d; }, address() { return { address: '127.0.0.1', port: 0, family: 'IPv4' }; } }); return d; };
  const a = mk(), b = mk(); a._peer = b; b._peer = a; return [a, b]; }
let ADDR = null;   // {port} أو {socketPath}
function call(_unused, method, p, cookie, body) {
  return new Promise(r => {
    let done = false; const fin = (x) => { if (!done) { done = true; clearTimeout(tm); r(x); } };
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'content-type': 'application/json', 'x-requested-with': 'app', connection: 'close', ...(cookie ? { cookie } : {}), ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) };
    const pth = '/api/' + p.split('/').map(encodeURIComponent).join('/');
    const onRes = (res2) => { let b = ''; res2.on('data', c => b += c); res2.on('end', () => fin({ status: res2.statusCode, headers: res2.headers, body: b })); res2.on('error', e => fin({ status: 0, headers: {}, body: 'ERR ' + e.message })); };
    let q;
    if (TRANSPORT === 'url') { const u = new URL(BASE + pth); q = (u.protocol === 'https:' ? https : http).request(u, { method, headers, agent: false }, onRes); }
    else if (TRANSPORT === 'inproc') { q = http.request({ method, path: pth, headers, host: '127.0.0.1', createConnection: () => { const [cli, srv] = duplexPair(); server.emit('connection', srv); return cli; } }, onRes); }
    else if (TRANSPORT === 'unix') q = http.request({ socketPath: ADDR.socketPath, method, path: pth, headers, agent: false }, onRes);
    else q = http.request({ host: '127.0.0.1', port: ADDR.port, method, path: pth, headers, agent: false }, onRes);
    const tm = setTimeout(() => { timeouts++; process.stderr.write('REQ TIMEOUT ' + method + ' ' + p + ' ' + REQ_MS + 'ms\n'); if (TRACE) { try { const hs = (process._getActiveHandles ? process._getActiveHandles() : []).map(h => (h && h.constructor && h.constructor.name) || typeof h); const rq = (process._getActiveRequests ? process._getActiveRequests() : []).map(h => (h && h.constructor && h.constructor.name) || typeof h); process.stderr.write('  handles: ' + JSON.stringify(hs) + '\n  requests: ' + JSON.stringify(rq) + '\n'); } catch (e) {} } try { q.destroy(); } catch (e) {} fin({ status: 0, headers: {}, body: 'TIMEOUT ' + REQ_MS + 'ms' }); }, REQ_MS);
    q.on('error', e => fin({ status: 0, headers: {}, body: 'ERR ' + e.message }));
    if (data) q.write(data); q.end();
  });
}
function summ(b) { let j; try { j = JSON.parse(b); } catch (e) { return { kind: 'text', len: b.length, hash: crypto.createHash('md5').update(b.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, 'T')).digest('hex').slice(0, 8) }; }
  const keys = Array.isArray(j) ? 'array' : Object.keys(j || {}).sort().join(','); const err = j && typeof j === 'object' && !Array.isArray(j) ? j.error : undefined; return { kind: 'json', keys, len: Array.isArray(j) ? j.length : undefined, error: err }; }
const lt = setTimeout(() => { process.stderr.write('LISTEN TIMEOUT — server.listen ما نادتش الـcallback في 30 ثانية\n'); dump(true); process.exit(4); }, 30000);
if (server) server.on('error', e => { process.stderr.write('SERVER ERROR ' + e.message + '\n'); dump(true); process.exit(4); });
const ready = (fn) => { if (TRANSPORT === 'url' || TRANSPORT === 'inproc') return setImmediate(fn);
  if (TRANSPORT === 'unix') { const sp = path.join(dataDir, 'crawl-' + process.pid + '.sock'); try { fs.unlinkSync(sp); } catch (e) {} process.on('exit', () => { try { fs.unlinkSync(sp); } catch (e) {} }); return server.listen(sp, () => { ADDR = { socketPath: sp }; fn(); }); }
  return server.listen(0, '127.0.0.1', () => { ADDR = { port: server.address().port }; fn(); }); };
ready(async () => {
  clearTimeout(lt); _st('ready ' + TRANSPORT + (ADDR ? ' ' + JSON.stringify(ADDR) : '') + (BASE ? ' ' + BASE : ''));
  const port = null;
  global.__p3cur = 'health'; const h = await call(port, 'GET', 'health', null); _st('health ' + h.status);
  let T = ''; if (!BASE) try { T = fs.readFileSync(path.join(codeDir, '.testgate-token'), 'utf8').trim(); } catch (e) {} const gate = T ? 'dzgate=' + crypto.createHmac('sha256', T).update('diziel-test-gate-v1').digest('hex') : '';
  if (BASE) { lg = { status: 200, headers: { 'set-cookie': [] }, body: 'CRAWL_COOKIE' }; if (!process.env.CRAWL_COOKIE) { process.stderr.write('CRAWL_BASE_URL محتاج CRAWL_COOKIE (جلسة admin + dzgate)\n'); process.exit(5); } }
  else { global.__p3cur = 'login'; lg = await call(port, 'POST', 'login', gate, { username: 'admin', password: process.env.ADMIN_PASSWORD }); }
  _st('login ' + lg.status);
  if (lg.status !== 200) { process.stderr.write('LOGIN FAILED ' + lg.status + ' ' + String(lg.body).slice(0, 200) + '\n'); dump(true); process.exit(5); }
  const sc = (lg.headers && lg.headers['set-cookie']) || []; const cookie = BASE ? process.env.CRAWL_COOKIE : [gate, ...sc.map(x => x.split(';')[0])].filter(Boolean).join('; ');
  _st('routes 0/' + list.length);
  let i = 0;
  // v3.1: نص خطأ سكيما جوه رد < 500 (زي سجل قديم مخزّن في auto_log) = تحذير في schemaTextInOkBody، مش schemaErrors
  for (const r of list) { global.__p3cur = r; const a = await call(port, 'GET', r, cookie); const s = summ(a.body); if (SCH.test(a.body)) { const m = a.body.match(SCH); const hit = { at: r, status: a.status, msg: a.body.slice(Math.max(0, m.index - 120), m.index + 180) }; if (a.status >= 500) errs.push(hit); else bodyText.push(hit); } res[r] = { status: a.status, ...s }; if (++i % 50 === 0) process.stderr.write('PROGRESS ' + i + '/' + list.length + ' +' + (Date.now() - t0) + 'ms\n'); }
  global.__p3cur = 'done'; _st('routes done');
  dump(false); clearTimeout(hard);
  process.stderr.write('DONE login ' + lg.status + ' routes ' + list.length + ' timeouts ' + timeouts + ' schemaErrors ' + errs.length + ' schemaTextInOkBody ' + bodyText.length + ' ms ' + (Date.now() - t0) + '\n');
  try { if (server && server.listening) { server.close(); if (server.closeAllConnections) server.closeAllConnections(); } } catch (e) {}
  setTimeout(() => process.exit(0), 300);
});
