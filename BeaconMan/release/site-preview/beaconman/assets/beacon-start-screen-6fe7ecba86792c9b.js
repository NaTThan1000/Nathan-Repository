
/* 每次打开HTML的主菜单、开场文字与黑屏揭示。 */
(function(root){
  'use strict';
  const STORY=[
    '你辞去工作，带着寥寥无几的行李来到一座外海孤岛上。',
    '小时候你曾随家里人来过并且对此产生憧憬，而现在你是新任的守塔人，但现在灯塔已经残破，灯也快灭了。',
    '每天潮水涨落，会在礁石和沙滩上留下漂流木、贝壳、沉船零件和一些奇怪的东西。',
    '你一边看着狼藉的沙滩，一边慢慢朝它们走去……'
  ];
  document.body.classList.add('startup-open');
  function create({onReveal,onComplete}){
    const layer=document.createElement('div');layer.id='start-screen';layer.className='start-screen';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','守塔人游戏菜单');
    layer.innerHTML='<img class="start-background" alt="黄昏潮间带上的旧灯塔与守塔人的家"><div class="start-shade"></div><section class="start-menu"><p class="start-eyebrow">BEACONMAN</p><h1>守塔人</h1><p class="start-tagline">一座孤岛，一盏将熄的灯。</p><button type="button" id="start-game">开始游戏 <span aria-hidden="true">→</span></button></section><section class="start-prologue" hidden><div class="start-story"></div><span class="start-continue">点击任意处继续</span></section>';
    layer.querySelector('img').src=JSON.parse(document.getElementById('beacon-assets').textContent).menuBackground;
    const story=layer.querySelector('.start-story');for(const text of STORY){const p=document.createElement('p');p.textContent=text;story.appendChild(p);}
    let stage='menu',ready=false,frame=0,animation=null;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    function setStage(next){stage=next;layer.dataset.stage=next;}
    function advance(){
      if(stage==='menu'){
        root.BeaconAudio?.start();
        setStage('prologue');layer.querySelector('.start-menu').hidden=true;layer.querySelector('img').hidden=true;layer.querySelector('.start-shade').hidden=true;const prologue=layer.querySelector('.start-prologue');prologue.hidden=false;layer.setAttribute('aria-label','守塔人开场');animation=prologue.animate([{opacity:0},{opacity:1}],{duration:reduced?50:650,delay:reduced?0:180,fill:'both'});animation.finished.then(()=>{ready=true;layer.dataset.ready='true';}).catch(()=>{});return;
      }
      if(stage!=='prologue'||!ready)return;
      setStage('reveal');layer.querySelector('.start-prologue').hidden=true;layer.style.maskImage='none';onReveal();let start=null;
      function tick(now){if(start===null)start=now;const t=Math.min(1,(now-start)/(reduced?90:850)),ease=t*t*(3-2*t),radius=(Math.hypot(innerWidth/2,innerHeight/2)+2)*ease;layer.style.maskImage='radial-gradient(circle at 50% 50%,transparent '+radius+'px,#000 '+(radius+1)+'px)';layer.style.webkitMaskImage=layer.style.maskImage;layer.dataset.progress=String(t);if(t<1)frame=requestAnimationFrame(tick);else{setStage('done');layer.remove();document.body.classList.remove('startup-open');onComplete();}}
      frame=requestAnimationFrame(tick);
    }
    layer.querySelector('#start-game').addEventListener('click',event=>{event.stopPropagation();advance();});layer.addEventListener('click',()=>{if(stage==='prologue')advance();});
    setStage('menu');document.body.appendChild(layer);layer.querySelector('button').focus({preventScroll:true});
    return {advance,getState:()=>({stage,ready}),destroy(){cancelAnimationFrame(frame);animation?.cancel();layer.remove();document.body.classList.remove('startup-open');}};
  }
  root.BeaconStartScreen={STORY,create};
})(typeof globalThis!=='undefined'?globalThis:this);

