import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
let html=read('src/island.html');
const css=read('src/game.css'),materials=read('src/materials.js'),sim=read('src/simulation.js'),icons=read('src/icons.js'),layouts=read('src/area-layouts.js'),areas=read('src/areas.js'),ui=read('src/game-ui.js');
for(const [name,source]of [['materials.js',materials],['simulation.js',sim],['icons.js',icons],['area-layouts.js',layouts],['areas.js',areas],['game-ui.js',ui]])new vm.Script(source,{filename:name});
for(const source of [materials,sim,icons,layouts,areas,ui])if(/<\/script/i.test(source))throw new Error('脚本包含未经转义的 HTML 终止标签');
if(!html.includes('<!-- BEACON_GAME_STYLES -->')||!html.includes('<!-- BEACON_GAME_SCRIPTS -->'))throw new Error('源模板缺少构建标记');
html=html.replace('<!-- BEACON_GAME_STYLES -->',()=>'<style id="beacon-game-styles">\n'+css+'\n</style>');
html=html.replace('<!-- BEACON_GAME_SCRIPTS -->',()=>'<script id="beacon-materials">\n'+materials+'\n</script>\n<script id="beacon-simulation">\n'+sim+'\n</script>\n<script id="beacon-icons">\n'+icons+'\n</script>\n<script id="beacon-area-layouts">\n'+layouts+'\n</script>\n<script id="beacon-areas">\n'+areas+'\n</script>\n<script id="beacon-game-ui">\n'+ui+'\n</script>');
let scripts=0;
for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/type="application\/json"/.test(match[1]))JSON.parse(match[2]);
  else {new vm.Script(match[2],{filename:'demo-inline-'+scripts+'.js'});scripts++;}
}
if(/<(?:script|link)\b[^>]*(?:src|href)="https?:/i.test(html))throw new Error('产物存在外部运行依赖');
fs.writeFileSync(path.join(root,'demo.html'),html,'utf8');
console.log('已构建 demo.html：'+Buffer.byteLength(html)+' 字节，'+scripts+' 段内嵌脚本；无需网络或服务器。');
