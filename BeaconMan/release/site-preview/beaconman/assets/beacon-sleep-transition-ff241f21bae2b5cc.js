
/* 睡眠结算确认后，黑屏合拢，再从中心揭开次日的家。 */
(function(root){
  'use strict';
  root.BeaconSleepTransition={play({onBlack}){
    const layer=document.createElement('div');layer.className='sleep-wipe';layer.setAttribute('aria-hidden','true');const radius=Math.hypot(innerWidth/2,innerHeight/2)+2,initialMask='radial-gradient(circle at 50% 50%,transparent '+radius+'px,#000 '+(radius+1)+'px)';layer.style.maskImage=initialMask;layer.style.webkitMaskImage=initialMask;document.body.appendChild(layer);
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?80:700;
    let frame=0,cancelled=false,resolve;const finished=new Promise(r=>resolve=r);
    function phase(name,done){
      layer.dataset.phase=name;layer.dataset.progress='0';let start=null;
      function tick(now){
        if(cancelled)return;if(start===null)start=now;
        const t=Math.min(1,(now-start)/duration),ease=t*t*(3-2*t),radius=Math.hypot(innerWidth/2,innerHeight/2)+2,r=radius*(name==='close'?1-ease:ease);
        const mask='radial-gradient(circle at 50% 50%,transparent '+r+'px,#000 '+(r+1)+'px)';layer.style.maskImage=mask;layer.style.webkitMaskImage=mask;layer.dataset.progress=String(t);
        if(t<1)frame=requestAnimationFrame(tick);else done();
      }
      frame=requestAnimationFrame(tick);
    }
    phase('close',()=>{layer.dataset.phase='black';layer.style.maskImage='none';layer.style.webkitMaskImage='none';onBlack();frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>phase('open',()=>{layer.remove();resolve();}));});});
    return {finished,cancel(){cancelled=true;cancelAnimationFrame(frame);layer.remove();resolve();}};
  }};
})(typeof globalThis!=='undefined'?globalThis:this);

