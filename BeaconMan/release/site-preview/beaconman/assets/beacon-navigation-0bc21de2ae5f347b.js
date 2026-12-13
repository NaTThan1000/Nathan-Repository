
/* 二维步行寻路；只计算路径，不移动角色或触发交互。 */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BeaconNavigation=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function findPath({start,bounds,isWalkable,distanceToTarget,isGoal,reach=1.4,step=.5,maxNodes=22000}){
    const goal=isGoal||(p=>distanceToTarget(p)<=reach);if(goal(start))return [];
    const key=(x,z)=>x+','+z,point=(x,z)=>({x:start.x+x*step,z:start.z+z*step}),cache=new Map(),nodes=new Map(),heap=[];
    function walk(x,z){const k=key(x,z);if(cache.has(k))return cache.get(k);const p=point(x,z),valid=p.x>=bounds.minX&&p.x<=bounds.maxX&&p.z>=bounds.minZ&&p.z<=bounds.maxZ&&isWalkable(p);cache.set(k,valid);return valid;}
    function push(n){heap.push(n);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p].f<=n.f)break;heap[i]=heap[p];i=p;}heap[i]=n;}
    function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=last.f)break;heap[i]=heap[c];i=c;}heap[i]=last;}return first;}
    const first={x:0,z:0,g:0,f:Math.max(0,distanceToTarget(start)-reach),parent:null};nodes.set('0,0',first);push(first);let visited=0;
    while(heap.length&&visited++<maxNodes){
      const n=pop(),k=key(n.x,n.z);if(nodes.get(k)!==n||n.closed)continue;n.closed=true;
      if(goal(point(n.x,n.z))){const path=[];for(let p=n;p.parent;p=p.parent)path.push(point(p.x,p.z));return path.reverse();}
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
        if(!dx&&!dz)continue;const x=n.x+dx,z=n.z+dz;if(!walk(x,z)||dx&&dz&&(!walk(n.x+dx,n.z)||!walk(n.x,n.z+dz)))continue;
        const p=point(x,z),g=n.g+step*(dx&&dz?Math.SQRT2:1),id=key(x,z),old=nodes.get(id);if(old&&old.g<=g)continue;
        const next={x,z,g,f:g+Math.max(0,distanceToTarget(p)-reach),parent:n};nodes.set(id,next);push(next);
      }
    }
    return null;
  }
  return {findPath};
});

