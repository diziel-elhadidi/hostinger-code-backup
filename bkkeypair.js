'use strict';
// بند 432 (2026-12-17، قرار محمد): النسخة الليلية بتتشفر بمفتاح عام بيعيش على السيرفر،
// والمفتاح الخاص بيتسلّم للمالك مرة واحدة وقت التوليد وما بيتخزنش على السيرفر خالص بعد كده.
// التشفير بالعام مايحتاجش الخاص، فالأتمتة (الشغل الليلي من غير حد قاعد قدام الشاشة) فاضلة زي ما هي —
// اللي بيتغير هو إن فك التشفير (الاسترجاع) بقى مستحيل من السيرفر لوحده، لازم الخاص اللي عند المالك.
const crypto = require('node:crypto');
const D = require('./db');

D.db.exec('CREATE TABLE IF NOT EXISTS backup_keypair (id INTEGER PRIMARY KEY CHECK (id=1), kid TEXT NOT NULL, public_pem TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT, fingerprint TEXT)');

function fingerprintOf(pem) { return crypto.createHash('sha256').update(pem).digest('hex').slice(0, 16); }

function activeKey() {
  const r = D.db.prepare('SELECT kid, public_pem, created_at, created_by, fingerprint FROM backup_keypair WHERE id=1').get();
  return r || null;
}

// توليد زوج جديد. برفض لو فيه مفتاح شغال خالص، إلا لو confirmReplace=true (تدوير صريح) —
// وقتها المفتاح القديم بيتمسح من backup_keypair (مش من النسخ القديمة نفسها، دي بتفضل محتاجة خاصها القديم للاسترجاع لو المالك محتفظ بيه برّه).
function generate(user, confirmReplace) {
  const cur = activeKey();
  if (cur && !confirmReplace) {
    const e = new Error('فيه مفتاح نسخة ليلية شغال بالفعل (كود ' + cur.kid + '). التدوير حركة حساسة: النسخ الجديدة هتتشفر بالمفتاح الجديد، والقديمة هتحتاج الخاص القديم للاسترجاع. لو متأكد، أعد الطلب بتأكيد صريح.');
    e.code = 'BK_KEYPAIR_EXISTS';
    throw e;
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const kid = crypto.randomBytes(6).toString('hex');
  const fp = fingerprintOf(publicKey);
  const now = D.now ? D.now() : new Date().toISOString();
  D.db.prepare('INSERT INTO backup_keypair(id,kid,public_pem,created_at,created_by,fingerprint) VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kid=excluded.kid, public_pem=excluded.public_pem, created_at=excluded.created_at, created_by=excluded.created_by, fingerprint=excluded.fingerprint')
    .run(kid, publicKey, now, user, fp);
  D.audit(user, cur ? 'backup_keypair_rotate' : 'backup_keypair_generate', 'settings', kid, { fingerprint: fp, replaced_kid: cur ? cur.kid : null });
  // الخاص بيترجع هنا مرة واحدة بس، ومش بيتسجل في أي مكان تاني (مش في audit، مش في لوج).
  return { kid, fingerprint: fp, public_pem: publicKey, private_pem: privateKey };
}

// تشفير مفتاح الملف (32 بايت) بالمفتاح العام الحالي. بيرمي لو مفيش مفتاح مولّد لسه.
function wrapKey(key32) {
  const cur = activeKey();
  if (!cur) { const e = new Error('مفيش مفتاح نسخة ليلية مولّد لسه'); e.code = 'BK_NO_KEYPAIR'; throw e; }
  const wrapped = crypto.publicEncrypt({ key: cur.public_pem, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, key32);
  return { kid: cur.kid, wrapped };
}

module.exports = { activeKey, generate, wrapKey, fingerprintOf };
