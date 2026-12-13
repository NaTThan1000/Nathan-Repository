
/* 设施状态条、角色工作过渡及已结算结果的展示。 */
(function(root){
  'use strict';
  const Sim=root.BeaconSimulation,colors=['#79b965','#cfd3cf','#edcb59','#d77165'];
  function meter(id,value,owned=true){
    const status=Sim.facilityStatus(id,value),ticks=[20,60,80].map(n=>'<i class="condition-tick" data-boundary="'+n+'" style="left:'+n+'%"></i>').join('');
    const axis=[0,20,60,80,100].map(n=>'<span style="left:'+n+'%"'+(n===0?' class="first"':n===100?' class="last"':'')+'>'+n+'</span>').join('');
    return '<div class="noticeboard-meter"><div class="condition-track" role="progressbar" aria-label="'+Sim.CONFIG.facilities[id].short+'状态" aria-valuemin="0" aria-valuemax="100"'+(owned?' aria-valuenow="'+value+'"':' aria-disabled="true"')+'><span class="condition-fill" style="width:'+(owned?value:0)+'%;background:'+colors[status.index]+'"></span>'+ticks+'</div><b class="condition-value">'+(owned?value:'—')+'</b><div class="condition-axis">'+axis+'</div></div>';
  }
  function updateMeter(host,id,value){
    const fill=host.querySelector('.condition-fill');fill.style.width=value+'%';fill.style.background=colors[Sim.facilityStatus(id,value).index];
    host.querySelector('.condition-track').setAttribute('aria-valuenow',String(value));host.querySelector('.condition-value').textContent=String(value);
  }
  function work({type='maintain'}={}){
    const overlay=document.createElement('div');overlay.className='facility-work-progress';overlay.setAttribute('role','progressbar');overlay.setAttribute('aria-label','角色工作中');overlay.setAttribute('aria-valuemin','0');overlay.setAttribute('aria-valuemax','100');overlay.innerHTML='<span>工作中</span><div><i></i></div>';document.body.appendChild(overlay);
    root.dispatchEvent(new CustomEvent('beacon:facility-work-start',{detail:{type}}));
    let frame=0,dead=false,resolve;const start=performance.now(),finished=new Promise(r=>resolve=r);
    function finish(){if(dead)return;dead=true;cancelAnimationFrame(frame);overlay.remove();root.dispatchEvent(new Event('beacon:facility-work-end'));resolve();}
    function tick(now){if(dead)return;const t=Math.min(1,(now-start)/1000),p=root.beaconWorld.projectPlayer();overlay.style.left=p.x+'px';overlay.style.top=p.y+'px';overlay.querySelector('i').style.width=t*100+'%';overlay.setAttribute('aria-valuenow',String(Math.round(t*100)));if(t>=1)finish();else frame=requestAnimationFrame(tick);}
    frame=requestAnimationFrame(tick);return {finished,cancel:finish};
  }
  function createResult({host,report,onConfirm}){
    const {id,before,after}=report.facility,isMaintenance=report.type==='maintain',failed=report.workFailed,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame=0,dead=false,phase=isMaintenance&&!failed?'charging':'done';
    host.innerHTML=(failed?'<p class="facility-failure" role="status">疲惫导致工作失败，体力已消耗，材料与金币未消耗。</p>':'')+(isMaintenance?'<div class="facility-result-status">'+meter(id,before.condition)+'</div><p class="facility-recovery">'+(failed?'设施状态未改变':'恢复 '+(after.condition-before.condition)+' 点状态')+'</p>':'<div class="facility-result-level"><small>当前设施等级</small><strong>Lv.'+after.level+'</strong><span>'+ (failed?'升级未完成':'Lv.'+before.level+' → Lv.'+after.level)+'</span></div><div class="facility-upgrade-effect"><h3>当前等级变动</h3><p>升级效果待定</p></div>')+'<div class="game-footer"><button type="button" class="primary facility-result-confirm" '+(phase==='charging'?'hidden':'')+'>确认</button></div>';
    const confirm=host.querySelector('.facility-result-confirm'),meterHost=host.querySelector('.facility-result-status');
    function finish(){if(dead)return;cancelAnimationFrame(frame);phase='done';if(isMaintenance)updateMeter(meterHost,id,after.condition);confirm.hidden=false;confirm.focus({preventScroll:true});}
    if(phase==='charging'){
      const start=performance.now();function tick(now){if(dead)return;const t=Math.min(1,(now-start)/(reduced?80:1100)),ease=1-Math.pow(1-t,3);updateMeter(meterHost,id,Math.round(before.condition+(after.condition-before.condition)*ease));if(t>=1)finish();else frame=requestAnimationFrame(tick);}frame=requestAnimationFrame(tick);
    }else finish();
    confirm.addEventListener('click',()=>{if(phase==='done')onConfirm();});
    return {skip(){if(phase==='charging')finish();},destroy(){dead=true;cancelAnimationFrame(frame);},getState:()=>({phase,id,type:report.type,before:before.condition,after:after.condition})};
  }
  root.BeaconFacilityFeedback={meter,work,createResult};
})(typeof globalThis!=='undefined'?globalThis:this);

