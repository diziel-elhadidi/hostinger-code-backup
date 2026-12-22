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
ok(/dir',\s*'auto'/.test(SHARED) && /unicodeBidi\s*=\s*'isolate'/.test(SHARED), 'dzUser بيعزل اتجاه النص (dir=auto + isolate)');
ok(/dzUser\(r\.plate\)/.test(SRC), 'اللوحة بتتعرض بـdzUser (عزل اتجاهي) — PLATE-BIDI-ORDER');

// ---------- السقّاطة ----------
// قيمة بيانات (a.b أو a.b.c) كطفل نص مباشر في h() — بتمر على tr()
const PAT = /h\('(td|th|b|span|div|small|option|a)'[^)]*?,\s*([a-z_$][\w$]*(?:\.[\w$]+)+)\s*\)/g;
const hits = [];
SRC.split('\n').forEach((l, i) => { let m; PAT.lastIndex = 0; while ((m = PAT.exec(l))) hits.push({ line: i + 1, tag: m[1], field: m[2] }); });
const BASELINE = 692;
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

console.log('\nuj-user-text-render: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
