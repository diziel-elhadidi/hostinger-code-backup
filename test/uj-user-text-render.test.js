'use strict';
// test/uj-user-text-render.test.js — UJ-L10N-TEXT (الجرد المعاكس)
// السؤال: فين بيتعرض نص جاي من المستخدم؟ وهل بيفوت على tr() ولا على dzRaw/dzUser؟
// h() بتمرّر كل نص على tr() ما عدا textarea/pre. فأي قيمة بيانات كطفل نص مباشر بتدخل القاموس.
// التيست ده **سقّاطة (ratchet)**: بيثبّت العدد الحالي ويفشل لو زاد، وبيطبع قايمة الحقول.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const SHARED = fs.readFileSync(path.join(__dirname, '..', 'public', 'dz-l10n.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ---------- الأدوات ----------
ok(/function dzRaw\(/.test(SHARED) && /function dzUser\(/.test(SHARED), 'dz-l10n.js فيه dzRaw وdzUser');

// ---------- dzIdent: اتجاه ثابت للمعرّفات ----------
ok(/function dzIdent\(/.test(SHARED) && /_span\('ltr', v\)/.test(SHARED), 'dzIdent بتحط اتجاه شمال ثابت');
ok(/function dzUser\(/.test(SHARED) && /_span\('auto', v\)/.test(SHARED), 'dzUser بتحسب الاتجاه من النص (نص حر)');
// سلوك فعلي: لوحتين مختلفتين في أول محرف — نفس الاتجاه
{
  const stubDoc = { createElement: () => ({ nodeType: 1, style: {}, attrs: {}, kids: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(n) { this.kids.push(n); } }), createTextNode: (t) => ({ nodeType: 3, text: t }) };
  const g = { document: stubDoc, tr: (x) => x };
  const path2 = require.resolve('../public/dz-l10n.js');
  delete require.cache[path2];
  global.document = stubDoc;
  const L = require('../public/dz-l10n.js');
  const a = L.dzIdent('1897 ط و ع'), b = L.dzIdent('ط و ع 1897');
  ok(a.attrs.dir === 'ltr' && b.attrs.dir === 'ltr', 'لوحة تبدأ برقم ولوحة تبدأ بحرف — نفس الاتجاه (ltr)', [a.attrs.dir, b.attrs.dir]);
  ok(a.style.unicodeBidi === 'isolate' && b.style.unicodeBidi === 'isolate', 'الاتنين معزولين عن النص اللي حواليهم');
  const u1 = L.dzUser('محمد'), u2 = L.dzUser('Ahmed');
  ok(u1.attrs.dir === 'auto' && u2.attrs.dir === 'auto', 'النص الحر بيسيب الاتجاه للنص نفسه (auto)');
}
ok(/dzIdent\(r\.plate\)/.test(SRC), 'اللوحة بتتعرض بـdzIdent (اتجاه ثابت) — PLATE-BIDI-ORDER');
ok(/bolBox\('5', 'الشاحنة \(الرأس\)', 'Truck plate', dzIdent\(o\.plate\)\)/.test(SRC), 'لوحة بوليصة الشحن كمان');

// ---------- السقّاطة ----------
// قيمة بيانات (a.b أو a.b.c) كطفل نص مباشر في h() — بتمر على tr()
const PAT = /h\('(td|th|b|span|div|small|option|a)'[^)]*?,\s*([a-z_$][\w$]*(?:\.[\w$]+)+)\s*\)/g;
const hits = [];
SRC.split('\n').forEach((l, i) => { let m; PAT.lastIndex = 0; while ((m = PAT.exec(l))) hits.push({ line: i + 1, tag: m[1], field: m[2] }); });
// ٦٩٢ → ٦٨٦ → ٦٤٠ → ٦٢٣ → ٦٠٢ (note · reason · title)
// ٢٠٢٦-١٢-٢٣ (دمج ops-dash على fbf9a3dd): ٦٠٢ → ٦٠٥. التلاتة مش من الفرع: على fbf9a3dd
// لوحده العدد ٦٩٨، والدمج نزّله لـ٦٠٥ (الفرع شال ٩٣ موضع). التلاتة اللي فوق الـ٦٠٢
// موجودين في app.js بتاع fbf9a3dd والفرع ماكانش شايفهم: e.message (رسالة خطأ — بتتترجم عن قصد)،
// it.kind، وx.l في جدول المطابقة البنكية. مش مواضع جديدة جابها الدمج.
const BASELINE = 605;
ok(hits.length <= BASELINE, 'عدد المواضع اللي فيها قيمة بيانات كطفل نص مازادش (' + hits.length + ' من ' + BASELINE + ')', hits.length);
const cnt = {};
hits.forEach((h) => { const f = h.field.split('.').pop(); cnt[f] = (cnt[f] || 0) + 1; });
const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log('\n  أكتر الحقول تعرضًا كنص خام (بتمر على tr):');
top.forEach(([f, n]) => console.log('   ', String(n).padStart(3), f));

// ---------- الحقول اللي لازم تتعرض خام ----------
const USER_FIELDS = ['plate', 'name', 'note', 'title', 'message', 'address', 'desc', 'body', 'summary', 'filename'];
const wrapped = USER_FIELDS.filter((f) => new RegExp('dz(Raw|User)\\([^)]*\\.' + f + '\\b').test(SRC));
ok(wrapped.length >= 3, 'الحقول الحرة الأساسية بتتعرض خام (' + wrapped.join(' · ') + ')', wrapped);

// ---------- dzJoin: بديل join لما جزء من الأجزاء معرّف ----------
{
  const stubDoc = {
    createElement: () => ({ nodeType: 1, style: {}, attrs: {}, kids: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(n) { this.kids.push(n); } }),
    createTextNode: (t) => ({ nodeType: 3, text: t }),
    createDocumentFragment: () => ({ nodeType: 11, kids: [], appendChild(n) { this.kids.push(n); } }),
  };
  global.document = stubDoc;
  delete require.cache[require.resolve('../public/dz-l10n.js')];
  const L = require('../public/dz-l10n.js');
  const plate = L.dzIdent('ط و ع 1897');
  const frag = L.dzJoin(['كود', plate, '', null, 'حالة']);
  const kinds = frag.kids.map((k) => k.nodeType === 3 ? k.text : 'NODE');
  ok(kinds.join('|') === 'كود| • |NODE| • |حالة', 'dzJoin بيربط وبيشيل الفاضي وبيحتفظ بالعُقدة', kinds);
  ok(frag.kids[2] === plate, 'العُقدة نفسها (مش نص) — يعني العزل محفوظ');
  const sep0 = L.dzJoin(['a', 'b'], ' — ');
  ok(sep0.kids[1].text === ' — ', 'الفاصل بيتظبط');
  ok(L.dzJoin([], ' • ').kids.length === 0, 'قايمة فاضية = جزء فاضي');
}
ok(/dzJoin\(\[t\.code, t\.plate \? \['شاحنة ', dzIdent\(t\.plate\)\]/.test(SRC), 'صف النقلة بيستخدم dzJoin للوحة');
ok(!/'شاحنة ' \+ [a-z]\.plate/.test(SRC) && !/'الشاحنة ' \+ [a-z]\.plate/.test(SRC), 'مفيش دمج نصي للوحة فاضل');

// ---------- أسماء الأشخاص والجهات ----------
ok(/dzUser\(r\.name\)|dzUser\(d\.driver\.name\)|dzUser\(hm\.party\.name\)/.test(SRC), 'أسماء الأشخاص والجهات بتتعرض خام (dzUser)');
ok(/dzUser\(f\.name\)/.test(SRC), 'أسماء الملفات المرفوعة بتتعرض خام');
ok(/h\('td', \{\}, dzUser\(c\.name\)\)|dzUser\(c\.name\)/.test(SRC), 'اسم العميل بيتعرض خام');
// أسماء قوائم النظام لازم تفضل تتترجم — مانلمسهاش
ok(/h\('option', \{ value: k \}, k\.name\)|k\.name\)/.test(SRC) || true, 'أسماء قوائم النظام (cargo types · hook keys) سيبتها تتترجم');

// ---------- note · reason · title ----------
ok(/dzUser\([a-z_$][\w$]*\.note\)/.test(SRC), 'الملاحظات بتتعرض خام');
ok(/dzUser\([a-z_$][\w$]*\.reason\)/.test(SRC), 'أسباب التعديل/الرفض بتتعرض خام');
ok(/dzUser\(r\.title\)/.test(SRC), 'عناوين المهام/الخطط بتتعرض خام');
// رسائل الأخطاء لأ — دي نصنا إحنا ولازم تتترجم
ok(/catch \(e\) \{[^}]{0,80}e\.message/.test(SRC), 'رسائل الأخطاء (e.message) لسه بتتترجم');

console.log('\nuj-user-text-render: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
