import io,sys,shutil,time
TS=time.strftime('%Y%m%d-%H%M')
def sub(s,o,n,tag):
    if s.count(o)!=1: sys.exit('STOP %s: %d' % (tag,s.count(o)))
    return s.replace(o,n,1)
p='server.js'; s=io.open(p,encoding='utf-8').read()
s=sub(s,"opts: optsOf(f), w: f.w || null,","opts: optsOf(f), dep: f.dep || null, w: f.w || null,",'dep-serialize')
shutil.copy2(p,p+'.bak-m2c-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('server.js dep serialized -> server.js.bak-m2c-'+TS)
