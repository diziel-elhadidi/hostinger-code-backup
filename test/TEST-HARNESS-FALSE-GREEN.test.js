'use strict';
// ============================================================================
// TEST-HARNESS-FALSE-GREEN — «الهارنس مايقولش أخضر وهو مش شايف الفشل»
// ----------------------------------------------------------------------------
// البند: تيست طبع «نجح ٠ · فشل ٠» وكود خروجه ٠ وهو فاشل ⇒ دليل أخضر كاذب.
// الإصلاح في `_evharness.js`:
//   ١) الفشل بيتعرف من كل أشكاله: '✗' · 'x ' · 'X ' · '✘' · 'FAILED n' · 'FAIL n' · «فشل N».
//   ٢) التيست اللي مابيبلغش الهارنس بعدّاد وما طبعش أي فحص بيتعلّم بسطر ⚠ NO-COUNTER.
// التيست ده بيشغّل تيستات صغيرة حقيقية في عمليات منفصلة (نفس الهارنس) ويتأكد من كود الخروج
// ومن السطر المطبوع — مش بيقرا الكود بتعبير نمطي.
// node test/TEST-HARNESS-FALSE-GREEN.test.js
// ============================================================================
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-harness-'));

// تيست ابن يطبع علامة فشل بشكل مختلف ويكمل من غير عدّاد
function child(name, body) {
  const file = path.join(tmp, name + '.js');
  fs.writeFileSync(file, "'use strict';\nconst H = require(" + JSON.stringify(path.join(ROOT, 'test', '_evharness')) + ").boot('" + name + "');\n" + body + "\n");
  try {
    const out = execFileSync(process.execPath, [file], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status == null ? -1 : e.status, out: String((e.stdout || '') + (e.stderr || '')) };
  }
}

// ١) فشل بعلامة 'x ' + سطر FAILED — لازم يطلع فشل
let r = child('hg-x-marker', "console.log('ok فحص ناجح');\nconsole.log('x فحص فاشل');\nconsole.log('FAILED 1');\nH.done();");
ok(r.code !== 0, "١) تيست طبع 'x' و'FAILED 1' ⇒ كود خروج غير صفري (كان ٠)", { code: r.code, tail: r.out.trim().split('\n').slice(-2).join(' | ') });
ok(/فشل\s*[1-9]/.test(r.out), '١-ب) السطر الأخير بيقول فشل مش صفر', r.out.trim().split('\n').pop());

// ٢) فشل بعلامة '✘' من غير كلمة FAILED — لازم يطلع فشل
r = child('hg-cross-marker', "console.log('✓ تمام');\nconsole.log('✘ دا فشل');\nH.done();");
ok(r.code !== 0, "٢) تيست طبع '✘' ⇒ فشل (كان بيعدّي)", { code: r.code });

// ٣) فشل بصيغة عربية «فشل ٢» من غير أي علامة — لازم يطلع فشل
r = child('hg-ar-fail', "console.log('النتيجة: نجح ٣ · فشل ٢');\nH.done();");
ok(r.code !== 0, '٣) سطر «فشل ٢» كفاية ⇒ فشل', { code: r.code });

// ٤) تيست سليم من غير عدّاد — يعدّي، بس بيتعلّم NO-COUNTER
r = child('hg-no-counter', "console.log('عملت حاجة وخلاص');\nH.done();");
ok(r.code === 0, '٤) تيست سليم من غير عدّاد ⇒ كود خروج ٠', { code: r.code });
ok(/NO-COUNTER/.test(r.out), '٤-ب) وبيتعلّم بسطر ⚠ NO-COUNTER (مش نجاح صامت)', r.out.trim().split('\n').slice(-1)[0]);

// ٥) تيست بيبلّغ بعدّاد — يعدّي عادي
r = child('hg-counter', "console.log('✓ فحص');\nH.done(null, { pass: 1, fail: 0 });");
ok(r.code === 0 && /نجح 1/.test(r.out), '٥) تيست بيبلّغ بعدّاد ⇒ نجح ١', { code: r.code, tail: r.out.trim().split('\n').pop() });

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
