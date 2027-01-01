'use strict';
// ============================================================================
// TDZ-UNHANDLED-REJECTION — حارس على العيلة اللي وقعت الفورم مرتين:
//   «Cannot access 'X' before initialization» = const/let بيتقرا قبل تعريفه.
//   الحارس بيحمّل public/app.js في DOM حقيقي (jsdom) بمصادر شبكة موقوفة،
//   ويفشل لو ظهر أي خطأ أو unhandled rejection عند التحميل أو عند فتح فورم الطلب.
//   التشغيل: node test/TDZ-UNHANDLED-REJECTION.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 220))); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const errs = [];
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://test.diziel.app/app' });
const w = dom.window;
// شبكة موقوفة: أي نداء بيفضل معلّق — إحنا بنقيس الأخطاء مش الردود
w.fetch = () => new Promise(() => { });
w.XMLHttpRequest = function () { this.open = () => { }; this.send = () => { }; this.setRequestHeader = () => { }; this.addEventListener = () => { }; };
w.addEventListener('unhandledrejection', (e) => errs.push('unhandledrejection: ' + String((e.reason && e.reason.message) || e.reason)));
w.addEventListener('error', (e) => errs.push('error: ' + String(e.message)));
try { w.eval(src); } catch (e) { errs.push('load: ' + String(e.message)); }
ok(errs.length === 0, '١) تحميل app.js من غير خطأ', errs[0]);
const tdz = errs.filter((x) => /before initialization|Cannot access/.test(x));
ok(tdz.length === 0, '٢) مفيش TDZ عند التحميل', tdz[0]);
// فحص ترتيب داخل دالة الفورم نفسها: const/let على المستوى الأول بيتقرا قبل تعريفه = TDZ.
(() => {
  const at0 = src.indexOf('const requestForm = async');
  const bad = [];
  if (at0 >= 0) {
    // نهاية الدالة: أول '};' في عمود صفر بعد بدايتها
    let endIx = src.indexOf('\n};', at0); if (endIx < 0) endIx = src.length;
    const seg = src.slice(at0, endIx);
    // عمق الأقواس لكل موضع (تقريبي: بيتجاهل النصوص — كافي لحارس ترتيب)
    const depthAt = (upto) => { let d = 0; for (let k = 0; k < upto; k++) { const c = seg[k]; if (c === '{') d++; else if (c === '}') d--; } return d; };
    for (const m of seg.matchAll(/^  (?:const|let)\s+([A-Za-z_$][\w$]*)\s*=/gm)) {
      const name = m[1], declAt = m.index;
      const re = new RegExp('\\b' + name + '\\b', 'g'); let x;
      while ((x = re.exec(seg)) && x.index < declAt) {
        const lineStart = seg.lastIndexOf('\n', x.index) + 1;
        const line = seg.slice(lineStart, seg.indexOf('\n', x.index));
        if (/^\s*(\/\/|\*)/.test(line)) continue;
        if (/=>|function/.test(line)) continue;
        if (depthAt(x.index) !== 1) continue;      // جوه بلوك/دالة داخلية = مش TDZ
        bad.push(name + ' :: ' + line.trim().slice(0, 90)); break;
      }
    }
  }
  ok(bad.length === 0, '٤) مفيش const/let على المستوى الأول بيتقرا قبل تعريفه في دالة الفورم (' + bad.length + ')', bad[0]);
})();

// فتح فورم الطلب لو الدالة متاحة على النافذة
let opened = null;
try { const fn = w.requestForm || (w.dzApp && w.dzApp.requestForm); if (typeof fn === 'function') { Promise.resolve(fn()).catch((e) => errs.push('form: ' + String(e && e.message || e))); opened = true; } } catch (e) { errs.push('form: ' + String(e && e.message || e)); opened = true; }
setTimeout(() => {
  const tdz2 = errs.filter((x) => /before initialization|Cannot access/.test(x));
  ok(tdz2.length === 0, '٣) فتح الفورم من غير TDZ' + (opened ? '' : ' (الدالة مش على النافذة — الفحص اتحسب على التحميل)'), tdz2[0]);
  console.log('\nTDZ-UNHANDLED-REJECTION: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
}, 800);
