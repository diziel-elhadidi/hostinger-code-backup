import io, sys
f='server.js'; s=io.open(f,encoding='utf-8').read()
old="else if (!(await require('./adminpw').route({ req, res, url })) && !(await MCP.route("
new="else if (!(await require('./adminpw').route({ req, res, url })) && !(await require('./tasks').route({ req, res, url })) && !(await MCP.route("
if new in s: print('ALREADY')
elif old not in s: print('ANCHOR_MISSING'); sys.exit(1)
else:
    io.open(f+'.bak-20261205-0728','w',encoding='utf-8').write(s)
    io.open(f,'w',encoding='utf-8').write(s.replace(old,new,1)); print('PATCHED')
