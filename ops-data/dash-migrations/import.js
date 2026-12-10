'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const crypto = require('node:crypto');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = ['db', 'reg', 'std', 'gap', 'schema'];
for (const k of need) if (!args[k]) { console.error('missing --' + k); process.exit(2); }

const STATUS = ['شغال', 'مفتوح', 'موقوف على طرف خارجي', 'موقوف على قرار محمد', 'خلص'];
const OWNERS = ['المالك', 'وكيل التطبيق', 'وكيل النشر والتشغيل', 'غرفة العمليات', 'وكيل التوثيق والمعايير', 'وكيل القانون والعقود', 'وكيل الأمن والجهات الخارجية'];
const STD_KNOWN = ['q', 'i', 'p', 'd', 't', 'n'];
const STD_UNDEF = ['ق'];

const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const reg = load(args.reg), std = load(args.std), gap = load(args.gap);

function abort(msg) { console.error('ABORT: ' + msg); process.exit(3); }

if (reg.row_count !== 594 || reg.rows.length !== 594) abort('register row_count ' + reg.rows.length);
if (std.row_count !== 6 || std.rows.length !== 6) abort('standards row_count ' + std.rows.length);
if (gap.row_count !== 12 || gap.rows.length !== 12) abort('gaps row_count ' + gap.rows.length);

const badStatus = reg.rows.filter(r => !STATUS.includes(String(r.F || '').trim()));
if (badStatus.length) abort('unknown status x' + badStatus.length + ' e.g. ' + badStatus[0].A + '=' + badStatus[0].F);
const badOwner = reg.rows.filter(r => !OWNERS.includes(String(r.I || '').trim()));
if (badOwner.length) abort('unknown owner x' + badOwner.length + ' e.g. ' + badOwner[0].A + '=' + badOwner[0].I);
const codes = reg.rows.map(r => String(r.A || '').trim());
if (new Set(codes).size !== codes.length) abort('duplicate item codes');
const badStd = reg.rows.filter(r => { const c = String(r.L || '').trim(); return c !== '' && !STD_KNOWN.includes(c) && !STD_UNDEF.includes(c); });
if (badStd.length) abort('undefined standard code x' + badStd.length + ' e.g. ' + badStd[0].A + '=' + badStd[0].L);

const gapCodes = gap.rows.map(r => String(r.A || '').trim());
if (new Set(gapCodes).size !== 12) abort('duplicate gap codes');
const gapNorm = gapCodes.map(c => { const m = /^GAP-0*(\d+)$/.exec(c); return m ? 'GAP-' + String(m[1]).padStart(3, '0') : null; });
if (gapNorm.some(x => !x)) abort('gap code not in GAP-NN shape: ' + gapCodes.join(','));

const db = new DatabaseSync(args.db);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
db.exec(fs.readFileSync(args.schema, 'utf8'));

const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
db.exec('BEGIN IMMEDIATE');
try {
  db.prepare("INSERT INTO dash_ctx (id, actor) VALUES (1, 'import') ON CONFLICT(id) DO UPDATE SET actor='import'").run();

  const si = db.prepare('INSERT OR REPLACE INTO dash_standards (code,name,version,url,note,sort) VALUES (?,?,?,?,?,?)');
  std.rows.forEach((r, i) => si.run(String(r.A || '').trim(), String(r.B || '').trim(), String(r.C || '').trim(), String(r.D || '').trim(), String(r.F || '').trim(), i));

  const gi = db.prepare('INSERT OR REPLACE INTO dash_gaps (code,gap,prover,evidence,note) VALUES (?,?,?,?,?)');
  gap.rows.forEach((r, i) => gi.run(gapNorm[i], String(r.B || '').trim(), String(r.C || '').trim(), String(r.D || '').trim(), String(r.E || '').trim()));

  const ii = db.prepare(`INSERT INTO dash_items
    (code,title,section,status,owner,evidence_url,evidence_opened,standard_code,source_note,needed,due_date,is_external,last_update,legacy_no_review,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const ext = (v) => { const s = String(v == null ? '' : v).trim(); return (s === '1' || s === '1.0') ? 1 : 0; };
  for (const r of reg.rows) {
    const status = String(r.F || '').trim();
    ii.run(
      String(r.A || '').trim(), String(r.B || '').trim(), String(r.D || '').trim(), status,
      String(r.I || '').trim(), String(r.G || '').trim(), String(r.H || '').trim(),
      String(r.L || '').trim(), String(r.M || '').trim(), String(r.O || '').trim(), String(r.P || '').trim(),
      ext(r.N), String(r.K || '').trim(), status === 'خلص' ? 1 : 0, now, now);
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  abort('transaction rolled back: ' + e.message);
}

const q = (s) => db.prepare(s).all();
const report = {
  db: args.db,
  files: { reg: { file: args.reg, md5: md5(args.reg), rows: reg.row_count, sha256_of_cells: reg.sha256_of_cells }, std: { file: args.std, md5: md5(args.std), rows: std.row_count }, gap: { file: args.gap, md5: md5(args.gap), rows: gap.row_count } },
  counts: {
    items: q('select count(*) c from dash_items')[0].c,
    standards: q('select count(*) c from dash_standards')[0].c,
    gaps: q('select count(*) c from dash_gaps')[0].c,
    events: q('select count(*) c from dash_events')[0].c
  },
  by_status: q('select status, count(*) c from dash_items group by status order by c desc'),
  by_owner: q('select owner, count(*) c from dash_items group by owner order by c desc'),
  external: q('select count(*) c from dash_items where is_external=1')[0].c,
  has_link: q('select count(*) c from dash_items where has_link=1')[0].c,
  no_link: q('select count(*) c from dash_items where has_link=0')[0].c,
  dash_glyph_link: q("select count(*) c from dash_items where evidence_url='—'")[0].c,
  legacy_no_review: q('select count(*) c from dash_items where legacy_no_review=1')[0].c,
  standard_usage: q("select standard_code, count(*) c from dash_items group by standard_code order by c desc"),
  undefined_standard_items: q("select code from dash_items where standard_code not in (select code from dash_standards) and standard_code <> '' order by code"),
  undefined_standard_count: q("select count(*) c from dash_items where standard_code not in (select code from dash_standards) and standard_code <> ''")[0].c,
  blank_standard: q("select count(*) c from dash_items where standard_code=''")[0].c,
  empty_evidence: q("select count(*) c from dash_items where evidence_url=''")[0].c,
  gaps_codes: q('select code from dash_gaps order by code'),
  standards: q('select code,name,version,url from dash_standards order by sort'),
  items_per_standard: q('select s.code, s.name, (select count(*) from dash_items i where i.standard_code=s.code) n from dash_standards s order by s.sort'),
  integrity: db.prepare('PRAGMA integrity_check').get()
};
console.log(JSON.stringify(report, null, 2));
db.close();
