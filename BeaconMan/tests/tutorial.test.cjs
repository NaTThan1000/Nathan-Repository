const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../src/simulation.js');
test('新开局从开场对话开始，原材料和墙体足够完成一次维护',()=>{
 const g=S.createGame({seed:12345}),s=g.getState();assert.deepEqual(s.tutorial,{stage:'intro',line:0});assert.equal(s.facilities.wall.condition,68);assert.equal(s.inventory.pigment1,5);g.updateTutorial('wall');const r=g.act('maintain',{id:'wall'});assert.equal(r.ok,true);assert.equal(r.workFailed,false);assert.equal(g.getState().facilities.wall.condition,83);assert.equal(g.getState().inventory.pigment1,0);assert.equal(g.getState().stamina,3);
});
test('引导阶段和句子进度随存档保留，修改进度不消耗游戏资源或随机数',()=>{
 for(const stage of S.TUTORIAL_STAGES){const g=S.createGame({seed:12345}),before=g.getState();g.updateTutorial(stage,stage==='intro'?3:0);const after=g.getState();assert.deepEqual(S.createGame({state:after}).getState(),after);delete before.tutorial;delete after.tutorial;assert.deepEqual(after,before);}
});
test('无引导字段的旧档默认已完成，不强制修复满状态或重新购买材料',()=>{
 const old=S.createGame({seed:12345}).getState();delete old.tutorial;old.facilities.wall.condition=100;old.inventory.pigment1=0;old.money=123;const original=structuredClone(old),g=S.createGame({state:old});assert.deepEqual(g.getState().tutorial,{stage:'done',line:0});assert.equal(g.getState().money,123);assert.deepEqual(g.getState().inventory,old.inventory);assert.deepEqual(old,original);
});
test('无效引导数据或更新被拒绝，不污染当前状态',()=>{
 const g=S.createGame({seed:12345}),before=g.getState();for(const [stage,line]of [['missing',0],['intro',-1],['intro',8],['intro',1.2]]){assert.throws(()=>g.updateTutorial(stage,line),/引导进度无效/);assert.deepEqual(g.getState(),before);const bad={...before,tutorial:{stage,line}};assert.throws(()=>S.createGame({state:bad}),/引导进度无效/);}
});
