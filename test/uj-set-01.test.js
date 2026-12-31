'use strict';
// ============================================================================
// UJ-SET-01 — الخمسة إعدادات اللي كانوا بيترفضوا ٤٠٠ بقوا بيتحفظوا فعلًا
//   node test/uj-set-01.test.js
//
// العيب اللي بيتقفل: SETTINGS_NOT_SAVED (server.js) كانت فيها ٦ مفاتيح — خمسة إعدادات حقيقية
// ليهم قارئ على السيرفر ومفيش ليهم معالج حفظ، وaccount_password (كلمة سر stepup مش إعداد)
// كانت بتخلّي أي حفظ إعدادات معاه كلمة السر يترفض ٤٠٠ قبل فحص الصلاحية.
// التيست بيمشي على PUT /api/settings الحقيقي وبيقرا القيمة من القاعدة بعد الحفظ (مش من الرد).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-set01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Set01!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');

const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-set01' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.6' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminId = user('t-set-admin', 'admin');
const tok = sess(adminId);
// منحة «الإعدادات» لمدير النظام (ITG('settings') على مسار الحفظ)
try { require('../itperms').grant('t-set-owner', 't-set-admin', 'settings', 30); } catch (e) { console.log('✗ تعذّر منح صلاحية الإعدادات: ' + e.message); }

const put = (body) => call('PUT', '/api/settings', { cookie: 'sid=' + tok, body });
const stored = (k) => (D.getSettings() || {})[k];

(async () => {
  await t('سقف الخصم بيتحفظ ({on, pct, egp, mode})', async () => {
    const r = await put({ discount_cap: { on: true, pct: 0.05, egp: 500, mode: 'warn' } });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const v = stored('discount_cap');
    ok(v && v.pct === 0.05 && v.egp === 500 && v.mode === 'warn', 'المحفوظ: ' + JSON.stringify(v));
  });

  await t('فواصل الصيانة بتتحفظ', async () => {
    const r = await put({ maint_intervals: { 'زيت وفلاتر': 12000, 'فرامل': 25000 } });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const v = stored('maint_intervals');
    ok(v && v['زيت وفلاتر'] === 12000 && v['فرامل'] === 25000, 'المحفوظ: ' + JSON.stringify(v));
  });

  await t('أنواع التجهيزات بتتحفظ (بدون تكرار)', async () => {
    const r = await put({ equip_kinds: ['أحزمة تثبيت', 'طفايات حريق', 'طفايات حريق'] });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const v = stored('equip_kinds');
    ok(Array.isArray(v) && v.length === 2 && v.includes('طفايات حريق'), 'المحفوظ: ' + JSON.stringify(v));
  });

  await t('صلاحية فحص التجهيزات بتتحفظ', async () => {
    const r = await put({ equip_check_days: 90 });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    ok(+stored('equip_check_days') === 90, 'المحفوظ: ' + stored('equip_check_days'));
  });

  await t('النطاقات الميتة بتتحفظ', async () => {
    const r = await put({ dead_email_domains: ['test.diziel.app', '@Ops.diziel.app'] });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const v = stored('dead_email_domains');
    ok(Array.isArray(v) && v.includes('test.diziel.app') && v.includes('ops.diziel.app'), 'المحفوظ: ' + JSON.stringify(v));
  });

  // 2026-12-25 (قرار main، بعد موافقة محمد): account_password حقل stepup في الـbody مش إعداد.
  // السيرفر بيشيله من الـbody قبل فحص المفاتيح غير المعروفة، فالحفظ يعدّي (٢٠٠) والإعداد العادي
  // بيتحفظ، والمفتاح نفسه ما بيتحفظش كإعداد، وفحص المفاتيح يفضل صارم (some_bogus_key بيرجع ٤٠٠).
  await t('account_password مش إعداد: PUT فيه كلمة السر + إعداد عادي = ٢٠٠ والإعداد بيتحفظ', async () => {
    const r = await put({ company_name: 'ديزل', account_password: 'pw-t-set-admin' });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 200));
    ok(stored('company_name') === 'ديزل', 'الاسم مااتحفظش: ' + stored('company_name'));
    ok(!D.db.prepare("SELECT 1 AS x FROM settings WHERE k='account_password'").get(), 'account_password اتحفظ كإعداد');
  });

  await t('فحص المفاتيح غير المعروفة لسه صارم', async () => {
    const r = await put({ some_bogus_key: 1 });
    ok(r.status === 400 && /مفتاح إعداد غير معروف/.test(String(r.body)), 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
  });

  await t('قيمة غلط بترجع ٤٠٠ ومفيش أي حاجة بتتغير', async () => {
    const before = JSON.stringify(stored('equip_kinds'));
    const r = await put({ equip_check_days: -5 });
    ok(r.status === 400, 'الرد: ' + r.status);
    ok(JSON.stringify(stored('equip_kinds')) === before, 'حاجة اتغيرت غلط');
  });

  await t('نطاق ميت بشكل غلط بترجع ٤٠٠', async () => {
    const r = await put({ dead_email_domains: ['مش نطاق'] });
    ok(r.status === 400, 'الرد: ' + r.status);
  });

  await t('القيمة بتفضل بعد «إعادة التحميل» (قراية جديدة من القاعدة)', () => {
    const fresh = D.db.prepare("SELECT v FROM settings WHERE k='equip_check_days'").get();
    ok(!!fresh, 'الصف مش موجود في جدول الإعدادات');
    ok(String(fresh.v) === '90', 'القيمة في القاعدة: ' + (fresh && fresh.v));
  });

  await t('SETTINGS_NOT_SAVED بقت فاضية والخمسة بقوا في KNOWN', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/const SETTINGS_NOT_SAVED = \[\];/.test(src), 'القايمة لسه فيها مفاتيح');
    const known = (src.match(/const KNOWN = \[([^\]]*)\]/) || [])[1] || '';
    for (const k of ['discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'dead_email_domains']) ok(known.includes("'" + k + "'"), k + ' مش في KNOWN');
    // أمر-٢٥٢ (77b363ef): account_password خرجت من KNOWN عن قصد — لازم ما ترجعش.
    ok(!known.includes("'account_password'"), 'account_password رجعت KNOWN (أمر-٢٥٢ بيقول لأ)');
  });

  // 2026-12-23: الستة تأكيدات دي كانت في النسخة المكررة uj-set-01.test.cjs — اتنقلت هنا قبل ما تتمسح.
  // كل واحد في t() لوحده عشان يتعدّ في العدّاد (ok هنا بترمي، مش بتعدّ).
  const SRCX = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const routeAt = SRCX.indexOf('const SETTINGS_NOT_SAVED');
  const guardAt = SRCX.indexOf('settings_not_saved', routeAt);
  const writeAt = SRCX.indexOf('setSetting', routeAt) >= 0 ? SRCX.indexOf('setSetting', routeAt) : SRCX.indexOf('INSERT OR REPLACE INTO settings', routeAt);
  await t('قايمة SETTINGS_NOT_SAVED موجودة في server.js', () => { ok(routeAt > 0, 'مش موجودة'); });
  await t('في بوابة بترفض المفاتيح دي', () => { ok(guardAt > routeAt, 'مفيش بوابة'); });
  // DEF-096 (٣١ ديسمبر ٢٠٢٦): التأكيد ده كان بيقارن مواضع نصوص في server.js (writeAt > guardAt)
  // فبقى بيرسب لما الكود اتعاد ترتيبه — تيست قديم. بقى بيقيس السلوك نفسه: مفتاح مش معروف ⇒ ٤٠٠ ومفيش كتابة.
  await t('أي مفتاح مش معروف بيترفض ٤٠٠ (مفيش حفظ صامت)', async () => {
    const r = await put({ zz_not_a_setting_def096: 'x' });
    ok(r.status === 400, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 120));
    const row = D.db.prepare("SELECT v FROM settings WHERE k='zz_not_a_setting_def096'").get();
    ok(!row, 'اتكتب صف للمفتاح المش معروف');
  });
  // DEF-096: المفتاح اللي في KNOWN ومفيش له معالج ⇒ ٤٠٠ صريحة، مش ٢٠٠ كاذبة وقيمة مش متحفظة.
  await t('DEF-096: مفتاح معروف من غير معالج بيرد ٤٠٠ صريحة ومش بيوعد بحفظ', async () => {
    const r = await put({ expense_approve_limit: 5000 });
    ok(r.status === 400, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
  });
  await t('الرفض برسالة صريحة «الإعداد ده مش بيتحفظ لسه»', () => { const gg = SRCX.slice(guardAt - 600, guardAt + 400); ok(/bad\(/.test(gg) && /مش بيتحفظ/.test(gg), 'الصياغة اتغيرت'); });
  await t('كل رفض بيتسجل في التدقيق (settings_not_saved)', () => { ok(/audit\([^)]*settings_not_saved/.test(SRCX), 'مفيش صف تدقيق'); });
  await t('الـ١٣ مفتاح اللي اتعمل لهم معالج فعلاً ليهم معالج', () => {
    // نفس منطق settings-handlers: معالج مباشر ('k' in b) أو جوه حلقة for (const k of [...]).
    const hasHandler = (k) => {
      if (SRCX.includes("'" + k + "' in b") || SRCX.includes('"' + k + '" in b')) return true;
      const re = /for \(const (k|_k) of \[([^\]]*)\]\)/g; let mm;
      while ((mm = re.exec(SRCX))) {
        const v = mm[1];
        if (mm[2].includes("'" + k + "'") && SRCX.slice(mm.index, mm.index + 400).includes(v + ' in b')) return true;
      }
      return false;
    };
    const THIRTEEN = ['discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'dead_email_domains', 'lists', 'move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode', 'axleload_gate_mode', 'axleweigh_gate_mode', 'credithold_gate_mode'];
    const miss = THIRTEEN.filter((k) => !hasHandler(k));
    ok(miss.length === 0, miss.join(' · '));
  });
  console.log('\nuj-set-01: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
