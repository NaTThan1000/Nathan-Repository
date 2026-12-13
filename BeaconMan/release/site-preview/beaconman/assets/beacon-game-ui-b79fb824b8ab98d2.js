
(function(){
  'use strict';
  const Sim=window.BeaconSimulation;
  const {CONFIG,SLOTS,ITEMS,FOODS,MATERIALS,FUELS,JUNKS,RESOURCES,COLORS,WEATHER}=Sim;
  const SAVE_KEY='beaconman-game-v8';
  const NIGHT_WARNING='结束傍晚1会进入深夜时间段，将被视为熬夜，第二天下午1时间段才会醒来，确认是否进行？';
  const HONOR_BENEFITS=[
    '墙体维护、钓鱼、进食与睡觉；仅白天行船',
    '低级打捞；设施等级上限提升至2级；蓝色船种',
    '透镜室与发电站购买资格；傍晚行船；蓝色食物与材料供货；紫色船种',
    '电视购买资格（需先购买信息看板）；设施等级上限提升至3级',
    '控制室购买资格；深夜行船；紫色食物与材料供货；橙色船种',
    '危险打捞；设施等级上限提升至4级'
  ];
  let game,active=null,params={},stack=[],report=null,inventoryTab='food',facilityContext=null;
  const emptyTradeCarts=()=>({buy:{},sell:{}});
  let tradeTab='buy',tradeCarts=emptyTradeCarts(),selectedItem=null,warehousePage=0;
  let feedbackBusy=false,feedbackRun=0,periodAnimation=null;
  let settlement=null,facilityResult=null,tutorialTalk=null,tutorialPointer=null,tutorialResumeFrame=0;
  let pendingWake=null,lastMerchantHint=-Infinity,startScreen=null;
  const $=id=>document.getElementById(id);
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signed=value=>(value>0?'+':'')+value;
  const shipName=ship=>'<span class="ship-name"'+(Sim.SHIPS[ship.rarity]?' data-rarity="'+ship.rarity+'"':'')+'>'+esc(ship.name)+'</span>';
  const weatherName=id=>WEATHER[id]?.name||({fog:'浓雾',storm:'风暴'})[id]||id;
  const resourceIcon=id=>window.BeaconIcons.svg(id);
  const coinAmount=value=>'<span class="coin-amount" aria-label="'+esc(value)+'金币">'+esc(value)+resourceIcon('money')+'</span>';
  function moneyText(value){
    const text=String(value),amounts=new Map();
    const patterns=[/(?:支付|收入|单价|卖价|售价|小计|基础收益)\s*([+-]?\d+(?:\.\d+)?)/g,/([+-]?\d+(?:\.\d+)?)\s*(?:金钱|金币)/g,/(?:金钱|金币)\s*([+-]?\d+(?:\.\d+)?)/g];
    if(/订单需要|金钱不足|金币不足/.test(text))patterns.push(/(?:需要|现有)\s*([+-]?\d+(?:\.\d+)?)/g);
    for(const pattern of patterns)for(const match of text.matchAll(pattern)){
      const start=match.index+match[0].indexOf(match[1]),end=start+match[1].length,unit=text.slice(end).match(/^\s*(?:金钱|金币)/);
      amounts.set(start,{start,end:end+(unit?unit[0].length:0),value:match[1]});
    }
    let html='',cursor=0;
    for(const amount of [...amounts.values()].sort((a,b)=>a.start-b.start)){
      if(amount.start<cursor)continue;
      html+=esc(text.slice(cursor,amount.start))+coinAmount(amount.value);cursor=amount.end;
    }
    return html+esc(text.slice(cursor));
  }
  const itemName=(id,name=ITEMS[id]||id)=>JUNKS[id]?'<span class="item-name">'+window.BeaconIcons.svg('trash','trash-name-icon')+'<span class="item-name-text">'+esc(name)+'</span></span>':esc(name);
  const costText=cost=>Object.keys(cost).length?'<div class="material-costs">'+Object.entries(cost).map(([id,n])=>'<span class="cost-resource">'+resourceIcon(id)+'<span>'+(id==='money'?'金钱':ITEMS[id])+' <b>'+(id==='money'?coinAmount(n):n)+'</b></span></span>').join('')+'</div>':'<small class="no-material">不消耗材料</small>';
  function tutorialStage(){return game?.getTutorial().stage||'done';}
  function tutorialBlocked(){return tutorialStage()!=='done'&&tutorialStage()!=='wall';}
  function tutorialHint(){window.dispatchEvent(new CustomEvent('beacon:tutorial-hint',{detail:{text:'先去灯塔-墙体看看吧'}}));}
  function tutorialAllows(kind,id,data={}){
    if((kind==='view'&&id==='honor-up'||kind==='action'&&id==='honor-up-confirm')&&honorNotice())return true;
    const stage=tutorialStage();if(stage==='done')return true;
    if(stage==='wall'){
      const allowed=kind==='target'?(id==='exit'||data.area==='lighthouse'&&id==='tower'):kind==='area'?(id===null||id==='lighthouse'):kind==='view'?(id==='tower'||id==='room'&&data.room==='wall'):kind==='work'?(id==='maintain'&&data.id==='wall'):kind==='action'?(['back','close','return','facility-material'].includes(id)||id==='tower-room'&&data.room==='wall'||id==='facility-tab'&&data.tab==='maintain'||id==='maintain'&&data.id==='wall'):false;
      if(!allowed)tutorialHint();return allowed;
    }
    if(stage==='wait')return (kind==='work'||kind==='action')&&id==='wait';
    if(stage==='health')return kind==='view'&&id==='tutorial-health'||kind==='action'&&['back','close','tutorial-health-confirm'].includes(id);
    if(stage==='repair-result'||stage==='settlement')return kind==='action'&&['back','close','return'].includes(id);
    return false;
  }
  function setTutorial(stage,line=0){game.updateTutorial(stage,line);save();}
  function queueTutorial(){cancelAnimationFrame(tutorialResumeFrame);const ready=()=>{if(window.beaconWorld.getState().transitioning){tutorialResumeFrame=requestAnimationFrame(ready);return;}tutorialResumeFrame=requestAnimationFrame(resumeTutorial);};tutorialResumeFrame=requestAnimationFrame(ready);}
  function resumeTutorial(){
    tutorialResumeFrame=0;if(tutorialTalk)return;$('toast').classList.remove('show');let stage=tutorialStage();
    if(stage==='repair-result'){setTutorial('after-repair');stage='after-repair';}
    if(stage==='settlement'){setTutorial('after-settlement');stage='after-settlement';}
    if(window.BeaconTutorial.scripts[stage]){
      window.dispatchEvent(new Event('beacon:ui-block'));document.body.classList.add('tutorial-talking');
      tutorialTalk=window.BeaconTutorial.dialogue(stage,game.getState().tutorial.line,{onLine:line=>setTutorial(stage,line),onComplete:()=>{tutorialTalk=null;document.body.classList.remove('tutorial-talking');setTutorial({intro:'wall','after-repair':'wait','after-settlement':'health'}[stage]);resumeTutorial();}});return;
    }
    if(stage==='wait'){tutorialPointer?.destroy();tutorialPointer=window.BeaconTutorial.pointer();window.dispatchEvent(new Event('beacon:ui-block'));return;}
    if(stage==='health')open('tutorial-health',{},false);
  }
  function tutorialHealth(){dialog('体力与健康','TUTORIAL / HEALTH','合理安排工作、进食与休息。',window.BeaconTutorial.healthPage()+'<div class="game-footer">'+button('知道了','tutorial-health-confirm','','primary')+'</div>');document.body.classList.add('tutorial-health');}
  function tutorialClick(event){
    if(tutorialTalk){event.preventDefault();event.stopImmediatePropagation();tutorialTalk.advance();return true;}
    if(tutorialStage()==='wait'&&!event.target.closest('[data-action="wait"]')){event.preventDefault();event.stopImmediatePropagation();return true;}
    if(tutorialStage()!=='done'&&event.target.closest('#open-editor,#camera-settings')){event.preventDefault();event.stopImmediatePropagation();if(tutorialStage()==='wall')tutorialHint();return true;}
    return false;
  }
  function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(game.getState()));return true;}catch(e){return false;}}
  function load(){try{const raw=localStorage.getItem(SAVE_KEY)||localStorage.getItem('beaconman-game-v7')||localStorage.getItem('beaconman-game-v6')||localStorage.getItem('beaconman-game-v5')||localStorage.getItem('beaconman-game-v4')||localStorage.getItem('beaconman-game-v3')||localStorage.getItem('beaconman-game-v2')||localStorage.getItem('beaconman-game-v1');if(raw){game=Sim.createGame({state:JSON.parse(raw)});return true;}}catch(e){console.warn('经营存档未加载：'+e.message);}game=Sim.createGame();return false;}
  const alertMarker=(id,interactive=false)=>'<'+(interactive?'button type="button" data-action="ack-alert" data-id="'+id+'"':'span')+' class="condition-alert" data-alert="'+id+'" aria-label="'+(id==='board'?'有设施状态降档':CONFIG.facilities[id]?.short+'状态降档')+'">!</'+(interactive?'button':'span')+'>';
  function acknowledgeAlert(id){if(game.acknowledgeAlert(id)){save();hud();if(active)render();}}
  function remindMerchant(){if(tutorialStage()!=='done'||!Sim.merchantHintPending(game.getState())||performance.now()-lastMerchantHint<150)return;lastMerchantHint=performance.now();window.dispatchEvent(new CustomEvent('beacon:tutorial-hint',{detail:{text:'去码头看看吧'}}));}
  function seeContent(ids){if(!game.acknowledgeContent(ids))return false;save();return true;}
  const newMarker=id=>'<span class="condition-alert content-alert" data-new-content="'+id+'" aria-label="新内容已解锁">!</span>';
  function honorNotice(){return (pendingWake?.next||game)?.getState().honorNotice;}
  function showHonorNotice(returnToReport=false){
    if(!honorNotice())return false;window.BeaconAudio?.play('honor');settlement?.destroy();settlement=null;active='honor-up';params={returnToReport};render();focusMenu();return true;
  }
  async function presentWake(){
    if(!pendingWake||feedbackBusy)return;
    const pending=pendingWake,run=++feedbackRun;window.BeaconAudio?.play('sleep');feedbackBusy=true;active='sleep-transition';settlement?.destroy();settlement=null;$('game-modal').hidden=true;syncPanels();document.body.classList.add('sleep-transition');window.dispatchEvent(new Event('beacon:ui-block'));
    const wipe=window.BeaconSleepTransition.play({onBlack:()=>{if(run!==feedbackRun)return;game=pending.next;pendingWake=null;save();window.dispatchEvent(new Event('beacon:wake'));hud();}});periodAnimation=wipe;
    await wipe.finished;if(run!==feedbackRun)return;periodAnimation=null;feedbackBusy=false;document.body.classList.remove('sleep-transition');close();hud();
  }
  function cancelFeedback(){const busy=feedbackBusy;feedbackRun++;feedbackBusy=false;periodAnimation?.cancel();periodAnimation=null;document.body.classList.remove('time-transition','report-enter','facility-working','sleep-transition');document.querySelectorAll('.time-exit-ghost').forEach(el=>el.remove());return busy;}
  function animateEnergy(before,after,rects){
    const count=before.stamina-after.stamina;if(count<=0)return;
    const layer=document.createElement('div');layer.className='energy-burst';layer.setAttribute('aria-hidden','true');
    for(let index=after.stamina;index<before.stamina;index++){
      const r=rects[index];if(!r)continue;
      for(let i=0;i<12;i++){const shard=document.createElement('i');shard.className='energy-shard';shard.style.cssText='left:'+(r.x+(i%3)*r.width/3)+'px;top:'+(r.y+Math.floor(i/3)*r.height/4)+'px;width:'+(r.width/3+1)+'px;height:'+(r.height/4+1)+'px;--shard-x:'+((i%3-1)*19+(i%2?5:-5))+'px;--shard-y:'+(-18-Math.floor(i/3)*7)+'px;--shard-turn:'+(i%2?38:-32)+'deg';layer.appendChild(shard);}
    }
    document.body.appendChild(layer);setTimeout(()=>layer.remove(),760);
  }
  function fracturePeriod(path,bounds,fill,run,reduced){
    const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name),layer=svg('g'),defs=svg('defs'),animations=[],cx=bounds.x+bounds.width/2,cy=bounds.y+bounds.height/2;
    layer.classList.add('time-exit-ghost','time-shatter');layer.dataset.phase='shatter';layer.setAttribute('aria-hidden','true');layer.setAttribute('transform','translate('+cx+' '+cy+') scale(1.23) translate('+(-cx)+' '+(-cy)+')');layer.appendChild(defs);
    for(let i=0;i<12;i++){
      const col=i%3,row=Math.floor(i/3),w=bounds.width/3,h=bounds.height/4,x=bounds.x+col*w,y=bounds.y+row*h,id='period-shard-'+run+'-'+i,clip=svg('clipPath'),polygon=svg('polygon'),piece=svg('g'),shape=svg('path');
      clip.id=id;clip.setAttribute('clipPathUnits','userSpaceOnUse');polygon.setAttribute('points',[(x+.5)+','+(y+.5),(x+w-.4)+','+(y+.2),(x+w-.5)+','+(y+h-.6),(x+.3)+','+(y+h-.4)].join(' '));clip.appendChild(polygon);defs.appendChild(clip);
      piece.classList.add('time-shard');piece.setAttribute('clip-path','url(#'+id+')');piece.style.transformBox='view-box';piece.style.transformOrigin=(x+w/2)+'px '+(y+h/2)+'px';shape.setAttribute('d',path.getAttribute('d'));shape.setAttribute('fill',fill);piece.appendChild(shape);layer.appendChild(piece);
      animations.push(piece.animate([{opacity:1,transform:'translate(0,0) rotate(0deg) scale(1)'},{offset:.65,opacity:.95},{opacity:0,transform:'translate('+((col-1)*22+(i%2?5:-5))+'px,'+((row-1.5)*15-5)+'px) rotate('+((i-5)*7)+'deg) scale(.4)',filter:'blur(1.2px)'}],{duration:reduced?60:920,easing:'cubic-bezier(.2,.65,.3,1)',fill:'forwards'}));
    }
    return {layer,finished:Promise.all(animations.map(a=>a.finished.catch(()=>{}))),cancel(){animations.forEach(a=>a.cancel());}};
  }
  async function presentPeriodEnd(before,out){
    const run=++feedbackRun,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    feedbackBusy=true;active='transition';params={};$('game-modal').hidden=false;document.body.classList.add('game-modal-open','time-transition');syncPanels();hud(before);window.dispatchEvent(new Event('beacon:ui-block'));
    const path=document.querySelector('.time-segment[data-time-segment="'+before.slot+'"]'),ghost=path.cloneNode(true),style=getComputedStyle(path),fill=style.fill,bounds=path.getBBox(),startScale=style.transform==='none'?1:new DOMMatrixReadOnly(style.transform).a;
    path.classList.remove('current','available');path.classList.add('consumed');path.dataset.status='consumed';
    ghost.classList.remove('current','time-segment');ghost.classList.add('time-exit-ghost');ghost.dataset.phase='shake';ghost.removeAttribute('data-time-segment');ghost.removeAttribute('data-status');ghost.style.fill=fill;ghost.style.transformBox='view-box';ghost.style.transformOrigin=(bounds.x+bounds.width/2)+'px '+(bounds.y+bounds.height/2)+'px';ghost.setAttribute('aria-hidden','true');path.after(ghost);
    periodAnimation=ghost.animate([{transform:'scale('+startScale+') rotate(0deg)'},{offset:.14,transform:'scale(1.05) rotate(-1.7deg)'},{offset:.28,transform:'scale(1.08) rotate(1.9deg)'},{offset:.42,transform:'scale(1.13) rotate(-2.6deg)'},{offset:.56,transform:'scale(1.17) rotate(2.6deg)'},{offset:.7,transform:'scale(1.2) rotate(-1.8deg)'},{offset:.84,transform:'scale(1.22) rotate(1.5deg)'},{transform:'scale(1.23) rotate(0deg)'}],{duration:reduced?40:600,easing:'linear',fill:'forwards'});
    await periodAnimation.finished.catch(()=>{});if(run!==feedbackRun)return;
    window.BeaconAudio?.play('time-break');const shattered=fracturePeriod(path,bounds,fill,run,reduced);ghost.replaceWith(shattered.layer);periodAnimation.cancel();periodAnimation=shattered;
    await shattered.finished;if(run!==feedbackRun)return;
    shattered.layer.remove();periodAnimation.cancel();periodAnimation=null;active='report';params={};hud();render();document.body.classList.remove('time-transition');document.body.classList.add('report-enter');
    if(out.voyages.length)window.dispatchEvent(new CustomEvent('beacon:voyages',{detail:out.voyages}));
    periodAnimation=document.querySelector('.game-dialog').animate([{opacity:0,transform:'translateY(22px)'},{opacity:1,transform:'translateY(0)'}],{duration:reduced?60:280,easing:'cubic-bezier(.2,.7,.3,1)',fill:'both'});
    await periodAnimation.finished.catch(()=>{});if(run!==feedbackRun)return;
    periodAnimation.cancel();periodAnimation=null;feedbackBusy=false;document.body.classList.remove('report-enter');hud();if(settlement)settlement.start();else focusMenu();
  }
  function notify(text){window.BeaconAudio?.play('error');const el=active==='inventory'?$('warehouse-error'):$('game-error');if(el){el.hidden=false;el.innerHTML=moneyText(text);el.scrollIntoView({block:'nearest'});}}
  function phaseIcon(slot){
    const phase=slot<2?'morning':slot<4?'afternoon':slot===4?'evening':'night';
    const sun='<circle cx="16" cy="16" r="6"/><path d="M16 3v3m0 20v3M3 16h3m20 0h3M6.8 6.8l2.1 2.1m14.2 14.2 2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/>';
    const horizon='<path d="M4 23h24M8 19a8 8 0 0 1 16 0M16 3v4M5 10l3 3m16 0 3-3"/>';
    const graphic=phase==='night'?'<path d="M25 21A12 12 0 0 1 11 5a12 12 0 1 0 14 16Z"/><path d="M24 5v6m-3-3h6"/>':phase==='afternoon'?sun:horizon+(phase==='morning'?'<path d="M16 19V11m-3 3 3-3 3 3"/>':'<path d="M16 11v8m-3-3 3 3 3-3"/>');
    return '<svg class="phase-icon" data-phase="'+phase+'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+graphic+'</svg>';
  }
  function timeRing(state){
    const point=(radius,angle)=>{const a=angle*Math.PI/180;return [130+radius*Math.cos(a),130+radius*Math.sin(a)].map(n=>n.toFixed(2)).join(' ');};
    const sectors=SLOTS.map((name,i)=>{
      const start=-180+i*45+1.5,end=-180+(i+1)*45-1.5,mid=-180+(i+.5)*45;
      const path='M '+point(98,start)+' A 98 98 0 0 1 '+point(98,end)+' L '+point(64,end)+' A 64 64 0 0 0 '+point(64,start)+' Z';
      const label=point(115,mid).split(' ');
      const count=state.schedule.filter(v=>v.slot===i).length,position=point(81,mid);
      const ship=count?'<g class="time-voyage-marker '+(i<state.slot?'past':'')+'" data-voyage-slot="'+i+'" data-voyage-count="'+count+'" transform="translate('+position+')"><title>'+name+'：'+count+'艘船</title><g class="time-ship-art" fill="none" stroke="#466052" stroke-width=".65" stroke-linejoin="round" transform="translate('+(count>1?'-15 -7':'-11 -9')+') scale('+(count>1?'.39':'.5')+')">'+window.BeaconIcons.glyph('ship')+'</g>'+(count>1?'<text x="4" y="3" class="time-voyage-count">x'+count+'</text>':'')+'</g>':'';
      return '<path class="time-segment '+(i<4?'day ':i===4?'night evening ':'night deep-night ')+(i<state.slot?'consumed':'available')+(i===state.slot?' current':'')+'" data-time-segment="'+i+'" data-period="'+(i<4?'day':'night')+'" data-status="'+(i<state.slot?'consumed':'available')+'" d="'+path+'"><title>'+name+(i<state.slot?'：已消耗':'：尚未消耗')+'</title></path>'+ship+'<text class="time-segment-label '+(i<state.slot?'past':'')+'" data-time-label="'+i+'" x="'+label[0]+'" y="'+label[1]+'" text-anchor="middle" dominant-baseline="middle">'+name+'</text>';
    }).join('');
    return '<div class="time-ring"><svg viewBox="0 0 260 260" role="img" aria-label="第'+state.day+'天，当前'+SLOTS[state.slot]+'，剩余'+(8-state.slot)+'个时段">'+sectors+'</svg><div class="time-ring-center">'+phaseIcon(state.slot)+'<strong>'+SLOTS[state.slot]+'</strong><small>第 '+state.day+' 天</small></div></div>';
  }
  function energyMeter(state,compact=false){
    return '<div class="'+(compact?'panel-energy':'energy-card')+'" role="meter" aria-label="角色体力" aria-valuemin="0" aria-valuemax="4" aria-valuenow="'+state.stamina+'" title="剩余'+state.stamina+'点体力"><span class="energy-heading"><span class="energy-name">体力</span>'+window.BeaconIcons.svg('stamina','stamina-icon')+'</span><div class="energy-track">'+Array.from({length:4},(_,i)=>'<i class="energy-cell '+(i<state.stamina?'full':'')+'" data-energy-index="'+i+'" aria-hidden="true"></i>').join('')+'</div></div>';
  }
  function updateScene(){window.dispatchEvent(new CustomEvent('beacon:game-state',{detail:game.getState()}));}
  function sizeMenus(){
    const hud=document.querySelector('.game-hud'),header=document.querySelector('.overlay .top');
    hud.style.top=Math.ceil(Math.max(innerWidth>900?101:78,header.getBoundingClientRect().bottom+12))+'px';
    document.documentElement.style.setProperty('--panel-top',Math.ceil(hud.getBoundingClientRect().top)+'px');
    document.documentElement.style.setProperty('--mobile-menu-top',Math.ceil(hud.getBoundingClientRect().bottom+14)+'px');
  }
  function nightNote(state){
    return state.nightWorked?'<div class="game-note">已熬夜：睡觉、值守或活动到天亮后，次日下午1醒来，体力回满，不获整夜健康提升。'+(state.nightPenaltyPending?'熬夜健康降档将在醒来时结算。':'熬夜健康降档已结算。')+'深夜小憩也在此时醒来，但只恢复2点体力。</div>':'';
  }
  function workLabel(state){return state.health===0?'本次免体力':'1点体力';}
  function healthStatus(state){
    const icon=['health-energetic','health-normal','health-tired','health-rest'][state.health];
    const flag=(id,text)=>'<span class="health-flag" data-status="'+id+'">'+window.BeaconIcons.svg('status-'+id)+'<span>'+text+'</span></span>';
    return '<div class="health-status" data-health="'+state.health+'"><div class="health-name">'+window.BeaconIcons.svg(icon)+'<strong>'+Sim.HEALTH[state.health]+'</strong></div><div class="health-flags">'+(state.foodUsed?flag('fed','已进食'):'')+(state.workStreak?flag('worked','刚刚工作'):'')+'</div></div>';
  }
  function hud(displayState=null){
    if(!displayState&&window.beaconWorld?.getState().area==='dock')seeContent(['trade']);
    const s=displayState||game.getState(),power=Sim.hasPower(s),ships=s.schedule.filter(v=>v.slot===s.slot).length;
    document.querySelectorAll('[data-action="wait"]').forEach(el=>{el.disabled=feedbackBusy||s.health===3;el.title=s.health===3?'急需休息，请到床边睡觉':'结束当前时段并结算航次';el.innerHTML='<span class="wait-title">结束时段</span><kbd class="shortcut-key">Enter</kbd><span class="wait-period" data-period="'+(s.slot<4?'day':'night')+'" data-phase="'+(s.slot<4?'day':s.slot===4?'evening':'deep-night')+'">'+(ships?'<span class="wait-ships">'+resourceIcon('ship')+(ships>1?'<b>×'+ships+'</b>':'')+'</span>':'')+'<span class="wait-period-name">'+SLOTS[s.slot]+'</span></span>';});
    $('game-clock').innerHTML='<div class="temporal-main">'+timeRing(s)+energyMeter(s)+'</div><div class="time-environment">'+WEATHER[s.weather].name+' · '+(s.slot>=4?'灯光指引':'墙体指引')+' · '+(power?'当日供电就绪':'当日无电')+'</div>'+healthStatus(s)+(s.foodEffect.active?'<div class="food-effect-badge">持续饱腹 · 再推进'+(2-s.foodEffect.elapsed)+'格恢复体力</div>':'')+(s.nightWorked?'<div class="food-effect-badge night-rest-badge">'+(s.nightPenaltyPending?'熬夜待结算 · 次日下午1醒来后降档':'本夜已熬夜 · 健康降档已结算')+'</div>':'');
    const level=Sim.getHonorLevel(s);
    if(s.gmUnlocked)$('game-clock').insertAdjacentHTML('beforeend','<div class="gm-mode-badge">GM已启用 · 设施忽略荣誉限制</div>');
    $('game-resources').innerHTML=[['money','金钱',s.money],['honor','荣誉',s.honor]].map(([id,name,n])=>{
      const body='<span class="status-icon">'+(id==='honor'?'<small class="honor-level" title="已达成里程碑'+level+'级">等级'+level+'</small>':'')+resourceIcon(id)+'</span><span class="resource-caption"><span>'+name+'</span><b>'+(id==='money'?coinAmount(n):n)+'</b></span>';
      return id==='honor'?'<button type="button" class="game-resource honor-shortcut" data-resource="honor" data-action="honor" aria-label="查看荣誉值详情，当前荣誉'+n+'，等级'+level+'">'+body+'</button>':'<div class="game-resource" data-resource="'+id+'">'+body+'</div>';
    }).join('');
    document.querySelector('.board-shortcut').hidden=!Sim.owns(s,'board')||!Sim.featureUnlocked(s,'board');
    document.querySelector('.board-shortcut').innerHTML=resourceIcon('board')+'<span>信息看板</span><kbd class="shortcut-key">Q</kbd>'+(s.facilityAlerts.board?alertMarker('board'):'');
    sizeMenus();updateScene();
  }
  const button=(text,action,extra='',className='',disabled=false)=>'<button type="button" data-action="'+action+'" '+extra+' class="'+className+'" '+(disabled?'disabled':'')+'>'+text+'</button>';
  function itemTile(id,count,{name=ITEMS[id]||id,action=null,title=name+' ×'+count,className='',disabled=false,sellPrice=null}={}){
    const rarity=id==='water'?'green':FOODS[id]?.rarity||RESOURCES[id]?.rarity;
    const attributes='data-item="'+esc(id)+'" '+(rarity?'data-rarity="'+rarity+'" ':'')+'title="'+esc(title)+'"';
    if(sellPrice!==null)className+=' sell-priced';
    const body=resourceIcon(id==='water'||ITEMS[id]?id:'backpack')+'<span class="slot-name">'+itemName(id,name)+'</span>'+(count===null?'':'<b class="slot-count">'+esc(count)+'</b>')+(sellPrice===null?'':'<span class="slot-price" data-sell-price="'+sellPrice+'">'+coinAmount(sellPrice)+'</span>');
    return action?button(body,action,attributes,'inventory-cell item-tile '+className,disabled):'<div class="item-tile '+className+'" '+attributes+' role="listitem">'+body+'</div>';
  }
  function dialog(title,kicker,subtitle,body){
    $('game-modal').hidden=false;document.body.classList.add('game-modal-open');
    $('game-modal-title').textContent=title;$('game-modal-kicker').textContent=kicker;$('game-modal-subtitle').textContent=subtitle;
    $('game-modal-subtitle').classList.toggle('merchant-hours',active==='trade');
    $('game-modal-body').innerHTML='<div class="game-error" id="game-error" role="status" hidden></div>'+body;
    window.dispatchEvent(new Event('beacon:ui-block'));
  }
  function close(){
    if(active&&!feedbackBusy)window.BeaconAudio?.play('ui-close');
    if(active==='honor-up'){
      const fromReport=params.returnToReport;(pendingWake?.next||game).acknowledgeHonor();if(!pendingWake)save();document.body.classList.remove('honor-promotion-open');active=fromReport?'report':null;params={};if(!fromReport&&tutorialStage()!=='done')queueTutorial();
    }
    if(active==='report'&&report?.passedSlots.length&&honorNotice()){
      if(settlement&&!['done','empty'].includes(settlement.getState().phase)){settlement.skip();return;}showHonorNotice(true);return;
    }
    if(pendingWake){if(settlement&&!['done','empty'].includes(settlement.getState().phase)){settlement.skip();return;}presentWake();return;}const tutorialNext=active==='tutorial-health'?'done':active==='report'&&tutorialStage()==='repair-result'?'after-repair':active==='report'&&tutorialStage()==='settlement'?'after-settlement':null;settlement?.destroy();settlement=null;facilityResult?.destroy();facilityResult=null;const cancelled=cancelFeedback();active=null;params={};stack=[];facilityContext=null;tradeCarts=emptyTradeCarts();$('game-modal').hidden=true;document.body.classList.remove('game-modal-open','storage-only','trade-open','warehouse-visible','board-only','voyage-settlement','facility-working','facility-result','beach-result','tutorial-health');const guide=document.querySelectorAll('.menu-guide .guide-row>span');if(guide[0])guide[0].textContent='确认';if(guide[1])guide[1].textContent='取消/返回';$('warehouse-panel').hidden=true;$('noticeboard-panel').hidden=true;if(cancelled)hud();else updateScene();$('scene').focus({preventScroll:true});remindMerchant();if(tutorialNext){setTutorial(tutorialNext);queueTutorial();}}
  function focusMenu(){const scope=active==='inventory'?$('warehouse-panel'):active==='board'?$('noticeboard-panel'):$('game-modal-body');(scope.querySelector('[data-default]:not(:disabled)')||scope.querySelector('.primary:not(:disabled)')||scope.querySelector('.inventory-cell.selected:not(:disabled)')||scope.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});}
  function menuChoices(){
    const scope=active==='inventory'?$('warehouse-panel'):active==='board'?$('noticeboard-panel'):$('game-modal');
    return [...scope.querySelectorAll('button:not(:disabled),summary,input:not(:disabled),select:not(:disabled)')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
  }
  function navigateMenu(direction){
    const choices=menuChoices(),current=document.activeElement;if(!choices.includes(current)){choices[0]?.focus({preventScroll:true});return;}
    const a=current.getBoundingClientRect(),vertical=direction==='up'||direction==='down',sign=direction==='up'||direction==='left'?-1:1,center=r=>vertical?(r.top+r.bottom)/2:(r.left+r.right)/2,cross=r=>vertical?(r.left+r.right)/2:(r.top+r.bottom)/2;
    let best=null,bestScore=Infinity;
    for(const el of choices){if(el===current)continue;const b=el.getBoundingClientRect(),delta=(center(b)-center(a))*sign;if(delta<3)continue;const overlap=vertical?Math.min(a.right,b.right)-Math.max(a.left,b.left):Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top),score=(overlap>2?0:10000)+delta+Math.abs(cross(b)-cross(a))*2;if(score<bestScore){bestScore=score;best=el;}}
    if(best){best.focus({preventScroll:true});best.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
  function open(kind,nextParams={},push=true){if(!tutorialAllows('view',kind,nextParams))return;if(feedbackBusy||window.beaconWorld?.getState().transitioning)return;remindMerchant();const discoveries=kind==='tv'?['board','tv']:[featureForView(kind,nextParams)];const discovered=seeContent(discoveries);if(discovered)hud();const id=kind==='board'?'board':kind==='room'?nextParams.room:kind==='generator'?'generator':null;if(id&&Sim.featureUnlocked(game.getState(),id)&&Sim.owns(game.getState(),id)&&game.acknowledgeAlert(id)){save();hud();}$('camera-settings').open=false;document.body.classList.remove('camera-settings-open');if(active&&push)stack.push({kind:active,params:{...params},inventoryTab,context:facilityContext});else if(!active)stack=[];active=kind;params=nextParams;window.BeaconAudio?.play('ui-open');render();focusMenu();}
  function back(){if(active==='honor-up'){close();return;}const previous=stack.pop();if(previous)window.BeaconAudio?.play('ui-close');if(!previous){close();return;}active=previous.kind;params=previous.params;inventoryTab=previous.inventoryTab;facilityContext=previous.context;render();focusMenu();}
  function inventory(){dialog('仓库背包','STORAGE / INVENTORY','查看物品不消耗时间。','');}
  function warehouse(){
    const panel=$('warehouse-panel'),show=active==='inventory'||active==='trade';panel.hidden=!show;if(!show)return;
    const s=game.getState(),merchant=game.merchant(),canEat=active==='inventory'||active==='trade'&&tradeTab==='buy',selling=active==='trade'&&tradeTab==='sell';
    const entries=(inventoryTab==='items'?Object.entries(s.items):Object.entries(s.inventory).filter(([id])=>inventoryTab==='food'?!!FOODS[id]:inventoryTab==='power'?!!FUELS[id]:!FOODS[id]&&!FUELS[id])).filter(([,n])=>n>0);
    const rarityOrder=['green','blue','purple','orange'],rank=id=>rarityOrder.indexOf(FOODS[id]?.rarity||RESOURCES[id]?.rarity);
    // 先按稀有度整体排序，再分页；同档保持原有顺序，清水始终置顶。
    entries.sort(([a],[b])=>rank(a)-rank(b));
    if(inventoryTab==='food')entries.unshift(['water',1]);
    const pages=Math.max(1,Math.ceil(entries.length/40));warehousePage=Math.min(warehousePage,pages-1);const page=entries.slice(warehousePage*40,warehousePage*40+40);
    if(!page.some(([id])=>id===selectedItem))selectedItem=page[0]?.[0]||null;
    const top=$('warehouse-scroll')?.scrollTop||0;
    const cells=Array.from({length:40},(_,i)=>{const item=page[i];if(!item)return '<div class="inventory-cell item-tile empty" aria-hidden="true"></div>';
      const [id,n]=item,water=id==='water',food=FOODS[id],resource=RESOURCES[id],name=water?'清水':ITEMS[id]||id,chosen=-(tradeCarts.sell[id]||0),disabled=water?(selling||s.waterUsed):selling&&(!ITEMS[id]||n<=chosen);
      const description=water?(s.waterUsed?'今日已饮用，明天恢复':'每天免费一次，恢复1点体力，占本时段进食机会'):(food?.description||(JUNKS[id]?'仅可出售':FUELS[id]?'每份供电'+FUELS[id].days+'天':resource?'设施材料':'对外出售物品'));
      return itemTile(id,water?(s.waterUsed?'0/1':'1/1'):n,{name,action:selling?'sell-add':'inventory-select',title:name+' · '+(water?description:'×'+n+(description?' · '+description:''))+(selling&&chosen?' · 已选'+chosen:''),className:(id===selectedItem?'selected ':'')+(water&&s.waterUsed?'daily-used':''),disabled,sellPrice:selling&&ITEMS[id]?merchant.sellPrices[id]:null});
    }).join('');
    const water=selectedItem==='water',food=FOODS[selectedItem],n=s.inventory[selectedItem]||s.items[selectedItem]||0;
    const resourceDescription=JUNKS[selectedItem]?'仅可出售 · 当前卖价'+coinAmount(s.junkPrices[selectedItem])+' · 本档价格范围'+JUNKS[selectedItem].sellRange.map(coinAmount).join('～'):FUELS[selectedItem]?'发电站消耗品 · 每份供电'+FUELS[selectedItem].days+'天':MATERIALS[selectedItem]?'通用材料 · '+MATERIALS[selectedItem].tier+'级':'';
    const detail=water?'<strong>清水</strong><span>每天免费一次 · 恢复1点体力 · 占本时段进食机会</span><span>'+(s.waterUsed?'今日已饮用，明天恢复。':'剩余1次 · 可直接饮用，不消耗时间。')+'</span>':selectedItem?'<strong>'+itemName(selectedItem)+'</strong><span>持有 '+n+(selling&&ITEMS[selectedItem]?' · 卖价 '+coinAmount(merchant.sellPrices[selectedItem]):'')+(food?' · '+food.description:'')+'</span>'+(food?'<span>'+food.packaging+'</span>':resourceDescription?'<span>'+resourceDescription+'</span>':''):'<span>'+(inventoryTab==='items'?'尚未获得道具':'当前页暂无物品')+'</span>';
    const eat=canEat&&food?button((s.foodUsed?'本时段已进食 · ':'食用 · ')+food.description,'eat','data-food="'+selectedItem+'"','primary',n<1||s.foodUsed||s.health===3||(food.effect==='slow'?s.foodEffect.active:s.stamina>=4)):canEat&&water?button(s.waterUsed?'今日已饮水 · 明天恢复':s.foodUsed?'本时段已进食':'饮用清水 · 恢复1点','water','','primary',s.waterUsed||s.foodUsed||s.stamina>=4||s.health===3):'';
    panel.innerHTML='<header class="warehouse-head"><div><small>STORAGE</small><h2>'+'仓库背包'+'</h2></div>'+(active==='inventory'?button('×','back','aria-label="关闭仓库"','warehouse-close'):'<span class="game-pill">'+(selling?'点选出售':'物品库存')+'</span>')+'</header><div class="game-tabs inventory-tabs">'+[['food','食物'],['materials','材料'],['power','发电'],['items','道具']].map(([id,name])=>button(name,'inventory-tab','data-tab="'+id+'"',inventoryTab===id?'selected':'')).join('')+'</div><p class="warehouse-tip">'+(selling?'点击物品加入卖出清单；清水不可出售。':canEat?'食物与清水共用每时段一次进食机会；清水另限每天一次。':'点击查看物品；打开仓库可直接使用食物和清水。')+'</p><div class="game-error" id="warehouse-error" role="status" hidden></div><div class="warehouse-scroll" id="warehouse-scroll"><div class="inventory-grid">'+cells+'</div></div><footer class="warehouse-footer"><div class="warehouse-detail">'+detail+'</div>'+eat+'<div class="warehouse-pages"><small>4列 × 10行 · 同类叠加</small>'+(pages>1?button('‹','inventory-page','data-delta="-1"','',warehousePage===0)+'<span>'+(warehousePage+1)+'/'+pages+'</span>'+button('›','inventory-page','data-delta="1"','',warehousePage===pages-1):'')+'</div></footer>';
    $('warehouse-scroll').scrollTop=top;panel.setAttribute('role',active==='inventory'?'dialog':'region');panel.setAttribute('aria-modal',active==='inventory'?'true':'false');
  }
  function syncPanels(){document.body.classList.toggle('board-only',active==='board');$('noticeboard-panel').hidden=active!=='board';document.body.classList.toggle('storage-only',active==='inventory');document.body.classList.toggle('trade-open',active==='trade');document.body.classList.toggle('warehouse-visible',active==='inventory'||active==='trade');warehouse();}
  function bed(){
    const s=game.getState(),late=s.nightWorked||s.slot>=5,wake=late?'次日下午1':'次日上午1',nightHealth=s.nightPenaltyPending?'醒来结算熬夜降档':'熬夜健康降档已结算';
    dialog('床 · 休息','HOME / REST','选择休息方式，回车或空格确认，Esc取消。',nightNote(s)+'<div class="game-grid"><div class="game-card"><h3>小憩</h3><p>'+(s.slot>=5?'直接结束当日，次日下午1醒来；恢复2点体力，上限4。'+nightHealth+'，不获得健康提升。':'结束当前时段并跳过下一时段，恢复2点体力、健康提升一档。若跨过傍晚进入深夜，也会判定熬夜。')+'</p>'+button(s.slot>=5?'深夜小憩 · 次日下午1醒来':'确认小憩 · 跳过2时段','nap','','',s.health===3)+'</div><div class="game-card"><h3>睡觉</h3><p>结算睡眠期间航次，'+wake+'醒来，体力恢复满4点。'+(late?''+nightHealth+'，不获得整夜提升；正常睡眠仍可脱离急需休息。':'睡满整夜，健康提升一档。')+'</p>'+button('确认睡到'+wake,'overnight','','primary')+'</div></div>');
  }
  function lockedBody(id){
    const state=game.getState(),level=CONFIG.featureUnlocks[id],name=CONFIG.purchases[id]?.name||({safe:'低级打捞',deep:'危险打捞'})[id];
    let requirement=id==='board'?'第'+CONFIG.noticeboardUnlockDay+'天开放购买，当前第'+state.day+'天。':'需要里程碑'+level+'级 · 荣誉'+CONFIG.honorThresholds[level-1]+'。当前里程碑'+Sim.getHonorLevel(state)+'级。';
    if(id==='board'&&Sim.featureUnlocked(state,'board'))requirement='已取得购买资格，请到家中的电视位置购买信息看板。';
    if(id==='tv'&&!Sim.owns(state,'board'))requirement+=' 还需先购买信息看板。';else if(id==='tv'&&!Sim.featureUnlocked(state,'board'))requirement+=' 信息看板从第'+CONFIG.noticeboardUnlockDay+'天开放。';
    return '<div class="game-card milestone-locked" data-locked-id="'+id+'"><span class="game-pill lock-indicator" aria-label="已锁定">'+window.BeaconIcons.svg('lock','facility-lock-icon')+'</span><h3>'+name+'</h3><p>'+requirement+'</p><p>'+(CONFIG.purchases[id]?'达到条件后才可购买并使用。':'达到门槛后才可进行这项工作。')+'</p></div>';
  }
  function lockedDialog(){dialog('设施尚未解锁','MILESTONE / LOCKED','满足解锁条件后开放。',lockedBody(params.feature)+'<div class="game-footer">'+button('知道了','back','','primary')+'</div>');}
  function featureForView(kind,options){return kind==='room'?options.room:kind==='generator'?'generator':kind==='board'?'board':kind==='work'?({'salvage-safe':'safe','salvage-deep':'deep'})[options.facility]:null;}
  function purchaseBody(id){
    const s=game.getState(),spec=CONFIG.purchases[id];if(!Sim.featureUnlocked(s,id))return lockedBody(id);
    return '<div class="game-card facility-purchase" data-purchase-id="'+id+'"><span class="game-pill">可购买 · 尚未拥有</span><h3>'+spec.name+'</h3><p>'+(id==='board'?'购买后从主界面打开看板，集中查看灯塔设施状态。':id==='tv'?'购买后开放今天和明天的完整航行预告。':id==='generator'?'购买后可维护、升级并预约燃料；次日日初统一供能，购买当天不补投。':'购买后开放该设施的维护、升级'+(id==='control'?'、射灯换色和深夜值守':'')+'。')+'</p>'+costText({money:spec.price})+'<p>仅支付金币，不耗材料、体力或时间。<br>当前余额：'+coinAmount(s.money)+'</p>'+button('购买'+spec.name+' · '+coinAmount(spec.price),'purchase','data-id="'+id+'"','primary',s.money<spec.price)+'</div>';
  }
  function television(){
    if(seeContent(['board','tv']))hud();const s=game.getState();
    const featureCard=id=>'<div class="tv-feature" data-feature-id="'+id+'">'+purchaseBody(id)+'</div>';
    if(!Sim.owns(s,'board')){dialog('电视','HOME / FUNCTIONS','信息看板与电视','<div class="tv-features">'+featureCard('board')+featureCard('tv')+'</div>');return;}
    if(!Sim.featureUnlocked(s,'tv')||!Sim.owns(s,'tv')){dialog('电视','HOME / TELEVISION','购买后查看两日预告。',featureCard('tv'));return;}
    const days=game.forecast(2),rarities=Object.keys(Sim.SHIPS);
    const sections=days.map((day,index)=>{
      const label=index?'明天':'今天',title=label+'（第'+day.day+'天）';
      const cards=SLOTS.map((slot,i)=>{
        const ships=day.ships.filter(ship=>ship.slot===i).sort((a,b)=>rarities.indexOf(a.rarity)-rarities.indexOf(b.rarity));
        const icons=ships.map(ship=>'<span class="forecast-ship" data-rarity="'+esc(ship.rarity)+'" data-ship-id="'+esc(ship.id||'')+'" role="img" aria-label="'+esc(ship.name)+'" title="'+esc(ship.name)+'">'+resourceIcon('ship')+'</span>').join('');
        const current=index===0&&i===s.slot,past=index===0&&i<s.slot;
        return '<article class="forecast-card'+(past?' past':'')+(current?' current':'')+'" data-day="'+day.day+'" data-slot="'+i+'" data-period="'+(i<4?'day':'night')+'" aria-label="'+title+' '+slot+'，'+ships.length+'艘船"'+(current?' aria-current="time"':'')+'><h4>'+slot+'</h4><div class="forecast-vessels">'+icons+'</div></article>';
      }).join('');
      return '<section class="forecast-day" data-day="'+day.day+'" aria-labelledby="forecast-day-'+day.day+'"><header class="forecast-day-head"><h3 id="forecast-day-'+day.day+'">'+title+'</h3><span class="forecast-weather" data-weather="'+day.weather+'">'+window.BeaconIcons.svg('weather-'+day.weather,'weather-icon')+'<span>'+WEATHER[day.weather].name+'</span></span></header><div class="forecast-grid">'+cards+'</div></section>';
    }).join('');
    dialog('电视 · 航行时间表','HOME / FORECAST','今天与明天，每排四个时段。','<div class="forecast-board">'+sections+'</div>');
  }
  function honorMilestone(state){
    const level=Sim.getHonorLevel(state),next=level<CONFIG.honorThresholds.length?level+1:null,target=next?CONFIG.honorThresholds[next-1]:null,progress=next?Math.min(100,Math.max(0,state.honor/target*100)):100;
    const content=Object.fromEntries(HONOR_BENEFITS.map((text,i)=>[i+1,text]));
    return '<section class="noticeboard-milestone" data-level="'+level+'" data-next-level="'+(next||'')+'"><div class="milestone-heading">'+resourceIcon('honor')+'<div><small>荣誉里程碑</small><strong>等级'+level+'</strong></div></div><div class="milestone-track" role="progressbar" aria-label="荣誉里程碑进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+progress.toFixed(2)+'" aria-valuetext="当前荣誉'+state.honor+'，'+(next?'升级需要'+target:'已达最高等级')+'"><span class="milestone-fill" style="width:'+progress.toFixed(2)+'%"></span></div><div class="milestone-values"><span>当前 <b class="milestone-current">'+state.honor+'</b></span><span>'+(next?'升级 <b class="milestone-target">'+target+'</b>':'<b class="milestone-max">已满级</b>')+'</span></div><p class="milestone-next">'+(next?'等级'+next+'解锁'+content[next]:'已达最高等级，全部里程碑内容已解锁。')+'</p></section>';
  }
  function honorDetails(){
    const s=game.getState(),level=Sim.getHonorLevel(s);
    dialog('荣誉值详情','HONOR / MILESTONES','查看荣誉门槛与各级开放内容。','<div class="honor-details">'+honorMilestone(s)+'<div class="honor-levels">'+HONOR_BENEFITS.map((text,i)=>'<section class="honor-level-row '+(i+1<=level?'achieved':'')+'" data-honor-level="'+(i+1)+'"><div><strong>等级'+(i+1)+'</strong><span>荣誉 '+CONFIG.honorThresholds[i]+'</span></div><p>'+text+'</p></section>').join('')+'</div><p class="honor-rules-note">贸易第2天开放，信息看板第3天开放购买。设施取得购买资格后仍需支付金币；新行船时段与稀有度从次日船期生效。已达成的荣誉等级不会因荣誉减少而回退。</p></div><div class="game-footer honor-details-footer">'+button('确认','back','','primary')+'</div>');
  }
  function honorUpgrade(){
    const n=honorNotice();if(!n)return;
    document.body.classList.remove('voyage-settlement');
    const guide=document.querySelectorAll('.menu-guide .guide-row>span');if(guide[0])guide[0].textContent='确认';
    dialog('荣誉等级提升','HONOR / LEVEL UP','新的内容已解锁。','<div class="honor-promotion">'+resourceIcon('honor')+'<div class="honor-level-change"><strong>等级'+n.from+'</strong><span>→</span><strong>等级'+n.to+'</strong></div><div class="honor-unlocked">'+HONOR_BENEFITS.slice(n.from,n.to).map((text,i)=>'<section class="honor-level-row achieved" data-unlocked-level="'+(n.from+i+1)+'"><div><strong>等级'+(n.from+i+1)+'</strong><span>荣誉 '+CONFIG.honorThresholds[n.from+i]+'</span></div><p>'+text+'</p></section>').join('')+'</div></div><div class="game-footer honor-promotion-footer">'+button('确认','honor-up-confirm','','primary honor-promotion-confirm')+'</div>');
    document.body.classList.add('honor-promotion-open');
  }
  function informationBoard(){
    const s=game.getState(),colors=['#79b965','#cfd3cf','#edcb59','#d77165'];
    const rows=['wall','lens','generator','control'].map(id=>{
      const f=CONFIG.facilities[id],v=s.facilities[id],owned=Sim.owns(s,id),unlocked=Sim.featureUnlocked(s,id),status=Sim.facilityStatus(id,v.condition);
      return '<section class="noticeboard-facility" data-facility="'+id+'" data-owned="'+owned+'" data-state="'+(owned?status.index:'unbuilt')+'"><div class="noticeboard-row-head"><strong>'+({wall:'墙体',lens:'透镜室',generator:'发电站',control:'控制室'})[id]+(s.facilityAlerts[id]?alertMarker(id,true):'')+'</strong><span>'+(owned?status.name:unlocked?'未建造':'')+(!unlocked?window.BeaconIcons.svg('lock','facility-lock-icon'):'')+'</span></div>'+window.BeaconFacilityFeedback.meter(id,v.condition,owned)+'</section>';
    }).join('');
    dialog('信息看板','LIGHTHOUSE / STATUS','查看设施状态。','');
    $('noticeboard-panel').innerHTML='<header class="noticeboard-head"><div><small>LIGHTHOUSE STATUS</small><h2 id="noticeboard-title">信息看板</h2></div>'+button('×','back','aria-label="关闭信息看板"','warehouse-close')+'</header><div class="noticeboard-content">'+honorMilestone(s)+rows+'<div class="condition-legend">'+[[0,'80–100'],[1,'60–79'],[2,'20–59'],[3,'0–19']].map(([index,label])=>'<span><i style="background:'+colors[index]+'"></i>'+label+'</span>').join('')+'</div></div>';
  }
  function towerMenu(){
    const s=game.getState(),newContent=Sim.unseenContent(s);dialog('灯塔','LIGHTHOUSE / ROOMS','选择一个区域，回车或空格进入。','<div class="room-list">'+[['wall','墙体','日间航标与涂装'],['lens','透镜室','照明透镜与清洁维护'],['control','控制室','灯光控制与深夜值班']].map(([id,name,description])=>{
      const locked=!Sim.featureUnlocked(s,id),level=CONFIG.featureUnlocks[id],status=locked?'locked':Sim.owns(s,id)?'owned':'purchasable';
      return button('<div class="facility-row-heading"><strong>'+name+'</strong>'+(!locked&&s.facilityAlerts[id]?alertMarker(id):newContent.includes(id)?newMarker(id):'')+(locked?window.BeaconIcons.svg('lock','facility-lock-icon'):'')+'</div>'+(!locked?'<span>'+(Sim.owns(s,id)?description:'可购买建造')+'</span>':''),'tower-room','data-room="'+id+'" data-facility-state="'+status+'" aria-label="'+name+(locked?'，已锁定，里程碑'+level+'级、荣誉'+CONFIG.honorThresholds[level-1]+'解锁':'')+'"',locked?'facility-locked':'');
    }).join('')+'</div>');
  }
  function facilityCostTiles(cost){
    return '<div class="facility-cost-tiles">'+Object.entries(cost).filter(([id])=>id!=='money').map(([id,n])=>itemTile(id,n)).join('')+(cost.money?'<div class="item-tile" data-item="money" data-rarity="purple">'+resourceIcon('money')+'<span class="slot-name">金币</span><b class="slot-count">'+cost.money+'</b></div>':'')+'</div>';
  }
  function facilitySupply(s){
    return '<details class="facility-supply"><summary>日初供能 · 剩余'+s.powerDays+'天 · '+(Sim.hasPower(s)?'今天供电正常':'今天射灯未亮')+'</summary><p>预约次日投入1份材料；日中不补投。当前预约：'+(s.fuelChoice?ITEMS[s.fuelChoice]:'自动选择')+'</p><div class="fuel-choices">'+Object.entries(FUELS).map(([id,f])=>button(resourceIcon(id)+ITEMS[id]+' ×'+s.inventory[id]+'<small>次日1份 · 供能'+f.days+'天</small>','refuel','data-material="'+id+'" data-rarity="'+f.rarity+'"',s.fuelChoice===id?'selected':'',s.inventory[id]<1||s.fuelChoice===id)).join('')+'</div>'+button('取消预约 · 自动选择','refuel','data-material=""','',!s.fuelChoice)+'</details>';
  }
  function facilityBody(id){
    const s=game.getState();if(!Sim.featureUnlocked(s,id))return lockedBody(id);if(!Sim.owns(s,id))return purchaseBody(id);
    const f=CONFIG.facilities[id],v=s.facilities[id],status=Sim.facilityStatus(id,v.condition),tab=params.tab||'maintain';
    const tabs=[['maintain','设施维护'],['upgrade','设施升级'],...(id==='control'?[['color','颜色操作']]:[])];
    let content='';
    if(tab==='maintain'){
      const options=Sim.maintenanceOptions(s,id);if(!options.some(o=>o.material===params.material))params.material=(options.find(o=>s.inventory[o.material]>=o.quantity)||options[0])?.material;
      const selected=options.find(o=>o.material===params.material);
      content='<div class="facility-condition"><div class="facility-status-caption"><span>当前设施状态</span><b>'+status.name+'</b></div>'+window.BeaconFacilityFeedback.meter(id,v.condition)+'</div><p class="facility-section-label">选择维护材料</p><div class="facility-material-options" role="radiogroup" aria-label="维护材料">'+options.map(o=>'<div class="facility-material-option" data-material-choice="'+o.material+'">'+itemTile(o.material,o.quantity,{action:'facility-material',className:params.material===o.material?'selected':''}).replace('title="','role="radio" aria-checked="'+(params.material===o.material)+'" title="')+'<small>恢复'+o.recovery+'点 · 本次+'+o.actualRecovery+'</small><small'+(s.inventory[o.material]<o.quantity?' class="insufficient"':'')+'>持有 '+s.inventory[o.material]+' / 需要 '+o.quantity+'</small></div>').join('')+'</div><div class="game-footer facility-footer">'+button('维护<span class="facility-energy-cost">'+resourceIcon('stamina')+'×1</span>','maintain','data-id="'+id+'" data-material="'+(selected?.material||'')+'"','primary',!selected||v.condition>=100||!Sim.canWork(s)||s.inventory[selected.material]<selected.quantity)+'</div>'+(id==='generator'?facilitySupply(s):'');
    }else if(tab==='upgrade'){
      const cap=Sim.facilityLevelCap(s),full=v.level>=CONFIG.maxFacilityLevel,locked=v.level>=cap,cost=Sim.upgradeCost(id,v.level),required=CONFIG.milestoneLevelCaps.findIndex(n=>n>=v.level+1)+1;
      const label=full?'已达等级上限':locked?'荣誉等级达到'+required+'级解锁':'升级';
      content='<div class="facility-level-preview"><span>当前等级 <b>Lv.'+v.level+'</b></span>'+(!full?'<span>→</span><span>升级后 <b>Lv.'+(v.level+1)+'</b></span>':'')+'</div>'+(cost?'<p class="facility-section-label">升级所需材料与金币</p>'+facilityCostTiles(cost):'')+'<p class="facility-upgrade-note">升级效果待定</p><div class="game-footer facility-footer">'+button(label,'upgrade','data-id="'+id+'"','primary',full||locked||!Sim.canWork(s)||!!cost&&Object.entries(cost).some(([key,n])=>(key==='money'?s.money:s.inventory[key])<n))+'</div>';
    }else if(id==='control'){
      const selected=params.selectedColor||s.color,choices=[['white','白'],['green','绿'],['red','红'],['amber','黄']];
      content='<p class="facility-section-label">请选择颜色：</p><div class="facility-color-options" role="radiogroup" aria-label="射灯颜色">'+choices.map(([color,label])=>button(label,'facility-color-select','data-color="'+color+'" role="radio" aria-checked="'+(selected===color)+'"',selected===color?'selected':'')).join('')+'</div><p class="facility-color-current">当前保存：'+COLORS[s.color]+' · '+(Sim.hasPower(s)?'射灯已亮':'今天射灯未亮')+'</p>'+(v.condition<20?'<p class="game-note">控制室故障，维护到20状态后可换色。</p>':'')+'<div class="game-footer facility-footer">'+button('确认','color','data-color="'+selected+'"','primary',selected===s.color||!Sim.canWork(s)||v.condition<20)+'</div><div class="facility-watch"><h3>值夜班</h3><p>自动匹配余夜信号，次日下午1醒来；至少保留1点体力。</p>'+button(s.slot>=5?'确认值夜班':'深夜才能值班','watch','','',s.slot<5||s.stamina<1||s.health===3)+'</div>';
    }
    return '<section class="facility-details" data-facility="'+id+'" data-tab="'+tab+'"><div class="facility-summary"><span class="game-pill">Lv.'+v.level+'</span><p>'+f.description+'</p></div><div class="game-tabs facility-tabs" role="tablist" aria-label="设施操作">'+tabs.map(([key,label])=>button(label,'facility-tab','data-tab="'+key+'" role="tab" aria-selected="'+(tab===key)+'"',tab===key?'selected':'')).join('')+'</div><div class="facility-tab-content" role="tabpanel">'+content+'</div>'+(s.health===2?'<p class="facility-health-note">疲惫：工作有30%概率失败，仅消耗体力。</p>':s.health===0?'<p class="facility-health-note">精力充沛：本次工作免体力。</p>':'')+'</section>';
  }
  function room(){
    const id=params.room,name={lens:'透镜室',control:'控制室',wall:'墙体'}[id];
    dialog(name,'LIGHTHOUSE / '+id.toUpperCase(),'Esc返回灯塔列表。',facilityBody(id));
  }
  function generator(){dialog('发电站','LIGHTHOUSE / GENERATOR','设施维护与升级',facilityBody('generator'));}
  function beachWork(){
    const id=params.facility,s=game.getState(),fishing=id==='fishing',deep=id==='salvage-deep',type=fishing?'fishing':deep?'deep':'safe',name=fishing?'钓鱼台':deep?'大型垃圾堆':'小型垃圾堆';
    if(!fishing&&!Sim.featureUnlocked(s,deep?'deep':'safe')){dialog(name,'BEACH / LOCKED','海滩设施暂不升级。',lockedBody(deep?'deep':'safe'));return;}
    const preview=Sim.lootPool(s,type).filter(group=>group.weight>0&&group.items.length).map(group=>{
      const label=group.tier+'级'+({food:'食物',material:'材料',junk:'垃圾'})[group.category],rarity=['green','blue','purple','orange'][group.tier-1];
      return '<div class="item-tile beach-resource-type" role="listitem" data-category="'+group.category+'" data-tier="'+group.tier+'" data-rarity="'+rarity+'">'+label+'</div>';
    }).join('');
    const description=deep?'成功获得6份资源 · 今日成功率'+Math.round(WEATHER[s.weather].deepChance*100)+'%，失败时没有收获。完成打捞后有50%概率健康下降一档，可与连续工作或体力用光降档叠加。':fishing?'每次获得3份随机资源；相比低级打捞，更高概率获得食物。':'每次获得3份随机资源；相比钓鱼，更高概率获得材料。';
    dialog(name,'BEACH / WORK','工作不推进时间 · '+workLabel(s)+'。','<section class="beach-work-details" data-source="'+type+'"><p>'+description+'</p><h3>可能获得的资源</h3><div class="beach-resource-preview" role="list" aria-label="可能获得的资源类型">'+preview+'</div>'+(s.health===2?'<p class="game-note">疲惫：工作有30%概率失败。失败消耗体力，没有收获。</p>':'')+(s.stamina===1&&s.health!==0?'<p class="game-note">本次将用完体力，健康下降一档。</p>':'')+'<div class="game-footer beach-work-footer">'+button('打捞<span class="facility-energy-cost">'+resourceIcon('stamina')+'×1</span>',fishing?'fish':'salvage',fishing?'':'data-difficulty="'+(deep?'deep':'safe')+'"','primary',!Sim.canWork(s))+'</div></section>');
  }
  function dock(){
    const s=game.getState(),merchant=game.merchant();
    if(!merchant){close();return;}
    const recommendations=Sim.maintenanceRecommendations(s);
    const buy=tradeTab==='buy',cart=tradeCarts[tradeTab],total=Object.entries(cart).reduce((n,[id,q])=>n+q*(buy?merchant.prices[id]:merchant.sellPrices[id]),0),count=Object.values(cart).reduce((n,q)=>n+Math.abs(q),0);
    const tabs='<div class="game-tabs trade-tabs">'+[['buy','买入'],['sell','卖出']].map(([id,name])=>button(name,'trade-tab','data-tab="'+id+'"',tradeTab===id?'selected':'')).join('')+'</div>';
    const purchaseCard=([id,name])=>{
      const q=cart[id]||0,stock=merchant.stock[id],needed=recommendations[id]||[],reason=needed.map(id=>CONFIG.facilities[id].short).join('、');
      return '<article class="shop-item'+(needed.length?' recommended':'')+'" data-shop-item="'+id+'" data-recommended="'+!!needed.length+'" data-maintenance-for="'+needed.join(' ')+'">'+(needed.length?'<span class="condition-alert shop-recommend-alert" aria-label="'+reason+'维护材料推荐">!</span>':'')+itemTile(id,null,{title:name+(needed.length?' · 维护推荐：'+reason:''),className:'shop-tile'+(q?' selected':'')})+'<div class="shop-item-meta">'+(needed.length?'<span class="shop-recommendation">维护推荐 · '+reason+'</span>':'')+'<span>单价 <b>'+coinAmount(merchant.prices[id])+'</b></span><span>库存 '+stock+'</span></div><div class="quantity-stepper">'+button('−','trade-adjust','data-item="'+id+'" data-delta="-1" aria-label="减少购买'+name+'"','',q<=0)+'<output data-quantity="'+id+'">'+q+'</output>'+button('+','trade-adjust','data-item="'+id+'" data-delta="1" aria-label="增加购买'+name+'"','',q>=stock)+'</div></article>';
    };
    const purchases=buy?[['materials','材料',MATERIALS],['food','食品',FOODS]].map(([id,name,items])=>{
      const goods=Object.entries(ITEMS).filter(([key])=>items[key]&&merchant.stock[key]>0);
      if(id==='materials')goods.sort(([a],[b])=>Number(!!recommendations[b])-Number(!!recommendations[a])||Number(MATERIALS[a].type!=='pigment')-Number(MATERIALS[b].type!=='pigment'));
      return '<section class="purchase-section" data-category="'+id+'"><h3 class="purchase-section-title">'+name+'</h3>'+(goods.length?'<div class="shop-grid">'+goods.map(purchaseCard).join('')+'</div>':'<p class="shop-empty">暂时售罄</p>')+'</section>';
    }).join(''):'';
    const sales=buy?'':Object.entries(cart).filter(([,q])=>q<0).map(([id,q])=>'<article class="sell-line" data-sell-item="'+id+'">'+button(resourceIcon(id)+'<span><strong>'+itemName(id)+'</strong><small>单价 '+coinAmount(merchant.sellPrices[id])+' · 小计 '+coinAmount(-q*merchant.sellPrices[id])+'</small></span>','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"','sell-item-remove')+'<div class="quantity-stepper">'+button('−','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"')+'<output data-quantity="'+id+'">'+(-q)+'</output>'+button('+','sell-add','data-item="'+id+'" aria-label="增加出售'+ITEMS[id]+'"','',-q>=s.inventory[id])+'</div></article>').join('');
    dialog(merchant.name+' · '+(buy?'买入':'收购商'),'DOCK / '+(buy?'BUY':'SELL'),'商船到港：每天 下午1 · 下午2 · 傍晚1',tabs+'<div class="trade-instruction">'+(buy?'材料与食物统一选购，用 + / − 调整数量。':'收购商回收物品。从右侧仓库点选加入清单；点击清单中的商品或 − 减少数量。')+'</div><div class="'+(buy?'purchase-catalog':'sell-list')+'">'+(buy?purchases:sales||'<div class="empty-order">尚未选择商品<br><small>从右侧仓库点选要出售的物品。</small></div>')+'</div><div class="game-total"><div><p id="game-order-label">'+(buy?'购买':'卖出')+' '+count+' 件'+(buy&&total>s.money?' · 金钱不足':'')+'</p><b id="game-order-total">'+(buy?'支付 ':'获得 ')+coinAmount(Math.abs(total))+'</b></div>'+button(buy?'确认购买':'确认售卖','trade','','primary',count===0||(buy&&total>s.money))+'</div><p class="trade-departure">每日'+CONFIG.trade.slots.map(i=>SLOTS[i]).join('、')+'固定出现；买入与卖出清单分别保留，当前页签独立结算。</p>');
  }
  function adjustTrade(id,delta){
    if(active!=='trade'||!ITEMS[id])return;const s=game.getState(),merchant=game.merchant();if(!merchant){close();return;}
    const cart=tradeCarts[tradeTab],old=Math.abs(cart[id]||0),limit=Math.min(999,tradeTab!=='sell'?merchant.stock[id]:s.inventory[id]),n=Math.max(0,Math.min(limit,old+delta));
    if(n)cart[id]=tradeTab!=='sell'?n:-n;else delete cart[id];
    const scroller=$('game-modal-body').querySelector('.purchase-catalog,.sell-list'),top=scroller?.scrollTop||0;render();const next=$('game-modal-body').querySelector('.purchase-catalog,.sell-list');if(next)next.scrollTop=top;
  }
  function voyageCard(v){
    return '<div class="game-voyage"><div class="game-voyage-head"><div><h3>'+shipName(v)+'</h3><small>第'+v.day+'天 '+SLOTS[v.slot]+' · '+weatherName(v.weather)+'</small></div><div class="score">'+v.score+'<small>分</small></div></div><div class="game-score-lines">'+v.terms.map(t=>'<div><span>'+esc(t.name)+'</span><b class="'+(t.points<0?'minus':'')+'">'+signed(t.points)+'</b></div>').join('')+'</div><div class="game-reward"><span><span class="game-pill '+v.band.tone+'">'+esc(v.band.name)+'</span> 基础'+coinAmount(v.base)+' × '+v.band.multiplier+'</span><span><strong>'+coinAmount('+'+v.money)+'</strong> · <strong>'+signed(v.actualHonor??v.honor)+'</strong> 荣誉</span></div></div>';
  }
  function result(){
    if(report.type==='fish'||report.type==='salvage'){beachResult();return;}
    if(report.facility){facilityWorkResult();return;}
    if(report.passedSlots.length){voyageResult();return;}
    const s=game.getState();
    const drops=report.loot?(Object.keys(report.loot).length?'<div class="game-loot loot-grid" role="list" aria-label="获得的物品">'+Object.entries(report.loot).map(([id,n])=>itemTile(id,n)).join('')+'</div>':'<p class="loot-empty">本次未获得补给</p>'):'';
    const notices=report.notices.map(t=>'<div class="game-note blue">'+moneyText(t)+'</div>').join('');
    const passed=report.passedSlots.length?'第'+report.start.day+'天 '+SLOTS[report.start.slot]+' → 第'+s.day+'天 '+SLOTS[s.slot]:'时间未推进';
    dialog('工作记录','ACTION / VOYAGE REPORT',passed,'<div class="game-report-title'+(report.workFailed?' work-failed':'')+'" role="status">'+moneyText(report.title)+'</div>'+drops+notices+(report.voyages.length?report.voyages.map(voyageCard).join(''):(!report.passedSlots.length?'<p>时间未推进；当前时段的行船尚未结算，结束时段时结算。设施状态与物资变化已保存。</p>':'<p>本次没有船只经过。设施状态与物资变化已保存。</p>'))+'<div class="game-footer">'+button('继续安排','return','','primary')+button('返回场景','close')+'</div>');
  }
  function beachResult(){
    const entries=Object.entries(report.loot||{}),subtitle=report.workFailed?'疲惫，工作未完成':entries.length?'本次收获':'本次未获得资源';
    const risk=report.deepHealthRisk?.triggered?'<p class="beach-health-risk" role="status">危险打捞风险：'+Sim.HEALTH[report.deepHealthRisk.before]+' → '+Sim.HEALTH[report.deepHealthRisk.after]+(report.deepHealthRisk.before===report.deepHealthRisk.after?'（已处于最低健康状态）':'')+'</p>':'';
    const contents=entries.length?'<div class="game-loot loot-grid beach-loot-grid" role="list" aria-label="本次获得的资源">'+entries.map(([id,n])=>itemTile(id,n)).join('')+'</div>':'<p class="beach-loot-empty" role="status">'+(report.workFailed?'疲惫导致工作失败，体力已消耗，本次没有获得资源。':'本次没有获得资源。')+'</p>';
    dialog('打捞结算','BEACH / RESULT',subtitle,contents+risk+'<div class="game-footer beach-result-footer">'+button('确认','close','','primary beach-result-confirm')+'</div>');document.body.classList.add('beach-result');focusMenu();
  }
  function facilityWorkResult(){
    facilityResult?.destroy();const id=report.facility.id,name={wall:'墙体',lens:'透镜室',control:'控制室',generator:'发电站'}[id];
    dialog(name+' · '+(report.type==='maintain'?'维护':'升级')+'结算','FACILITY / RESULT',report.workFailed?'工作未完成':'工作已完成','<div id="facility-result-content"></div>');document.body.classList.add('facility-result');
    facilityResult=window.BeaconFacilityFeedback.createResult({host:$('facility-result-content'),report,onConfirm:close});
  }
  async function presentWork(before,out,payload){
    const run=++feedbackRun;feedbackBusy=true;active='facility-working';params={};$('game-modal').hidden=true;document.body.classList.add('game-modal-open','facility-working');syncPanels();window.dispatchEvent(new Event('beacon:ui-block'));
    const work=window.BeaconFacilityFeedback.work({type:out.type});periodAnimation=work;await work.finished;if(run!==feedbackRun)return;
    periodAnimation=null;feedbackBusy=false;window.BeaconAudio?.playAction(out);document.body.classList.remove('facility-working');report=out;if(out.type==='maintain'||out.type==='upgrade')report.facility={id:payload.id,before:before.facilities[payload.id],after:game.getState().facilities[payload.id]};active='report';params={};render();
  }
  function voyageResult(){
    settlement?.destroy();const first=report.passedSlots[0],last=report.passedSlots.at(-1),period='第'+first.day+'天 '+SLOTS[first.slot]+(report.passedSlots.length>1?' → 第'+last.day+'天 '+SLOTS[last.slot]:''),count=report.voyages.length;
    dialog('行船结算','VOYAGE / SETTLEMENT',period+' · '+count+'艘'+(count?' · 点击空白处快进':''),'<div id="voyage-settlement-content"></div>');document.body.classList.add('voyage-settlement');
    const guide=document.querySelectorAll('.menu-guide .guide-row>span');if(guide[0])guide[0].textContent='快进/确认';if(guide[1])guide[1].textContent='快进/关闭';
    settlement=window.BeaconVoyageSettlement.create({report,host:$('voyage-settlement-content'),onConfirm:close});if(!feedbackBusy)settlement.start();
  }
  function journal(){const s=game.getState();dialog('守塔日志','LOGBOOK / RESULTS','经营记录与逐项评分','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.history.slice(0,12).map(voyageCard).join('')+(!s.history.length?'<p>还没有已结算的航次。安排好工作后，结束当前时段，见证第一艘船通过。</p>':''));}
  function help(){if(params.page===1){dialog('体力与健康','HELP / HEALTH','玩法说明 · 第2页',window.BeaconTutorial.healthPage()+'<div class="game-footer">'+button('上一页','help-main')+button('返回游戏','close','','primary')+'</div>');document.body.classList.add('tutorial-health');return;}document.body.classList.remove('tutorial-health');dialog('接手这座灯塔','BEACONMAN / 操作与规则','场景空格交互 · 菜单WASD选择、回车或空格确认 · Esc返回。','<div class="game-welcome"><h3>走进区域，靠近设施，再开始工作。</h3><ol><li>WASD／方向键移动，Shift奔跑。小岛四区均可按空格进入独立场景；场景内靠近设施按空格交互。</li><li>角色可移动时Enter结束时段、Q打开信息看板、E打开仓库；菜单用WASD／四方向键按位置选择，Tab切换，回车或空格确认。Esc关闭当前菜单，再按Esc返回小岛。行船结算中，点击空白处或按回车／空格／Esc逐段快进；每次只完成当前船或总计，展示完成后确认关闭；若荣誉升级，再确认本次新增内容。点击左侧荣誉图标或数值可查看全部等级门槛与解锁内容。</li><li>仓库背包分食物、材料、发电、道具；木材、煤炭、燃料归入发电。随时可查看，仓库中可直接进食和饮水；床可小憩或睡觉；电视位置提供信息看板和电视两项功能；第3天起可花30金币购买看板，之后从主界面查看灯塔设施状态。电视需先购买看板，并达到荣誉4级，再花80金币购买，提供今天与明天预告。墙体和仓库默认可用；透镜室140、控制室160、发电站200金币，按里程碑解锁后购买。</li><li>工作只消耗1点体力，不推进时间；同一时段可多次工作。点击结束时段才结船。每时段食物与清水共用一次进食机会；清水另外每天限一次。</li><li>健康分精力充沛、正常、疲惫、急需休息。精力充沛使下一次工作免体力，随后回到正常。疲惫时工作有30%概率失败，体力照扣、材料和金币不扣，工作不完成。连续消耗第2点体力起，每次继续工作都会下降一档；体力用光也会降档，同次操作只降一档。进食、喝水、推进时段和休息打断连续消耗；走路、菜单和换设施不打断。急需休息时须睡到次日。</li><li>白天小憩跳过2时段，恢复2点体力、健康提升一档。傍晚睡觉可于次日上午1醒来，体力回满、健康提升一档；若继续进入深夜，记录熬夜，改为次日下午1醒来后健康下降一档。深夜小憩也到次日下午1，只恢复2点体力，并在醒来时结算熬夜降档。</li><li>控制室深夜值班至少保留1点体力，自动完成余夜，次日下午1醒来。贸易不推进时间、不消耗能量；第二天起，食品商、材料商、收购商每天下午1、下午2、傍晚1合并到港。</li><li>沙滩三处设施：钓鱼台可获得海产食物、材料与垃圾；小型垃圾堆进行低级打捞，大型垃圾堆进行危险打捞。荣誉不改变海滩掉落表；商店商品仍按荣誉解锁。无商船时码头没有贸易交互。</li></ol>'+milestoneTable()+'<p>行船基础分100：日间只看墙体，傍晚与深夜看透镜、控制室、发电站及射灯。80–100状态处于最好一档。低于80分无收入；80–99分获得一半；100–119分基础收入；120分起获得1.3倍。</p><p>日末按当天的天气损耗设备，次日开始前统一供能。发电站可以预约次日投料；日中不补投，日中修好也要等次日恢复射灯。控制室故障不能换色，但不会直接熄灯。</p><p>墙体和购入后的设施可维护，升级上限随里程碑提升至2／3／4级；升级消耗金币及材料，升级效果待定。设施详情通过维护／升级页签操作，控制室颜色页先选色再确认。维护与升级先播放1秒角色工作，再显示结算；维护结果可点击空白处跳过进度增长。存档自动保存在当前浏览器，布局编辑仍可用。GM工具可一键解锁购齐或升满全部设施。</p></div><div class="game-footer">'+button('下一页：体力与健康','help-health','','primary')+button('返回游戏','back')+button('新一轮','restart')+'</div>');}
  function milestoneTable(){
    const benefits=['墙体维护、钓鱼、进食与睡觉；仅白天行船。第二天独立开放贸易','低级打捞；设施上限2级','透镜室与发电站解锁后可购买；傍晚行船','达到电视荣誉门槛，先购买信息看板后可购买电视；设施上限3级','控制室解锁后可购买；深夜行船','危险打捞；设施上限4级'];
    return '<div class="milestone-list"><h3>荣誉里程碑</h3>'+benefits.map((text,i)=>'<p><b>'+ (i+1)+'级 · 荣誉'+CONFIG.honorThresholds[i]+'</b><br>'+text+'。船数沿用日期与天气规则；船种稀有度随里程碑提升。</p>').join('')+'</div>';
  }
  function gm(){const s=game.getState();dialog('GM工具','DEBUG / FACILITIES','立即生效并保存。','<div class="game-grid"><div class="game-card"><h3>全部解锁</h3><p>开放所有里程碑功能并购齐设施、信息看板和电视，设施等级保持不变。</p>'+button('一键解锁所有设施','gm-unlock-all','','primary')+'</div><div class="game-card"><h3>全部升满</h3><p>同时解锁购齐，墙体、透镜室、控制室、发电站全部升至4级。电视和仓库不设升级。</p>'+button('一键升满所有设施','gm-max-all','','primary')+'</div></div><p>不扣金币、材料、体力或时间；不改变设施状态与荣誉。发电站供能仍在次日日初生效。</p>'+(s.gmUnlocked?'<div class="game-footer">'+button('关闭GM解锁 · 恢复荣誉限制','gm-disable','','danger')+'</div>':'<p>GM未启用，当前按荣誉里程碑限制设施。</p>'));}
  function nightConfirmation(){const s=game.getState();dialog('深夜活动确认','NIGHT / CONFIRM','第'+s.day+'天 '+SLOTS[s.slot],'<div class="game-note night-confirm-message">'+(params.type==='wait'&&s.slot===4?NIGHT_WARNING:'继续进入深夜将视为熬夜，次日下午1醒来，醒来后健康下降一档，确认是否继续？')+'</div><div class="game-footer">'+button('确认进行','night-proceed','','primary')+button('取消','night-cancel')+'</div>');}
  function render(){const feature=featureForView(active,params);if(feature&&(!Sim.featureUnlocked(game.getState(),feature)||(active==='board'&&!Sim.owns(game.getState(),'board')))){active='locked';params={feature};}if(active==='honor')honorDetails();else if(active==='honor-up')honorUpgrade();else if(active==='locked')lockedDialog();else if(active==='board')informationBoard();else if(active==='inventory')inventory();else if(active==='tutorial-health')tutorialHealth();else if(active==='bed')bed();else if(active==='tv')television();else if(active==='tower')towerMenu();else if(active==='room')room();else if(active==='generator')generator();else if(active==='work')beachWork();else if(active==='trade')dock();else if(active==='night-confirm')nightConfirmation();else if(active==='report')result();else if(active==='journal')journal();else if(active==='help')help();else if(active==='gm')gm();else if(active==='restart')dialog('开始新一轮','NEW GAME','只重置经营进度，小岛布局草稿会保留。','<p>当前经营存档将被新的第1天进度替换。</p><div class="game-footer">'+button('确认开始新一轮','restart-confirm','','danger')+button('取消','back')+'</div>');syncPanels();}
  function perform(type,payload={},nightConfirmed=false){
    if(!tutorialAllows('work',type,payload))return;
    if(feedbackBusy||window.beaconWorld?.getState().transitioning)return;
    remindMerchant();const world=window.beaconWorld.getState(),context=facilityContext,state=game.getState();
    if(['eat','water'].includes(type)&&!(active==='inventory'||active==='trade'&&tradeTab==='buy')){notify('请先打开仓库选择食物或清水。');return;}
    if(['nap','overnight'].includes(type)&&!(world.area==='home'&&context?.id==='bed'&&active==='bed')){notify('请走到家中的床边选择休息。');return;}
    if(type==='watch'&&!(world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room==='control')){notify('请进入灯塔控制室选择值夜班。');return;}
    if(type==='color'&&!(world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room==='control')){notify('请进入灯塔控制室切换射灯颜色。');return;}
    if(['maintain','upgrade'].includes(type)&&!(world.area==='lighthouse'&&((context?.id==='generator'&&payload.id==='generator'&&active==='generator')||(context?.id==='tower'&&active==='room'&&params.room===payload.id)))){notify('请靠近对应设施交互。');return;}
    if(type==='refuel'&&!(world.area==='lighthouse'&&context?.id==='generator'&&active==='generator')){notify('请在发电站投入供电材料。');return;}
    if(type==='fish'&&context?.id!=='fishing'){notify('请靠近钓鱼台。');return;}
    if(type==='salvage'&&context?.id!==(payload.difficulty==='deep'?'salvage-deep':'salvage-safe')){notify('请靠近对应垃圾堆。');return;}
    if(type==='trade'&&!(world.area==='dock'&&context?.id==='merchant')){notify('请靠近在港商船。');return;}
    if(!nightConfirmed&&state.health<3&&!state.nightWorked&&((type==='wait'&&state.slot===4)||(type==='nap'&&[3,4].includes(state.slot)))){open('night-confirm',{type,payload});return;}
    if(type==='purchase'&&!((['tv','board'].includes(payload.id)&&world.area==='home'&&context?.id==='tv'&&active==='tv')||(payload.id==='generator'&&world.area==='lighthouse'&&context?.id==='generator'&&active==='generator')||(['lens','control'].includes(payload.id)&&world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room===payload.id))){notify('请靠近对应设施购买。');return;}
    const energyRects=[...document.querySelectorAll('.game-hud .energy-cell')].map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
    const previous=active?{kind:active,params:{...params},inventoryTab,context:facilityContext}:null,actionGame=['wait','nap','watch','overnight','recover'].includes(type)?Sim.createGame({state}):game,out=actionGame.act(type,payload);
    if(!out.ok){notify(out.error);return;}
    if(!['maintain','upgrade','fish','salvage'].includes(type))window.BeaconAudio?.playAction(out);
    if(actionGame!==game){if(out.rested&&out.end.day>state.day)pendingWake={next:actionGame,before:state};else game=actionGame;}
    if(['trade','eat','water'].includes(type)){
      if(type==='trade')tradeCarts[tradeTab]={};const s=game.getState(),merchant=game.merchant();
      for(const mode of ['buy','sell'])for(const [id,q]of Object.entries(tradeCarts[mode])){const limit=mode!=='sell'?(merchant?.stock[id]||0):s.inventory[id],n=Math.min(Math.abs(q),limit);if(n)tradeCarts[mode][id]=mode!=='sell'?n:-n;else delete tradeCarts[mode][id];}
    }else tradeCarts=emptyTradeCarts();
    if(out.rested&&!pendingWake){window.dispatchEvent(new Event('beacon:wake'));facilityContext={area:'home',id:'bed'};stack=[{kind:'bed',params:{},inventoryTab,context:facilityContext}];}
    if(tutorialStage()==='wall'&&type==='maintain'&&payload.id==='wall'&&!out.workFailed)game.updateTutorial('repair-result');
    if(tutorialStage()==='wait'&&type==='wait'){game.updateTutorial('settlement');tutorialPointer?.destroy();tutorialPointer=null;}
    if(!save())out.notices.push('浏览器未允许自动存档，请保持本页打开。');
    if(type==='wait'){if(!out.rested&&previous)stack.push(previous);report=out;presentPeriodEnd(state,out);return;}
    hud();animateEnergy(state,game.getState(),energyRects);
    if(['maintain','upgrade','fish','salvage'].includes(type)){presentWork(state,out,payload);return;}
    if(type==='water'||type==='eat'||type==='refuel'){
      render();focusMenu();
      return;
    }
    if(!out.rested&&previous)stack.push(previous);
    report=out;active='report';params={};render();focusMenu();
    if(out.voyages.length)window.dispatchEvent(new CustomEvent('beacon:voyages',{detail:out.voyages}));
  }
  function handleAction(event){
    if(feedbackBusy||window.beaconWorld?.getState().transitioning){event.preventDefault();return;}
    const target=event.target.closest('[data-action]');if(!target||target.disabled)return;
    remindMerchant();const action=target.dataset.action;if(!tutorialAllows('action',action,target.dataset))return;
    if(!['maintain','upgrade','salvage','fish','wait','eat','water','purchase','trade','refuel','color'].includes(action))window.BeaconAudio?.play('ui');
    if(action==='night-proceed'){
      if(active!=='night-confirm')return;
      const pending=params;back();perform(pending.type,pending.payload,true);
    }
    else if(action==='night-cancel')back();
    else if(action==='honor')open('honor');
    else if(action==='honor-up-confirm')close();
    else if(action==='gm-unlock-all'||action==='gm-max-all'||action==='gm-disable')perform(action);
    else if(action==='feature-info')open('locked',{feature:target.dataset.feature});
    else if(action==='board')open('board');
    else if(action==='ack-alert')acknowledgeAlert(target.dataset.id);
    else if(action==='purchase')perform('purchase',{id:target.dataset.id});
    else if(['maintain','upgrade'].includes(action))perform(action,{id:target.dataset.id,material:target.dataset.material});
    else if(action==='facility-tab'){params.tab=target.dataset.tab;if(params.tab==='color')params.selectedColor=game.getState().color;render();$('game-modal-body').querySelector('[data-action="facility-tab"][data-tab="'+params.tab+'"]')?.focus();}
    else if(action==='facility-material'){params.material=target.dataset.item;render();$('game-modal-body').querySelector('[data-action="facility-material"][data-item="'+params.material+'"]')?.focus();}
    else if(action==='facility-color-select'){params.selectedColor=target.dataset.color;render();$('game-modal-body').querySelector('[data-action="facility-color-select"][data-color="'+params.selectedColor+'"]')?.focus();}
    else if(action==='refuel')perform('refuel',{material:target.dataset.material||null});
    else if(action==='color')perform('color',{color:target.dataset.color});
    else if(action==='salvage')perform('salvage',{difficulty:target.dataset.difficulty});
    else if(action==='trade')perform('trade',{...(tradeTab==='sell'?{trader:'sell'}:{}),order:{...tradeCarts[tradeTab]}});
    else if(action==='trade-tab'){tradeTab=target.dataset.tab;render();focusMenu();}
    else if(action==='trade-adjust'){adjustTrade(target.dataset.item,Number(target.dataset.delta));$('game-modal-body').querySelector('[data-action="trade-adjust"][data-item="'+target.dataset.item+'"][data-delta="'+target.dataset.delta+'"]:not(:disabled)')?.focus({preventScroll:true});}
    else if(action==='sell-add'&&active==='trade'&&tradeTab==='sell'){selectedItem=target.dataset.item;adjustTrade(target.dataset.item,1);$('warehouse-panel').querySelector('[data-item="'+target.dataset.item+'"]:not(:disabled)')?.focus({preventScroll:true});}
    else if(action==='sell-remove'&&active==='trade'&&tradeTab==='sell'){adjustTrade(target.dataset.item,-1);$('game-modal-body').querySelector('[data-action="sell-remove"][data-item="'+target.dataset.item+'"]')?.focus({preventScroll:true});}
    else if(action==='eat')perform('eat',{food:target.dataset.food||'food1'});
    else if(['water','nap','wait','watch','overnight','fish'].includes(action))perform(action);
    else if(action==='tutorial-health-confirm')close();
    else if(action==='help-health'){params.page=1;render();focusMenu();}
    else if(action==='help-main'){params.page=0;render();focusMenu();}
    else if(action==='close')close();
    else if(action==='return'||action==='back')back();
    else if(action==='inventory'){inventoryTab='food';warehousePage=0;selectedItem=null;open('inventory',{});}
    else if(action==='inventory-tab'){inventoryTab=target.dataset.tab;warehousePage=0;selectedItem=null;if($('warehouse-scroll'))$('warehouse-scroll').scrollTop=0;warehouse();$('warehouse-panel').querySelector('[data-tab="'+inventoryTab+'"]')?.focus({preventScroll:true});}
    else if(action==='inventory-select'){selectedItem=target.dataset.item;warehouse();$('warehouse-panel').querySelector('[data-item="'+CSS.escape(selectedItem)+'"]')?.focus({preventScroll:true});}
    else if(action==='inventory-page'){warehousePage+=Number(target.dataset.delta);selectedItem=null;if($('warehouse-scroll'))$('warehouse-scroll').scrollTop=0;warehouse();}
    else if(action==='tower-room')open('room',{room:target.dataset.room});
    else if(action==='help'||action==='journal'||action==='restart'||action==='gm')open(action);
    else if(action==='journal-voyages')journal();
    else if(action==='journal-actions'){
      const s=game.getState();dialog('工作日志','LOGBOOK / DAILY ACTIONS','每日结算、行动与解锁记录','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.journal.map(row=>'<div class="game-journal-entry"><small>第'+row.day+'天 '+SLOTS[row.slot]+'</small>'+moneyText(row.text)+'</div>').join(''));
    } else if(action==='restart-confirm'){close();tutorialTalk?.destroy();tutorialTalk=null;tutorialPointer?.destroy();tutorialPointer=null;window.dispatchEvent(new Event('beacon:return-island'));window.dispatchEvent(new Event('beacon:reset-world'));game=Sim.createGame();save();hud();queueTutorial();}
  }
  function init(){
    const loaded=load();
    window.addEventListener('resize',sizeMenus);
    new ResizeObserver(sizeMenus).observe(document.querySelector('.overlay .top'));
    document.addEventListener('click',event=>{if(!startScreen)handleAction(event);});
    const blockWorkingInput=event=>{if(startScreen){if(!event.target.closest('#start-screen')){event.preventDefault();event.stopImmediatePropagation();}return;}if(feedbackBusy||window.beaconWorld?.getState().transitioning||tutorialStage()==='wait'&&!event.target.closest('[data-action="wait"]')||event.type==='wheel'&&tutorialTalk){event.preventDefault();event.stopImmediatePropagation();}};
    document.addEventListener('pointerdown',blockWorkingInput,true);
    document.addEventListener('wheel',blockWorkingInput,{capture:true,passive:false});
    document.addEventListener('click',event=>{if(startScreen){if(!event.target.closest('#start-screen')){event.preventDefault();event.stopImmediatePropagation();}return;}if(tutorialClick(event))return;if(feedbackBusy||window.beaconWorld?.getState().transitioning){event.preventDefault();event.stopImmediatePropagation();return;}if(active==='honor-up'&&!event.target.closest('.honor-promotion-confirm')){event.preventDefault();event.stopImmediatePropagation();return;}if(active==='report'&&document.body.classList.contains('beach-result')){if(event.target.closest('.beach-result-confirm'))return;event.preventDefault();event.stopImmediatePropagation();return;}if(active==='report'&&facilityResult){if(event.target.closest('.facility-result-confirm'))return;event.preventDefault();event.stopImmediatePropagation();facilityResult.skip();return;}if(active!=='report'||!settlement)return;if(!feedbackBusy&&event.target.closest('[data-action="settlement-confirm"]'))return;event.preventDefault();event.stopImmediatePropagation();if(!feedbackBusy)settlement.skip();},true);
    $('game-close').addEventListener('click',back);
    $('game-modal').addEventListener('click',event=>{if(event.target===$('game-modal'))back();});
    let warehouseDrag=null,suppressWarehouseClick=0;
    $('warehouse-panel').addEventListener('pointerdown',event=>{if(event.pointerType==='mouse'&&event.button===0&&event.target.closest('#warehouse-scroll'))warehouseDrag={id:event.pointerId,y:event.clientY,top:$('warehouse-scroll').scrollTop,moved:false};});
    $('warehouse-panel').addEventListener('pointermove',event=>{const d=warehouseDrag;if(!d||d.id!==event.pointerId)return;if(Math.abs(event.clientY-d.y)>6)d.moved=true;if(d.moved){event.preventDefault();$('warehouse-panel').setPointerCapture(event.pointerId);$('warehouse-scroll').scrollTop=d.top+d.y-event.clientY;}});
    const endWarehouseDrag=event=>{if(!warehouseDrag)return;if(warehouseDrag.moved)suppressWarehouseClick=performance.now()+200;if($('warehouse-panel').hasPointerCapture(event.pointerId))$('warehouse-panel').releasePointerCapture(event.pointerId);warehouseDrag=null;};
    $('warehouse-panel').addEventListener('pointerup',endWarehouseDrag);$('warehouse-panel').addEventListener('pointercancel',endWarehouseDrag);
    $('warehouse-panel').addEventListener('click',event=>{if(performance.now()<suppressWarehouseClick){event.preventDefault();event.stopImmediatePropagation();}},true);
    $('camera-settings').addEventListener('toggle',event=>document.body.classList.toggle('camera-settings-open',event.target.open));
    window.addEventListener('beacon:area-changed',event=>{if(event.detail.id==='dock'){if(seeContent(['trade']))hud();if($('toast').textContent==='去码头看看吧')$('toast').classList.remove('show');}else remindMerchant();if(active&&active!=='sleep-transition')close();});
    window.addEventListener('beacon:interact',event=>{
      if(feedbackBusy||window.beaconWorld?.getState().transitioning)return;
      const {area,id}=event.detail;if(window.beaconWorld.getState().area!==area)return;remindMerchant();
      facilityContext={area,id};stack=[];
      if(id==='tower')open('tower');else if(id==='generator')open('generator');else if(id==='bed')open('bed');
      else if(id==='kitchen'){inventoryTab='food';selectedItem=null;warehousePage=0;open('inventory',{kitchen:true});}
      else if(id==='tv')open('tv');
      else if(id==='merchant'&&game.merchant()){tradeTab='buy';tradeCarts=emptyTradeCarts();open('trade');}
      else if(['fishing','salvage-safe','salvage-deep'].includes(id))open('work',{facility:id});
    });
    window.addEventListener('keydown',event=>{
      if(startScreen){event.preventDefault();event.stopImmediatePropagation();if(['Enter','NumpadEnter','Space'].includes(event.code)&&!event.repeat)startScreen.advance();return;}
      if(tutorialTalk){event.preventDefault();event.stopImmediatePropagation();if(event.code==='Space'&&!event.repeat)tutorialTalk.advance();return;}
      if(tutorialStage()==='wait'){event.preventDefault();event.stopImmediatePropagation();if(['Enter','NumpadEnter'].includes(event.code)&&!event.repeat)perform('wait');return;}
      if(tutorialBlocked()&&!active){event.preventDefault();event.stopImmediatePropagation();return;}
      if(tutorialStage()!=='done'&&event.code==='F2'){event.preventDefault();event.stopImmediatePropagation();if(tutorialStage()==='wall')tutorialHint();return;}
      if(feedbackBusy||window.beaconWorld?.getState().transitioning){event.preventDefault();event.stopImmediatePropagation();return;}
      if((active==='inventory'&&event.code==='KeyE'||active==='board'&&event.code==='KeyQ')&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.target.closest('input,textarea,select,[contenteditable="true"]')){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)back();return;}
      if(active==='report'&&document.body.classList.contains('beach-result')&&['Enter','NumpadEnter','Escape','Space'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)close();return;}
      if(active==='report'&&facilityResult&&['Enter','NumpadEnter','Escape','Space'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;if(facilityResult.getState().phase==='done')close();else facilityResult.skip();return;}
      if(active==='report'&&settlement&&['Enter','NumpadEnter','Escape','Space'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;const phase=settlement.getState().phase;if(phase==='done'||phase==='empty')close();else settlement.skip();return;}
      if(!active){
        const shortcut=['Enter','NumpadEnter','KeyQ','KeyE'].includes(event.code),editing=event.target.closest('input,textarea,select,summary,[contenteditable="true"]')||window.beaconDemo?.getEditorState().open;
        if(shortcut&&!editing&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;if(event.code==='KeyE'){inventoryTab='food';warehousePage=0;selectedItem=null;open('inventory',{});}else if(event.code==='KeyQ'){if(Sim.owns(game.getState(),'board')&&Sim.featureUnlocked(game.getState(),'board'))open('board');}else if(!document.querySelector('[data-action="wait"]').disabled)perform('wait');return;}
        if(event.code==='Space'&&event.target.closest('button,summary,input')){event.preventDefault();event.stopImmediatePropagation();}return;
      }
      if(active==='honor-up'&&event.code==='Escape'){event.preventDefault();event.stopImmediatePropagation();return;}
      if(event.code==='Escape'){event.preventDefault();event.stopImmediatePropagation();back();return;}
      if(event.code==='Space'&&event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
      if(['Enter','NumpadEnter','Space'].includes(event.code)){
        event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;
        const selected=document.activeElement;
        if(selected.matches('button:not(:disabled),summary'))selected.click();
        else ($('game-modal-body').querySelector('[data-action="trade"]:not(:disabled),.primary:not(:disabled),button:not(:disabled)'))?.click();
        return;
      }
      const direction={KeyW:'up',KeyA:'left',KeyS:'down',KeyD:'right',ArrowUp:'up',ArrowLeft:'left',ArrowDown:'down',ArrowRight:'right'}[event.code];
      if(direction&&!event.target.closest('input,textarea,select,[contenteditable="true"]')&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();navigateMenu(direction);return;}
      if(event.code==='Tab'){
        const focusable=menuChoices();
        const first=focusable[0],last=focusable.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    },true);
    Object.defineProperty(window,'beaconGameUI',{value:{isOpen:()=>!!startScreen||!!active||tutorialBlocked(),allowTutorial:tutorialAllows,close,skipFacilityResult:()=>facilityResult?.skip(),skipSettlement:()=>settlement?.skip(),getState:()=>({view:active,busy:feedbackBusy,startup:startScreen?.getState()||null,pendingWake:pendingWake?{day:pendingWake.next.getState().day,slot:pendingWake.next.getState().slot}:null,tutorial:{...game.getState().tutorial,dialogue:tutorialTalk?.getState()||null,pointing:!!tutorialPointer},settlement:settlement?.getState()||null,facilityResult:facilityResult?.getState()||null,params:{...params},depth:stack.length,inventoryTab,context:facilityContext,tradeTab})}});
    Object.defineProperty(window,'beaconGame',{value:{getState:()=>game.getState(),preview:()=>game.preview(),getConfig:()=>JSON.parse(JSON.stringify(CONFIG))}});
    document.querySelector('.inventory-shortcut').innerHTML=resourceIcon('backpack')+'<span>仓库</span><kbd class="shortcut-key">E</kbd>';
    document.querySelector('.board-shortcut').innerHTML=resourceIcon('board')+'<span>信息看板</span>';
    hud();save();
    startScreen=window.BeaconStartScreen.create({onReveal:()=>{if(!showHonorNotice()&&tutorialStage()!=='done')queueTutorial();},onComplete:()=>{startScreen=null;hud();if(!active)$('scene').focus({preventScroll:true});}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

