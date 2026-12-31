// UI-SITE-SERVICES-001: عنوان كارت الخدمة يطابق اللي الرابط بيودي عليه
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const f = path.join(__dirname, '..', 'public', 'ar', 'services', 'index.html');
const s = fs.readFileSync(f, 'utf8');
const cards = [...s.matchAll(/href="(\/ar\/(?:services|cargo)\/[a-z-]+)"[^>]*>([^<]{1,60})<\/a>/g)].map(m => ({ href: m[1], label: m[2].trim() }));
ok(cards.length > 0, 'لقيت كروت الخدمات: ' + cards.length);
const sf = cards.filter(c => c.href === '/ar/services/smart-freight');
ok(sf.length > 0, 'كارت smart-freight موجود');
ok(sf.every(c => c.label.includes('الشحن الذكي')), 'الكارت مكتوب عليه «الشحن الذكي»' + (sf[0] ? ' (الموجود: ' + sf[0].label + ')' : ''));
ok(!sf.some(c => c.label.includes('البضائع العامة')), 'ما بقاش مكتوب «البضائع العامة» على رابط الشحن الذكي');
const mismatched = cards.filter(c => c.href === '/ar/services/smart-freight' && !c.label.includes('ذكي'));
ok(mismatched.length === 0, 'مفيش كارت عنوانه ما يطابقش الرابط');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
