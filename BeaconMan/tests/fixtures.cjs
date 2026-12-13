// 显式GM已购齐设施的经营样例，用于独立回归通航、生活、贸易等规则。
// 真实新开局与购买过程由purchase.test.cjs及check-purchase.cjs覆盖。
const Sim=require('../src/simulation.js');
function establishedGame(options={}){
 if(options.state)return Sim.createGame(options);
 const state=Sim.createGame(options).getState();
 for(const id of Object.keys(state.owned))state.owned[id]=true;
 state.tutorial={stage:'done',line:0};state.gmUnlocked=true;state.legacyFacilityAccess=false;
 state.contentSeen=['safe','deep','lens','generator','control','board','tv','trade'];
 state.inventory.wood--;state.powerDays=1;state.fuelPaid=true;state.powerReady=true;
 return Sim.createGame({state});
}
module.exports={establishedGame};
