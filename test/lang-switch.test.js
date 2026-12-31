"use strict";
// 2026-12-21: تبديل اللغة في الاتجاهين — بيحفظ، بيبعت للسيرفر، وبيعمل reload.
// العيب اللي اتكشف: EN→عربي كان بيحفظ dz-prefs بس الواجهة تفضل إنجليزي.
const fs = require('fs'), path = require('path');
let fail = 0;
const ok = (c, m, d) => { if (c) console.log('✓ ' + m); else { fail++; console.log('✗ ' + m + (d ? ' :: ' + d : '')); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const line = APP.split('\n').find((l) => l.trim().startsWith('async function setLang('));
ok(!!line, 'setLang موجودة في public/app.js');

function harness(curLang) {
  const st = { saved: [], put: [], reloads: 0 };
  const L10N = { lang: curLang };
  const PREF = {};
  const savePref = (k, v) => { PREF[k] = v; st.saved.push([k, v]); };
  const api = async (p, o) => { st.put.push([p, o && o.body]); return { ok: true }; };
  const location = { reload: () => { st.reloads++; } };
  const toast = () => {};
  const S = { meta: {} };
  const fn = eval('(' + line.trim().replace(/;$/, '') + ')');
  return { fn, st, PREF };
}
(async () => {
  for (const [from, to] of [['en', 'ar'], ['ar', 'en']]) {
    const h = harness(from);
    await h.fn(to);
    ok(h.st.saved.some(([k, v]) => k === 'lang' && v === to), `${from}→${to}: dz-prefs.lang اتغيّر لـ${to}`, JSON.stringify(h.st.saved));
    ok(h.st.put.length === 1 && h.st.put[0][1] && h.st.put[0][1].lang === to, `${from}→${to}: اتبعت للسيرفر`, JSON.stringify(h.st.put));
    ok(h.st.reloads === 1, `${from}→${to}: الصفحة اتعملها reload مرة واحدة`, 'reloads=' + h.st.reloads);
  }
  // نفس اللغة = مفيش أي شغل
  const same = harness('ar');
  await same.fn('ar');
  ok(same.st.reloads === 0 && same.st.put.length === 0, 'نفس اللغة: مفيش PUT ومفيش reload');
  // السيرفر لازم يبمب نسخة البيانات بعد حفظ التفضيلات، وإلا /api/meta يفضل قديم
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const i = SRV.indexOf("D.db.prepare('UPDATE users SET prefs=? WHERE id=?')");
  const win = SRV.slice(i, i + 700);
  ok(i > -1 && /D\.bump\(\)/.test(win), 'حفظ التفضيلات بيبمب نسخة البيانات (كاش /api/meta مايفضلش قديم)');
  console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
  process.exit(fail ? 1 : 0);
})();
