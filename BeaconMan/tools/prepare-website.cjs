// 将单HTML适配为静态托管文件；保留游戏脚本顺序、原始离线文件及布局导出能力。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'release','守塔人-试玩版.html'),'utf8');
const out=path.resolve(process.argv[2]||path.join(root,'release','site-preview','beaconman')),assets=path.join(out,'assets');
if(fs.existsSync(path.join(out,'index.html'))&&!fs.readFileSync(path.join(out,'index.html'),'utf8').includes('name="beaconman-source"'))throw Error('目标已有其他页面，保留原文件。');
fs.mkdirSync(assets,{recursive:true});
const digest=data=>crypto.createHash('sha256').update(data).digest('hex'),sourceHash=digest(source);
function asset(label,ext,content){const name=label+'-'+digest(content).slice(0,16)+'.'+ext;fs.writeFileSync(path.join(assets,name),content);return './assets/'+name;}
// 原始HTML以文本资源保存，仅在编辑器导出时获取，导出的HTML仍可独立离线游玩。
const offline=asset('offline-source','txt',source);let scripts=0,styles=0,images=0,exportPatched=false;
let html=source.replace(/data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)/g,(_,type,data)=>{images++;return asset('image',type==='jpeg'?'jpg':type,Buffer.from(data,'base64'));});
html=html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi,(tag,attrs,body)=>{
 if(/type="application\/json"/.test(attrs)){JSON.parse(body);return '<script'+attrs+'>'+body+'</script>';}
 let js=body;
 if(js.includes("const HTML_SOURCE='<!doctype html>")){
  const start=js.indexOf("      $('ed-export-html').addEventListener('click',()=>{"),end=js.indexOf("      $('ed-export-quick')",start);
  assert.ok(start>=0&&end>start,'未找到布局导出处理');
  let block=js.slice(start,end).replace("addEventListener('click',()=>{","addEventListener('click',async()=>{");
  block=block.replace('        const result=HTML_SOURCE.replace(',"        try{\n        const response=await fetch("+JSON.stringify(offline)+");if(!response.ok)throw Error('离线文件加载失败');\n        const offlineSource=await response.text();\n        const result=offlineSource.replace(");
  block=block.replace(/\n      \}\);\s*$/,"\n        }catch(error){$('ed-status').textContent='导出失败，请重试。';console.error(error);}\n      });\n");
  assert.ok(block.includes('const offlineSource=await response.text();')&&block.includes('catch(error)'),'布局导出适配失败');
  js=js.slice(0,start)+block+js.slice(end);exportPatched=true;
 }
 new vm.Script(js);const label=attrs.match(/\bid="([^"]+)"/)?.[1]||'scene-'+scripts;scripts++;
 return '<script'+attrs+' src="'+asset(label,'js',js)+'" defer></script>';
});
html=html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi,(_,attrs,css)=>{styles++;return '<link rel="stylesheet"'+attrs+' href="'+asset('style','css',css)+'">';});
assert.equal(scripts,15);assert.ok(exportPatched);assert.equal(images,1);
html=html.replace('<head>','<head>\n<meta name="beaconman-source" content="'+sourceHash+'">\n<meta name="robots" content="noindex,nofollow">');
assert.ok(!html.includes('data:image/png;base64,'));assert.ok(!/<script\b(?![^>]*type="application\/json")[^>]*>\s*[^<\s]/.test(html),'遗留内联可执行脚本');
for(const match of html.matchAll(/(?:src|href)="(\.\/assets\/[^"#]+)"/g))assert.ok(fs.existsSync(path.resolve(out,match[1])),'资源缺失：'+match[1]);
fs.writeFileSync(path.join(out,'index.html'),html,'utf8');
console.log(JSON.stringify({directory:out,sourceSha256:sourceHash,pageBytes:Buffer.byteLength(html),scripts,styles,images,offlineExport:true}));
