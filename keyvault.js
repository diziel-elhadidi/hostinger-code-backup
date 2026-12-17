'use strict';
// بند 347 (2026-12-17، قرار محمد عبر main): مفاتيح النسخ الاحتياطي متنفعش تقعد جوّه مجلد البيانات.
// لو حد أخد نسخة من DATA_DIR (قاعدة + backups) كان معاه المفتاح كمان. هنا المفاتيح بتتخزن برّه DATA_DIR
// في مجلد 700 بملفات 600، والقراءة بترفض أي مسار جوّه DATA_DIR.
// 2026-12-17 (main، عزل البيئات): المجلد مشترك بين التيست وبرود على نفس الحساب، فبقى لكل بيئة مجلد فرعي
// (prod / test / other) — التيست مايقدرش يوصل لمفتاح برود حتى لو عنده نفس الـHOME.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// 2026-12-17: مكان المخزن مايتحددش من $HOME — تطبيقات هاستنجر بتشتغل بـHOME مساوي مجلد الدومين نفسه،
// فالمفتاح كان ممكن يتكتب في مكان مختلف حسب مين شغّل الكود. os.homedir() بيقرا من /etc/passwd (ثابت).
function homeDir(env) { const e = env || process.env; if (e.DIZIEL_HOME) return e.DIZIEL_HOME;
  try { const h = require('node:os').userInfo().homedir; if (h) return h; } catch (_) {}   // getpwuid — مش $HOME
  return require('node:os').homedir(); }

// وسم البيئة من مسار البيانات نفسه — مش من متغير يقدر أي كود يزوّره.
function envTag(dataDir) {
  const p = path.resolve(String(dataDir || '')).toLowerCase();
  if (p.includes('dashboard.diziel.app') || p.includes('/prod')) return 'prod';
  if (p.includes('test.diziel.app') || p.includes('drill')) return 'test';
  return 'other';
}

// DIZIEL_KEY_DIR لو متحدد صراحة بيلغي التقسيم (بيئات معزولة على سيرفرات مختلفة)، وإلا مجلد فرعي لكل بيئة.
function vaultDir(env, dataDir) {
  const e = env || process.env;
  if (e.DIZIEL_KEY_DIR) return path.resolve(e.DIZIEL_KEY_DIR);
  const base = path.join(homeDir(e), '.dz-security', 'keys');
  return dataDir ? path.join(base, envTag(dataDir)) : base;
}
function assertOutside(dataDir, dir) {
  const a = path.resolve(dataDir) + path.sep, b = path.resolve(dir) + path.sep;
  if (b.startsWith(a) || a.startsWith(b)) throw new Error('keyvault: مجلد المفاتيح ممنوع يكون جوّه مجلد البيانات');
  return true;
}
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch (e) {}
  return dir;
}
function fileOf(dir, name) {
  if (!/^[a-z0-9._-]{1,40}$/i.test(String(name))) throw new Error('keyvault: اسم مفتاح غير صالح');
  return path.join(dir, name);
}
function dirFor(dataDir, env) {
  const dir = vaultDir(env, dataDir);
  if (dataDir) assertOutside(dataDir, dir);
  return dir;
}
function read(dataDir, name, env) {
  const dir = dirFor(dataDir, env);
  let p;
  try { p = fileOf(dir, name); } catch (e) { return null; }
  try { return fs.readFileSync(p); } catch (e) { return null; }
}
function getOrCreate(dataDir, name, bytes, env) {
  const dir = dirFor(dataDir, env);
  const p = fileOf(dir, name);
  try {
    const b = fs.readFileSync(p);
    if (b.length === bytes) return b;
  } catch (e) {}
  ensureDir(dir);
  const b = crypto.randomBytes(bytes);
  const tmp = p + '.tmp' + process.pid;
  fs.writeFileSync(tmp, b, { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch (e) {}
  fs.renameSync(tmp, p);
  return b;
}
// ترحيل مفتاح قديم من DATA_DIR: بينسخه للمخزن ويعلّم إن القديم لسه موجود (مفيش مسح من غير كلمة main).
function migrateFromDataDir(dataDir, name, legacyRelPath, env) {
  const legacy = path.join(dataDir, legacyRelPath);
  const dir = dirFor(dataDir, env);
  const target = fileOf(dir, name);
  if (fs.existsSync(target)) return { migrated: false, reason: 'already_in_vault' };
  let buf;
  try { buf = fs.readFileSync(legacy); } catch (e) { return { migrated: false, reason: 'no_legacy' }; }
  ensureDir(dir);
  fs.writeFileSync(target, buf, { mode: 0o600 });
  try { fs.chmodSync(target, 0o600); } catch (e) {}
  return { migrated: true, legacy_left_in_place: true, legacy_path: legacy };
}
// مسار قراءة آمن: المخزن (بتاع البيئة دي) لو فيه المفتاح، وإلا المفتاح القديم جوّه DATA_DIR (مرحلة الترحيل).
function resolveRead(dataDir, name, legacyRel, env) {
  const dir = dirFor(dataDir, env);
  const vaultPath = fileOf(dir, name);
  if (fs.existsSync(vaultPath)) return { path: vaultPath, where: 'vault', env: dataDir ? envTag(dataDir) : null };
  if (legacyRel) {
    const legacy = path.join(dataDir, legacyRel);
    if (fs.existsSync(legacy)) return { path: legacy, where: 'legacy', env: dataDir ? envTag(dataDir) : null };
  }
  return { path: vaultPath, where: 'none', env: dataDir ? envTag(dataDir) : null };
}
module.exports = { vaultDir, envTag, assertOutside, read, getOrCreate, migrateFromDataDir, resolveRead };
