import io, sys
f='server.js'; s=io.open(f,encoding='utf-8').read()
subs=[
 ("SELECT username,name,role,email,totp_enabled FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent')",
  "SELECT username,name,role,email,totp_enabled,review_account FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent')"),
 ("staff.filter(x => !ML.EMAIL_RE.test(String(x.email || '').trim()) && !x.totp_enabled)",
  "staff.filter(x => !ML.EMAIL_RE.test(String(x.email || '').trim()) && !x.totp_enabled && !x.review_account)"),
 ("staff.filter(x => x.role === 'admin' && !x.totp_enabled)",
  "staff.filter(x => x.role === 'admin' && !x.totp_enabled && !x.review_account)"),
]
done=0
for a,b in subs:
    if b in s: done+=1; continue
    if a not in s: print('MISS:', a[:60]); sys.exit(1)
    s=s.replace(a,b,1); done+=1
io.open(f+'.bak-20261205-0725','w',encoding='utf-8').write(io.open(f,encoding='utf-8').read())
io.open(f,'w',encoding='utf-8').write(s); print('PATCHED', done)
