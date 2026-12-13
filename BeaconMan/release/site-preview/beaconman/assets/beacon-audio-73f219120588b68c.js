
/* 离线合成的海浪、海鸥与操作音效；使用独立随机源，不参与经营规则或存档。 */
(function(root){
  'use strict';
  const KEY='beaconman-audio-v1',defaults={environment:.55,effects:.65,muted:false};
  const clamp=value=>Math.max(0,Math.min(1,value));
  let settings={...defaults};
  try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved){for(const key of ['environment','effects'])if(Number.isFinite(saved[key]))settings[key]=clamp(saved[key]);settings.muted=saved.muted===true;}}catch(e){}
  let seed=0x62776d31;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  let ctx=null,master=null,environment=null,effects=null,sea=null,bank=null,started=false,unavailable=false,gullTimer=0,pauseTimer=0,area=null,lastUI=-1;
  const voices=new Set(),recent=[];
  function remember(name){recent.push(name);if(recent.length>32)recent.shift();}
  function ramp(param,value,duration=.12){const now=ctx.currentTime;param.cancelScheduledValues(now);param.setValueAtTime(param.value,now);param.linearRampToValueAtTime(value,now+duration);}
  function oceanBuffer(context){
    const rate=24000,seconds=32,blend=rate*2,length=rate*seconds,buffer=context.createBuffer(2,length,rate);
    for(let channel=0;channel<2;channel++){
      const raw=new Float32Array(length+blend);let low=0,mid=0;
      for(let i=0;i<raw.length;i++){
        const white=random()*2-1;low=low*.996+white*.004;mid=mid*.94+white*.06;
        const t=i/rate,swell=Math.pow((1+Math.sin(t*Math.PI/4+channel*.12))*.5,1.6),slow=(1+Math.sin(t*Math.PI/16-1))*.5;
        raw[i]=(low*3.2+mid*.8+white*.045)*(.34+swell*.7+slow*.16);
      }
      const data=buffer.getChannelData(channel);data.set(raw.subarray(0,length));
      // 将尾部延续的两秒交叉接到开头，循环接缝连续且没有停顿。
      for(let i=0;i<blend;i++){const t=i/blend;data[i]=raw[length+i]*Math.cos(t*Math.PI/2)+raw[i]*Math.sin(t*Math.PI/2);}
    }
    return buffer;
  }
  function gullBuffer(context,variant){
    const rate=24000,duration=variant?1.85:1.45,buffer=context.createBuffer(1,Math.floor(rate*duration),rate),data=buffer.getChannelData(0);let phase=0,rasp=0;
    const calls=variant?[[.07,.56,1],[.72,.39,.65],[1.21,.4,.42]]:[[.04,.72,1],[.88,.4,.5]];
    for(let i=0;i<data.length;i++){
      const t=i/rate;let sample=0;
      for(const [start,length,volume]of calls){
        const p=(t-start)/length;if(p<0||p>1)continue;
        const envelope=Math.pow(Math.sin(Math.PI*p),.8)*Math.min(1,p*18),pitch=690+310*Math.sin(Math.PI*Math.pow(p,.65))+75*Math.sin(p*13)+variant*95;
        phase+=2*Math.PI*pitch*(1+.012*Math.sin(t*83))/rate;rasp=rasp*.6+(random()*2-1)*.4;
        const trill=1-.12*Math.sin(t*171),voice=Math.sin(phase)+.27*Math.sin(2*phase+.4)+.12*Math.sin(3*phase);
        sample+=(voice*.19+rasp*.045)*envelope*volume*trill;
      }
      data[i]=sample;
    }
    return buffer;
  }
  function ensure(){
    if(ctx||unavailable)return !!ctx;
    const AudioContext=root.AudioContext||root.webkitAudioContext;if(!AudioContext){unavailable=true;updateControls();return false;}
    try{
      ctx=new AudioContext({latencyHint:'interactive'});master=ctx.createGain();master.gain.value=0;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-10;limiter.knee.value=12;limiter.ratio.value=6;limiter.attack.value=.005;limiter.release.value=.2;master.connect(limiter);limiter.connect(ctx.destination);
      environment=ctx.createGain();effects=ctx.createGain();environment.connect(master);effects.connect(master);
      bank={ocean:oceanBuffer(ctx),gulls:[gullBuffer(ctx,0),gullBuffer(ctx,1)]};
      const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=random()*2-1;bank.noise=noise;
      sea=ctx.createBufferSource();sea.buffer=bank.ocean;sea.loop=true;
      const low=ctx.createBiquadFilter(),high=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=4500;high.type='highpass';high.frequency.value=75;sea.connect(low);low.connect(high);high.connect(environment);sea.start();
      return true;
    }catch(e){unavailable=true;const failed=ctx;ctx=null;failed?.close().catch(()=>{});updateControls();return false;}
  }
  function playable(){return started&&!settings.muted&&!document.hidden&&ctx?.state==='running';}
  function source(buffer,bus,gain=1,delay=0,rate=1,pan=0){
    const node=ctx.createBufferSource(),level=ctx.createGain(),panner=ctx.createStereoPanner();node.buffer=buffer;node.playbackRate.value=rate;level.gain.value=gain;panner.pan.value=pan;node.connect(level);level.connect(panner);panner.connect(bus);voices.add(node);
    node.onended=()=>{voices.delete(node);node.disconnect();level.disconnect();panner.disconnect();};node.start(ctx.currentTime+delay);return node;
  }
  function note(frequency,delay=0,duration=.2,volume=.14,end=frequency,type='sine'){
    const now=ctx.currentTime+delay,node=ctx.createOscillator(),gain=ctx.createGain();node.type=type;node.frequency.setValueAtTime(frequency,now);node.frequency.exponentialRampToValueAtTime(Math.max(20,end),now+duration);gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(volume,now+.009);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);node.connect(gain);gain.connect(effects);voices.add(node);node.onended=()=>{voices.delete(node);node.disconnect();gain.disconnect();};node.start(now);node.stop(now+duration+.02);
  }
  function noise(delay,duration,volume,frequency,end=frequency){
    const now=ctx.currentTime+delay,node=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();node.buffer=bank.noise;filter.type='bandpass';filter.frequency.setValueAtTime(frequency,now);filter.frequency.exponentialRampToValueAtTime(Math.max(30,end),now+duration);filter.Q.value=.75;gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(volume,now+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);node.connect(filter);filter.connect(gain);gain.connect(effects);voices.add(node);node.onended=()=>{voices.delete(node);node.disconnect();filter.disconnect();gain.disconnect();};node.start(now,random());node.stop(now+duration+.02);
  }
  function play(name){
    if(!playable()||settings.effects===0)return;
    if(name.startsWith('ui')){if(ctx.currentTime-lastUI<.05)return;lastUI=ctx.currentTime;}
    remember(name);
    if(name==='ui'||name==='ui-open'){note(620,0,.075,.065,850);}
    else if(name==='ui-close'){note(530,0,.09,.055,390);}
    else if(name==='error'||name==='failure'){note(190,0,.18,.1,110);noise(.03,.13,.08,450,180);}
    else if(name==='work-maintain'||name==='work-upgrade'){for(let i=0;i<3;i++){noise(i*.29,.085,.24,1450,450);note(310+i*27,i*.29,.1,.055,160);}}
    else if(name==='work-fish'){noise(0,.33,.18,1300,350);note(470,.32,.22,.04,230);}
    else if(name==='work-salvage'){noise(0,.42,.14,1800,650);noise(.48,.24,.13,2300,900);note(1100,.72,.1,.035,700);}
    else if(name==='maintain'||name==='loot'){note(520,0,.18,.075);note(780,.11,.27,.065);}
    else if(name==='upgrade'||name==='purchase'){[523,659,784].forEach((f,i)=>note(f,i*.1,.36,.075));}
    else if(name==='income'||name==='trade'){[1320,1760,2090].forEach((f,i)=>{note(f,i*.06,.17,.045);note(f*.5,i*.06,.13,.025);});}
    else if(name==='total'){note(660,0,.24,.06);note(990,.1,.36,.065);}
    else if(name==='honor'){[523,659,784,1046].forEach((f,i)=>note(f,i*.13,.52,.085));}
    else if(name==='time-break'){noise(0,.32,.16,2400,420);[950,1350,1700].forEach((f,i)=>note(f,i*.035,.12,.03,f*.6));}
    else if(name==='water'){for(let i=0;i<3;i++)note(440-i*50,i*.12,.13,.065,170+i*20);noise(.05,.35,.035,1100,400);}
    else if(name==='eat'){noise(0,.13,.11,1900,700);noise(.16,.12,.08,1500,600);note(510,.27,.2,.04,670);}
    else if(name==='refuel'){noise(0,.18,.12,500,180);note(170,.04,.24,.08,100);}
    else if(name==='color'){note(740,0,.1,.055);note(990,.06,.18,.045);}
    else if(name==='sleep'){noise(0,.65,.1,750,150);}
    else if(name==='wake'){note(440,0,.4,.045);note(660,.15,.55,.045);}
  }
  function playAction(report){
    if(report.workFailed){play('failure');return;}
    const type=report.type;if(type==='fish'||type==='salvage'){if(Object.keys(report.loot||{}).length)play('loot');return;}
    if(['maintain','upgrade','purchase','trade','water','eat','refuel','color'].includes(type))play(type);
  }
  function stopVoices(){for(const voice of voices){try{voice.stop();}catch(e){}}}
  function planGull(first=false){
    clearTimeout(gullTimer);gullTimer=0;if(!playable()||settings.environment===0)return;
    gullTimer=setTimeout(()=>{gullTimer=0;if(playable()&&settings.environment>0){source(bank.gulls[random()<.5?0:1],environment,.38,0,.92+random()*.15,random()*1.5-.75);remember('gull');planGull();}},(first?6+random()*3:15+random()*16)*1000);
  }
  function apply(){
    clearTimeout(pauseTimer);pauseTimer=0;clearTimeout(gullTimer);gullTimer=0;
    if(!started)return;
    const audible=!settings.muted&&!document.hidden&&(settings.environment>0||settings.effects>0);
    if(audible){
      if(!ensure())return;
      const attenuation=area==='home'?.38:area==='lighthouse'?.52:1;
      ramp(environment.gain,settings.environment*attenuation);ramp(effects.gain,settings.effects);
      const resume=ctx.state==='running'?Promise.resolve():ctx.resume();resume.then(()=>{if(!settings.muted&&!document.hidden){ramp(master.gain,.8,.35);planGull(true);}}).catch(()=>{});
    }else if(ctx){ramp(master.gain,0,.06);stopVoices();pauseTimer=setTimeout(()=>{pauseTimer=0;if(settings.muted||document.hidden||settings.environment+settings.effects===0)ctx.suspend().catch(()=>{});},80);}
  }
  function save(){try{localStorage.setItem(KEY,JSON.stringify(settings));}catch(e){}}
  function updateControls(){
    const control=document.getElementById('audio-settings');if(!control)return;
    control.querySelector('strong').textContent=unavailable?'声音不可用':settings.muted?'声音 · 已静音':'声音';
    for(const key of ['environment','effects']){const slider=document.getElementById('audio-'+key);slider.value=Math.round(settings[key]*100);slider.disabled=unavailable;document.getElementById('audio-'+key+'-value').value=slider.value+'%';}
    const button=document.getElementById('audio-mute');button.textContent=settings.muted?'开启声音':'静音';button.setAttribute('aria-pressed',String(settings.muted));button.disabled=unavailable;
  }
  function setMuted(value){settings.muted=!!value;save();apply();updateControls();}
  function setVolume(kind,value){if(!['environment','effects'].includes(kind)||!Number.isFinite(value))return;settings[kind]=clamp(value);save();apply();updateControls();}
  function start(){if(started){apply();return;}started=true;apply();}
  function init(){
    const control=document.getElementById('audio-settings');if(control){
      for(const key of ['environment','effects'])document.getElementById('audio-'+key).addEventListener('input',event=>setVolume(key,Number(event.target.value)/100));
      document.getElementById('audio-mute').addEventListener('click',()=>setMuted(!settings.muted));
      control.addEventListener('toggle',()=>{if(control.open){const camera=document.getElementById('camera-settings');if(camera)camera.open=false;document.body.classList.remove('camera-settings-open');}});
      document.getElementById('camera-settings')?.addEventListener('toggle',event=>{if(event.target.open)control.open=false;});updateControls();
    }
    document.addEventListener('visibilitychange',apply);
    const retry=()=>{if(started&&ctx?.state==='suspended'&&!document.hidden&&!settings.muted)apply();};
    document.addEventListener('pointerdown',retry,{capture:true,passive:true});document.addEventListener('keydown',retry,true);
    root.addEventListener('beacon:area-changed',event=>{area=event.detail.id;apply();});
    root.addEventListener('beacon:facility-work-start',event=>play('work-'+event.detail.type));
    root.addEventListener('beacon:wake',()=>play('wake'));
    root.addEventListener('pagehide',()=>{clearTimeout(gullTimer);clearTimeout(pauseTimer);if(ctx)ctx.suspend().catch(()=>{});});
    root.addEventListener('pageshow',()=>{if(started)apply();});
  }
  root.BeaconAudio={start,play,playAction,setMuted,setVolume,getState:()=>({started,available:!unavailable,context:ctx?.state||'not-created',...settings,area,looping:!!sea,gullScheduled:!!gullTimer,voices:voices.size,recent:[...recent]})};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(typeof globalThis!=='undefined'?globalThis:this);

