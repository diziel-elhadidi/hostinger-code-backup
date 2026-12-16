// يجمع كل مسار API مذكور في الكود: نصوص '/api/..'، نداءات api('..') في الواجهة، وشروط p[0]==='..' && p[1]==='..' في السيرفر
const fs=require('fs'),path=require('path');const root=process.argv[2];const out=new Set();
function walk(d){for(const f of fs.readdirSync(d,{withFileTypes:true})){if(['node_modules','.git','test','tools','incoming'].includes(f.name))continue;const p=path.join(d,f.name);if(f.isDirectory())walk(p);else if(/\.(js|html)$/.test(f.name)&&!/\.(broken|snapshot)/.test(f.name))scan(p,fs.readFileSync(p,'utf8'),d===root);}}
const norm=s=>{s=s.replace(/\$\{[^}]*\}?/g,'1').replace(/[?#].*$/,'').replace(/\/+$/,'');return s.split('/').filter(Boolean).map(x=>/^\d+$|^1$/.test(x)?'1':x).join('/');};
function scan(f,t,isRoot){
 for(const m of t.matchAll(/[`'"]\/api\/([A-Za-z0-9_\/.:${}-]*)/g))out.add(norm(m[1]));
 if(!isRoot)for(const m of t.matchAll(/\b(?:api|get|post|apiGet|apiPost)\(\s*[`'"]([a-z][A-Za-z0-9_\/.${}-]*)/g)){if(!/\s|\.(css|js|png|html)$/.test(m[1]))out.add(norm(m[1]));}
 if(isRoot){for(const m of t.matchAll(/p\[0\]\s*===\s*'([A-Za-z0-9_.-]+)'(?:\s*&&\s*p\[1\]\s*===\s*'([A-Za-z0-9_.-]+)')?(?:\s*&&\s*p\[2\]\s*===\s*'([A-Za-z0-9_.-]+)')?/g))out.add([m[1],m[2],m[3]].filter(Boolean).join('/'));}
}
walk(root);const arr=[...out].filter(x=>x&&!/^(font-size|content-length)/.test(x)).sort();
fs.writeFileSync(process.argv[3],arr.join('\n')+'\n');console.log('routes',arr.length);
