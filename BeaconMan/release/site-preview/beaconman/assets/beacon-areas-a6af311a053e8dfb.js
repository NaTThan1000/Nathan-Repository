
/* 四个独立3D区域，复用主角、镜头方向与移动逻辑。 */
(function(root){
  'use strict';
  root.BeaconAreas={create({THREE,materials:m,sourceZones}){
    const list=new Map(),labels=document.getElementById('area-labels');
    const mesh=(geo,mat,parent,x=0,y=0,z=0)=>{const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;};
    const box=(p,w,h,d,mat,x=0,y=0,z=0)=>mesh(new THREE.BoxGeometry(w,h,d),mat,p,x,y,z);
    const cyl=(p,a,b,h,mat,x=0,y=0,z=0,n=16)=>mesh(new THREE.CylinderGeometry(a,b,h,n),mat,p,x,y,z);
    function area(id,name,bounds,spawn){
      const scene=new THREE.Scene();scene.background=new THREE.Color('#759e9a');scene.fog=new THREE.Fog('#759e9a',60,110);
      const ambient=new THREE.HemisphereLight('#fff4d6','#668a83',2.2);scene.add(ambient);
      const sun=new THREE.DirectionalLight('#fff0c8',2.5);sun.position.set(-14,25,18);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:1,far:70});sun.shadow.normalBias=.04;scene.add(sun);
      const a={id,name,scene,bounds,spawn,wake:spawn,targets:[],ambient,sun,viewHeight:24,focus:{x:0,y:.45,z:0}};list.set(id,a);return a;
    }
    function target(a,id,name,x,z,w,d,{height=2,solid=true,enabled=true}={}){
      const group=new THREE.Group();group.position.set(x,0,z);a.scene.add(group);
      const material=new THREE.MeshBasicMaterial({color:'#f3d782',transparent:true,opacity:0,depthWrite:false,toneMapped:false});
      const points=[[-w/2-.18,-d/2-.18],[w/2+.18,-d/2-.18],[w/2+.18,d/2+.18],[-w/2-.18,d/2+.18]].map(([px,pz])=>new THREE.Vector3(px,.08,pz));
      const curve=new THREE.CatmullRomCurve3(points,true,'catmullrom',.1),halo=mesh(new THREE.TubeGeometry(curve,48,.05,5,true),material,group);halo.castShadow=false;
      const el=document.createElement('div');el.className='area-label';el.dataset.facility=id;el.textContent=name;el.hidden=true;labels.appendChild(el);
      const t={id,name,group,x,z,w,d,solid,enabled,material,label:el,labelHeight:height};
      a.targets.push(t);return t;
    }
    function floor(a,mat,shape='rect'){
      if(shape==='circle')cyl(a.scene,a.bounds.rx,a.bounds.rx,.55,mat,0,-.275,0,48);
      else if(shape==='ellipse'){const o=cyl(a.scene,1,1,.55,mat,0,-.275,0,48);o.scale.set(a.bounds.rx,1,a.bounds.rz);}
      else box(a.scene,a.bounds.rx*2,.55,a.bounds.rz*2,mat,0,-.275,0);
    }
    function exit(a,x,z,toward={x:0,z:1}){
      const angle=Math.atan2(toward.x,toward.z),cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
      const t=target(a,'exit','返回小岛',x,z,2.1*cos+sin,2.1*sin+cos,{height:.45,solid:false});
      const gate=new THREE.Group();gate.rotation.y=angle;t.group.add(gate);
      box(gate,2.1,.05,.9,m.lightWood,0,.06,0);for(const px of[-.85,.85])cyl(gate,.07,.09,.65,m.darkWood,px,.34,0,8);
      return t;
    }
    function roof(p,w,d,h,mat,x,y,z){const r=cyl(p,0,1,1,mat,x,y+h/2,z,4);r.scale.set(w*.72,h,d*.72);r.rotation.y=Math.PI/4;return r;}
    function crate(p,x,z,s=1){box(p,s,s,s,m.lightWood,x,s/2,z);for(const dx of[-s*.36,s*.36])box(p,s*.08,s*1.03,s*1.03,m.darkWood,x+dx,s/2,z);}
    function rock(p,x,z,s=.7){const o=mesh(new THREE.DodecahedronGeometry(s,0),m.rock,p,x,s*.35,z);o.scale.set(1.3,.65,.9);return o;}
    function water(a){const o=mesh(new THREE.PlaneGeometry(110,110),new THREE.MeshBasicMaterial({color:'#66999d'}),a.scene,0,-.6,0);o.rotation.x=-Math.PI/2;o.castShadow=false;return o;}
    const imported=root.BeaconAreaLayouts.build({THREE,m,sourceZones,list,area,target,mesh,box,cyl,roof,crate,rock,water,exit});
    const {ship,lantern}=imported;
    function enabled(t){return t.enabled&&t.group.visible;}
    function distance(t,p){return t.radius?Math.max(0,Math.hypot(p.x-t.x,p.z-t.z)-t.radius):Math.hypot(Math.max(Math.abs(p.x-t.x)-t.w/2,0),Math.max(Math.abs(p.z-t.z)-t.d/2,0));}
    function polygonPoint(p,points,margin){
      let inside=false,best=Infinity,nearest=null,area=0;
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [ax,az]=points[j],[bx,bz]=points[i],dx=bx-ax,dz=bz-az,len2=dx*dx+dz*dz;area+=ax*bz-bx*az;
        if((az>p.z)!==(bz>p.z)&&p.x<(bx-ax)*(p.z-az)/(bz-az)+ax)inside=!inside;
        const t=THREE.MathUtils.clamp(((p.x-ax)*dx+(p.z-az)*dz)/(len2||1),0,1),x=ax+t*dx,z=az+t*dz,d=(p.x-x)**2+(p.z-z)**2;
        if(d<best){best=d;nearest={x,z,nx:-dz/Math.sqrt(len2||1),nz:dx/Math.sqrt(len2||1)};}
      }
      if(inside&&best>=margin*margin)return{x:p.x,z:p.z,d:0};
      const sign=area>=0?1:-1,x=nearest.x+nearest.nx*margin*sign,z=nearest.z+nearest.nz*margin*sign;
      return{x,z,d:(x-p.x)**2+(z-p.z)**2};
    }
    function resolve(a,p,r){
      const b=a.bounds;
      if(b.shape==='polygon'){
        let best=polygonPoint(p,a.walkOutline,r);
        for(const [x0,x1,z0,z1]of a.extraWalk||[]){const x=THREE.MathUtils.clamp(p.x,x0+r,x1-r),z=THREE.MathUtils.clamp(p.z,z0+r,z1-r),d=(x-p.x)**2+(z-p.z)**2;if(d<best.d)best={x,z,d};}
        p.x=best.x;p.z=best.z;
      }else if(b.shape==='circle'||b.shape==='ellipse'){const q=Math.hypot(p.x/(b.rx-r),p.z/(b.rz-r));if(q>1){p.x/=q;p.z/=q;}}
      else if(b.shape==='dock'){
        const rects=[[-11,11,-1,9],[-6,-2,-9,1]];let best=null;
        for(const [x0,x1,z0,z1]of rects){const x=THREE.MathUtils.clamp(p.x,x0+r,x1-r),z=THREE.MathUtils.clamp(p.z,z0+r,z1-r),d=(x-p.x)**2+(z-p.z)**2;if(!best||d<best.d)best={x,z,d};}
        p.x=best.x;p.z=best.z;
      }else{p.x=THREE.MathUtils.clamp(p.x,-b.rx+r,b.rx-r);p.z=THREE.MathUtils.clamp(p.z,-b.rz+r,b.rz-r);}
      for(let pass=0;pass<2;pass++)for(const t of a.targets){if(!enabled(t)||!t.solid)continue;
        const dx=p.x-t.x,dz=p.z-t.z,w=t.w/2+r,d=t.d/2+r;
        if(t.radius){const length=Math.hypot(dx,dz),limit=t.radius+r;if(length<limit){p.x=t.x+(length?dx/length:1)*limit;p.z=t.z+(length?dz/length:0)*limit;}continue;}
        if(Math.abs(dx)<w&&Math.abs(dz)<d){if(w-Math.abs(dx)<d-Math.abs(dz))p.x=t.x+(dx>=0?w:-w);else p.z=t.z+(dz>=0?d:-d);}
      }
    }
    let lastState=null;
    function updateState(state){lastState=state;
      const merchant=root.BeaconSimulation.merchantFor(state);ship.enabled=!!merchant;ship.group.visible=!!merchant;ship.name=merchant?merchant.name+' · 贸易':'商船';ship.label.textContent=ship.name;
      if(ship.follow)ship.follow.visible=!!merchant;
      const featureIds={tv:'tv',generator:'generator','salvage-safe':'safe','salvage-deep':'deep'},Sim=root.BeaconSimulation,newContent=Sim.unseenContent(state);
      for(const a of list.values())for(const t of a.targets){
        const feature=featureIds[t.id];t.locked=!!feature&&!Sim.featureUnlocked(state,t.id==='tv'&&!Sim.owns(state,'board')?'board':feature);t.requiredLevel=feature?Sim.CONFIG.featureUnlocks[feature]:null;t.requiredHonor=t.requiredLevel?Sim.CONFIG.honorThresholds[t.requiredLevel-1]:null;
        t.label.classList.toggle('locked',t.locked);t.label.dataset.locked=String(t.locked);t.label.dataset.requiredHonor=t.requiredHonor??'';
        t.label.textContent=t.name;
        if(t.locked)t.label.insertAdjacentHTML('beforeend',root.BeaconIcons.svg('lock','facility-lock-icon'));
        const alertIds=t.id==='tower'?['wall','lens','control']:t.id==='generator'?['generator']:[],pending=alertIds.filter(id=>state.facilityAlerts?.[id]&&Sim.featureUnlocked(state,id));
        if(pending.length)t.label.insertAdjacentHTML('beforeend',t.id==='generator'?'<span class="condition-alert" data-alert="generator" aria-label="发电站状态降档提醒">!</span>':'<span class="condition-alert" data-alert="tower" aria-label="灯塔设施状态降档">!</span>');
        const discoveryIds=t.id==='tower'?['lens','control']:t.id==='tv'?['board','tv']:t.id==='merchant'?['trade']:feature?[feature]:[],fresh=discoveryIds.filter(id=>newContent.includes(id));
        if(fresh.length&&!pending.length)t.label.insertAdjacentHTML('beforeend','<span class="condition-alert content-alert" data-new-content="'+fresh.join(' ')+'" aria-label="新内容已解锁">!</span>');
        t.label.setAttribute('aria-label',t.name+(t.locked?'，已锁定，里程碑'+t.requiredLevel+'级、荣誉'+t.requiredHonor+'解锁':''));
        t.material.color.set(t.locked?'#98a197':'#f3d782');
      }
      for(const a of list.values()){const night=state.slot>=4;a.ambient.intensity=a.id==='home'?2.2:night?1.2:2.2;a.sun.intensity=a.id==='home'?2:night?.55:2.5;a.scene.background.set(a.id==='home'?'#6e8f84':night?'#294553':'#759e9a');a.scene.fog.color.copy(a.scene.background);}
      if(lantern)lantern.emissiveIntensity=state.slot>=4&&root.BeaconSimulation.owns(state,'lens')&&root.BeaconSimulation.hasPower(state)?2:.4;
    }
    function update(a,player,camera,viewport,time,hover=null){
      let near=null,best=1.7;
      for(const t of a.targets){if(enabled(t)){const d=distance(t,player.position);if(d<best){best=d;near=t;}}}
      for(const entry of list.values())for(const t of entry.targets){
        const highlighted=hover?hover===t:t===near;t.label.hidden=entry!==a||!enabled(t);t.label.classList.toggle('active',highlighted);t.material.opacity=highlighted?.8+Math.sin(time*4)*.15:0;
        if(!t.label.hidden){const p=new THREE.Vector3(t.x,t.labelHeight,t.z).project(camera),margin=Math.min(80,viewport.width/2-12),x=viewport.left+(p.x+1)*viewport.width/2;t.label.style.left=(t.locked?THREE.MathUtils.clamp(x,viewport.left+margin,viewport.left+viewport.width-margin):x)+'px';t.label.style.top=(viewport.top+(1-p.y)*viewport.height/2)+'px';}
      }
      return near;
    }
    function hide(){for(const a of list.values())for(const t of a.targets){t.label.hidden=true;t.material.opacity=0;}}
    return {list,update,updateState,resolve,hide,sync(){imported.sync();if(lastState)updateState(lastState);},groundHeight:(a,p)=>a.platform&&Math.hypot(p.x-a.platform.x,p.z-a.platform.z)<a.platform.r?a.platform.height:(a.floorY||0),info:()=>[...list.values()].map(a=>({id:a.id,name:a.name,bounds:a.bounds,walkOutline:a.walkOutline,extraWalk:a.extraWalk,spawn:a.spawn,reuse:a.import?{meshes:a.import.pairs.filter(p=>p.source.isMesh).length,sharedGeometries:a.import.pairs.filter(p=>p.source.isMesh&&p.source.geometry===p.copy.geometry).length,cutawayHidden:a.import.hidden?.length||0}:null,reusedModels:a.import?.pairs.filter(p=>p.copy.userData.editorId).map(p=>p.copy.userData.editorId)||[],targets:a.targets.map(t=>({id:t.id,name:t.name,x:t.x,z:t.z,w:t.w,d:t.d,radius:t.radius,enabled:enabled(t),locked:!!t.locked,requiredLevel:t.requiredLevel,requiredHonor:t.requiredHonor}))}))};
  }};
})(typeof globalThis!=='undefined'?globalThis:this);

