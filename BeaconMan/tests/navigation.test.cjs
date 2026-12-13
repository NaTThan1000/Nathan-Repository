const {test}=require('node:test'),assert=require('node:assert/strict'),{findPath}=require('../src/navigation.js');
const bounds={minX:-10,maxX:10,minZ:-10,maxZ:10};
function path(change){return findPath({start:{x:-5,z:0},bounds,isWalkable:()=>true,distanceToTarget:p=>Math.hypot(p.x-5,p.z),reach:.5,...change});}
test('寻路在可行走范围到达目标附近，不修改起点',()=>{const start={x:-5,z:0},p=path({start});assert.ok(p.length);assert.ok(Math.hypot(p.at(-1).x-5,p.at(-1).z)<=.5);assert.deepEqual(start,{x:-5,z:0});assert.ok(p.every(p=>p.x>=-10&&p.x<=10&&p.z>=-10&&p.z<=10));});
test('遇到障碍绕行，各路径点均可行走且不斜穿角点',()=>{const walk=p=>!(Math.abs(p.x)<2&&Math.abs(p.z)<3),p=path({isWalkable:walk});assert.ok(p);assert.ok(p.some(p=>Math.abs(p.z)>=3));assert.ok(p.every(walk));for(let i=1;i<p.length;i++)if(p[i].x!==p[i-1].x&&p[i].z!==p[i-1].z){assert.ok(walk({x:p[i].x,z:p[i-1].z}));assert.ok(walk({x:p[i-1].x,z:p[i].z}));}});
test('无法到达的目标返回失败，不生成跨越障碍路径',()=>{assert.equal(path({isWalkable:p=>Math.abs(p.x)>1,maxNodes:4000}),null);});
test('已在交互范围不需要路线，距离目标按交互边缘计算',()=>{assert.deepEqual(path({start:{x:4.8,z:0}}),[]);});
test('目标附近若仍选中其他设施，继续寻路至指定设施的有效交互位置',()=>{const p=path({start:{x:4.8,z:0},isGoal:p=>p.x>=5.2&&Math.abs(p.z)<.1});assert.ok(p.length);assert.ok(p.at(-1).x>=5.2);});
