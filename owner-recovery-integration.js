'use strict';
const { createOwnerRecovery, MIN_PASSWORD } = require('./owner-recovery-form-core');
const { makeOwnerRecoveryRoute } = require('./owner-recovery-form-route');

function storeDependencies({db, password, totp, hashPassword, creatorClock=Date.now}) {
  const ownerMark=db.prepare('SELECT 1 FROM owner_accounts WHERE lower(username)=lower(?)');
  const audit=db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)');
  return {
    now:creatorClock,
    isOwner: (u)=>!!ownerMark.get(u.username),
    verifyTotp:(seed,code,last,at)=>totp.verify(seed,code,last,at),
    validatePassword:(next,u)=>next.length<MIN_PASSWORD?`كلمة المرور ${MIN_PASSWORD} أحرف على الأقل`:password.weakReason(next,{staff:true,username:u.username,phone:u.phone,name:u.name}),
    hashPassword,
    revokeSessions:(id)=>{
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      db.prepare('UPDATE auth_tokens SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(new Date(creatorClock()).toISOString(),id);
    },
    audit:({action,reference,at,ownerId,username,actor,source})=>{
      audit.run(new Date(at).toISOString(),actor||username||'owner-recovery-browser',action,'users',username||reference,JSON.stringify({reference,owner_id:ownerId??null,source:source??null}));
    },
  };
}
function serverRoute({D, readBody}) {
  const dir=String(D.DATA_DIR||'');
  const match=dir.match(/\/domains\/(dashboard|test)\.diziel\.app\/ops-data\/?$/);
  if (!match) throw Error('Recovery is restricted to the assigned environment');
  const dependencies=storeDependencies({db:D.db,password:require('./password'),totp:require('./totp'),hashPassword:D.hashPw});
  return makeOwnerRecoveryRoute({db:D.db,expectedOrigin:`https://${match[1]}.diziel.app`,readBody,dependencies});
}
function operatorStore(options) {
  return createOwnerRecovery(options.db,storeDependencies(options));
}
module.exports={serverRoute,operatorStore,storeDependencies};
