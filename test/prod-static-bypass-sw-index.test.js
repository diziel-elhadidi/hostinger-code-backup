'use strict';
// ============================================================================
// PROD-STATIC-BYPASS-SW-INDEX (2026-12-22)
// عيبين في نفس العائلة:
//  ١) public/sw.js كان بيتخدم من الديسك قبل Node، فاستبدال اسم الكاش في server.js ماكانش
//     بيشتغل أصلاً على الإنتاج.
//  ٢) الاستبدال نفسه كان معطوب: الريجيكس /ops-shell-[a-z0-9]+/ والسورس مكتوب
//     'ops-shell-' + (...) — مفيش أي حاجة بعد الشرطة تطابق، فاسم الكاش فضل ثابت.
//     النتيجة: أي عميل عنده service worker قديم ماكانش بياخد تحديث.
// الاختبار بيحرس: الملف بره public · الاسم بيتحسب من المحتوى · بيتغيّر لما المحتوى يتغيّر ·
// server.js بيستخدم swcache.js ومابيقراش من public · رأس Service-Worker-Allowed لسه موجود.
//   node test/prod-static-bypass-sw-index.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let _sw = null; try { _sw = require('../swcache'); } catch (e) {}
const render = (x) => (_sw ? _sw.render(x) : String(x));
const version = (x) => (_sw ? _sw.version(x) : '');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

// ٠) الموديول موجود
ok(!!_sw, 'swcache.js موجود ومصدّر render/version');

// ١) الملف بره الجذر الاستاتيكي
ok(!exists('public/sw.js'), 'public/sw.js اتشال (السيرفر الاستاتيكي مش هيخدمه)');
ok(exists('templates/sw.js'), 'templates/sw.js موجود');
let SRC = ''; try { SRC = rd('templates/sw.js'); } catch (e) { SRC = ''; }   // على الأساس الملف لسه في public/

// ٢) الاسم بيتحسب من المحتوى
{
  const out = render(SRC);
  ok(/ops-shell-[0-9a-f]{10}/.test(out), 'render(): اسم كاش محسوب (ops-shell-<10 hex>)', (out.match(/ops-shell-[A-Za-z0-9_-]*/) || [''])[0]);
  ok(out.indexOf('ops-shell-dev') === -1, 'render(): مفيش placeholder باقي');
  ok(render(SRC) === out, 'render(): نفس المحتوى = نفس الاسم (ثابت)');
  ok(version(SRC) === version(SRC) && version(SRC).length === 10, 'version(): ١٠ حروف');
}

// ٣) تغيير المحتوى = اسم جديد (ده جوهر العيب: كان ثابت للأبد)
{
  const a = render(SRC);
  const b = render(SRC + '\n// أي تعديل في الـsw\n');
  const nameA = (a.match(/ops-shell-[0-9a-f]{10}/) || [''])[0];
  const nameB = (b.match(/ops-shell-[0-9a-f]{10}/) || [''])[0];
  ok(nameA && nameB && nameA !== nameB, 'تغيير بايت في الـsw بيغيّر اسم الكاش', nameA + ' vs ' + nameB);
  // وأي تعديل في قائمة الأصول المخزّنة بيغيّر الاسم كمان
  const c = render(SRC.replace("const SHELL = [OFFLINE, GAME];", "const SHELL = [OFFLINE, GAME, '/style.css'];"));
  const nameC = (c.match(/ops-shell-[0-9a-f]{10}/) || [''])[0];
  ok(nameC && nameC !== nameA, 'تغيير قائمة الأصول المخزّنة بيغيّر اسم الكاش', nameA + ' vs ' + nameC);
}

// ٤) مفيش نسخة قديمة بتسرب الاسم الثابت تحت public
{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const hits = walk(path.join(ROOT, 'public')).filter((f) => /\.(js|html)$/i.test(f)).filter((f) => /ops-shell-/.test(fs.readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'public/: مفيش ملف فيه ops-shell- (مفيش نسخة قديمة من الـsw)', hits.map((f) => path.relative(ROOT, f)).join(', '));
}

// ٥) ربط server.js
{
  const S = rd('server.js');
  ok(/require\('\.\/swcache'\)\.render\(fs\.readFileSync\(path\.join\(__dirname, 'templates', 'sw\.js'\)/.test(S),
    'server.js: بيقرا templates/sw.js ويحسب الاسم بـswcache.render');
  ok(S.indexOf("path.join('public', 'sw.js')") === -1, 'server.js: مفيش قراءة من public/sw.js');
  ok(S.indexOf("'Service-Worker-Allowed': '/'") > 0, 'server.js: رأس Service-Worker-Allowed لسه موجود');
  ok(!/replace\(\/ops-shell-\[a-z0-9\]\+\//.test(S), 'server.js: الريجيكس المعطوب اتشال');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
