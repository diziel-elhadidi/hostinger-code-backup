'use strict';
const fs=require('fs'),path=require('path');
const srv=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
let p=0,f=0; const ok=(n,c)=>{c?(p++,console.log('PASS '+n)):(f++,console.log('FAIL '+n));};
ok('financial roles listed', /_FIN_ROLES = \['accountant','fin_mgr','acc_mgr','admin','executive'\]/.test(srv));
ok('review_account no bypass for fin', /!!u\.review_account && !_FIN_ROLES\.includes\(u\.role\)/.test(srv));
ok('reviewer still exempt', /u\.role === 'reviewer'/.test(srv));
console.log('login-fin: '+p+' pass, '+f+' fail');
process.exit(f?1:0);
