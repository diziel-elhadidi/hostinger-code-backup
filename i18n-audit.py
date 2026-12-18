import json,re,csv
cat=json.load(open('i18n/catalog.json',encoding='utf-8'))['entries']
NEG_AR=('لا ','مش ','ممنوع','بدون','مفيش','لأ ')
NEG_EN=('no ','not ','never','cannot',"can't",'without','none','nothing','must not','prohibited')
COL=('مش','هت','اللي','عشان','كده','لسه','فيه ')
def nums(s):
    a=re.findall(r'[0-9]+',s)
    b=[str(int(''.join(str('٠١٢٣٤٥٦٧٨٩'.index(c)) for c in x))) for x in re.findall(r'[٠-٩]+',s)]
    return sorted(a+b)
rows=[];n=0;col=0;noen=0
for i,e in cat.items():
    ar=(e.get('ar') or '').strip(); en=(e.get('en') or '').strip()
    if not ar: continue
    if not en: noen+=1; continue
    n+=1
    if any(c in ar for c in COL): col+=1
    why=[]
    if nums(ar)!=nums(en): why.append('number')
    if any(c in ar for c in NEG_AR) and not any(c in en.lower() for c in NEG_EN): why.append('negation')
    if ('⚠' in ar or 'تحذير' in ar) and ('⚠' not in en and 'warning' not in en.lower()): why.append('warning')
    if ar.count('%')!=en.count('%'): why.append('percent')
    r=(len(en)/len(ar)) if ar else 1
    if r<0.30 or r>3.5: why.append('length')
    if why: rows.append((i,','.join(why),ar,en))
with open('/tmp/i18n-audit.csv','w',newline='',encoding='utf-8') as f:
    w=csv.writer(f); w.writerow(['id','flags','arabic','english']); w.writerows(rows)
print('compared',n,'flags',len(rows),'clean',n-len(rows),'colloquial_ar',col,'no_english',noen)
from collections import Counter
c=Counter()
for r in rows:
    for x in r[1].split(','): c[x]+=1
print('by_flag',dict(c))
for r in rows[:4]: print('S:',r[1],'|',r[2][:45],'|',r[3][:55])
