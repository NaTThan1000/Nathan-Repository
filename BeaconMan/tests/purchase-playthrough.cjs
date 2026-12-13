// 真实新开局的一条经营路径；记录有效动作，供规则与浏览器共同验证。
const Sim=require('../src/simulation.js');
function purchasePlaythrough(seed=12112026,{targetHonor=130}={}){
 const game=Sim.createGame({seed}),actions=[];let worked=false;
 const act=(type,payload={})=>{if(type==='trade'&&Object.values(payload.order).every(n=>n<0))payload={...payload,trader:'sell'};const result=game.act(type,payload);if(!result.ok)throw Error(type+': '+result.error);actions.push({type,payload});return result;};
 for(let step=0;step<650;step++){
  const s=game.getState();
  if(s.goalComplete&&s.honor>=targetHonor&&Object.keys(Sim.CONFIG.purchases).every(id=>s.owned[id]))return {actions,state:s};
  if(s.health===3){act('overnight');worked=false;continue;}
  const merchant=game.merchant();
  if(merchant){
   const order={};
   for(const[id,n]of Object.entries(s.inventory)){
    const keep=Sim.JUNKS[id]?0:Sim.FOODS[id]?3:Sim.MATERIALS[id]?.category==='common'?10:3;
    if(n>keep)order[id]=-(n-keep);
   }
   if(Object.keys(order).length){act('trade',{order});continue;}
   // 先准备紧急维护，再投资；墙体升级额外保留一批颜料。
   let budget=s.money;const buy={};
   for(const id of ['wall','lens','control','generator']){
    if(!s.owned[id]||s.facilities[id].condition>=80)continue;
    const option=Sim.maintenanceOptions(s,id)[0],n=Math.max(0,option.quantity-s.inventory[option.material]),q=Math.min(n,merchant.stock[option.material],Math.floor(budget/merchant.prices[option.material]));
    if(q){buy[option.material]=(buy[option.material]||0)+q;budget-=q*merchant.prices[option.material];}
   }
   if(Object.keys(buy).length){act('trade',{order:buy});continue;}
  }
  const nextPurchase=['board','tv','lens','generator','control'].find(id=>!s.owned[id]&&Sim.featureUnlocked(s,id));
  if(nextPurchase&&s.money>=Sim.CONFIG.purchases[nextPurchase].price+(nextPurchase==='board'?0:65)){act('purchase',{id:nextPurchase});continue;}
  if(s.slot===4){act('overnight');worked=false;continue;}
  if(!worked){
   if(s.stamina<=1&&s.health!==0&&!s.foodUsed){
    const food=Object.keys(Sim.FOODS).find(id=>s.inventory[id]>0&&Sim.FOODS[id].restore>=2)||Object.keys(Sim.FOODS).find(id=>s.inventory[id]>0&&Sim.FOODS[id].restore>0);
    if(food){act('eat',{food});continue;}if(!s.waterUsed){act('water');continue;}
   }
   if(!Sim.canWork(s)){act('nap');worked=false;continue;}
   const maintain=['wall','lens','control','generator'].find(id=>s.owned[id]&&s.facilities[id].condition<80&&Sim.maintenanceOptions(s,id).some(o=>s.inventory[o.material]>=o.quantity));
   if(maintain){act('maintain',{id:maintain});worked=true;continue;}
   if(!nextPurchase&&s.facilities.wall.level===1&&Sim.facilityLevelCap(s)>=2){
    const cost=Sim.upgradeCost('wall',1);
    if(Object.entries(cost).every(([id,n])=>(id==='money'?s.money:s.inventory[id])>=n)){act('upgrade',{id:'wall'});worked=true;continue;}
    if(merchant){const order={};let budget=s.money-cost.money;for(const [id,n]of Object.entries(cost).filter(([id])=>id!=='money')){const q=Math.min(Math.max(0,n-s.inventory[id]),merchant.stock[id],Math.max(0,Math.floor(budget/merchant.prices[id])));if(q){order[id]=q;budget-=q*merchant.prices[id];}}if(Object.keys(order).length){act('trade',{order});continue;}}
   }
   if(Sim.featureUnlocked(s,'deep'))act('salvage',{difficulty:'deep'});else if(Sim.featureUnlocked(s,'safe'))act('salvage',{difficulty:'safe'});else act('fish');worked=true;continue;
  }
  act('wait');worked=false;
 }
 throw Error('新开局经营路径未完成：'+JSON.stringify({day:game.getState().day,money:game.getState().money,honor:game.getState().honor,owned:game.getState().owned}));
}
module.exports={purchasePlaythrough};
