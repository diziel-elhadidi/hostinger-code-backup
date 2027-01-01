'use strict';
// CLIENT-DOCS-GATE-PARTIAL — شاشة الرفع (C-CLIENT-DOCS-GATE-PARTIAL · docreqs.js:9)
// قرار محمد ٢٤ ديسمبر (M-186 · M-219): فرد = بطاقة شخصية بس · شركة = سجل تجاري + بطاقة ضريبية + بطاقة المسؤول.
// الشاشة (public/app.js) بتفلتر أنواع المستندات بـ t.party حسب party_kind اللي docs.js بيرجّعه من docreqs.
// قبل الإصلاح: البوابة (idverify) بتطلب بطاقة المسؤول من الشركة، والشاشة مابتعرضهاش ليها ⇒ الشركة ماتقدرش ترفعها.
const fs = require('node:fs'); const path = require('node:path');
const DQ = require('../docreqs');
const IV = require('../idverify');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// نفس فلتر الشاشة بالحرف (public/app.js — _kindsAll.filter ... t.party.includes(d.party_kind))
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/t\.party\.includes\(d\.party_kind\)/.test(APP), '٠) الشاشة بتفلتر بـ party (الفلتر اللي التيست بيقلده لسه موجود)');
const shown = (kind) => DQ.TYPES.filter((t) => !kind || !Array.isArray(t.party) || !t.party.length || t.party.includes(kind)).map((t) => t.ar);

const co = shown('company'), ind = shown('individual');
ok(co.includes('السجل التجاري') && co.includes('البطاقة الضريبية'), '١) الشركة شايفة السجل والضريبية', co);
ok(co.includes('بطاقة الرقم القومي للمسؤول'), '٢) الشركة شايفة بطاقة المسؤول في الشاشة', co);
ok(ind.includes('بطاقة الرقم القومي للمسؤول') && !ind.includes('السجل التجاري') && !ind.includes('البطاقة الضريبية'), '٣) الفرد شايف البطاقة بس (من غير سجل وضريبية)', ind);

const reqCo = DQ.requiredFor('شركة'), reqInd = DQ.requiredFor('فرد');
ok(reqCo.length === 3, '٤) المطلوب من الشركة تلاتة', reqCo);
ok(reqInd.length === 1 && DQ.typeOf(reqInd[0]).key === 'national_id', '٥) المطلوب من الفرد البطاقة بس', reqInd);

// الشاشة والبوابة نفس القايمة: كل اللي البوابة بتطلبه الشاشة بتعرضه
const keyOf = (ar) => (DQ.typeOf(ar) || {}).key;
const gateKeys = (cls) => IV.requirements('client', cls).map((n) => n === IV.NID ? 'national_id' : n === IV.CR ? 'commercial_register' : n === IV.TAX ? 'tax_card' : String(n));
const screenKeys = (kind) => shown(kind).map(keyOf);
ok(gateKeys('شركة').every((k) => screenKeys('company').includes(k)), '٦) كل اللي البوابة بتطلبه من الشركة ظاهر في شاشتها', { gate: gateKeys('شركة'), screen: screenKeys('company') });
ok(gateKeys('فرد').every((k) => screenKeys('individual').includes(k)), '٧) كل اللي البوابة بتطلبه من الفرد ظاهر في شاشته', { gate: gateKeys('فرد'), screen: screenKeys('individual') });

console.log('\nclient-docs-gate-partial-screen: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
