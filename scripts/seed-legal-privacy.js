'use strict';
/*
  seed-legal-privacy.js — يثبّت سياسة الخصوصية كنسخة موثقة في النظام (بند ٤٩٦).
  القرار (محمد، ١٨ ديسمبر): النسخة الحالية المنشورة في public/privacy.html هي المعتمدة — مش استبدال ومش مسودة جديدة.

  الأوضاع:
    (بدون فلاج)  يقرا الحالة الحالية ويطبعها فقط — **ما بيكتبش حاجة**
    --draft      يعمل مسودة في legal_docs (kind=privacy · audience=all · required=1) من النص المستخرج
    --publish    ينشر آخر مسودة: القديم المنشور يبقى superseded، والمسودة تبقى published بتاريخ نفاذ

  الافتراضي (بدون أي فلاج) = قراءة بس. مفيش كتابة من غير فلاج صريح.
*/
const fs = require('fs');
const path = require('path');
const root = process.argv[2] || '.';
const mode = process.argv.includes('--publish') ? 'publish' : process.argv.includes('--draft') ? 'draft' : 'check';
const at = (f) => path.join(root, f);

const D = require(path.resolve(root, 'db.js'));
const now = new Date().toISOString();
const rows = () => D.db.prepare("SELECT id,version,status,required,length(body) AS n,created_at,published_at FROM legal_docs WHERE kind='privacy' AND audience='all' ORDER BY version DESC").all();

if (mode === 'check') {
  const r = rows();
  if (!r.length) { console.log('مفيش أي نسخة سياسة خصوصية في legal_docs (kind=privacy · audience=all).'); }
  else { console.log('نسخ سياسة الخصوصية:'); for (const x of r) console.log('  id ' + x.id + ' · نسخة ' + x.version + ' · ' + x.status + ' · إجباري ' + x.required + ' · ' + x.n + ' حرف · اتنشرت ' + (x.published_at || '—')); }
  const pub = r.find((x) => x.status === 'published');
  console.log(pub ? ('\nالمنشور الحالي: نسخة ' + pub.version + ' (id ' + pub.id + ')') : '\nمفيش نسخة منشورة.');
  process.exit(0);
}

const body = fs.readFileSync(at('legal/privacy-policy.md'), 'utf8');
if (body.length < 2000) { console.error('النص قصير أو مش مقروء — وقفت.'); process.exit(2); }

if (mode === 'draft') {
  const maxV = (D.db.prepare("SELECT MAX(version) m FROM legal_docs WHERE kind='privacy' AND audience='all'").get().m || 0);
  const same = D.db.prepare("SELECT id FROM legal_docs WHERE kind='privacy' AND audience='all' AND status='draft' AND body=?").get(body);
  if (same) { console.log('فيه مسودة مطابقة للنص ده بالفعل (id ' + same.id + ') — مفيش تكرار.'); process.exit(0); }
  const v = maxV + 1;
  const id = D.db.prepare("INSERT INTO legal_docs(kind,audience,version,title,body,status,required,note,created_by,created_at) VALUES('privacy','all',?,?,?,'draft',1,?,?,?)")
    .run(v, 'سياسة الخصوصية', body, 'النسخة الموثقة من public/privacy.html — تثبيت بقرار محمد ١٨ ديسمبر', 'seed-legal-privacy', now).lastInsertRowid;
  console.log('اتعملت مسودة نسخة ' + v + ' (id ' + id + ') · إجباري · مفيش نشر.');
  process.exit(0);
}

if (mode === 'publish') {
  const d = D.db.prepare("SELECT * FROM legal_docs WHERE kind='privacy' AND audience='all' AND status='draft' ORDER BY version DESC LIMIT 1").get();
  if (!d) { console.error('مفيش مسودة تنشر — شغّل --draft الأول.'); process.exit(3); }
  const old = D.db.prepare("SELECT id,version FROM legal_docs WHERE kind='privacy' AND audience='all' AND status='published'").all();
  D.tx(() => {
    D.db.prepare("UPDATE legal_docs SET status='superseded' WHERE kind='privacy' AND audience='all' AND status='published'").run();
    D.db.prepare("UPDATE legal_docs SET status='published', published_at=? WHERE id=?").run(now, d.id);
  });
  D.audit('seed-legal-privacy', 'legal_publish', 'legal_docs', String(d.id), { kind: 'privacy', audience: 'all', version: d.version, superseded: old.map((x) => x.version) });
  console.log('اتنشرت نسخة ' + d.version + ' (id ' + d.id + ') بتاريخ نفاذ ' + now + ' · القديم بقى superseded: ' + (old.length ? old.map((x) => 'v' + x.version).join(', ') : 'مفيش'));
  process.exit(0);
}
