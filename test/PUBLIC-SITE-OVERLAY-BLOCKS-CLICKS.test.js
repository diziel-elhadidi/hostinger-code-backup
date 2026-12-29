'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند PUBLIC-SITE-OVERLAY-BLOCKS-CLICKS:
// ويدجت «كلّمنا» (#dzw-host) كان بياخد كامل الشاشة بـposition:fixed وz-index 2147483000،
// فكان بيبلع الكليك على زرار «افتح حساب» في هيدر الموقع (.dz-top) — الكليك كان بيرجع
// «element was still obscured after 5s (covered by div.panel)»، ولما الهوست يتشال بـdisplay:none
// نفس الكليك يفتح #signup. المطلوب: الهوست يفضل شفاف للكليك، اللوحة المقفولة تبقى مالهاش
// pointer-events، والهوست يبقى تحت الهيدر — مع إن الويدجت نفسه يفضل يتفتح.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('PUBLIC-SITE-OVERLAY-BLOCKS-CLICKS');

const js = fs.readFileSync(path.join(ROOT, 'public', 'landing-widget.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'landing-widget.css'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const siteCss = fs.readFileSync(path.join(ROOT, 'public', 'style-old.css'), 'utf8');
// الـCSS جوه الـJS متقسم على سطور (مصفوفة نصوص) — بنلزقهم عشان القواعد تبقى كاملة
const flat = js.replace(/',\s*\n\s*'/g, '');

// ١) الهوست نفسه شفاف للكليك — في الملف وفي الإنلاين ستايل
N.ok(/#dzw-host\{[^}]*pointer-events:none/.test(css), '١) [بنيوي] #dzw-host في الـCSS عليه pointer-events:none');
const hostInline = (js.match(/host\.style\.cssText = '([^']*)'/) || [])[1] || '';
N.ok(/pointer-events:none/.test(hostInline), '٢) [بنيوي] الهوست المولّد بالجافاسكريبت عليه pointer-events:none');

// ٣) الهوست تحت هيدر الموقع — الهيدر .lx-site .dz-top بيتحرك بـz-index 100
const headerZ = Number(((siteCss.match(/\.lx-site \.dz-top\{[^}]*z-index:(\d+)/) || [])[1]) || 0);
const cssZ = Number(((css.match(/#dzw-host\{[^}]*z-index:(\d+)/) || [])[1]) || 0);
const jsZ = Number(((hostInline.match(/z-index:(\d+)/) || [])[1]) || 0);
N.ok(headerZ > 0, '٣) [بنيوي] هيدر الموقع ليه z-index مقروء من style-old.css', headerZ);
N.ok(cssZ > 0 && cssZ < headerZ, '٤) الهوست في الـCSS تحت الهيدر (مش فوقه)', cssZ + ' vs ' + headerZ);
N.ok(jsZ > 0 && jsZ < headerZ, '٥) الهوست المولّد تحت الهيدر', jsZ + ' vs ' + headerZ);

// ٦) اللوحة المقفولة مالهاش pointer-events — دي اللي كانت «div.panel» في رسالة الحجب
const panelBase = (flat.match(/\.panel\{([^}]*)\}/) || [])[1] || '';
N.ok(/pointer-events:none/.test(panelBase), '٦) اللوحة المقفولة pointer-events:none (مش auto)');
N.ok(/visibility:hidden/.test(panelBase), '٧) اللوحة المقفولة visibility:hidden (مش بتترسم للكليك)');
const panelOn = (flat.match(/\.panel\.on\{([^}]*)\}/) || [])[1] || '';
N.ok(/pointer-events:auto/.test(panelOn), '٨) اللوحة المفتوحة (.on) بترجع pointer-events:auto');
N.ok(/visibility:visible/.test(panelOn), '٩) اللوحة المفتوحة visibility:visible');

// ١٠) الويدجت نفسه لسه بيتفتح — زر الفتح بياخد الكليك والفتح بيضيف .on
const launch = (flat.match(/\.launch\{([^}]*)\}/) || [])[1] || '';
N.ok(/pointer-events:auto/.test(launch), '١٠) زر «كلّمنا» نفسه pointer-events:auto — الويدجت لسه قابل للفتح');
N.ok(/launch\.addEventListener\('click', openPanel\)/.test(js), '١١) الكليك على الزر بيفتح اللوحة');
N.ok(/panel\.classList\.add\('on'\)/.test(js), '١٢) الفتح بيضيف .on (اللي بيرجّع الكليك للوحة)');
N.ok(/panel\.classList\.remove\('on'\)/.test(js), '١٣) القفل بيشيل .on (فاللوحة ترجع شفافة للكليك)');

// ١٤) مفيش ابن تاني واخد الكليك غير الزر واللوحة المفتوحة
const wrap = (flat.match(/\.wrap\{([^}]*)\}/) || [])[1] || '';
N.ok(/pointer-events:none/.test(wrap), '١٤) الحاوية .wrap شفافة — الكليك بيوصل للصفحة تحتها');
const peAuto = (js.match(/pointer-events:auto/g) || []).length;
N.ok(peAuto <= 3, '١٥) عدد قواعد pointer-events:auto محدود (الزر + اللوحة المفتوحة)', peAuto);

// ١٦) الكاش: النسخة اللي في index.html اتغيّرت عشان المتصفح يجيب الملفين الجداد
N.ok(/landing-widget\.css\?v=hq2/.test(html), '١٦) index.html بيحمّل الـCSS بنسخة جديدة (كاش بست)');
N.ok(/landing-widget\.js\?v=hq2/.test(html), '١٧) index.html بيحمّل الـJS بنسخة جديدة (كاش بست)');
N.ok(!/z-index:2147483000/.test(js) && !/z-index:2147483000/.test(css), '١٨) مفيش z-index قديم 2147483000 فاضل');

N.done();
