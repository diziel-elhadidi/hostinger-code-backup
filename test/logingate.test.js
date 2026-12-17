'use strict';
// test/logingate.test.js — مصفوفة ٨ مسارات × ١٠ فحوصات × وضعين.
// بيشتغل بـnode لوحده: مفيش سيرفر، مفيش قاعدة، مفيش شبكة.
// التشغيل: node test/logingate.test.js

const LG = require('../logingate');

const PATHS = ['password', 'passkey', 'email_code', 'google', 'refresh', 'sso', 'mcp', 'wipeops'];

// كل فحص: إزاي نكسره، وإيه الكود المتوقع، وإيه الستاتس
const BREAK = {
  active:          { code: 'account_disabled',      status: 403, break: (d) => { d.user = { username: 'u', active: 0 }; } },
  blockReason:     { code: 'partner_blocked',       status: 403, break: (d) => { d.block = 'الشريك موقوف'; } },
  lockdown:        { code: 'lockdown',              status: 503, break: (d) => { d.lock = true; } },
  wrongApp:        { code: 'wrong_app',             status: 403, break: (d) => { d.wrong = 'تطبيق غلط'; } },
  isBlocked:       { code: 'device_blocked',        status: 403, break: (d) => { d.blocked = true; } },
  ownerGate:       { code: 'device_pending',        status: 403, break: (d) => { d.gate = { ok: false, msg: 'مستني موافقة' }; } },
  single_account:  { code: 'device_other_account',  status: 403, break: (d) => { d.other = 'حساب تاني'; } },
  primary:         { code: 'no_primary',            status: 403, break: (d) => { d.cred.primary = null; } },
  second:          { code: 'need_2fa',              status: 403, break: (d) => { d.cred.secondRequired = true; d.cred.second = []; } },
  throttle:        { code: 'too_many_attempts',     status: 429, break: (d) => { d.hit = true; } }
};
const CHECKS = Object.keys(BREAK);

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fail++; failures.push(name + (extra ? ' — ' + extra : ''));
}

// بيئة اختبار: كل حاجة سليمة، وأي فحص يتكسر بالـbreak بتاعه
function env() {
  const audits = [];
  const d = {
    user: { username: 'u', active: 1 },
    cred: { primary: 'password', second: ['totp'], secondRequired: false },
    block: null, lock: false, owner: false, wrong: null, blocked: false, gate: null, other: null, hit: false,
    audits: audits
  };
  d.deps = {
    audit: (action, meta) => audits.push({ action, meta }),
    now: () => 1766000000000,
    loginBlockReason: () => d.block,
    lockdownOn: () => d.lock,
    isLockOwner: () => d.owner,
    wrongApp: () => d.wrong,
    isBlocked: () => d.blocked,
    ownerGate: () => d.gate,
    otherAccount: () => d.other,
    throttled: () => d.hit
  };
  return d;
}

function ctx(d, path) {
  return { u: d.user, did: 'did-' + path, req: { headers: { 'user-agent': 'ua' } }, ip: '10.0.0.1', path: path, cred: d.cred };
}

// ١) المسار السليم يعدّي في الوضعين
for (const path of PATHS) {
  for (const mode of ['monitor', 'enforce']) {
    const d = env();
    const g = LG.create({ mode: mode, deps: d.deps });
    const v = g.evaluate(ctx(d, path));
    ok('clean ' + mode + ' ' + path, v.allow === true && v.code === null, 'allow=' + v.allow + ' code=' + v.code);
    let threw = null;
    try { g.assert(ctx(d, path)); } catch (e) { threw = e; }
    ok('clean assert ' + mode + ' ' + path, threw === null, threw && threw.code);
    ok('clean checks=10 ' + mode + ' ' + path, v.checks.length === 10, String(v.checks.length));
  }
}

// ٢) المصفوفة: ٨ مسارات × ١٠ فحوصات × وضعين
for (const path of PATHS) {
  for (const name of CHECKS) {
    const spec = BREAK[name];

    // monitor: ميرميش، ويسمح، ويسجل would_block
    {
      const d = env(); spec.break(d);
      const g = LG.create({ mode: 'monitor', deps: d.deps });
      const v = g.evaluate(ctx(d, path));
      ok('monitor evaluate ' + path + '/' + name, v.allow === false && v.code === spec.code, 'code=' + v.code);
      let threw = null;
      try { g.assert(ctx(d, path)); } catch (e) { threw = e; }
      ok('monitor no-throw ' + path + '/' + name, threw === null, threw && threw.code);
      const a = d.audits[d.audits.length - 1];
      ok('monitor audit ' + path + '/' + name, a && a.action === 'logingate_would_block' && a.meta.code === spec.code && a.meta.path === path, a && a.action + '/' + (a.meta && a.meta.code));
    }

    // enforce: يرمي بالكود والستاتس الصح، ويسجل blocked
    {
      const d = env(); spec.break(d);
      const g = LG.create({ mode: 'enforce', deps: d.deps });
      let threw = null;
      try { g.assert(ctx(d, path)); } catch (e) { threw = e; }
      ok('enforce throw ' + path + '/' + name, threw && threw.name === 'GateError' && threw.code === spec.code && threw.status === spec.status,
        threw ? threw.code + '/' + threw.status : 'no-throw');
      const a = d.audits[d.audits.length - 1];
      ok('enforce audit ' + path + '/' + name, a && a.action === 'logingate_blocked' && a.meta.code === spec.code, a && a.action);
    }
  }
}

// ٣) وضع off: مفيش منع حتى لو كل حاجة مكسورة
{
  const d = env(); d.user = { username: 'u', active: 0 }; d.lock = true; d.blocked = true; d.cred.primary = null;
  const g = LG.create({ mode: 'off', deps: d.deps });
  let threw = null;
  try { g.assert(ctx(d, 'password')); } catch (e) { threw = e; }
  ok('off never blocks', threw === null);
}

// ٤) enforcePaths: مسار مفعّل ومسار لأ
{
  const d = env(); d.lock = true;
  const g = LG.create({ mode: 'enforce', enforcePaths: ['password'], deps: d.deps });
  let a = null, b = null;
  try { g.assert(ctx(d, 'password')); } catch (e) { a = e; }
  try { g.assert(ctx(d, 'passkey')); } catch (e) { b = e; }
  ok('enforcePaths blocks listed', a && a.code === 'lockdown', a && a.code);
  ok('enforcePaths spares others', b === null, b && b.code);
}

// ٥) العامل التاني: مطلوب ومش موجود / مش مطلوب
{
  const d = env(); d.cred.secondRequired = true; d.cred.second = ['passkey'];
  const g = LG.create({ mode: 'enforce', deps: d.deps });
  ok('second present passes', g.evaluate(ctx(d, 'passkey')).allow === true);
  d.cred.second = ['garbage'];
  ok('second garbage = none', g.evaluate(ctx(d, 'passkey')).code === 'need_2fa');
  d.cred.secondRequired = false;
  ok('second not required', g.evaluate(ctx(d, 'passkey')).allow === true);
}

// ٦) العامل الأول: مسار مأعلنش = مرفوض (fail-closed)
{
  const d = env(); d.cred.primary = 'sms';
  const g = LG.create({ mode: 'enforce', deps: d.deps });
  ok('unknown primary rejected', g.evaluate(ctx(d, 'sso')).code === 'no_primary');
}

// ٧) تبع ناقص = misconfigured (مش بيمرّ)
{
  const d = env(); delete d.deps.ownerGate;
  const g = LG.create({ mode: 'enforce', deps: d.deps });
  ok('missing dep = misconfigured', g.evaluate(ctx(d, 'password')).code === 'gate_misconfigured');
}

// ٨) تبع بيرمي = رفض مقفول
{
  const d = env(); d.deps.isBlocked = () => { throw new Error('db down'); };
  const g = LG.create({ mode: 'enforce', deps: d.deps });
  const v = g.evaluate(ctx(d, 'password'));
  ok('throwing dep = fail closed', v.allow === false && v.code === 'isBlocked_check_failed', v.code);
}

// ٩) الترتيب: أول فحص فاشل هو الكود الراجع
{
  const d = env(); d.lock = true; d.blocked = true; d.hit = true;
  const g = LG.create({ mode: 'enforce', deps: d.deps });
  ok('first failure wins', g.evaluate(ctx(d, 'password')).code === 'lockdown');
}

// ١٠) ٨ مسارات × ١٠ فحوصات: مفيش خلية ساقطة من الحارس
{
  const d = env();
  const g = LG.create({ mode: 'monitor', deps: d.deps });
  const v = g.evaluate(ctx(d, 'password'));
  const names = v.checks.map((c) => c.name);
  ok('ten check names', names.length === 10 && CHECKS.every((n) => names.indexOf(n) >= 0), names.join(','));
}

console.log(pass + ' pass · ' + fail + ' fail');
if (fail) { failures.slice(0, 12).forEach((f) => console.log('FAIL: ' + f)); process.exit(1); }
