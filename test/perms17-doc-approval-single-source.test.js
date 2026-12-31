'use strict';
// test/perms17-doc-approval-single-source.test.js — ASSIGN-GATE-READS-DIFFERENT-SOURCE (٣٠ ديسمبر ٢٠٢٦)
// العيوب التلاتة:
//   أ) docscore.approve بيكتب في docscore_approvals بس، وحارس الإسناد بيقرا attachments.review.
//   ب) شاشة مراجعة مستندات السواق بترجّع ٤٠٤ لـ«التأمين» و«صورة» (المخزّن بصيغة تانية).
//   ج) canonKind بيحوّل «بطاقة / سجل تجاري» لـ«بطاقة الرقم القومي» فتكسر المطابقة.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
const Module = require('node:module');
const REG = new Set();
const _orig = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, opts) {
  try { return _orig.call(this, request, parent, isMain, opts); }
  catch (e) {
    if (parent && parent.filename && (request.startsWith('./') || request.startsWith('../'))) {
      const fake = path.resolve(path.dirname(parent.filename), request);
      if (REG.has(fake) || REG.has(fake + '.js')) return REG.has(fake) ? fake : fake + '.js';
    }
    throw e;
  }
};
const stub = (mod, exports) => { let p; try { p = require.resolve(path.join(__dirname, '..', mod)); } catch (e) { p = path.resolve(__dirname, '..', mod + '.js'); } REG.add(p); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
mem.exec("CREATE TABLE drivers (code TEXT PRIMARY KEY, name TEXT, license_exp TEXT, national_id TEXT, status TEXT, face_ref_doc TEXT, face_ref_approved TEXT)");
mem.exec("CREATE TABLE trucks (code TEXT PRIMARY KEY, head_exp TEXT, insurance_exp TEXT)");
mem.exec("CREATE TABLE attachments (id INTEGER PRIMARY KEY, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, stored TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT, expiry TEXT, created_at TEXT)");
let BUMPS = 0, AUDITS = [];
stub('db', { db: mem, getSettings: () => ({}), bump: () => { BUMPS++; }, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), now: () => new Date().toISOString() });
stub('notify', { safe: (f) => { try { f(); } catch (e) { } }, notify: () => {}, party: () => [] });

const AK = require('../attachkinds');
const DS = require('../docscore');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('— ج) تطبيع نوع المستند —');
ok(AK.canonKind('تأمين') === AK.canonKind('التأمين'), '«تأمين» = «التأمين» بعد التطبيع', [AK.canonKind('تأمين'), AK.canonKind('التأمين')]);
ok(AK.canonKind('صورة') === AK.canonKind('صورة العربية — أمامي'), '«صورة» = «صورة العربية — أمامي»', [AK.canonKind('صورة'), AK.canonKind('صورة العربية — أمامي')]);
ok(AK.canonKind('بطاقة / سجل تجاري') !== AK.canonKind('بطاقة الرقم القومي'), '«بطاقة / سجل تجاري» مش «بطاقة الرقم القومي»', [AK.canonKind('بطاقة / سجل تجاري'), AK.canonKind('بطاقة الرقم القومي')]);
ok(AK.missingDocs(['التأمين'], ['تأمين']).length === 0, 'missingDocs: مرفوع «تأمين» بيغطي مطلوب «التأمين»', AK.missingDocs(['التأمين'], ['تأمين']));
ok(AK.missingDocs(['بطاقة الرقم القومي'], ['بطاقة / سجل تجاري']).length === 1, 'missingDocs: السجل التجاري مابيغطيش الرقم القومي', AK.missingDocs(['بطاقة الرقم القومي'], ['بطاقة / سجل تجاري']));

console.log('— أ) اعتماد docscore لازم يوصل لـattachments.review (اللي الحارس بيقرا منه) —');
mem.prepare("INSERT INTO drivers(code,name,license_exp,national_id,status) VALUES('DR-1','سواق','2030-01-01','29001011234567','نشط')").run();
mem.prepare("INSERT INTO attachments(id,entity,ref_code,kind,name,stored,review) VALUES(77,'drivers','DR-1','صورة العربية — أمامي','face.jpg','s77',NULL)").run();
{
  const r = DS.approve({ entity: 'drivers', code: 'DR-1', kind: 'صورة', attachment_id: 77, by: 'admin1' });
  ok(r && r.ok === true, 'الاعتماد رجع ok', r);
  const a = mem.prepare('SELECT review, review_by FROM attachments WHERE id=77').get();
  ok(a && a.review === 'معتمد', 'attachments.review اتكتب «معتمد» (كان بيفضل NULL)', a);
  ok(a && a.review_by === 'admin1', 'review_by اتسجل');
  const appr = mem.prepare("SELECT COUNT(*) c FROM docscore_approvals WHERE entity='drivers' AND ref_code='DR-1'").get().c;
  ok(appr === 1, 'صف الاعتماد في docscore_approvals موجود كأثر تدقيق', appr);
  const face = mem.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code='DR-1' AND COALESCE(review,'')='معتمد' ORDER BY id DESC LIMIT 1").get();
  ok(face && Number(face.id) === 77, 'حارس الإسناد (نفس استعلام FACE_SQL) بيلاقي الصورة المعتمدة', face);
  ok(AUDITS.some((x) => x.a === 'doc_approved'), 'سطر تدقيق doc_approved اتكتب');
  ok(BUMPS > 0, 'D.bump اتنادى بعد الاعتماد (كاش النسبة/الحارس)');
}
console.log('— أ٢) الرفض كمان بيوصل —');
mem.prepare("INSERT INTO attachments(id,entity,ref_code,kind,name,stored,review) VALUES(78,'drivers','DR-1','التأمين','ins.pdf','s78',NULL)").run();
{
  DS.reject({ entity: 'drivers', code: 'DR-1', kind: 'التأمين', attachment_id: 78, by: 'admin1', note: 'منتهي' });
  const a = mem.prepare('SELECT review, review_note FROM attachments WHERE id=78').get();
  ok(a && a.review === 'مرفوض', 'attachments.review اتكتب «مرفوض»', a);
  const face = mem.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code='DR-1' AND COALESCE(review,'')='معتمد' AND kind='التأمين'").get();
  ok(!face, 'المرفق المرفوض مش بيعدّي حارس الاعتماد');
}
console.log('PERMS17-DOC-SINGLE-SOURCE pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
