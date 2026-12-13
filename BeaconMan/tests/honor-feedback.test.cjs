const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../src/simulation.js');
function raw(change){const s=S.createGame({seed:12345}).getState();s.tutorial={stage:'done',line:0};s.facilities.wall.condition=100;change?.(s);return s;}
const boat=i=>({id:'honor-'+i,slot:0,rarity:'green',name:'沿岸渔船',base:20,color:'white'});
test('行船收入使荣誉晋升后记录前后等级，提示随存档保留',()=>{
 const g=S.createGame({state:raw(s=>{s.honor=10;s.schedule=[boat(0)];})}),r=g.act('wait');assert.deepEqual(r.honorPromotion,{from:1,to:2});assert.deepEqual(g.getState().honorNotice,{from:1,to:2});assert.equal(g.getState().honor,12);assert.equal(g.getState().money,20);assert.deepEqual(S.createGame({state:g.getState()}).getState(),g.getState());
});
test('同一次跨时段结算晋升多级合并展示，不改变每船金钱和荣誉',()=>{
 const g=S.createGame({state:raw(s=>{s.honor=10;s.schedule=Array.from({length:30},(_,i)=>boat(i));})}),r=g.act('overnight');assert.deepEqual(r.honorPromotion,{from:1,to:4});assert.deepEqual(g.getState().honorNotice,{from:1,to:4});assert.equal(r.voyages.length,30);assert.equal(g.getState().honor,70);assert.equal(g.getState().money,600);
});
test('确认提示只清除展示记录，不再发奖或改动时间、资源、等级',()=>{
 const g=S.createGame({state:raw(s=>{s.honor=10;s.schedule=[boat(0)];})});g.act('wait');const before=g.getState();assert.equal(g.acknowledgeHonor(),true);const after=g.getState();assert.equal(after.honorNotice,null);before.honorNotice=null;assert.deepEqual(after,before);assert.equal(g.acknowledgeHonor(),false);assert.equal(S.createGame({state:after}).getState().honorNotice,null);
});
test('未晋升、荣誉回落、满级与GM解锁不产生新的升级提示',()=>{
 for(const mutate of [s=>{},s=>{s.honor=0;s.honorLevel=3;},s=>{s.honor=220;s.honorLevel=6;},s=>{s.honor=12;s.honorLevel=2;s.facilities.wall.condition=0;}]){const g=S.createGame({state:raw(s=>{s.schedule=[boat(0)];mutate(s);})});assert.equal(g.act('wait').honorPromotion,undefined);assert.equal(g.getState().honorNotice,null);}const g=S.createGame();g.act('gm-max-all');assert.equal(g.getState().honorNotice,null);
});
test('多次尚未确认的晋升记录合并，不丢失较早的原等级',()=>{
 const g=S.createGame({state:raw(s=>{s.honor=28;s.honorLevel=2;s.honorNotice={from:1,to:2};s.schedule=[boat(0)];})});g.act('wait');assert.deepEqual(g.getState().honorNotice,{from:1,to:3});
});
test('旧档默认无待确认提示，非法等级和高于实际达成等级的提示拒绝载入',()=>{
 const old=raw();delete old.honorNotice;const original=structuredClone(old);assert.equal(S.createGame({state:old}).getState().honorNotice,null);assert.deepEqual(old,original);for(const value of [{from:0,to:2},{from:2,to:2},{from:3,to:2},{from:1,to:7},{from:1.5,to:2},{from:1,to:2},[],true])assert.throws(()=>S.createGame({state:{...old,honorNotice:value}}),/荣誉升级提示/);
});
