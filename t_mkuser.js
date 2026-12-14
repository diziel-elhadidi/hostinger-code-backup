const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32(n){ let b = crypto.randomBytes(n), out=''; let bits=0, val=0; for(const x of b){ val=(val<<8)|x; bits+=8; while(bits>=5){ out+=B32[(val>>>(bits-5))&31]; bits-=5; } } return out; }
function totp(secret, t = Date.now()){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits=0,val=0,key=[];
  for(const ch of secret.toUpperCase().replace(/=+$/,'')){ const i=alphabet.indexOf(ch); if(i<0) continue; val=(val<<5)|i; bits+=5; if(bits>=8){ key.push((val>>>(bits-8))&255); bits-=8; } }
  const ctr = Math.floor(t/30000); const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(ctr/2**32),0); buf.writeUInt32BE(ctr>>>0,4);
  const h = crypto.createHmac('sha1', Buffer.from(key)).update(buf).digest(); const o = h[h.length-1]&15;
  const num = ((h[o]&127)<<24 | h[o+1]<<16 | h[o+2]<<8 | h[o+3]) % 1000000;
  return String(num).padStart(6,'0');
}
const salt = crypto.randomBytes(16).toString('hex');
const pw = 'Sh0t!' + crypto.randomBytes(6).toString('base64url').replace(/[-_]/g,'x');
const hash = crypto.scryptSync(pw, salt, 32).toString('hex');
const secret = b32(20);
const un = 'tmp.shot.client';
const ex = db.prepare('SELECT id FROM users WHERE username=?').get(un);
let id;
if (ex) { db.prepare("UPDATE users SET name=?,role=?,party=?,active=1,salt=?,hash=?,totp_secret=?,totp_enabled=1,totp_last=NULL,must_change=0,twofa_grace=NULL WHERE id=?").run('مؤقت — تصوير شاشات العميل','portal','CD-014',salt,hash,secret,ex.id); id = ex.id; }
else { id = db.prepare("INSERT INTO users(username,name,role,party,active,salt,hash,totp_secret,totp_enabled,created_at) VALUES(?,?,?,?,1,?,?,?,1,?)").run(un,'مؤقت — تصوير شاشات العميل','portal','CD-014',salt,hash,secret,new Date().toISOString()).lastInsertRowid; }
console.log(JSON.stringify({id:Number(id), user:un, pw, secret, totp: totp(secret)}));
