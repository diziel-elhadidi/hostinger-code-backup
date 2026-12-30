import io, sys
f='server.js'; s=io.open(f,encoding='utf-8').read()
old="require('./tasks').route({ req, res, url })"
new="require('./projtasks').route({ req, res, url })"
if new in s: print('ALREADY')
elif old not in s: print('ANCHOR_MISSING'); sys.exit(1)
else:
    io.open(f+'.bak-20261205-0729','w',encoding='utf-8').write(s)
    io.open(f,'w',encoding='utf-8').write(s.replace(old,new,1)); print('PATCHED')
