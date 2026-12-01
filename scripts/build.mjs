import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=relative=>fs.readFile(path.join(root,relative),'utf8');
const sourceUrl='https://100bcards.com/';
const [template,catalog,app,baseline]=await Promise.all([
  read('src/index.html'),read('src/catalog.js'),read('src/app.js'),
  read('snapshots/people.json').then(JSON.parse)
]);
const mode=process.argv[2]??'--live';
let dataset=baseline;
if(mode!=='--snapshot'){
  let html;
  if(mode==='--source'&&process.argv[3]){
    html=await fs.readFile(process.argv[3],'utf8');
  }else if(mode==='--live'){
    const response=await fetch(sourceUrl,{redirect:'error',signal:AbortSignal.timeout(25000)});
    if(!response.ok||!(response.headers.get('content-type')??'').startsWith('text/html')) {
      throw new Error('Website request failed: HTTP '+response.status);
    }
    let length=0;const chunks=[];
    for await(const chunk of response.body){
      length+=chunk.byteLength;
      if(length>24_000_000) throw new Error('Website response exceeded 24 MB.');
      chunks.push(chunk);
    }
    html=Buffer.concat(chunks,length).toString('utf8');
  }else throw new Error('Expected --live, --snapshot or --source PATH.');
  const supplements=Object.fromEntries(baseline.records.filter(row=>row.cardScore!==null).map(row=>[row.id,
    [row.name,row.birth,row.death,{score:row.cardScore,tier:row.cardTier,range:row.peakRange,peaks:Array.from({length:6},(_,i)=>row['peak'+i])}]
  ]));
  const records=vm.runInNewContext(catalog+'\nparseCatalog(source,supplements)',{source:html,supplements,Intl},{timeout:10000});
  dataset={date:new Date().toISOString(),source:sourceUrl,records};
}
const minimum=Math.floor(baseline.records.length*0.85);
if(!Array.isArray(dataset.records)||dataset.records.length<minimum||new Set(dataset.records.map(row=>row.id)).size!==dataset.records.length||!dataset.records.every(row=>/^\d+$/.test(row.id)&&row.name&&Number.isSafeInteger(row.birth)&&Array.isArray(row.talent))){
  throw new Error('Catalog validation failed. The previous Pages deployment was left untouched.');
}
new vm.Script(catalog+'\n'+app);
const output=path.join(root,'dist');
await fs.mkdir(path.join(output,'data'),{recursive:true});
await fs.writeFile(path.join(output,'index.html'),template.replace('__BOOTSTRAP__',()=>'{"date":"","records":[],"supplements":{}}').replace('__CATALOG__',()=>catalog).replace('__APP__',()=>app));
await fs.writeFile(path.join(output,'data','people.json'),JSON.stringify(dataset));
console.log(dataset.records.length+' historical records validated.');
