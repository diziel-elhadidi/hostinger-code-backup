const fs=require('fs');const f='otp.js';let s=fs.readFileSync(f,'utf8');
const before="SELECT role,totp_enabled FROM users WHERE id=?').get(id); if (!r || !staffRole(r.role) || r.totp_enabled) return false; if (isOwnerId(id)) return false;";
const after="SELECT role,totp_enabled,review_account FROM users WHERE id=?').get(id); if (!r || !staffRole(r.role) || r.totp_enabled || r.review_account) return false; if (isOwnerId(id)) return false;";
if (s.includes(after)) { console.log('ALREADY_PATCHED'); process.exit(0); }
if (!s.includes(before)) { console.log('ANCHOR_MISSING'); process.exit(1); }
fs.writeFileSync(f+'.bak-20261205-0716', s);
fs.writeFileSync(f, s.replace(before, after));
console.log('PATCHED');
