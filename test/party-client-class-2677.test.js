'use strict';
// ============================================================================
// test/party-client-class-2677.test.js — 2677 PARTY-CLIENT-CLASS-EMPTY
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main):
//   ١) التصنيف إجباري على أي حساب حقيقي (عميل · مورد · مالك · شريك · مكتب) من أي مسار إنشاء.
//   ٢) مش إجباري على العميل المحتمل (lead) — يتطلب لما يتحول لحساب.
//   ٣) التصنيف الفاضي مايتملاش بتخمين: يتعلّم 'unknown' ويتبلّغ، ويمنع أي عملية عليها فلوس.
//   node test/party-client-class-2677.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const PC = require('../partyclass');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const throwsWith = (fn, code, label) => { try { fn(); ok(false, label, 'ما رماش خطأ'); } catch (e) { ok(e.code === code, label, e.code + ' :: ' + e.message); } };

const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, type TEXT, client_class TEXT, supplier_class TEXT, owner_class TEXT)`);
mem.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, at TEXT)`);

// ---- ١) الحساب الحقيقي من غير تصنيف = مرفوض ----
throwsWith(() => PC.checkCreate({ type: 'عميل مباشر', name: 'شركة النور' }), 'PARTY_CLASS_REQUIRED', 'عميل مباشر من غير تصنيف = مرفوض (400)');
throwsWith(() => PC.checkCreate({ type: 'مورد', name: 'ناقل' }), 'PARTY_CLASS_REQUIRED', 'مورد من غير تصنيف = مرفوض');
throwsWith(() => PC.checkCreate({ type: 'مكتب', name: 'مكتب جدة' }), 'PARTY_CLASS_REQUIRED', 'مكتب من غير تصنيف = مرفوض');
throwsWith(() => PC.checkCreate({ type: 'عميل مباشر', name: 'x', client_class: 'مؤسسة' }), 'PARTY_CLASS_INVALID', 'تصنيف مش في القايمة = مرفوض');

// ---- ٢) العميل المحتمل (lead) مايتطلبش تصنيف ----
let leadOk = true; try { PC.checkCreate({ type: 'عميل محتمل', name: 'زيارة من الفورم' }); } catch (e) { leadOk = false; }
ok(leadOk, 'العميل المحتمل (lead) بيتسجل من غير تصنيف — الفورم التسويقي مايخسّرش leads');
ok(PC.checkCreate({ type: 'عميل محتمل' }).required === false, 'والرد بيقول إن التصنيف مش مطلوب للـlead');
// لكن التحويل لحساب بيطلبه
throwsWith(() => PC.checkConversion({ type: 'عميل مباشر', name: 'من lead' }), 'PARTY_CLASS_REQUIRED', 'التحويل من lead لحساب: التصنيف بقى إجباري');

// ---- ٣) الحساب بتصنيفه بيعدي ----
let okClient = null; try { okClient = PC.checkCreate({ type: 'عميل مباشر', name: 'شركة', client_class: 'شركة' }); } catch (e) { okClient = e; }
ok(okClient && okClient.ok === true && okClient.value === 'شركة', 'عميل بتصنيف «شركة» = بيعدي');
let okSup = null; try { okSup = PC.checkCreate({ type: 'مورد', name: 'ناقل', supplier_class: 'عام' }); } catch (e) { okSup = e; }
ok(okSup && okSup.ok === true, 'مورد بتصنيف «عام» = بيعدي');

// ---- ٤) الفاضي = unknown، ومش تخمين ----
mem.exec(`INSERT INTO parties(code,name,type) VALUES('C-1','عميل قديم','عميل مباشر')`);
mem.exec(`INSERT INTO parties(code,name,type,client_class) VALUES('C-2','عميل مصنّف','عميل مباشر','شركة')`);
mem.exec(`INSERT INTO parties(code,name,type) VALUES('L-1','lead قديم','عميل محتمل')`);
mem.exec(`INSERT INTO parties(code,name,type) VALUES('S-1','مورد قديم','مورد')`);
ok(PC.of(mem.prepare("SELECT * FROM parties WHERE code='C-1'").get()) === 'unknown', 'التصنيف الفاضي = unknown (مش «فرد» ولا أي تخمين)');
ok(PC.isKnown(mem.prepare("SELECT * FROM parties WHERE code='C-2'").get()) === true, 'التصنيف الموجود = معروف');

// ---- ٥) التقرير بيعدّ الحسابات الحقيقية بس ----
const rep = PC.report(mem);
ok(rep.total_accounts === 3, 'التقرير بيعد الحسابات الحقيقية بس (C-1 · C-2 · S-1) — الـlead مش منهم', rep.total_accounts);
ok(rep.unknown === 2, 'ومنين تصنيفهم فاضي (C-1 · S-1)', rep.unknown);
ok(rep.rows.every((r) => r.code !== 'L-1'), 'الـlead مش في قايمة الناقص');

// ---- ٦) عمليات الفلوس ممنوعة على unknown ----
const b1 = PC.moneyBlock(mem.prepare("SELECT * FROM parties WHERE code='C-1'").get());
ok(b1.ok === false && b1.reason === 'PARTY_CLASS_UNKNOWN', 'ديبوزيت/فاتورة على طرف تصنيفه unknown = ممنوع', b1.reason);
ok(/غير محدد/.test(b1.message) && /ديبوزيت|فاتورة/.test(b1.message), 'والرسالة بتقول السبب والخطوة الجاية');
ok(PC.moneyBlock(mem.prepare("SELECT * FROM parties WHERE code='C-2'").get()).ok === true, 'طرف مصنّف = الفلوس بتعدي');
ok(PC.moneyBlock(mem.prepare("SELECT * FROM parties WHERE code='L-1'").get()).ok === true, 'الـlead مش حساب فمش بيتقفل على تصنيف');

// ---- ٧) التعلّم: بيمس الحسابات الفاضية بس، ومش بيلمس lead ولا تصنيف موجود ----
const mk = PC.markUnknown(mem, 'system');
ok(mk.marked === 2, 'اتعلّم اتنين unknown', mk.marked);
ok(mem.prepare("SELECT client_class c FROM parties WHERE code='C-1'").get().c === 'unknown', 'C-1 بقى unknown');
ok(mem.prepare("SELECT supplier_class c FROM parties WHERE code='S-1'").get().c === 'unknown', 'S-1 اتعلّم على حقل المورد');
ok(mem.prepare("SELECT client_class c FROM parties WHERE code='C-2'").get().c === 'شركة', 'التصنيف الموجود ماتغيّرش');
ok(mem.prepare("SELECT client_class c FROM parties WHERE code='L-1'").get().c === null, 'الـlead ماتلمسش خالص');
const rep2 = PC.report(mem);
ok(rep2.unmarked === 0, 'بعد التعلّم: مفيش «فاضي» — كله متعلّم unknown', rep2.unmarked);
ok(rep2.unknown === 2, 'ولسه بيتعدّوا «غير محددين» في التقرير لحد ما حد يحددهم', rep2.unknown);
const b2 = PC.moneyBlock(mem.prepare("SELECT * FROM parties WHERE code='C-1'").get());
ok(b2.ok === false, 'ولسه ممنوع على الفلوس لحد ما حد يحدده — التعلّم مش تحديد');
ok(mem.prepare("SELECT COUNT(*) n FROM audit WHERE action='party_class_marked_unknown'").get().n === 1, 'التعلّم متسجل في التدقيق');


// ---- ٨) التوصيل: مسار إنشاء الأطراف في server.js بيعدّي على الحارس ----
const fs = require('node:fs'), path = require('node:path');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const gi = SRV.indexOf("if (e === 'parties') require('./partyclass').checkCreate(out);");
const ii = SRV.indexOf('const code = D.tx(() => { if (ntl) out.trailer = D.insert');
ok(gi > 0, 'server.js بينادي partyclass.checkCreate على إنشاء الطرف');
ok(gi > 0 && ii > 0 && gi < ii, 'والنداء قبل الـD.insert نفسه (مش بعده)');
ok(/if \(e === 'parties'\) require\('\.\/partyclass'\)\.checkCreate\(out\);/.test(SRV), 'الشرط على جدول parties بس — مش كل الجداول');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
