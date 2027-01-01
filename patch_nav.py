import io, sys, hashlib
f='public/app.js'; s=io.open(f,encoding='utf-8').read()
anchor="navSide.querySelector('.user'));\n  guideBoot();"
add=("navSide.querySelector('.user'));\n"
     "  const navT = $('.side'); if (navT && !navT.querySelector('.dz-ptasks-side')) navT.insertBefore(h('div', { class: 'grp dz-ptasks-side' }, h('a', { href: '/tasks' }, icon(IC.doc, 19), h('span', { class: 'lb' }, 'مهام المشروع'))), navT.querySelector('.user'));\n"
     "  guideBoot();")
if 'dz-ptasks-side' in s: print('ALREADY')
elif s.count(anchor)!=1: print('ANCHOR_COUNT', s.count(anchor)); sys.exit(1)
else:
    io.open(f+'.bak-20261205-0731','w',encoding='utf-8').write(s)
    s2=s.replace(anchor,add,1); io.open(f,'w',encoding='utf-8').write(s2); print('APP_PATCHED')
    h8=hashlib.sha256(s2.encode('utf-8')).hexdigest()[:8]
    m=io.open('release-files.json',encoding='utf-8').read()
    import re
    m2=re.sub(r'"public/app\.js":"[a-f0-9]{8}"','"public/app.js":"%s"'%h8,m,1)
    if m2==m: print('MANIFEST_NO_CHANGE',h8)
    else:
        io.open('release-files.json.bak-20261205-0731','w',encoding='utf-8').write(m)
        io.open('release-files.json','w',encoding='utf-8').write(m2); print('MANIFEST',h8)
