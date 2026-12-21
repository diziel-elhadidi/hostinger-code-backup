'use strict';

// Recovery state machine. The browser cookie, authenticator input, and new
// password never leave the Web origin; no general-use login session is minted.
const { createHash, randomBytes } = require('node:crypto');
const PENDING_MS = 10 * 60 * 1000;
const ACTIVE_MS = 15 * 60 * 1000;
const MIN_PASSWORD = 12;
const MAX_ATTEMPTS = 5;
const key = (value) => createHash('sha256').update(value).digest('hex');
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const refPattern = /^[A-Z0-9]{16}$/;
const reject = () => ({ok:false,code:'RECOVERY_NOT_CONFIRMED'});

function createOwnerRecovery(db, deps) {
  const { now=Date.now, isOwner, verifyTotp, validatePassword, hashPassword, revokeSessions, audit } = deps;
  if (![now,isOwner,verifyTotp,validatePassword,hashPassword,revokeSessions,audit].every((x) => typeof x==='function')) throw TypeError('Recovery dependencies missing');
  db.exec(`CREATE TABLE IF NOT EXISTS owner_recovery_requests (
    reference TEXT PRIMARY KEY, cookie_digest TEXT UNIQUE NOT NULL, requested_at INTEGER NOT NULL,
    pending_until INTEGER NOT NULL, owner_id INTEGER, activated_at INTEGER, active_until INTEGER,
    used_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0
  )`);
  const byCookie=db.prepare('SELECT * FROM owner_recovery_requests WHERE cookie_digest=?');
  const byRef=db.prepare('SELECT * FROM owner_recovery_requests WHERE reference=?');
  const account=db.prepare('SELECT id,username,name,phone,role,active,totp_enabled,totp_secret,totp_last FROM users WHERE id=?');
  const getOwner=(id)=>{const u=account.get(id);return u&&u.active&&u.role==='admin'&&u.totp_enabled&&u.totp_secret&&isOwner(u)?u:null;};
  const getCookie=(cookie)=>typeof cookie==='string'&&tokenPattern.test(cookie)?byCookie.get(key(cookie)):null;
  const active=(row,at)=>row&&row.activated_at!=null&&row.activated_at<=at&&row.active_until>at&&row.used_at==null&&row.attempts<MAX_ATTEMPTS;
  function tx(fn) {db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}
  return {
    request(existing) {
      const at=now();
      return tx(()=>{
        const old=getCookie(existing);
        if (old && !old.used_at && ((old.activated_at==null && old.pending_until>at) || active(old,at))) return {ok:true,reference:old.reference,existing:true};
        const n=db.prepare('SELECT count(*) AS n FROM owner_recovery_requests WHERE requested_at>?').get(at-PENDING_MS).n;
        if (n>=20) return {ok:false,code:'TRY_LATER'};
        const ref=randomBytes(8).toString('hex').toUpperCase(), token=randomBytes(32).toString('base64url');
        db.prepare('INSERT INTO owner_recovery_requests(reference,cookie_digest,requested_at,pending_until) VALUES(?,?,?,?)').run(ref,key(token),at,at+PENDING_MS);
        audit({action:'owner_recovery_requested',reference:ref,at});
        return {ok:true,reference:ref,cookie:token};
      });
    },
    // Administrative adapter only. Never expose this method to HTTP.
    activate({reference, ownerId, actor, source}) {
      if (typeof reference!=='string'||!refPattern.test(reference)||!Number.isSafeInteger(ownerId)||!actor||!source) return reject();
      const at=now();
      return tx(()=>{
        const row=byRef.get(reference),owner=getOwner(ownerId);
        if(!row||!owner||row.activated_at!=null||row.pending_until<=at||row.used_at!=null) return reject();
        if(db.prepare('SELECT 1 FROM owner_recovery_requests WHERE owner_id=? AND active_until>? AND used_at IS NULL AND attempts<?').get(ownerId,at,MAX_ATTEMPTS))return reject();
        db.prepare('UPDATE owner_recovery_requests SET owner_id=?,activated_at=?,active_until=? WHERE reference=?').run(ownerId,at,at+ACTIVE_MS,reference);
        audit({action:'owner_recovery_activated',reference,at,ownerId,username:owner.username,actor,source});
        return {ok:true,expiresAt:at+ACTIVE_MS};
      });
    },
    status(cookie) {
      const row=getCookie(cookie), at=now();
      if(!row) return {state:'none'};
      if(active(row,at)) return {state:'ready',minLength:MIN_PASSWORD};
      if(row.activated_at==null && row.pending_until>at) return {state:'pending',reference:row.reference};
      return {state:'closed'};
    },
    complete(cookie, input) {
      const at=now();
      return tx(()=>{
        const row=getCookie(cookie);
        if(!active(row,at)) return reject();
        const owner=getOwner(row.owner_id);
        const attempt=(action)=>{
          db.prepare('UPDATE owner_recovery_requests SET attempts=attempts+1 WHERE reference=?').run(row.reference);
          audit({action,reference:row.reference,at,ownerId:row.owner_id,username:owner?.username});
          return reject();
        };
        const code=typeof input?.code==='string'?input.code.trim():'';
        if(!owner||!/^\d{6}$/.test(code))return attempt('owner_recovery_rejected');
        const next=typeof input.password==='string'?input.password:'';
        if(next!==input.confirmation) return {ok:false,code:'PASSWORD_CONFIRMATION'};
        const reason=validatePassword(next,owner);
        if(reason)return {ok:false,code:'PASSWORD_POLICY',message:reason};
        let step=null;
        try {step=verifyTotp(owner.totp_secret,code,owner.totp_last,at);} catch {return attempt('owner_recovery_rejected');}
        if(!Number.isSafeInteger(step) || (owner.totp_last!=null&&step<=owner.totp_last)) return attempt('owner_recovery_rejected');
        const h=hashPassword(next);
        db.prepare('UPDATE users SET salt=?,hash=?,must_change=0,totp_last=? WHERE id=?').run(h.salt,h.hash,step,owner.id);
        db.prepare('UPDATE owner_recovery_requests SET used_at=? WHERE reference=?').run(at,row.reference);
        revokeSessions(owner.id);
        audit({action:'owner_recovery_password_set',reference:row.reference,at,ownerId:owner.id,username:owner.username});
        return {ok:true};
      });
    },
  };
}
module.exports={createOwnerRecovery, ACTIVE_MS, PENDING_MS, MIN_PASSWORD, MAX_ATTEMPTS};
