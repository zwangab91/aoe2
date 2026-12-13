import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const source=JSON.parse(await readFile(path.join(root,'assets/de-ui-source.json'),'utf8'));
const output=path.join(root,'public/de-ui'),lockPath=path.join(root,'assets/de-ui.lock.json');
const expected=await readFile(lockPath,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const locked=new Map(expected?.files.map(f=>[f.path,f])??[]),files=[];
const hash=b=>createHash('sha256').update(b).digest('hex');
const base=`${source.repository.replace('https://github.com/','https://raw.githubusercontent.com/')}/${source.commit}/`;
const paths=[...new Set([...Object.values(source.icons),...source.references])].sort();
let next=0,downloaded=0,reused=0;
await Promise.all(Array.from({length:6},async()=>{while(next<paths.length){
 const file=paths[next++];if(!/^[\w/-]+\.(png|jpg|json)$/.test(file)||file.includes('..'))throw Error(`Invalid asset path: ${file}`);
 const dest=path.join(output,file),lock=locked.get(file);
 let bytes=await readFile(dest).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(bytes&&lock&&hash(bytes)===lock.sha256)reused++;
 else {
  const r=await fetch(base+file,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error(`${file}: HTTP ${r.status}`);bytes=Buffer.from(await r.arrayBuffer());
  if(lock&&hash(bytes)!==lock.sha256)throw Error(`Integrity mismatch: ${file}`);
  if(file.endsWith('.png')&&bytes.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error(`Not a PNG: ${file}`);
  await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest+'.tmp',bytes);await rename(dest+'.tmp',dest);downloaded++;
 }
 files.push({path:file,bytes:bytes.length,sha256:hash(bytes)});
}}));
const pack={version:1,commit:source.commit,icons:source.icons};
const manifest=JSON.stringify(pack);await writeFile(path.join(output,'pack.json'),manifest);
await writeFile(path.join(output,'CREDITS.txt'),`${source.rights}\nSource: ${source.repository}/tree/${source.commit}\nThis independent project is not endorsed by Microsoft.\n`);
const receipt={version:1,repository:source.repository,commit:source.commit,rights:source.rights,packSha256:hash(manifest),files:files.sort((a,b)=>a.path.localeCompare(b.path))};
if(expected&&!process.argv.includes('--update-lock')&&expected.packSha256!==receipt.packSha256)throw Error('UI selection changed; review and update the lock explicitly.');
await writeFile(lockPath,JSON.stringify(receipt,null,2)+'\n');
console.log(`DE UI: ${Object.keys(source.icons).length} mapped icons; ${downloaded} downloaded, ${reused} verified. ${files.reduce((s,f)=>s+f.bytes,0)} bytes.`);
