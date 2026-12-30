'use strict';
// TIER-ARABIC-VS-LATIN — tier = 'أ' عربي مقابل 'A' لاتيني في RANK: التطبيع عند المقارنة.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'keyaccounts.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok TIER-ARABIC-VS-LATIN: ' + l); } else { fail++; console.log('x TIER-ARABIC-VS-LATIN: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const iA = SRC.indexOf('const TIER_ALIASES = {');
const iB = SRC.indexOf('\n}', SRC.indexOf('function normTier(t) {')) + 2;
ok('دالة normTier موجودة', iA > 0 && iB > iA);
let normTier = null;
if (iA > 0) { try { normTier = new Function(SRC.slice(iA, iB) + '\nreturn normTier;')(); } catch (e) { normTier = null; } }
if (normTier) {
  ok("'أ' = 'A'", normTier('أ') === 'A', normTier('أ'));
  ok("'ا' = 'A'", normTier('ا') === 'A', normTier('ا'));
  ok("'a' = 'A'", normTier('a') === 'A', normTier('a'));
  ok('فاضي = null', normTier('') === null && normTier(null) === null);
  ok('تصنيف غريب مابيتحولش لغلط', normTier('Z') === 'Z', normTier('Z'));
  const RANK = { A: 1, B: 2, C: 3 };
  ok('الرتبة واحدة للعربي واللاتيني', RANK[normTier('أ')] === RANK[normTier('A')] && RANK[normTier('أ')] === 1);
}
ok('المقارنة بتستعمل normTier (مش tier خام)', (SRC.match(/normTier\(/g) || []).length >= 2, (SRC.match(/normTier\(/g) || []).length);
ok('TIER-ARABIC-VS-LATIN معلّم في موضع المقارنة', /TIER-ARABIC-VS-LATIN/.test(SRC));
ok('ترتيب الأولوية بيمر على priorityRank', /function priorityRank/.test(SRC));
console.log('g3a-TIER-ARABIC-VS-LATIN: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
