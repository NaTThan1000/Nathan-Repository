const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../src/simulation.js');
function game(change){const s=S.createGame({seed:12345}).getState();change?.(s);return S.createGame({state:s});}
test('新内容提醒只在实际开放后出现，查看前跨时段和重载均保留',()=>{
 const g=game();assert.deepEqual(S.unseenContent(g.getState()),[]);let s=g.getState();s.honor=12;const h=game(v=>Object.assign(v,s));assert.deepEqual(S.unseenContent(h.getState()),['safe']);h.act('wait');assert.ok(S.unseenContent(h.getState()).includes('safe'));assert.ok(S.unseenContent(S.createGame({state:h.getState()}).getState()).includes('safe'));
});
test('查看内容独立消除提醒，不扣资源、不影响设施降档提醒',()=>{
 const g=game(s=>{s.honor=30;s.facilityAlerts.wall=true;s.facilityAlerts.board=true;});const before=g.getState();assert.deepEqual(S.unseenContent(before),['safe','lens','generator']);assert.equal(g.acknowledgeContent(['lens','tv','lens']),true);const after=g.getState();assert.deepEqual(after.contentSeen,['lens']);assert.deepEqual(S.unseenContent(after),['safe','generator']);delete before.contentSeen;delete after.contentSeen;assert.deepEqual(after,before);assert.equal(g.acknowledgeContent(['lens']),false);
});
test('第3天开放看板购买提醒，电视还需看板已购买和荣誉4级，已购物不再提示',()=>{
 const g=game(s=>{s.day=3;s.honor=70;s.money=1000;});assert.ok(S.unseenContent(g.getState()).includes('board'));assert.ok(!S.unseenContent(g.getState()).includes('tv'));assert.equal(g.acknowledgeContent(['tv']),false);g.act('purchase',{id:'board'});assert.ok(S.unseenContent(g.getState()).includes('tv'));assert.ok(!S.unseenContent(g.getState()).includes('board'));g.acknowledgeContent(['tv']);assert.ok(!S.unseenContent(g.getState()).includes('tv'));
});
test('商船首次引导只在实际到港时触发，查看码头后永久清除，不改变船期和贸易库存',()=>{
 const g=game(s=>{s.day=2;s.slot=1;});assert.equal(S.merchantHintPending(g.getState()),false);assert.equal(g.acknowledgeContent(['trade']),false);g.act('wait');assert.equal(S.merchantHintPending(g.getState()),true);const before=g.getState();assert.equal(g.acknowledgeContent(['trade']),true);assert.equal(S.merchantHintPending(g.getState()),false);assert.deepEqual(g.getState().market,before.market);assert.deepEqual(g.getState().schedule,before.schedule);assert.equal(S.merchantHintPending(S.createGame({state:g.getState()}).getState()),false);
});
test('旧档兼容新增查看记录，不修改原始对象；非法记录拒绝载入',()=>{
 const old=game().getState();delete old.contentSeen;const original=structuredClone(old);assert.deepEqual(S.createGame({state:old}).getState().contentSeen,[]);assert.deepEqual(old,original);for(const invalid of [null,{},['bad'],['safe','safe']])assert.throws(()=>S.createGame({state:{...old,contentSeen:invalid}}),/新内容提醒/);
});
