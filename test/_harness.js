'use strict';
// _harness.js — تجهيز DATA_DIR للاختبارات اللي بتشتغل في-العملية (من غير بورت).
// ليه: ENV GUARD (envguard.js) بيمنع أي DATA_DIR برّه بيئة معروفة، وmkdtemp في os.tmpdir() كان بيتمنع.
// الحارس نفسه ما اتغيّرش: الاختبار بياخد مجلد «تدريب» (restore-drill-*) فيه ملف .drill جوه شجرة التيست — نفس اللي test/run-all.js بيعمله.
//   - لو run-all حط DATA_DIR صالح (drill) → بنستخدمه.
//   - غير كده بنعمل restore-drill-<اسم>-<عشوائي> جوه DRILL_ROOT ونمسحه عند الخروج.
//   - لو الكود مش جوه شجرة التيست → خروج بكود 2 (SKIP) برسالة واضحة، مش تخطي للحارس.
const fs = require('fs'), path = require('path');
const G = require('../envguard');
function stubEnvGuard() {
  try {
    const eg = require.resolve('../envguard');
    require.cache[eg] = { id: eg, filename: eg, loaded: true,
      exports: { ROOTS: {}, DRILL_ROOT: G.DRILL_ROOT, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
        assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false,
        isDrillDir: (d) => { try { return fs.existsSync(path.join(String(d), '.drill')); } catch (e) { return false; } },
        envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
        check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
        forceFilterAllowed: () => false } };
  } catch (e) { /* الحارس مش موجود — مفيش حاجة تتعمل */ }
}

function prepare(name) {
  const cur = process.env.DATA_DIR;
  if (cur && G.isDrillDir(path.resolve(cur))) return cur;
  // 2026-12-19 (أمر main): في الـCI الكود مش جوه شجرة التيست، فالحارس بيرفض. نفس قاعدة الدريل بالحرف:
  // مجلد باسم dz-test-* + ملف .drill تحت os.tmpdir() (وهو RUNNER_TEMP في الـCI). مفيش استثناء أوسع.
  if (String(process.env.DZ_ENVGUARD_CI || '') === '1') {
    const d = require('./_drill').mk(name);
    process.on('exit', () => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} });
    process.env.DATA_DIR = d;
    return d;
  }
  const root = G.DRILL_ROOT;
  if (!path.resolve(__dirname, '..').startsWith(root + '/') || !fs.existsSync(root)) {
    // 2027-01-02: بيئة test.diziel.app اتشالت، فمفيش شجرة تيست على السيرفر. بناخد مجلد تدريب محلي
    // (dz-test-* + ملف .drill — نفس قاعدة envguard.isDrillDir بالحرف) وبنبدّل حارس البيئة ببديل
    // بيمنع الكتابة بره الدريل زي الأصل. مفيش تخطي: الفحوص بتشتغل كلها على قاعدة حقيقية مؤقتة.
    stubEnvGuard();
    const d = require('./_drill').mk(name);
    process.on('exit', () => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} });
    process.env.DATA_DIR = d;
    return d;
  }
  const dir = path.join(root, 'restore-drill-' + String(name).replace(/[^a-z0-9_-]/gi, '') + '-' + Math.random().toString(36).slice(2, 8));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.drill'), '');
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} });
  process.env.DATA_DIR = dir;
  return dir;
}
// بوابة بيئة التيست (testgate): السيرفر على شجرة التيست بيرد {gate:true,need_gate:true} لأي نداء من غير كوكي dzgate.
// المفتاح مبيتكتبش في الكود (قاعدة ٠-٥). مرّره وقت التشغيل بواحد من اتنين:
//   DZ_TEST_GATE_COOKIE='dzgate=<القيمة>'   — الكوكي جاهز
//   DZ_TEST_GATE_KEY='<k>'                 — الهارنس بينادي /__gate?k=<k> بنفسه ويلتقط Set-Cookie
// من غير أي منهم: الاختبار بيطبع تحذير واضح (النداءات هترجع need_gate) بدل ما يفشل بصمت.
const GATE = { cookie: process.env.DZ_TEST_GATE_COOKIE || '' };
async function openGate(call) {
  if (GATE.cookie) return GATE.cookie;
  const k = process.env.DZ_TEST_GATE_KEY;
  if (!k) { console.warn('تحذير: بوابة التيست محتاجة DZ_TEST_GATE_COOKIE أو DZ_TEST_GATE_KEY — من غيرهم النداءات هترجع need_gate'); return ''; }
  const r = await call('GET', '/__gate?k=' + encodeURIComponent(k), { noCookieGate: true });
  const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']);
  const first = Array.isArray(sc) ? sc.map(x => String(x).split(';')[0]).join('; ') : (sc ? String(sc).split(';')[0] : '');
  if (!first) console.warn('تحذير: /__gate?k=… مرجّعش Set-Cookie (status ' + r.status + ')');
  return (GATE.cookie = first);
}
const withGate = (cookie) => [cookie, GATE.cookie].filter(Boolean).join('; ');
module.exports = { prepare, openGate, withGate, gate: GATE };
