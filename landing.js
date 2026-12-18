'use strict';
// نسخ صفحة الهبوط (diziel.app) (قرار المالك 51075588 عبر Main): ملفاتها على هوستنجر خارج مجلد النظام، فالنظام ما بيقراهاش.
// (أ) قائمة هاشات يرفعها وكيل الاستضافة (اسم + حجم + SHA-256 لكل ملف) وتتقارن بآخر قائمة. (ب) ZIP يرفعه وكيل الاستضافة بعد كل نشر للصفحة، والنظام يشفره بكلمة سر النسخة الليلية ويحتفظ بآخر 5.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'); const D = require('./db'), BX = require('./backupx'); const { encryptZip } = require('./zipaes');
D.db.exec(`CREATE TABLE IF NOT EXISTS landing_snaps (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, kind TEXT NOT NULL, files INTEGER, bytes INTEGER, sha TEXT, name TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS landing_files (snap_id INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER, sha TEXT, mtime TEXT)`);
D.db.exec('CREATE INDEX IF NOT EXISTS landing_files_snap ON landing_files(snap_id)');
try { D.db.exec('ALTER TABLE landing_snaps ADD COLUMN psha TEXT'); } catch { }
const KEEP_ZIP = 5, MAX_ZIP = 20 * 1024 * 1024, ZRE = /^Diziel-backup-landing-(\d{4}-\d\d-\d\d-\d{4})\.zip$/;
function addManifest(user, files, bad) {
  if (!Array.isArray(files) || !files.length) throw bad('القائمة فاضية'); if (files.length > 3000) throw bad('عدد الملفات أكبر من 3000'); const seen = new Set(), rows = [];
  for (const f of files) { const name = String(f && f.name || '').trim().slice(0, 300), sha = String(f && f.sha256 || f && f.sha || '').toLowerCase(), size = Math.round(+(f && f.size)); if (!name || /\.\.[\/\\]/.test(name)) throw bad('اسم ملف غير صالح في القائمة'); if (!/^[a-f0-9]{64}$/.test(sha)) throw bad('SHA-256 غير صالح للملف: ' + name.slice(0, 60)); if (!(size >= 0)) throw bad('حجم غير صالح: ' + name.slice(0, 60)); if (seen.has(name)) throw bad('اسم مكرر: ' + name.slice(0, 60)); seen.add(name); rows.push({ name, sha, size, mtime: String(f.mtime || '').slice(0, 30) }); }
  const prev = D.db.prepare("SELECT id FROM landing_snaps WHERE kind='hashlist' ORDER BY id DESC LIMIT 1").get(), pm = new Map(prev ? D.db.prepare('SELECT name,sha FROM landing_files WHERE snap_id=?').all(prev.id).map(r => [r.name, r.sha]) : []);
  const added = rows.filter(r => !pm.has(r.name)).map(r => r.name), changed = rows.filter(r => pm.has(r.name) && pm.get(r.name) !== r.sha).map(r => r.name), removed = [...pm.keys()].filter(n => !seen.has(n));
  const total = rows.reduce((a, r) => a + r.size, 0), note = prev ? `جديد ${added.length} • اتغير ${changed.length} • اتشال ${removed.length}` : 'أول قائمة (لا مقارنة)';
  { const nsha = crypto.createHash('sha256').update(JSON.stringify(rows.map(r => [r.name, r.sha]).sort())).digest('hex'), pv = prev && D.db.prepare('SELECT at,sha FROM landing_snaps WHERE id=?').get(prev.id); if (pv && pv.sha && String(pv.sha).startsWith(nsha.slice(0, 8)) && pv.sha === nsha) { D.audit(user, 'backup_duplicate_skipped', 'settings', 'landing-hashlist', {}); return { ok: true, duplicate: true, name: 'قائمة هاشات صفحة الهبوط', at: pv.at, msg: `قائمة مطابقة موجودة بالفعل (${BX.cairoT(pv.at)} بتوقيت القاهرة)` }; } }
  D.db.exec('BEGIN'); let id; try { id = Number(D.db.prepare("INSERT INTO landing_snaps(at,by,kind,files,bytes,sha,name,note) VALUES(?,?,?,?,?,?,?,?)").run(new Date().toISOString(), user, 'hashlist', rows.length, total, crypto.createHash('sha256').update(JSON.stringify(rows.map(r => [r.name, r.sha]).sort())).digest('hex'), null, note).lastInsertRowid); const ins = D.db.prepare('INSERT INTO landing_files(snap_id,name,size,sha,mtime) VALUES(?,?,?,?,?)'); for (const r of rows) ins.run(id, r.name, r.size, r.sha, r.mtime); D.db.exec('COMMIT'); } catch (e) { try { D.db.exec('ROLLBACK'); } catch { } throw bad('تعذر حفظ القائمة'); }
  D.audit(user, 'landing_hashlist', 'settings', String(id), { files: rows.length, added: added.length, changed: changed.length, removed: removed.length, decision: '51075588 (عبر Main)' });
  return { ok: true, id, files: rows.length, bytes: total, added: added.slice(0, 50), changed: changed.slice(0, 50), removed: removed.slice(0, 50), first: !prev };
}
function zipNames(buf) {   // أسماء المدخلات من الدليل المركزي للـZIP (قراءة فقط، من غير فك)
  let e = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; } if (e < 0) return null;
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = []; for (let k = 0; k < n; k++) { if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return null; const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32); out.push(buf.toString('utf8', p + 46, p + 46 + nl)); p += 46 + nl + xl + cl; } return out;
}
function addZip(user, buf, bad) {
  const LP = require('./landing-pw'); const pw = LP.password(); if (!pw) throw bad('اكتب كلمة سر صفحة الهبوط الأول (مستقلة عن النسخة الليلية — بند 432) واحفظها، وبعدها ارفع الـZIP');
  if (!Buffer.isBuffer(buf) || buf.length < 100 || buf.readUInt32LE(0) !== 0x04034b50) throw bad('الملف مش ZIP'); if (buf.length > MAX_ZIP) throw bad('الـZIP أكبر من 20 م.ب');
  const names = zipNames(buf); if (!names || !names.length) throw bad('الـZIP تالف أو فاضي');
  const psha = crypto.createHash('sha256').update(buf).digest('hex'), dupz = D.db.prepare("SELECT at,name FROM landing_snaps WHERE kind='zip' AND psha=? ORDER BY id DESC LIMIT 5").all(psha).find(r => fs.existsSync(path.join(BX.DIR, r.name))); if (dupz) { D.audit(user, 'backup_duplicate_skipped', 'settings', dupz.name, { dest: 'landing-zip' }); return { ok: true, duplicate: true, name: dupz.name, at: dupz.at, msg: `نسخة مطابقة موجودة بالفعل: ${dupz.name} (${BX.cairoT(dupz.at)} بتوقيت القاهرة)` }; } const files = names.filter(n => !n.endsWith('/')), lastH = D.db.prepare("SELECT id FROM landing_snaps WHERE kind='hashlist' ORDER BY id DESC LIMIT 1").get();
  let missing = [], cmp = 'مفيش قائمة هاشات للمقارنة'; if (lastH) { const want = D.db.prepare('SELECT name FROM landing_files WHERE snap_id=?').all(lastH.id).map(r => r.name), have = new Set(files.map(n => n.replace(/^\.?\//, ''))); missing = want.filter(n => !have.has(n) && !have.has(n.replace(/^public_html\//, ''))); cmp = missing.length ? `ناقص ${missing.length} ملف عن آخر قائمة هاشات` : 'كل ملفات آخر قائمة هاشات موجودة'; }
  const st = (() => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {}); return `${f.year}-${f.month}-${f.day}-${f.hour === '24' ? '00' : f.hour}${f.minute}`; })();
  const name = `Diziel-backup-landing-${st}.zip`, enc = encryptZip(`landing-${st}.zip`, buf, pw), sha = crypto.createHash('sha256').update(enc).digest('hex'); fs.mkdirSync(BX.DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(BX.DIR, name), enc, { mode: 0o600 });
  const all = fs.readdirSync(BX.DIR).filter(f => ZRE.test(f)).sort(); for (const f of all.slice(0, Math.max(0, all.length - KEEP_ZIP))) { try { require('./actionlog').purgeFileSafe(path.join(BX.DIR, f), 'دوران نسخ الموقع — الاحتفاظ بآخر ' + KEEP_ZIP, { by: 'system', role: 'system' }); } catch { } }
  const id = Number(D.db.prepare("INSERT INTO landing_snaps(at,by,kind,files,bytes,sha,name,note,psha) VALUES(?,?,?,?,?,?,?,?,?)").run(new Date().toISOString(), user, 'zip', files.length, enc.length, sha, name, cmp, psha).lastInsertRowid);
  BX.log(user, 'server', true, enc.length, sha, 'نسخة صفحة الهبوط • ' + cmp, name, null); D.audit(user, 'landing_zip', 'settings', name, { files: files.length, bytes: enc.length, sha, missing: missing.length, decision: '51075588 (عبر Main)' });
  return { ok: true, id, name, files: files.length, bytes: enc.length, sha, compare: cmp, missing: missing.slice(0, 50) };
}
function info() {
  const last = (k) => D.db.prepare('SELECT id,at,by,files,bytes,sha,name,note FROM landing_snaps WHERE kind=? ORDER BY id DESC LIMIT 1').get(k) || null; let nz = 0; try { nz = fs.readdirSync(BX.DIR).filter(f => ZRE.test(f)).length; } catch { }
  const LP = require('./landing-pw').info();
  return { hashlist: last('hashlist'), zip: last('zip'), zips_kept: nz, keep_zip: KEEP_ZIP, max_zip_mb: 20, can_zip: LP.has_password, pw_set_by: LP.set_by, pw_set_at: LP.set_at, root: 'domains/new.diziel.app/public_html' };
}
module.exports = { addManifest, addZip, info, zipNames, ZRE };
