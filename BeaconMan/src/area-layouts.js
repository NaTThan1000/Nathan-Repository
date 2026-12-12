/* 子空间沿用主岛地块和模型，仅增加本轮要求的交互设施与室内细节。 */
(function(root){
  root.BeaconAreaLayouts={build(c){
    const {THREE,m,sourceZones,area,target,mesh,box,cyl,roof,crate,rock,water,exit}=c,imports=[];
    function find(group,id){let result=null;group.traverse(o=>{if(o.userData.editorId===id)result=o;});return result;}
    function pairs(source,copy,result=[]){result.push({source,copy});for(let i=0;i<source.children.length;i++)pairs(source.children[i],copy.children[i],result);return result;}
    function region(a,id,factor=1.12){
      const source=sourceZones.find(z=>z.id===id),copy=source.group.clone(true);copy.position.set(0,0,0);a.scene.add(copy);
      const entry={a,source:source.group,copy,pairs:pairs(source.group,copy),factor,profile:source.contour};imports.push(entry);
      for(const child of copy.children)if(child.material?.transparent&&!child.userData.editorId)child.visible=false;
      const shape=new THREE.Shape();source.contour.forEach(([x,z],i)=>i?shape.lineTo(x*factor,-z*factor):shape.moveTo(x*factor,-z*factor));shape.closePath();
      const floor=mesh(new THREE.ShapeGeometry(shape),id==='beach'?m.beach:m.lawn,copy,0,-.025,0);floor.rotation.x=-Math.PI/2;floor.castShadow=false;
      a.import=entry;return copy;
    }
    function follow(t,node,kind){t.follow=node;t.followKind=kind;return t;}
    function placeImported(a,node,x,z){
      // 只平移子场景副本；同步时仍保留主岛编辑器后续对原模型的调整。
      (a.import.localOffsets||=[]).push({node,x:x-node.position.x,z:z-node.position.z});return node;
    }
    const light=area('lighthouse','灯塔区',{shape:'polygon',rx:10,rz:9},{x:2.5,z:3.6});water(light);
    light.viewHeight=36;light.focus={x:0,y:6.5,z:-.5};const lightCopy=region(light,'lighthouse',1.45);
    const tower=follow(target(light,'tower','灯塔',-1.4,-1.4,7.2,7.2,{height:4}),find(lightCopy,'lighthouse-tower'),'tower');
    follow(target(light,'generator','发电站',3.2,.3,2.5,2.1,{height:2.5}),find(lightCopy,'maintenance-shed'),'box');exit(light,5.8,3.9,{x:11,z:6.8});
    const home=area('home','守塔人的家',{shape:'rect',rx:8.8,rz:6.25},{x:0,z:3.5});home.floorY=.3;home.wake={x:-2.8,z:-2.6};
    const sourceHouse=find(sourceZones.find(z=>z.id==='home').group,'home-house'),house=sourceHouse.clone(true);house.position.set(0,0,0);house.scale.set(sourceHouse.scale.x*3.4,sourceHouse.scale.y,sourceHouse.scale.z*3.4);home.scene.add(house);
    const houseEntry={a:home,source:sourceHouse,copy:house,pairs:pairs(sourceHouse,house),house:true,hidden:[]};imports.push(houseEntry);
    home.import=houseEntry;
    house.traverse(o=>{
      if(!o.isMesh)return;const p=o.geometry.parameters||{};
      if(Math.abs((p.width||0)-5.3)<.01&&Math.abs((p.height||0)-2.4)<.01){
        const visible=o.material.clone(),hidden=new THREE.MeshBasicMaterial({visible:false});visible.side=THREE.DoubleSide;o.material=[hidden,visible,hidden,visible,hidden,visible];
      }else if(o.material===m.roof||o.position.y>2.72||(o.position.z>1.8&&o.position.y>.4)){o.visible=false;houseEntry.hidden.push(o);}
    });
    for(let i=0;i<20;i++)box(home.scene,.86,.035,12.7,i%3?m.lightWood:m.wood,-8.5+i*.9,.29,0);
    box(home.scene,6,.025,3.8,m.blue,0,.33,1.1);for(const z of[-.55,2.75])box(home.scene,5.7,.01,.07,m.cream,0,.35,z);
    const bed=target(home,'bed','床 · 睡觉 / 小憩',-5.4,-3.1,3.8,3.4,{height:1.8});
    box(bed.group,3.7,.4,3.2,m.darkWood,0,.48,0);box(bed.group,3.55,.4,3,m.cream,0,.85,0);box(bed.group,3.6,1.35,.16,m.wood,0,1.15,-1.55);box(bed.group,3.5,.1,1.8,m.blue,0,1.1,.55);for(const x of[-.85,.85])box(bed.group,1.35,.15,.65,m.white,x,1.16,-.9);
    const kitchen=target(home,'kitchen','厨房 · 冰箱与大箱子',5,-2.8,5.2,3.8,{height:3.1});
    box(kitchen.group,1.6,2.6,1.55,m.cream,-1.7,1.6,-.7);box(kitchen.group,1.63,.06,1.58,m.blue,-1.7,1.5,-.7);box(kitchen.group,.07,.5,.1,m.navy,-1.15,2,.1);
    box(kitchen.group,2.4,1.1,1.65,m.wall,.6,.85,-.6);box(kitchen.group,2.6,.1,1.8,m.stoneLight,.6,1.46,-.6);for(const x of[.05,1.1])cyl(kitchen.group,.27,.27,.03,m.navy,x,1.53,-.6);crate(kitchen.group,.5,1.1,1.55);
    const tv=target(home,'tv','电视 · 两日航行预告',-.2,-4.8,2.6,1.4,{height:2.9});
    box(tv.group,2.5,.8,1.25,m.wood,0,.7,0);box(tv.group,2.4,1.5,.25,m.navy,0,2.1,0);box(tv.group,2.1,1.15,.08,m.blue,0,2.1,.17);for(let i=0;i<5;i++)box(tv.group,.24,.15+i*.12,.035,i%2?m.cream:m.yellow,-.7+i*.35,1.9+i*.06,.23);exit(home,0,6.7);
    const dock=area('dock','码头区',{shape:'polygon',rx:8,rz:12},{x:0,z:0});dock.focus.z=2;dock.viewHeight=24;water(dock);
    const dockCopy=region(dock,'dock',1.08);dock.extraWalk=[[-2.05,.45,2.5,11.1]];
    const ship=follow(target(dock,'merchant','商船 · 贸易',-3.1,8.2,1.8,4,{height:1.5,enabled:false}),find(dockCopy,'boat-1'),'box');exit(dock,4.8,-1.5,{x:11,z:-6.6});
    const beach=area('beach','沙滩区',{shape:'polygon',rx:10,rz:8},{x:-1.8,z:-1.5});beach.viewHeight=21;water(beach);const beachCopy=region(beach,'beach',1.12);
    const fish=target(beach,'fishing','钓鱼台',0,5.7,2.8,2.4,{height:2.1});box(fish.group,2.8,.22,2.4,m.wood,0,.1,0);for(let i=0;i<6;i++)box(fish.group,2.75,.05,.33,m.lightWood,0,.25,-1+i*.38);
    const rod=cyl(fish.group,.03,.06,2.8,m.darkWood,.6,1.55,0,8);rod.rotation.z=-.45;
    const line=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.2,2.8,0),new THREE.Vector3(2.3,.25,.8)]);fish.group.add(new THREE.Line(line,new THREE.LineBasicMaterial({color:'#e8dbb7'})));
    follow(target(beach,'salvage-safe','小型垃圾堆 · 低级打捞',3.7,6,3.6,1.8,{height:1}),placeImported(beach,find(beachCopy,'beach-driftwood'),3.7,6),'box');
    const deep=target(beach,'salvage-deep','大型垃圾堆 · 危险',7,3.6,3.2,2.8,{height:2.1});
    for(let i=0;i<7;i++){const o=box(deep.group,1.5,.15,.42,i%2?m.darkWood:m.wood,Math.sin(i*1.6)*.8,.15+i*.13,Math.cos(i)*.6);o.rotation.set(i*.04,i*.8,.1);}cyl(deep.group,.38,.45,1.25,m.blue,-1,.65,.1);crate(deep.group,.7,-.3,.8);exit(beach,-4.2,-3.8,{x:-10,z:-7.6});
    function sync(){
      for(const entry of imports){
        for(const {source,copy}of entry.pairs){
          if(copy===entry.copy){copy.position.set(0,0,0);copy.rotation.copy(source.rotation);copy.scale.copy(source.scale);if(entry.house)copy.scale.set(source.scale.x*3.4,source.scale.y,source.scale.z*3.4);}
          else{copy.position.copy(source.position);copy.rotation.copy(source.rotation);copy.scale.copy(source.scale);copy.visible=source.visible;}
          if(source.isLight){copy.intensity=source.intensity;copy.color.copy(source.color);}
        }
        if(entry.localOffsets)for(const {node,x,z}of entry.localOffsets){node.position.x+=x;node.position.z+=z;}
        if(entry.hidden)for(const o of entry.hidden)o.visible=false;
        if(!entry.house){for(const o of entry.copy.children)if(o.material?.transparent&&!o.userData.editorId)o.visible=false;}
        entry.a.scene.updateMatrixWorld(true);
        if(entry.profile)entry.a.walkOutline=entry.profile.map(([x,z])=>{const p=new THREE.Vector3(x*entry.factor,0,z*entry.factor).applyMatrix4(entry.copy.matrixWorld);return[p.x,p.z];});
      }
      for(const a of c.list.values())for(const t of a.targets){
        if(!t.follow)continue;const p=t.follow.getWorldPosition(new THREE.Vector3());t.x=p.x;t.z=p.z;t.group.position.set(t.x,0,t.z);
        if(t.followKind==='tower'){const scale=t.follow.getWorldScale(new THREE.Vector3());t.radius=1.2*Math.max(scale.x,scale.z);a.platform={x:t.x,z:t.z,r:2*Math.max(scale.x,scale.z),height:.285*scale.y};}
      }
    }
    sync();return{ship,lantern:null,sync};
  }};
})(typeof globalThis!=='undefined'?globalThis:this);
