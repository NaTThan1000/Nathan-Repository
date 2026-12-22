const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),vm=require('node:vm');
const share=path.resolve(__dirname,'..'),root=path.resolve(share,'../..'),site=path.join(share,'website/dist');
const games=[['shoot','走格射击','Project-turnbased-shoot/turnbased-shoot-demo-pack.html'],['tarot','塔罗对决','tarot-battle-project/tarot-battle.html'],['beaconman','守塔人','BeaconMan/release/守塔人-试玩版.html']];
const packed={};
for(const [id,title,source]of games){
 const data=fs.readFileSync(path.join(root,source));
 for(const m of data.toString('utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/application\/json/.test(m[1])&&!/\bsrc=/.test(m[1]))new vm.Script(m[2]);
 packed[id]={title,sha256:crypto.createHash('sha256').update(data).digest('hex'),gzip:zlib.gzipSync(data,{level:9}).toString('base64')};
}
let html=fs.readFileSync(path.join(site,'index.html'),'utf8');
html=html.replace(/src="(\.\/beaconman\/assets\/[^"?#]+)"/g,(_,ref)=>'src="data:image/png;base64,'+fs.readFileSync(path.resolve(site,ref)).toString('base64')+'"');
html=html.replace('<title>游戏试玩站</title>','<title>游戏试玩站 · 单文件离线版</title>');
html=html.replace(/<a class="play" href="\.\/(shoot|tarot|beaconman)\/"([^>]*)>开始试玩<\/a>/g,'<button type="button" class="play" data-game="$1"$2>开始试玩</button>');
html=html.replace('浏览器内直接游玩，无需安装。','单文件离线版 · 无需联网 · 推荐使用电脑 Chrome／Edge，可按 F11 全屏。');
html=html.replace('<main>','<main id="playroom-home">');
const styles=`<style>
button.play{border:0;width:100%;font:inherit;cursor:pointer}body.playroom-playing{overflow:hidden}
#playroom-player[hidden],#playroom-home[hidden]{display:none!important}
#playroom-player{position:fixed;inset:0;display:flex;flex-direction:column;background:#101617}
#playroom-bar{height:42px;flex:none;display:flex;align-items:center;gap:16px;padding:0 12px;background:#182220;color:#f4f3ed;font-size:14px}
#playroom-back{font:inherit;border:1px solid #53635a;border-radius:6px;padding:5px 12px;background:#24382e;color:#f4f3ed;cursor:pointer}
#playroom-frame{display:block;border:0;flex:1;width:100%;min-height:0;background:#101617}
#playroom-message{color:#e5cf85;font-size:14px;margin:16px 0}
</style>`;
const runtime=`
const PLAYROOM_GAMES=${JSON.stringify(packed)};
const playroomHome=document.getElementById('playroom-home'),playroomPlayer=document.getElementById('playroom-player'),playroomFrame=document.getElementById('playroom-frame'),playroomMessage=document.getElementById('playroom-message');
let playroomLoading=false;
async function openPlayroomGame(id){
 if(playroomLoading)return;playroomLoading=true;playroomMessage.textContent='正在打开游戏…';
 try{
  if(typeof DecompressionStream==='undefined')throw Error('请使用较新版本的 Chrome 或 Edge 打开本文件。');
  const g=PLAYROOM_GAMES[id],bytes=Uint8Array.from(atob(g.gzip),c=>c.charCodeAt(0));
  const text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  playroomFrame.srcdoc=text;document.getElementById('playroom-game-title').textContent=g.title;
  playroomHome.hidden=true;playroomPlayer.hidden=false;document.body.classList.add('playroom-playing');playroomMessage.textContent='';
 }catch(e){playroomMessage.textContent='打开失败：'+e.message;}finally{playroomLoading=false;}
}
document.querySelectorAll('[data-game]').forEach(b=>b.addEventListener('click',()=>openPlayroomGame(b.dataset.game)));
document.getElementById('playroom-back').addEventListener('click',()=>{
 playroomFrame.removeAttribute('srcdoc');playroomFrame.src='about:blank';playroomPlayer.hidden=true;playroomHome.hidden=false;document.body.classList.remove('playroom-playing');
});
playroomFrame.addEventListener('load',()=>{if(!playroomPlayer.hidden)playroomFrame.contentWindow.focus();});
`;
new vm.Script(runtime);
html=html.replace('</head>',styles+'</head>');
html=html.replace('</main>','<p id="playroom-message" role="status" aria-live="polite"></p></main>');
html=html.replace('</body>','<section id="playroom-player" hidden><div id="playroom-bar"><button id="playroom-back" type="button">返回游戏列表</button><span id="playroom-game-title"></span></div><iframe id="playroom-frame" title="游戏试玩" allow="autoplay; fullscreen"></iframe></section><script>'+runtime+'</script></body>');
if(/(?:src|href)="\.\//.test(html))throw Error('首页仍引用其他本地文件');
const target=path.join(share,'作品集.html');fs.writeFileSync(target,html);
console.log(JSON.stringify({file:target,bytes:Buffer.byteLength(html),games:Object.fromEntries(Object.entries(packed).map(([id,g])=>[id,{title:g.title,sha256:g.sha256}]))},null,2));
