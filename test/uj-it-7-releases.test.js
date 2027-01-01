'use strict';
// ============================================================================
// test/uj-it-7-releases.test.js — بند UJ-IT-7 «النشر والتحديثات».
//
// البند في ops/journeys/journeys.json:
//   system: «مفيش مسار نشر موثق ولا سجل إصدارات» · blocked_if: «الإنتاج يختلف عن التيست»
//
// الفحص بيقيس السلوك الحقيقي على المسار الحقيقي:
//   ١) سجل الإصدارات بيسجّل النشرة، وبيرفض الصف الغلط بصوت عالي (مفيش تخمين ومفيش تصليح صامت)
//   ٢) نفس النشرة متتسجلش مرتين
//   ٣) الترتيب الأحدث الأول، و«آخر نشرة» للبيئة الصح
//   ٤) حكم المطابقة برود/تيست: same · differs · unknown — وكل واحد بسببه
//   ٥) الانحراف: الشجرة الحية على كوميت مش مسجّل ⇒ بينطق، ومش بيسكت
//   ٦) الراوت: ٤٠١ من غير دخول · ٤٠٣ لغير الإدارة · ٢٠٠ للأدمن · والكتابة أدمن بس
//   ٧) الشاشة متوصلة بالقايمة، وكل نص ظاهر جديد له زوج إنجليزي في القاموس
//
// التشغيل: node test/uj-it-7-releases.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.tmpdir(), 'dz-uj-it-7-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!ujit7pass'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const R = require('../releases');
const { server } = require('../server');
D.setSetting('task_ref_guard', 'off');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-uj-it-7' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => {};
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 15000);
  });
}

const SHA_A = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const SHA_B = 'b1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

(async () => {
  // ===== ١) التسجيل والرفض =====
  const file = R.file();
  ok(file === path.join(DIR, 'releases.jsonl'), 'ملف السجل في مجلد بيانات البيئة', file);

  let r = R.append({ env: 'test', commit: SHA_A, base: SHA_B, branch: 'release', files: 7, gates: 'gate-fast,parity', approved_by: 'محمد', result: 'ok', parity: { verdict: 'same', prod: SHA_A, test: SHA_A, release: SHA_A } });
  ok(r.ok === true, 'نشرة صحيحة بتتسجل', r.why);
  ok(fs.readFileSync(file, 'utf8').trim().split('\n').length === 1, 'السطر اتكتب في الملف مرة واحدة');
  ok(!!r.row && r.row.commit === SHA_A && r.row.env === 'test', 'الصف رجع بالكوميت والبيئة');

  r = R.append({ env: 'test', commit: SHA_A, result: 'ok', deployed_at: (R.list().rows[0] || {}).deployed_at });
  ok(r.ok === true && r.duplicate === true, 'نفس النشرة متتكررش', JSON.stringify(r));
  ok(fs.readFileSync(file, 'utf8').trim().split('\n').length === 1, 'الملف فضل سطر واحد بعد التكرار');

  const bad = [
    [{ env: 'prod2', commit: SHA_A }, 'env غلط'],
    [{ env: 'prod', commit: 'abc' }, 'كوميت مش sha'],
    [{ env: 'prod', commit: SHA_A, result: 'maybe' }, 'نتيجة مش معروفة'],
    [{ env: 'prod', commit: SHA_A, base: 'zzz' }, 'base مش sha'],
    [{ env: 'prod', commit: SHA_A, files: -3 }, 'عدد ملفات سالب'],
    [{ env: 'prod', commit: SHA_A, parity: { verdict: 'looks-fine' } }, 'حكم مطابقة مش معروف'],
    [{ env: 'prod', commit: SHA_A, deployed_at: 'مش تاريخ' }, 'تاريخ مش صالح'],
  ];
  for (const [row, label] of bad) {
    const x = R.append(row);
    ok(x.ok === false && !!x.why, 'بيرفض: ' + label, JSON.stringify(x));
  }
  ok(fs.readFileSync(file, 'utf8').trim().split('\n').length === 1, 'الرفض مابيكتبش صف (مفيش كتابة صامتة)');

  // ===== ٣) الترتيب وآخر نشرة =====
  R.append({ env: 'test', commit: SHA_B, result: 'ok', deployed_at: '2026-12-31T10:00:00.000Z', parity: { verdict: 'differs', prod: SHA_A, test: SHA_B, release: SHA_B } });
  R.append({ env: 'prod', commit: SHA_A, result: 'ok', deployed_at: '2026-12-31T09:00:00.000Z' });
  const all = R.list({});
  ok(all.total === 3, 'تلات صفوف مسجلة', all.total);
  ok(all.rows[0].commit === SHA_B, 'الترتيب الأحدث الأول', all.rows.map(x => x.commit.slice(0, 7)).join(','));
  ok(R.list({ env: 'prod' }).total === 1, 'الفلترة بالبيئة شغالة');
  ok((R.latest('prod') || {}).commit === SHA_A, 'آخر نشرة لبرود هي الصح');
  ok((R.latest('test') || {}).commit === SHA_B, 'آخر نشرة لتيست هي الصح');

  // ===== ٤) حكم المطابقة =====
  let p = R.parity({ prod: SHA_A, test: SHA_A, release: SHA_A });
  ok(p.verdict === 'same', 'نفس الكوميت ⇒ مطابق', JSON.stringify(p));
  p = R.parity({ prod: SHA_A, test: SHA_B, release: SHA_B });
  ok(p.verdict === 'differs' && p.prod === SHA_A.slice(0, 7) && p.test === SHA_B.slice(0, 7), 'كوميتين مختلفين ⇒ مختلف ومعاه الكوميتات', JSON.stringify(p));
  ok(p.prod_vs_release === 'differs' && p.test_vs_release === 'same', 'المقارنة مع فرع النشر محسوبة', JSON.stringify(p));
  p = R.parity({ prod: SHA_A });
  ok(p.verdict === 'unknown' && !!p.why, 'ناقص كوميت ⇒ مش متاح بسببه', JSON.stringify(p));
  p = R.parity({ prod: 'x', test: 'y' });
  ok(p.verdict === 'unknown', 'قيم مش sha ⇒ مش متاح (مش مطابق بالغلط)', JSON.stringify(p));

  // ===== ٥) الانحراف =====
  fs.writeFileSync(path.join(DIR, 'deployed.json'), JSON.stringify({ commit: SHA_B, at: '2026-12-31T10:00:00.000Z', files: [], pid: process.pid }));
  let st = R.strip({ env: 'test' });
  ok(st.env === 'test' && st.live.commit === SHA_B, 'النسخة الشغالة مقروءة من deployed.json', JSON.stringify(st.live));
  ok(st.drift.drifted === false, 'الشجرة الحية = آخر نشرة مسجّلة ⇒ مفيش انحراف', JSON.stringify(st.drift));
  ok(st.parity.verdict === 'differs', 'حكم المطابقة بيجي من آخر نشرة مسجّلة', JSON.stringify(st.parity));

  fs.writeFileSync(path.join(DIR, 'deployed.json'), JSON.stringify({ commit: SHA_A, at: '2026-12-31T11:00:00.000Z', files: [], pid: process.pid }));
  st = R.strip({ env: 'test' });
  ok(st.drift.drifted === true && /نشرة/.test(String(st.drift.why)), 'نشرة مش مسجّلة ⇒ الانحراف بينطق', JSON.stringify(st.drift));

  fs.writeFileSync(path.join(DIR, 'deployed.json'), JSON.stringify({ commit: SHA_A, at: null, files: [], pid: 999999999 }));
  st = R.strip({ env: 'test' });
  ok(st.live.live === false && !!st.live.why, 'العملية مش متحقق منها ⇒ بتقول كده مش بتدّعي', JSON.stringify(st.live));

  // ===== ٦) الراوت =====
  const adminId = user('uj7admin', 'admin');
  const opsId = user('uj7ops', 'operations');
  const adminTok = sess(adminId), opsTok = sess(opsId);

  let res = await call('GET', '/api/releases');
  ok(res.status === 401, 'GET من غير دخول ⇒ ٤٠١', res.status);
  res = await call('GET', '/api/releases', { cookie: 'sid=' + opsTok });
  ok(res.status === 403, 'GET بحساب تشغيل ⇒ ٤٠٣', res.status);
  res = await call('GET', '/api/releases', { cookie: 'sid=' + adminTok });
  ok(res.status === 200 && Array.isArray(res.json && res.json.rows), 'GET للأدمن ⇒ ٢٠٠ وصفوف', res.status + ' ' + (res.body || '').slice(0, 120));
  ok(res.json && res.json.count === 3, 'الراوت بيرجّع نفس عدد الصفوف', res.json && res.json.count);
  ok(res.json && res.json.parity && res.json.parity.verdict, 'الراوت بيرجّع حكم المطابقة', res.json && JSON.stringify(res.json.parity));

  res = await call('POST', '/api/releases', { cookie: 'sid=' + opsTok, body: { env: 'test', commit: SHA_A, result: 'ok' } });
  ok(res.status === 403, 'POST بحساب تشغيل ⇒ ٤٠٣', res.status);

  res = await call('POST', '/api/releases', { cookie: 'sid=' + adminTok, body: { env: 'test', commit: 'not-a-sha', result: 'ok' } });
  ok(res.status === 400, 'POST بصف غلط ⇒ ٤٠٠ (مش ٢٠٠ صامت)', res.status + ' ' + (res.body || '').slice(0, 100));

  res = await call('POST', '/api/releases', { cookie: 'sid=' + adminTok, body: { env: 'prod', commit: SHA_B, result: 'rolled_back', gates: 'gate-fast', approved_by: 'محمد', note: 'رجوع بعد فحص' } });
  ok(res.status === 200 && res.json && res.json.ok === true, 'POST صف صحيح للأدمن ⇒ ٢٠٠', res.status + ' ' + (res.body || '').slice(0, 120));
  ok(R.list({ env: 'prod' }).total === 2, 'الصف الجديد اتسجل فعلاً', R.list({ env: 'prod' }).total);

  // ===== ٧) التوصيل والقواميس =====
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/NAV\.push\([^\n]*\['releases', 'سجل الإصدارات'\]/.test(app), 'الشاشة متوصلة بالقايمة');
  ok(/k === 'releases'\) await releasesView\(main\)/.test(app), 'الراوتر بيفتح شاشة سجل الإصدارات');
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'catalog.json'), 'utf8'));
  const ars = new Set(Object.keys(cat.entries || {}).map((k) => (cat.entries[k] || {}).ar));
  const need = ['سجل الإصدارات', 'المطابقة برود/تيست', 'آخر نشرة مسجّلة', 'مفيش نشرة مسجّلة للبيئة دي.'];
  const missing = need.filter((s) => !ars.has(s));
  ok(missing.length === 0, 'نصوص الشاشة ليها زوج في القاموس', missing.join(' · '));

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
