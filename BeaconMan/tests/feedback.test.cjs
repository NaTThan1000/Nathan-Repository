const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/simulation.js');
function game(change){const s=S.createGame({seed:12345}).getState();s.day=3;s.honorLevel=6;for(const id of Object.keys(s.owned))s.owned[id]=true;change?.(s);return S.createGame({state:s});}
function ok(g,type,payload){const r=g.act(type,payload);assert.equal(r.ok,true,r.error);return r;}
test('逐船展示上限按设施齐全计算，白天100、傍晚及深夜130，与当前购买供电无关',()=>{
 for(let slot=0;slot<8;slot++)for(const owned of [true,false]){const g=game(s=>{for(const id of ['lens','control','generator'])s.owned[id]=owned;s.powerReady=false;s.powerDays=0;});const ship={id:'ceiling',slot,rarity:'green',name:'沿岸渔船',base:20,color:'white'},v=S.scoreShip(g.getState(),ship);assert.equal(S.scoreCeiling(ship),slot<4?100:130);assert.equal(v.maxScore,slot<4?100:130);assert.ok(v.score<=v.maxScore);}
});
test('结算结果保存原基础金额、最终得分和金额，读取结果不重复发奖',()=>{
 const g=game(s=>{s.slot=0;s.facilities.wall.condition=70;s.schedule=[{id:'a',slot:0,rarity:'green',name:'沿岸渔船',base:25,color:'white'},{id:'b',slot:0,rarity:'blue',name:'商贸货轮',base:31,color:'white'}];}),before=g.getState(),r=ok(g,'wait');assert.deepEqual(r.voyages.map(v=>[v.base,v.score,v.money,v.maxScore]),[[25,80,13,100],[31,80,16,100]]);assert.equal(g.getState().money,before.money+29);const saved=g.getState();for(let i=0;i<5;i++){g.preview();g.getState();}assert.deepEqual(g.getState(),saved);assert.deepEqual(S.createGame({state:saved}).getState(),saved);
});
test('日初仅对跨过状态分界的已购设施生成提醒，普通损耗和未购设施不提醒',()=>{
 for(const value of [80,60,20,79,59,19,0]){const g=game(s=>{for(const f of Object.values(s.facilities))f.condition=100;s.facilities.wall.condition=value;s.owned.lens=false;});ok(g,'overnight');const a=g.getState().facilityAlerts;assert.equal(a.wall,[80,60,20].includes(value));assert.equal(a.board,a.wall);assert.equal(a.lens,false);assert.equal(a.control,false);assert.equal(a.generator,false);}
});
test('多设施降档分别提醒；跨日、存读档保留，确认看板不会清设施，反之亦然',()=>{
 let g=game(s=>{for(const f of Object.values(s.facilities))f.condition=80;});ok(g,'overnight');assert.deepEqual(g.getState().facilityAlerts,{board:true,wall:true,lens:true,control:true,generator:true});const before=g.getState();assert.equal(g.acknowledgeAlert('board'),true);assert.equal(g.getState().facilityAlerts.board,false);assert.equal(g.getState().facilityAlerts.wall,true);const current=g.getState();delete before.facilityAlerts;delete current.facilityAlerts;assert.deepEqual(current,before);
 g=S.createGame({state:g.getState()});assert.equal(g.acknowledgeAlert('wall'),true);assert.equal(g.acknowledgeAlert('wall'),false);assert.equal(g.acknowledgeAlert('missing'),false);ok(g,'overnight');assert.equal(g.getState().facilityAlerts.lens,true);assert.equal(g.getState().facilityAlerts.wall,false);assert.equal(g.getState().facilityAlerts.board,false);
});
test('清除后再次跨状态档会重新提醒，锁定设备不参与损耗提醒',()=>{
 const g=game(s=>{s.honorLevel=1;s.facilities.wall.condition=80;s.facilities.lens.condition=80;});ok(g,'overnight');assert.equal(g.getState().facilityAlerts.lens,false);g.acknowledgeAlert('wall');g.acknowledgeAlert('board');let s=g.getState();s.facilities.wall.condition=60;const next=S.createGame({state:s});ok(next,'overnight');assert.equal(next.getState().facilityAlerts.wall,true);assert.equal(next.getState().facilityAlerts.board,true);
});
test('旧v8默认无提醒且不改原对象，非法提醒数据拒绝载入',()=>{
 const old=game().getState();delete old.facilityAlerts;const copy=structuredClone(old),g=S.createGame({state:old});assert.deepEqual(g.getState().facilityAlerts,{board:false,wall:false,lens:false,control:false,generator:false});assert.deepEqual(old,copy);
 for(const value of [null,[],true,{board:true}, {board:1,wall:false,lens:false,control:false,generator:false}]){const bad=structuredClone(old);bad.facilityAlerts=value;assert.throws(()=>S.createGame({state:bad}),/设施提醒/);}
});
