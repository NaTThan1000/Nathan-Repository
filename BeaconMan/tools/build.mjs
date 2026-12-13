import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
let html=read('src/island.html');
html=html.replace('__BEACON_MENU_BACKGROUND__',()=> 'data:image/png;base64,'+fs.readFileSync(path.join(root,'assets/menu-background-v1.png')).toString('base64'));
const css=read('src/game.css'),modules=['materials','simulation','icons','audio','area-layouts','areas','voyage-settlement','facility-feedback','tutorial','sleep-transition','navigation','start-screen','game-ui'].map(name=>[name,read('src/'+name+'.js')]);
for(const [name,source]of modules)new vm.Script(source,{filename:name+'.js'});
for(const [,source]of modules)if(/<\/script/i.test(source))throw new Error('脚本包含未经转义的 HTML 终止标签');
if(!html.includes('<!-- BEACON_GAME_STYLES -->')||!html.includes('<!-- BEACON_GAME_SCRIPTS -->'))throw new Error('源模板缺少构建标记');
html=html.replace('<!-- BEACON_GAME_STYLES -->',()=>'<style id="beacon-game-styles">\n'+css+'\n</style>');
html=html.replace('<!-- BEACON_GAME_SCRIPTS -->',()=>modules.map(([name,source])=>'<script id="beacon-'+name+'">\n'+source+'\n</script>').join('\n'));
let scripts=0;
for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/type="application\/json"/.test(match[1]))JSON.parse(match[2]);
  else {new vm.Script(match[2],{filename:'demo-inline-'+scripts+'.js'});scripts++;}
}
if(/<(?:script|link)\b[^>]*(?:src|href)="https?:/i.test(html))throw new Error('产物存在外部运行依赖');
fs.writeFileSync(path.join(root,'demo.html'),html,'utf8');
const release=path.join(root,'release');fs.mkdirSync(release,{recursive:true});
fs.writeFileSync(path.join(release,'守塔人-试玩版.html'),html,'utf8');
console.log('已构建 demo.html：'+Buffer.byteLength(html)+' 字节，'+scripts+' 段内嵌脚本；无需网络或服务器。');
console.log('已同步 release/守塔人-试玩版.html，可只发送这一个文件给试玩者。');
