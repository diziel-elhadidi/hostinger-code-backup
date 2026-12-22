'use strict';
// بوابة قوايم الحقول (opts): أي قيمة الكود بيكتبها في حقل ومش موجودة في قايمة الحقل = فشل.
//   node test/opts-values-match.test.js
// الأصل: UJ-POLDELIV-VOCAB — `unload_papers` كان الكود بيكتب قيمة والفاليديتور بيرفضها (٤٠٠ على كل طلب نقل).
// الفحص ده بيدوّر على نفس العيب في كل حقل ليه `opts`، بس في اتجاه أخطر: القيم اللي بتتكتب
// بـ`D.insert`/`D.update`/SQL على طول، فبتعدّي فوق الفاليديتور وتنزل الداتابيز ساكتة.
//
// حدود الفحص (الفحص بيقول حدوده بدل ما يدّعي الشمول):
//  ١) بيلقط القيم **الحرفية** بس (`key: 'قيمة'` / `key = 'قيمة'`). أي قيمة جاية من متغير أو ثابت
//     أو template string مش متغطية.
//  ٢) القوايم المسماة بتتحل من تعريفات meta.js (M.FIXED / M.DEFAULT_LISTS) — الافتراضي اللي بيتشحن
//     مع الكود، **مش** إعدادات برود الحقيقية (مدير ممكن يزوّد قيم في «قوايم»).
//  ٣) مستثنى: test/ · public/ · scripts/ · patches/ · app-private/ · i18n/.
//  ٤) لازم النداء يكون في نفس الجملة وعلى نفس الجدول — عشان ما نخلطش حقول بنفس الاسم
//     (`status` · `type` · `method` · `unit`) بين جداول مختلفة. ده بيقلل الإيجابيات الكاذبة،
//     وفي نفس الوقت ممكن يخفي كتابة حقيقية شكلها غير مباشر.
//  ٥) قيم ASCII على حقل قايمته عربية بتتخطى (مفاتيح تقنية زي `req.method`).
// الاستثناءات المعروفة مكتوبة بالاسم والسبب جوّه scripts/opts-values-audit.js.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'opts-values-audit.js');
const out = path.join(os.tmpdir(), 'opts-values-audit-test-' + process.pid + '.json');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('✓ ' + label); }
  else { fail++; console.log('✗ ' + label + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')); }
};

ok(fs.existsSync(SCRIPT), 'سكريبت الجرد موجود: scripts/opts-values-audit.js');
if (!fs.existsSync(SCRIPT)) { console.log('\n✗ فشل: السكريبت مش موجود'); process.exit(1); }

const run = spawnSync(process.execPath, [SCRIPT, '--out', out, '--quiet'], { cwd: ROOT, encoding: 'utf8' });
ok(run.status === 0, 'الجرد بيخرج بكود ٠ (مفيش قيمة مكتوبة برّه قايمتها)', { status: run.status, stderr: String(run.stderr || '').slice(-300) });

let rep = null;
try { rep = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { rep = null; }
ok(!!rep, 'تقرير الجرد اتكتب واتقرا');

if (rep) {
  ok(rep.fields_with_opts > 0, 'فيه حقول بقوايم اتفحصت (' + rep.fields_with_opts + ')');
  ok(Array.isArray(rep.unknown) && rep.unknown.length === 0, 'مفيش قيمة مكتوبة برّه قايمة حقلها',
    rep.unknown && rep.unknown.slice(0, 5));
  ok(Array.isArray(rep.stale_exceptions) && rep.stale_exceptions.length === 0,
    'مفيش استثناء بقى مش متكرر (لو اتصلح، لازم يتشال من السكريبت)', rep.stale_exceptions);
  console.log('  حقول بقايمة: ' + rep.fields_with_opts + ' (' + rep.fields_inline_lists + ' مكتوبة بإيد · ' + rep.fields_named_lists + ' قايمة مسماة) · استثناءات معروفة: ' + rep.known_exceptions);
}

try { fs.unlinkSync(out); } catch (e) {}
console.log('\n' + (fail ? '✗' : '✓') + ' opts-values-match: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
