
/* 新手对话、结束时段指引及共用体力健康说明。 */
(function(root){
  'use strict';
  const scripts={
    intro:['欢迎来这座孤岛，新的守塔人。','从现在开始你就是这座灯塔的新主人。','那么需要干什么呢？','首先保证设施状态，让行船能顺利通过，','其他时间就自己打打捞找找资源，购买设施，升级设施。','然后就吃饭睡觉就好了，毕竟太累的话是做不好工作的。','总之尽量赚钱吧，好好利用自己的体力和时间。','先去看看灯塔-墙体吧，它可能需要修复。'],
    'after-repair':['干得好，接下来结束时段推进时间吧，看看行船有没有因为你的维护而顺利通行；'],
    'after-settlement':['平时没什么事记得要多来看看灯塔的情况，保证设施都处于良好状态。','接下来暂时没什么别的事情了，去吃饭睡觉钓鱼都可以。','总之多赚钱吧。']
  };
  function dialogue(stage,index,{onLine,onComplete}){
    const lines=scripts[stage],layer=document.createElement('div');layer.className='tutorial-dialogue';layer.setAttribute('role','dialog');layer.setAttribute('aria-label','神秘人对话');layer.setAttribute('aria-modal','true');layer.innerHTML='<div class="tutorial-dialogue-box"><div class="tutorial-speaker">神秘人</div><p class="tutorial-dialogue-text" aria-live="polite"></p><span class="tutorial-dialogue-next">空格 / 点击空白处继续 <b>▾</b></span></div>';document.body.appendChild(layer);
    let line=Math.min(index,lines.length-1),dead=false,ending=false,animation=null;
    function render(){layer.querySelector('p').textContent=lines[line];layer.dataset.line=String(line);layer.dataset.stage=stage;}
    function destroy(){dead=true;animation?.cancel();layer.remove();}
    function advance(){if(dead||ending)return;if(line<lines.length-1){line++;onLine(line);render();return;}ending=true;animation=layer.animate([{opacity:1},{opacity:0}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?60:240,fill:'forwards'});animation.finished.then(()=>{if(dead)return;destroy();onComplete();}).catch(()=>{});}
    render();return {advance,destroy,getState:()=>({stage,line,ending})};
  }
  function pointer(){
    const el=document.createElement('div');el.className='tutorial-wait-pointer';el.innerHTML='<span>点击结束时段</span><b aria-hidden="true">👇</b>';el.setAttribute('aria-label','请点击结束时段');document.body.appendChild(el);document.body.classList.add('tutorial-wait');
    let frame=0,dead=false;function tick(){if(dead)return;const r=document.querySelector('[data-action="wait"]').getBoundingClientRect();el.style.left=(r.left+r.width/2)+'px';el.style.top=(r.top-82)+'px';frame=requestAnimationFrame(tick);}tick();
    return {destroy(){dead=true;cancelAnimationFrame(frame);el.remove();document.body.classList.remove('tutorial-wait');}};
  }
  function healthPage(){
    const icon=id=>root.BeaconIcons.svg(id),states=[['health-energetic','精力充沛','下一次工作免体力，工作后回到正常。'],['health-normal','正常','工作正常消耗体力。'],['health-tired','疲惫','工作有30%概率失败。失败只扣体力，材料、金币不扣。'],['health-rest','急需休息','无法工作或小憩，只能睡到第二天。']];
    return '<div class="health-tutorial-content"><p class="health-tutorial-intro">体力上限4点。工作通常消耗1点体力，不推进时间；结束时段才结算行船。食物按各自效果恢复体力，清水恢复1点。</p><div class="health-tutorial-states">'+states.map(([id,name,effect])=>'<section>'+icon(id)+'<h3>'+name+'</h3><p>'+effect+'</p></section>').join('')+'</div><div class="health-tutorial-flags"><section>'+icon('status-worked')+'<div><h3>刚刚工作</h3><p>连续消耗从第2点起，每次再降一档健康。走路、菜单和换设施不打断。</p></div></section><section>'+icon('status-fed')+'<div><h3>已进食</h3><p>本时段的进食机会已用掉，喝水也算。每时段限1次，清水另限每天1次。</p></div></section></div><div class="health-tutorial-ways"><section><h3>提升健康</h3><p>睡满整夜：提升一档，体力回满。<br>白天小憩：提升一档，恢复2点体力，跳过2个时段。<br>进食、喝水、推进时段或休息可打断连续消耗。</p></section><section><h3>降低健康</h3><p>连续工作或体力用光：下降一档，同次只算一档。<br>熬夜：次日下午1醒来时下降一档。<br>完成危险打捞：50%概率再降一档，可叠加。<br>深夜小憩只恢复2点体力，不提升健康，醒来仍算熬夜。</p></section></div></div>';
  }
  root.BeaconTutorial={scripts,dialogue,pointer,healthPage};
})(typeof globalThis!=='undefined'?globalThis:this);

