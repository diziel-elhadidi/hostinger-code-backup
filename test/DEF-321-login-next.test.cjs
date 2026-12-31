'use strict';
// DEF-321 (STAFF-APP-IGNORES-NEXT-AFTER-LOGIN): بعد الدخول، ?next الداخلي على /app/ لازم يتفتح.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('PASS ' + n); } else { bad++; console.log('FAIL ' + n + (x ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const m = /function dzLoginNext\(\) \{[\s\S]*?\n\}/.exec(src);
t('دالة dzLoginNext موجودة', !!m);

if (m) {
  const make = (search) => {
    const loc = { search, href: '' };
    const fn = new Function('location', 'URLSearchParams', m[0] + '\nreturn dzLoginNext();');
    fn(loc, URLSearchParams);
    return loc.href;
  };
  t('next=/app/staff/ بيفتح تطبيق الموظف', make('?next=' + encodeURIComponent('/app/staff/')) === '/app/staff/', make('?next=' + encodeURIComponent('/app/staff/')));
  t('next=/app/partner/ بيفتح بوابة الشريك', make('?next=' + encodeURIComponent('/app/partner/')) === '/app/partner/');
  t('next خارجي //evil.com مرفوض', make('?next=' + encodeURIComponent('//evil.com/app/x')) === '');
  t('next لمسار مش /app مرفوض', make('?next=' + encodeURIComponent('/portal')) === '');
  t('من غير next مفيش تحويل', make('') === '');
}

// كل مسارات الدخول بتحوّل بعده
const calls = (src.match(/dzLoginNext\(\)/g) || []).length;
t('دالة + ٤ مواضع نداء على الأقل (كلمة السر · كود الإيميل · جوجل · الموجود قبل)', calls >= 5, String(calls));
t('الدخول بكود الإيميل بينادي التحويل', /await boot\(\); dzLoginNext\(\);\s+\/\/ DEF-321: الدخول بكود الإيميل/.test(src));
t('دخول الشاشة الرئيسية بينادي التحويل', /await boot\(\); dzLoginNext\(\); } catch \(e\) \{ err\.textContent = dzSilent/.test(src));
t('الدخول بجوجل بينادي التحويل', /await boot\(\); dzLoginNext\(\);\s+\/\/ DEF-321: الدخول بجوجل/.test(src));

console.log('DEF-321: ' + ok + ' pass, ' + bad + ' fail');
process.exit(bad ? 1 : 0);
