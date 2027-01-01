'use strict';
// ============================================================================
// بند «إبطال جلسات عضو الفريق فورًا عند شيله/تعطيله/تغيير صلاحياته»
//   رسالة محمد 281724836 — القياس على 21fcb1c5 (فرع release-1228)
//   node test/team-remove-kills-sessions.test.js
//
// العيب قبل الإصلاح: مسار فريق الطرف (portal.js — /api/portal/team/:id و
// /api/portal-accounts/:id) كان بيعطّل العضو بـDELETE FROM sessions بس، من غير
// revokeAll لتوكنات التحديث ومن غير صف تدقيق. يعني التوكن محفوظ شغّال في
// auth_tokens، ولو الحساب رجع نشط بجلسته القديمة من غير دخول جديد.
//
// اللي بيتأكد هنا:
//   ١) عضو اتعطّل → الطلب اللي بعده 401 + مفيش توكن تحديث شغّال + صف session_kill
//   ٢) عضو اتغيّرت صلاحياته → الطلب اللي بعده بيمشي بالصلاحيات الجديدة (زيادة ونقص)
//   ٣) عضو سليم مايتأثرش
//   ٤) نفس السلوك لمالك العربية والوكيل (نفس المسار)
//   ٥) نفس السلوك لمسار شاشة «حسابات الأطراف» (portal-accounts)
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(require('node:os').homedir(), '.dz-test-teamkill');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const AT = require('../authtok');
const { server } = require('../server');

D.setSetting('task_ref_guard', 'off');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: D.th(tok), user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function party(name, type, phone) { return D.insert('parties', { name, type, status: 'نشط', approval: 'معتمد', phone, is_test: 0 }, 'system'); }
function mkUser(username, role, partyCode, perms, extra) {
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at,email) VALUES(?,?,?,?,?,?,?,1,?,?)')
    .run(username, username, role, 's', 'h', partyCode || null, JSON.stringify(perms || {}), D.now(), username + '@diziel-test.com').lastInsertRowid);
  if (extra) { for (const [k, v] of Object.entries(extra)) { try { D.db.prepare(`UPDATE users SET "${k}"=? WHERE id=?`).run(v, id); } catch (e) { } } }
  return id;
}
const liveTokens = (uid) => Number(D.db.prepare('SELECT count(*) c FROM auth_tokens WHERE user_id=? AND revoked_at IS NULL').get(uid).c);
const sessRows = (uid) => Number(D.db.prepare('SELECT count(*) c FROM sessions WHERE user_id=?').get(uid).c);
const killRows = (uid) => D.db.prepare("SELECT action, detail FROM audit WHERE action='session_kill' AND code=? ORDER BY id DESC").all(String(uid));

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'teamkill', 'x-app-area': 'portal' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}
const P = (uid) => call('GET', '/api/portal/home', { cookie: 'csid=' + uid });

(async () => {
  // ---------- بيانات: عميل + مالك عربية + وكيل ----------
  const CD = party('عميل إبطال', 'عميل مباشر', '01000007001');
  const OW = party('مالك إبطال', 'مالك فرد', '01000007002');
  const SP = party('وكيل إبطال', 'مورد', '01000007003');
  try { D.db.prepare('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) { }
  D.db.prepare('INSERT INTO agents(code,name,phone,status,track,own_party) VALUES(?,?,?,?,?,?)').run('AG-KILL', 'وكيل إبطال', '01000007003', 'نشط', 'عام', SP);

  const admin = mkUser('tk-admin', 'admin', null, {}, { email_verified: 1 });
  const tokAdmin = sess(admin);

  // ===== ١) عميل: تعطيل عضو من مسار فريق الطرف =====
  const ownerC = mkUser('tk-c-owner', 'portal', CD, {});
  const memberC = mkUser('tk-c-member', 'portal', CD, { member: true });
  const healthyC = mkUser('tk-c-healthy', 'portal', CD, { member: true });
  const tokOwner = sess(ownerC), tokMember = sess(memberC), tokHealthy = sess(healthyC);
  const rtMember = AT.mintRefresh(memberC, 'tk-dev');
  const rtHealthy = AT.mintRefresh(healthyC, 'tk-dev-h');

  let r = await P(tokMember); ok(r.status === 200, 'قبل التعطيل: العضو بيدخل عادي (٢٠٠)', r.status);
  r = await call('PUT', '/api/portal/team/' + memberC, { cookie: 'csid=' + tokOwner, body: { active: false } });
  ok(r.status === 200, 'المفوَّض عطّل العضو من /portal/team (٢٠٠)', r.status + ' ' + r.body.slice(0, 120));
  ok(Number(D.db.prepare('SELECT active FROM users WHERE id=?').get(memberC).active) === 0, 'الحساب بقى معطّل فعلاً');
  r = await P(tokMember); ok(r.status === 401, '١) العضو المشيل: الطلب اللي بعده 401', r.status + ' ' + r.body.slice(0, 120));
  ok(sessRows(memberC) === 0, '١) صفوف جلساته اتشالت', sessRows(memberC));
  ok(liveTokens(memberC) === 0, '١) مفيش توكن تحديث شغّال فاضل للحساب المعطّل', liveTokens(memberC));
  ok(killRows(memberC).length >= 1, '١) صف تدقيق session_kill اتسجل في سجل الحركة', killRows(memberC).length);
  ok(!!AT.rotate(rtMember, 'tk-dev').err, '١) توكن التحديث القديم اترفض', AT.rotate(rtMember, 'tk-dev'));

  // إعادة تفعيل: الجلسة القديمة ما ترجعش
  r = await call('PUT', '/api/portal/team/' + memberC, { cookie: 'csid=' + tokOwner, body: { active: true } });
  ok(r.status === 200, 'المفوَّض فعّل العضو تاني (٢٠٠)', r.status);
  r = await P(tokMember); ok(r.status === 401, 'بعد إعادة التفعيل: الجلسة القديمة لسه مقفولة (دخول جديد مطلوب)', r.status);
  ok(!!AT.rotate(rtMember, 'tk-dev').err, 'بعد إعادة التفعيل: توكن التحديث القديم لسه ملغي', AT.rotate(rtMember, 'tk-dev'));

  // ===== ٢) تغيير الصلاحيات: يسري في الطلب اللي بعده =====
  const memberP = mkUser('tk-c-perms', 'portal', CD, { member: true });
  const tokPerms = sess(memberP);
  r = await call('GET', '/api/portal/statement', { cookie: 'csid=' + tokPerms });
  ok(r.status === 403, 'قبل المنح: كشف الحساب ممنوع (٤٠٣)', r.status + ' ' + r.body.slice(0, 100));
  r = await call('PUT', '/api/portal/team/' + memberP, { cookie: 'csid=' + tokOwner, body: { perms: { member: true, accounts: true } } });
  ok(r.status === 200, 'المفوَّض منح «رؤية الحسابات» (٢٠٠)', r.status + ' ' + r.body.slice(0, 120));
  r = await call('GET', '/api/portal/statement', { cookie: 'csid=' + tokPerms });
  ok(r.status !== 403, '٢) بعد المنح: نفس الجلسة، الطلب اللي بعده عدّى بالصلاحية الجديدة', r.status + ' ' + r.body.slice(0, 120));
  r = await call('PUT', '/api/portal/team/' + memberP, { cookie: 'csid=' + tokOwner, body: { perms: { member: true, accounts: false } } });
  ok(r.status === 200, 'المفوَّض سحب «رؤية الحسابات» (٢٠٠)', r.status + ' ' + r.body.slice(0, 120));
  r = await call('GET', '/api/portal/statement', { cookie: 'csid=' + tokPerms });
  ok(r.status === 403, '٢) بعد السحب: نفس الجلسة بترجع ٤٠٣ فورًا', r.status + ' ' + r.body.slice(0, 100));
  r = await P(tokPerms); ok(r.status === 200, '٢) العضو لسه شغال بجلسته (الصلاحيات بس اللي اتغيرت)', r.status);

  // ===== ٣) عضو سليم مايتأثرش =====
  r = await P(tokHealthy); ok(r.status === 200, '٣) العضو السليم: جلسته شغالة (٢٠٠)', r.status);
  ok(liveTokens(healthyC) === 1, '٣) العضو السليم: توكن تحديثه لسه شغال', liveTokens(healthyC));
  ok(killRows(healthyC).length === 0, '٣) العضو السليم: مفيش session_kill عليه', killRows(healthyC).length);

  // ===== ٤) مالك العربية والوكيل — نفس المسار =====
  for (const [label, code] of [['مالك العربية', OW], ['الوكيل', SP]]) {
    const own = mkUser('tk-' + (label === 'الوكيل' ? 'sp' : 'ow') + '-owner', 'portal', code, {});
    const mem = mkUser('tk-' + (label === 'الوكيل' ? 'sp' : 'ow') + '-member', 'portal', code, { member: true });
    const tokOwn = sess(own), tokMem = sess(mem);
    const rt = AT.mintRefresh(mem, 'tk-dev2');
    let x = await P(tokMem); ok(x.status === 200, '٤) ' + label + ': العضو بيدخل قبل التعطيل', x.status);
    x = await call('PUT', '/api/portal/team/' + mem, { cookie: 'csid=' + tokOwn, body: { active: false } });
    ok(x.status === 200, '٤) ' + label + ': التعطيل من نفس المسار (٢٠٠)', x.status + ' ' + x.body.slice(0, 100));
    x = await P(tokMem); ok(x.status === 401, '٤) ' + label + ': العضو المشيل 401', x.status);
    ok(liveTokens(mem) === 0, '٤) ' + label + ': توكنات التحديث اتلغت', liveTokens(mem));
    ok(killRows(mem).length >= 1, '٤) ' + label + ': صف session_kill اتسجل', killRows(mem).length);
    ok(!!AT.rotate(rt, 'tk-dev2').err, '٤) ' + label + ': توكن التحديث القديم اترفض');
  }

  // ===== ٥) مسار شاشة «حسابات الأطراف» (portal-accounts) =====
  const memberA = mkUser('tk-acc-member', 'portal', CD, { member: true });
  const tokAcc = sess(memberA);
  const rtAcc = AT.mintRefresh(memberA, 'tk-dev3');
  r = await P(tokAcc); ok(r.status === 200, '٥) عضو حساب الطرف بيدخل قبل التعطيل', r.status);
  r = await call('PUT', '/api/portal-accounts/' + memberA, { cookie: 'sid=' + tokAdmin, body: { active: false } });
  ok(r.status === 200, '٥) موظف الشركة عطّله من /portal-accounts (٢٠٠)', r.status + ' ' + r.body.slice(0, 120));
  r = await P(tokAcc); ok(r.status === 401, '٥) الطلب اللي بعده 401', r.status);
  ok(liveTokens(memberA) === 0, '٥) توكنات التحديث اتلغت', liveTokens(memberA));
  ok(killRows(memberA).length >= 1, '٥) صف session_kill اتسجل', killRows(memberA).length);
  ok(!!AT.rotate(rtAcc, 'tk-dev3').err, '٥) توكن التحديث القديم اترفض');

  console.log('\nteam-remove-kills-sessions: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.stack || e)); process.exit(1); });
