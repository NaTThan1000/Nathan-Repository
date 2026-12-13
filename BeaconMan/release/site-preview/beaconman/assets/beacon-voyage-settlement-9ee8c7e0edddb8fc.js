
/* 逐船结算展示只读取已结算结果，不再次发奖或抽取随机数。 */
(function(root){
  'use strict';
  const Sim=root.BeaconSimulation,Icons=root.BeaconIcons;
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=value=>'<span class="coin-amount" aria-label="'+value+'金币"><span class="amount-number">'+value+'</span>'+Icons.svg('money')+'</span>';
  function create({report,host,onConfirm}){
    const ships=report.voyages,total=ships.reduce((sum,v)=>sum+v.money,0),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let phase=ships.length?'ship':'empty',index=0,frame=0,dead=false,started=false;
    const cards=ships.map((v,i)=>{
      const max=v.maxScore??Sim.scoreCeiling(v);
      return '<article class="settlement-ship" data-voyage-index="'+i+'" data-rarity="'+esc(v.rarity)+'" data-status="pending" hidden><header><h3>'+esc(v.name)+'</h3><small>第'+v.day+'天 '+Sim.SLOTS[v.slot]+'</small></header><div class="settlement-ship-core"><div class="settlement-ship-display"><div class="settlement-ship-art">'+Icons.svg('ship')+'</div><div class="settlement-ship-money">'+money(v.base)+'</div><small class="settlement-money-caption">基础金额</small></div><div class="settlement-score"><small class="settlement-score-max">'+max+'</small><div class="settlement-score-track" role="meter" aria-label="'+esc(v.name)+'行船评分" aria-valuemin="0" aria-valuemax="'+max+'" aria-valuenow="100"><div class="settlement-score-fill" style="height:'+Math.min(100,100/max*100)+'%"></div><i class="settlement-score-baseline" style="bottom:'+Math.min(100,100/max*100)+'%"></i></div><b class="settlement-score-value">100</b><small class="settlement-score-unit">分</small></div></div><div class="settlement-ship-band" aria-live="polite"></div></article>';
    }).join('');
    host.innerHTML=(ships.length?'<div class="settlement-ships" aria-label="逐船结算">'+cards+'</div>':'<p class="settlement-empty">本时间段没有行船</p>')+'<div class="settlement-footer"><div class="settlement-total" hidden><span>总计奖励</span>'+money(0)+'</div><button type="button" class="primary settlement-confirm" data-action="settlement-confirm" '+(ships.length?'hidden':'')+'>确认</button></div>';
    const row=host.querySelector('.settlement-ships'),tiles=[...host.querySelectorAll('.settlement-ship')],sum=host.querySelector('.settlement-total'),confirm=host.querySelector('.settlement-confirm');
    function setMoney(el,value){el.querySelector('.amount-number').textContent=String(value);el.querySelector('.coin-amount').setAttribute('aria-label',value+'金币');}
    function setShip(i,score,amount){const tile=tiles[i],max=ships[i].maxScore??Sim.scoreCeiling(ships[i]);tile.querySelector('.settlement-score-fill').style.height=Math.min(100,Math.max(0,score/max*100))+'%';tile.querySelector('.settlement-score-value').textContent=Number.isInteger(score)?String(score):score.toFixed(1);tile.querySelector('.settlement-score-track').setAttribute('aria-valuenow',String(score));setMoney(tile.querySelector('.settlement-ship-money'),amount);}
    function stop(){cancelAnimationFrame(frame);frame=0;}
    function tween({hold=0,duration,update,done}){
      stop();const start=performance.now();
      function tick(now){if(dead)return;const t=Math.min(1,Math.max(0,(now-start-hold)/duration)),eased=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;update(eased);if(t>=1){frame=0;done();}else frame=requestAnimationFrame(tick);}
      frame=requestAnimationFrame(tick);
    }
    function finishTotal(){stop();phase='done';if(total>0)root.BeaconAudio?.play('total');setMoney(sum,total);sum.dataset.status='done';confirm.hidden=false;confirm.focus({preventScroll:true});}
    function beginTotal(){phase='total';sum.hidden=false;sum.dataset.status='counting';tween({hold:reduced?0:160,duration:reduced?60:650,update:t=>setMoney(sum,Math.round(total*t)),done:finishTotal});}
    function beginShip(){
      phase='ship';const tile=tiles[index],v=ships[index];tile.hidden=false;tile.dataset.status='settling';setShip(index,100,v.base);
      const right=tile.getBoundingClientRect().right-row.getBoundingClientRect().right;if(right>0)row.scrollTo({left:row.scrollLeft+right+4,behavior:reduced?'instant':'smooth'});
      tween({hold:reduced?0:320,duration:reduced?60:1050,update:t=>setShip(index,t>=1?v.score:Math.round(100+(v.score-100)*t),Math.round(v.base+(v.money-v.base)*t)),done:finishShip});
    }
    function finishShip(){
      stop();const v=ships[index],tile=tiles[index];setShip(index,v.score,v.money);tile.dataset.status='done';tile.querySelector('.settlement-money-caption').textContent='奖励金额';tile.querySelector('.settlement-ship-band').textContent=v.band.name;
      if(v.money>0)root.BeaconAudio?.play('income');
      index++;if(index<ships.length)beginShip();else beginTotal();
    }
    function start(){if(started||dead)return;started=true;if(ships.length)beginShip();else confirm.focus({preventScroll:true});}
    function skip(){if(dead)return;if(!started){start();if(phase==='empty')return;}if(phase==='ship')finishShip();else if(phase==='total')finishTotal();}
    confirm.addEventListener('click',()=>{if(phase==='done'||phase==='empty')onConfirm();});
    return {start,skip,destroy(){dead=true;stop();},getState:()=>({phase,index,total,started,ships:ships.length})};
  }
  root.BeaconVoyageSettlement={create};
})(typeof globalThis!=='undefined'?globalThis:this);

