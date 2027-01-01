'use strict';
// ============================================================================
// DOC-TOKEN-SCOPE — نطاق توكن الوكيل على /api/docs-api (search · list · doc)
//   البند كان «قيد التحقق»: لو `tokenScope` مش بيتطبّق فعليًا على البحث، يبقى أي توكن بيشوف كل الأقسام
//   = تسريب صلاحيات. الفحص هنا بيقيس السلوك على المسار نفسه، مش وجود السطر في الكود.
//   node test/DOC-TOKEN-SCOPE.test.js
// ============================================================================
const H = require('./_evharness').boot('doctokenscope');
const crypto = require('node:crypto');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 240) : '')); } };

const secs = H.db.prepare('SELECT key FROM document_sections ORDER BY sort, key LIMIT 2').all().map((r) => String(r.key));
ok(secs.length === 2, '٠) فيه قسمين في المستودع', secs);
const [A, B] = secs;

const mkDoc = (name, section) => Number(H.db.prepare("INSERT INTO documents(code,name,section,stored,deleted_at,uploaded_at) VALUES(?,?,?,?,NULL,?)")
  .run('DOC-' + Math.random().toString(36).slice(2, 8), name, section, '/tmp/qa-doc.pdf', '2027-01-01').lastInsertRowid);
const docA = mkDoc('مستند قسم أ', A);
const docB = mkDoc('مستند قسم ب', B);

const rawTok = 'dztok-' + crypto.randomBytes(12).toString('hex');
H.db.prepare('INSERT INTO docstore_tokens(name,prefix,hash,sections,created_at) VALUES(?,?,?,?,?)')
  .run('وكيل قسم أ', rawTok.slice(0, 12), crypto.createHash('sha256').update(rawTok).digest('hex'), A, '2027-01-01');

const auth = { authorization: 'Bearer ' + rawTok };

(async () => {
  // ١) ping: النطاق اللي التوكن بيعلنه
  let r = await H.call('GET', '/api/docs-api/ping', { headers: auth });
  ok(r.status === 200, '١) التوكن بيدخل', r.status);
  const sc = (r.json && r.json.sections) || [];
  ok(sc.length === 1 && sc[0] === A, '١) النطاق قسم واحد بس (مش all)', sc);

  // ٢) البحث: صفوف القسم التاني مش بتظهر
  r = await H.call('GET', '/api/docs-api/search?q=', { headers: auth });
  ok(r.status === 200, '٢) البحث شغال', r.status);
  const rows = (r.json && r.json.rows) || [];
  const ids = rows.map((x) => Number(x.id));
  ok(ids.includes(docA), '٢) مستند قسمه ظاهر', ids);
  ok(!ids.includes(docB), '٢) مستند قسم تاني مش ظاهر', ids);
  const secKeys = (((r.json && r.json.sections) || []).map((x) => (typeof x === 'string' ? x : (x && (x.key || x.section)))));
  ok(secKeys.length === 0 || secKeys.every((s) => s === A), '٢) قايمة الأقسام في الرد نطاقها قسم واحد', r.json && r.json.sections);

  // ٣) طلب المستند مباشرة بالـid: ٤٠٣ برّه النطاق
  r = await H.call('GET', '/api/docs-api/doc/' + docB, { headers: auth });
  ok(r.status === 403, '٣) مستند برّه النطاق ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 100));
  r = await H.call('GET', '/api/docs-api/doc/' + docA, { headers: auth });
  ok(r.status === 200, '٣) مستند جوّه النطاق ⇒ ٢٠٠', r.status);

  // ٤) توكن sections='all' بيشوف الاتنين
  const rawAll = 'dztok-' + crypto.randomBytes(12).toString('hex');
  H.db.prepare('INSERT INTO docstore_tokens(name,prefix,hash,sections,created_at) VALUES(?,?,?,?,?)')
    .run('وكيل كل الأقسام', rawAll.slice(0, 12), crypto.createHash('sha256').update(rawAll).digest('hex'), 'all', '2027-01-01');
  r = await H.call('GET', '/api/docs-api/search?q=', { headers: { authorization: 'Bearer ' + rawAll } });
  const idsAll = (((r.json && r.json.rows) || []).map((x) => Number(x.id)));
  ok(idsAll.includes(docA) && idsAll.includes(docB), '٤) توكن all بيشوف كل الأقسام', idsAll);

  // ٥) توكن ملغي / غلط ⇒ ٤٠١
  H.db.prepare("UPDATE docstore_tokens SET revoked_at='2027-01-01' WHERE prefix=?").run(rawTok.slice(0, 12));
  r = await H.call('GET', '/api/docs-api/search?q=', { headers: auth });
  ok(r.status === 401, '٥) توكن ملغي ⇒ ٤٠١', r.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
