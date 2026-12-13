import io, sys, shutil, time
p = sys.argv[1]
s = io.open(p, encoding='utf-8').read()
pairs = [
("""    const d = r ? deriveState(r, nowMs) : { state: 'stopped', label: 'واقف', stale: true };
    return Object.assign({}, a, {
      status: d.state,
      status_label: d.label,""",
"""    const d = r ? deriveState(r, nowMs) : { state: 'stopped', label: 'واقف', stale: true };
    const noPulse = d.stale;   // مفيش نبض حديث = «لا يوجد نبض»، مش «واقف»
    return Object.assign({}, a, {
      status: noPulse ? 'idle' : d.state,
      status_label: noPulse ? 'لا يوجد نبض' : d.label,"""),
("""    stopped: agents.filter(a => a.status === 'stopped').length,""",
"""    stopped: agents.filter(a => a.status === 'stopped').length,
    idle: agents.filter(a => a.status === 'idle').length,
    no_pulse: agents.filter(a => !a.has_pulse).length,"""),
]
for i,(o,n) in enumerate(pairs,1):
    if s.count(o) != 1: sys.exit('STOP edit %d: %d occ' % (i, s.count(o)))
    s = s.replace(o,n,1)
bak = p + '.bak-pulse2-' + time.strftime('%Y%m%d-%H%M')
shutil.copy2(p, bak); io.open(p,'w',encoding='utf-8').write(s)
print('backup:', bak)
