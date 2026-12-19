'use strict';
// _harness.js — تجهيز DATA_DIR للاختبارات اللي بتشتغل في-العملية (من غير بورت).
// ليه: ENV GUARD (envguard.js) بيمنع أي DATA_DIR برّه بيئة معروفة، وmkdtemp في os.tmpdir() كان بيتمنع.
// الحارس نفسه ما اتغيّرش: الاختبار بياخد مجلد «تدريب» (restore-drill-*) فيه ملف .drill جوه شجرة التيست — نفس اللي test/run-all.js بيعمله.
//   - لو run-all حط DATA_DIR صالح (drill) → بنستخدمه.
//   - غير كده بنعمل restore-drill-<اسم>-<عشوائي> جوه DRILL_ROOT ونمسحه عند الخروج.
//   - لو الكود مش جوه شجرة التيست → خروج بكود 2 (SKIP) برسالة واضحة، مش تخطي للحارس.
const fs = require('fs'), path = require('path');
const G = require('../envguard');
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
    console.log('SKIP: شغّل الاختبار من نسخة الكود جوه ' + root + ' (envguard بيمنع أي مكان تاني)');
    process.exit(0);   // 2026-12-18 (أمر main): skip مش فشل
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
