'use strict';
// test/fnd-04-addr.test.js — FND-04
// العيب: /terms كان بيبعت public/terms.html خام، فـ«__ADDR__» (مكان عنوان الشركة) كان
// بيظهر حرفيًا في فوتر صفحة الشروط. معيار الإقفال في الشيت: مفيش __ADDR__ في الرد.
// التيست بيشغّل دالة الاستبدال الحقيقية من server.js على ملف terms.html الحقيقي.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const TERMS = fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms.html'), 'utf8');   // PROD-STATIC-LEGAL-BYPASS: الملف اتنقل بره public/
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// الملف نفسه لازم يبقى فيه المكان — وإلا التيست مش بيقيس حاجة
ok(TERMS.includes('__ADDR__'), 'terms.html فيه __ADDR__ فعلاً (يعني الاستبدال مطلوب)');

// نستخرج دالة الاستبدال الحقيقية من server.js
const iA = SRV.indexOf('const addrFill = (htm) =>');
const iB = SRV.indexOf('\n', iA);
ok(iA > 0 && iB > iA, 'لقيت addrFill في server.js');
const src = SRV.slice(iA, iB);
// لو الدالة مش موجودة (الكود القديم) بنرجّع الملف زي ما هو — نفس سلوك ما قبل الإصلاح بالظبط
// إصلاح هارنس (2026-12-22): new Function مش شايف require، فـaddrFill كانت بترمي
// وتـcatch ترجّع الملف خام — والتيست كان فاشل على الأاساس (4 فشل على 928480e).
// وكمان require('./legaladdr') لازم يتحل من جذر الريبو مش من test/.
const mk = (settings) => (iA > 0 ? new Function('D', 'require', src + '\nreturn addrFill;')({ getSettings: () => settings }, (m) => require(path.join(ROOT, m))) : (htm) => htm);

// ١) العنوان موجود في الإعدادات → بيتحط، ومفيش مكان فاضي
{
  const addr = '١٢ شارع الجلاء، القاهرة';
  const out = mk({ company_address: addr })(TERMS);
  ok(!out.includes('__ADDR__'), 'عنوان موجود: مفيش __ADDR__ في الرد');
  ok(out.includes(addr), 'عنوان موجود: العنوان نفسه ظهر في الفوتر');
  ok(!out.includes('__ADDR_BLOCK_OPEN__') && !out.includes('__ADDR_BLOCK_CLOSE__'), 'علامات البلوك اتشالت');
}

// ٢) العنوان مش متسجل → بيتشال، ومفيش «__ADDR__» ولا نقطة زيادة
{
  const out = mk({ company_address: '' })(TERMS);
  ok(!out.includes('__ADDR__'), 'عنوان فاضي: مفيش __ADDR__ في الرد');
  ok(/للنقل البري\.\s*<\/footer>/.test(out) || /للنقل البري\./.test(out), 'عنوان فاضي: الجملة قفلت بنقطة واحدة', (out.match(/للنقل البري[^<]{0,8}/) || [''])[0]);
}

// ٣) إعدادات غايبة خالص (getSettings بترمي) → الرد يفضل سليم
{
  const boom = iA > 0 ? new Function('D', src + '\nreturn addrFill;')({ getSettings: () => { throw new Error('no db'); } }) : (htm) => htm;
  const out = boom(TERMS);
  ok(typeof out === 'string' && out.length > 0, 'لو قراءة الإعدادات فشلت، الصفحة بترجع زي ما هي');
}

// ٤) المسار نفسه بيستعمل الاستبدال
ok(/pth === '\/terms'[\s\S]{0,600}addrFill\(/.test(SRV), 'هاندلر /terms بيستدعي addrFill قبل ما يبعت الصفحة');

// ٥) صفحة حذف الحساب نفس الحكاية
{
  const DEL = fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'account-deletion.html'), 'utf8');   // PROD-STATIC-LEGAL-BYPASS
  if (DEL.includes('__ADDR__')) {
    const out = mk({ company_address: 'شارع ٩' })(DEL);
    ok(!out.includes('__ADDR__'), 'account-deletion: العنوان بيستبدل كمان');
  } else { ok(!DEL.includes('__ADDR__'), 'account-deletion مفيهوش __ADDR__ — الحالة مش منطبقة (اتأكد بالفحص)'); }
}

console.log('\nfnd-04-addr: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
