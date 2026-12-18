// بند 347: المفاتيح برّه DATA_DIR — نسخة من مجلد البيانات لوحدها مفيش معاها مفتاح.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KV = require('../keyvault');
let bad = 0;
const ck = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' -> ' + x : '')); };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-data-'));
const keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-keys-'));
const env = { HOME: os.tmpdir(), DIZIEL_KEY_DIR: keyDir };
// 1) القراءة/الإنشاء بتحط المفتاح في مجلد المفاتيح مش في البيانات
const k1 = KV.getOrCreate(dataDir, 'backup-enc.key', 32, env);
ck('created_32_bytes', k1.length === 32);
ck('no_key_in_data_dir', fs.readdirSync(dataDir).length === 0, JSON.stringify(fs.readdirSync(dataDir)));
ck('key_file_mode_600', (fs.statSync(path.join(keyDir, 'backup-enc.key')).mode & 0o777) === 0o600);
// 2) نفس المفتاح بيرجع تاني (مش بيتولد جديد كل مرة)
const k2 = KV.getOrCreate(dataDir, 'backup-enc.key', 32, env);
ck('stable_key', Buffer.compare(k1, k2) === 0);
// 3) مجلد المفاتيح جوّه البيانات = مرفوض
let threw = false;
try { KV.getOrCreate(dataDir, 'x.key', 32, { HOME: os.tmpdir(), DIZIEL_KEY_DIR: path.join(dataDir, 'keys') }); } catch (e) { threw = true; }
ck('inside_data_dir_refused', threw);
// 4) ترحيل مفتاح قديم: بينسخ للمخزن ويسيب الأصل مكانه
const legacy = path.join(dataDir, 'backup-enc.key');
fs.writeFileSync(legacy, Buffer.alloc(32, 7), { mode: 0o600 });
fs.unlinkSync(path.join(keyDir, 'backup-enc.key'));
const m = KV.migrateFromDataDir(dataDir, 'backup-enc.key', 'backup-enc.key', env);
ck('migrated', m.migrated === true && m.legacy_left_in_place === true, JSON.stringify(m));
ck('legacy_still_there', fs.existsSync(legacy));
ck('vault_has_key', fs.existsSync(path.join(keyDir, 'backup-enc.key')));
console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS 8/8');
try { fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(keyDir, { recursive: true, force: true }); console.log('DRILL_CLEANED'); } catch (e) {}
process.exit(bad ? 1 : 0);
