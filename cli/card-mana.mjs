#!/usr/bin/env node
import {fileURLToPath} from 'node:url';
import {getMana,measureImage,scan,exportMana} from '../server/card-mana.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const [cmd,kind,id]=process.argv.slice(2);
try {
  let result;
  if(cmd==='scan')result=await scan(root,{concurrency:4,force:kind==='--rehash',onProgress:p=>console.error(JSON.stringify(p))});
  else if(cmd==='export')result=exportMana(root);
  else if(cmd==='status')result=getMana(root);
  else if(cmd==='image'&&kind)result=await measureImage(kind);
  else if(cmd==='get'&&kind&&id)result=getMana(root,kind,id);
  else throw Error('Use image FILE | get KIND ID | status | export | scan [--rehash]');
  console.log(JSON.stringify(result,null,cmd==='export'?0:2));
  if(result.status&&result.status!=='ready'||result.run?.state==='partial')process.exitCode=2;
}catch(e){console.error(JSON.stringify({ok:false,error:e.message}));process.exitCode=1;}
