'use strict';
// بند 347 (2026-12-17، قرار محمد عبر main): مفاتيح النسخ الاحتياطي متنفعش تقعد جوّه مجلد البيانات.
// لو حد أخد نسخة من DATA_DIR (قاعدة + backups) كان معاه المفتاح كمان. هنا المفاتيح بتتخزن برّه DATA_DIR
// في مجلد 700 بملفات 600، والقراءة بترفض أي مسار جوّه DATA_DIR.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function vaultDir(env) {
  const e = env || process.env;
  return e.DIZIEL_KEY_DIR || path.join(e.HOME || require('node:os').homedir(), '.dz-security', 'keys');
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
function read(dataDir, name, env) {
  const dir = vaultDir(env);
  assertOutside(dataDir, dir);
  try { return fs.readFileSync(fileOf(dir, name)); } catch (e) { return null; }
}
function getOrCreate(dataDir, name, bytes, env) {
  const dir = vaultDir(env);
  assertOutside(dataDir, dir);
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
  const dir = vaultDir(env);
  assertOutside(dataDir, dir);
  const target = fileOf(dir, name);
  if (fs.existsSync(target)) return { migrated: false, reason: 'already_in_vault' };
  let buf;
  try { buf = fs.readFileSync(legacy); } catch (e) { return { migrated: false, reason: 'no_legacy' }; }
  ensureDir(dir);
  fs.writeFileSync(target, buf, { mode: 0o600 });
  try { fs.chmodSync(target, 0o600); } catch (e) {}
  return { migrated: true, legacy_left_in_place: true, legacy_path: legacy };
}
// مسار قراءة آمن: المخزن لو فيه المفتاح، وإلا المفتاح القديم جوّه DATA_DIR (مرحلة الترحيل).
function resolveRead(dataDir, name, legacyRel, env) {
  const dir = vaultDir(env);
  assertOutside(dataDir, dir);
  const vaultPath = fileOf(dir, name);
  if (fs.existsSync(vaultPath)) return { path: vaultPath, where: 'vault' };
  if (legacyRel) {
    const legacy = path.join(dataDir, legacyRel);
    if (fs.existsSync(legacy)) return { path: legacy, where: 'legacy' };
  }
  return { path: vaultPath, where: 'none' };
}
module.exports = { vaultDir, assertOutside, read, getOrCreate, migrateFromDataDir, resolveRead };
