const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../src/simulation.js');
const {establishedGame}=require('./fixtures.cjs');
test('新增绿光可切换并保存，消耗沿用工作规则，旧暖黄光存档仍有效',()=>{
 const g=establishedGame({seed:12345}),before=g.getState(),r=g.act('color',{color:'green'});assert.equal(r.ok,true);assert.equal(g.getState().color,'green');assert.equal(g.getState().stamina,before.stamina-1);assert.equal(g.getState().slot,before.slot);assert.deepEqual(g.getState().inventory,before.inventory);assert.deepEqual(S.createGame({state:g.getState()}).getState(),g.getState());
 const old=before;old.color='amber';assert.equal(S.createGame({state:old}).getState().color,'amber');
});
test('新增绿光不改变船期要求，疲惫换色失败保留已保存颜色',()=>{
 for(let day=1;day<=15;day++)for(let slot=0;slot<8;slot++)for(const weather of Object.keys(S.WEATHER))assert.notEqual(S.requiredColor(day,slot,weather,true),'green');
 let failed=false;for(let seed=1;seed<=50&&!failed;seed++){const s=establishedGame({seed}).getState();s.health=2;const g=S.createGame({state:s}),r=g.act('color',{color:'green'});if(r.workFailed){failed=true;assert.equal(g.getState().color,'white');assert.equal(g.getState().stamina,s.stamina-1);assert.deepEqual(g.getState().inventory,s.inventory);}}assert.equal(failed,true);
});
