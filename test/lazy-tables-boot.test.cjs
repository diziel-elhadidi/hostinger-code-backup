'use strict';
// needs: empty-db
// LAZY-TABLES-SILENT-EMPTY — «٣٩ من ٤٣ جدول بيتعملوا كسول، ولحد ما شاشتهم تتفتح بترجع فاضية في صمت».
// العيب الحقيقي: الجداول اللي بتتعمل في ensure() بتاعة وحداتها مش موجودة عند الإقلاع خالص،
// فأي قراءة عليها قبل أول فتح للشاشة بترجع فاضي — ودفتر اليومية بيرجع ناقص في صمت.
// الإصلاح: schema-lazy.sql بتتعمل مع schema.sql عند الإقلاع (schemaboot.createMissingTables).
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('lazytables');
const t = H.harness();
const have = () => new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => String(r.name)));

console.log('== جداول schema-lazy بعد الإقلاع ==');
const lazySql = fs.readFileSync(path.join(__dirname, '..', 'schema-lazy.sql'), 'utf8');
const lazyNames = [...lazySql.matchAll(/CREATE TABLE IF NOT EXISTS\s+"?([A-Za-z0-9_]+)"?/g)].map((m) => m[1]);
const missingLazy = lazyNames.filter((n) => !have().has(n));
t.ok(lazyNames.length > 0, 'schema-lazy.sql فيها جداول (' + lazyNames.length + ')');
t.ok(missingLazy.length === 0, 'كل جداول schema-lazy موجودة بعد الإقلاع', missingLazy.slice(0, 8).join(','));

console.log('== مفيش جدول معلَن في وحدة ولسه غايب ==');
const re = /CREATE TABLE IF NOT EXISTS\s+"?([A-Za-z0-9_]+)"?/g;
const declared = new Map();
for (const f of fs.readdirSync(path.join(__dirname, '..')).filter((x) => x.endsWith('.js'))) {
  const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  let m; while ((m = re.exec(s))) if (!declared.has(m[1])) declared.set(m[1], f);
}
const haveNow = have();
const stillMissing = [...declared.keys()].filter((n) => !haveNow.has(n));
t.ok(stillMissing.length === 0, 'كل جدول بتعلنه وحدة موجود بعد الإقلاع (' + declared.size + ' جدول)', stillMissing.slice(0, 10).map((n) => n + '<-' + declared.get(n)).join(','));

console.log('== دفتر اليومية مش شايف جدول غايب ==');
const J = require('../journal');
try { J.build(); } catch (e) { t.ok(false, 'journal.build() مايقعش', e && e.message); }
const jm = (J.missingLedger ? J.missingLedger() : []) || [];
t.ok(jm.length === 0, 'الدفتر مابلّغش عن أي جدول غايب', jm.join(','));

t.done();
