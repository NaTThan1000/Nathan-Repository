// 只读验证冻结工程；不重建、不覆盖当前项目。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'manifest.json'),'utf8'));
const root=path.join(__dirname,manifest.snapshotDirectory);
const expected=new Set(manifest.files.map(file=>file.path));
let count=0;
function walk(directory,relative=''){
 for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
  const name=relative?relative+'/'+entry.name:entry.name;
  if(entry.isDirectory())walk(path.join(directory,entry.name),name);
  else if(!entry.isFile()||!expected.has(name))throw Error('快照存在未登记文件：'+name);
 }
}
for(const file of manifest.files){
 const full=path.join(root,file.path);
 const bytes=fs.readFileSync(full);
 const digest=crypto.createHash('sha256').update(bytes).digest('hex');
 if(bytes.length!==file.bytes||digest!==file.sha256)throw Error('快照文件校验失败：'+file.path);
 count++;
}
walk(root);
console.log('PASS: '+manifest.versionName+'，'+count+' 个文件 SHA-256 校验一致');
