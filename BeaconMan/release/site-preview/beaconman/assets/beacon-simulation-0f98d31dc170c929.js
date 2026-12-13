
/* BeaconMan 基础经营规则。浏览器与 Node 共用，所有数值集中于 CONFIG。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./materials.js'));
  else root.BeaconSimulation = factory(root.BeaconMaterials);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Catalog) {
  'use strict';
  const {MATERIALS,FUELS,JUNKS,RESOURCES}=Catalog;
  const SLOTS = ['上午1', '上午2', '下午1', '下午2', '傍晚1', '深夜1', '深夜2', '深夜3'];
  const HEALTH = ['精力充沛','正常','疲惫','急需休息'];
  const FOOD_EFFECTS = {
    restore1:{restore:1,label:'+1',rarity:'green',description:'立即恢复1点体力'},
    restore2:{restore:2,label:'+2',rarity:'blue',description:'立即恢复2点体力'},
    restore3:{restore:3,label:'+3',rarity:'purple',description:'立即恢复3点体力'},
    slow:{restore:0,label:'每2格+1',rarity:'blue',description:'当天每推进2格恢复1点体力'}
  };
  // 旧四种食物的ID保留，已有存档数量直接沿用；包装和恢复效果分开配置。
  const FOODS = Object.fromEntries(Object.entries({
    food1:{name:'饼干',effect:'restore1',source:'salvage',packaging:'沉船补给中的密封袋装饼干。'},
    food2:{name:'香肠',effect:'restore2',source:'salvage',packaging:'沉船补给中的真空包装香肠。'},
    food3:{name:'肉罐头',effect:'restore3',source:'salvage',packaging:'沉船货箱中封口完好的肉罐头。'},
    foodSlow:{name:'压缩饼干',effect:'slow',source:'salvage',packaging:'沉船应急物资中的密封压缩饼干。'},
    kelp:{name:'海带',effect:'restore1',source:'fishing',packaging:'钓鱼台收获的海带。'},
    fish:{name:'鱼肉',effect:'restore2',source:'fishing',packaging:'钓鱼台收获的鱼肉。'},
    crab:{name:'螃蟹',effect:'restore3',source:'fishing',packaging:'钓鱼台收获的螃蟹。'},
    conch:{name:'海螺',effect:'slow',source:'fishing',packaging:'钓鱼台收获的海螺。'}
  }).map(([id,food])=>[id,{...food,...FOOD_EFFECTS[food.effect]}]));
  const SEAFOOD_EMPTY = Object.fromEntries(Object.entries(FOODS).filter(([,food])=>food.source==='fishing').map(([id])=>[id,0]));
  const ITEMS = {...Object.fromEntries(Object.entries(RESOURCES).map(([id,s])=>[id,s.name])),...Object.fromEntries(Object.entries(FOODS).map(([id,f])=>[id,f.name]))};
  const COLORS = {white:'白光',green:'绿光',red:'红光',amber:'暖黄光'};
  const SHIPS = {
    green:{name:'沿岸渔船',baseRange:[15,25],weight:55},
    blue:{name:'商贸货轮',baseRange:[30,40],weight:28},
    purple:{name:'远洋客轮',baseRange:[50,60],weight:13},
    orange:{name:'科考船',baseRange:[75,85],weight:4}
  };
  const WEATHER = {
    clear:{name:'晴天',decay:1,weight:45,ships:7,deepChance:.9},
    cloudy:{name:'阴天',decay:1.2,weight:30,ships:6,deepChance:.82},
    rain:{name:'下雨',decay:2,weight:15,ships:5,deepChance:.75},
    downpour:{name:'暴雨',decay:3,weight:6,ships:4,deepChance:.65},
    smog:{name:'雾霾',decay:4,weight:3,ships:3,deepChance:.7},
    typhoon:{name:'台风',decay:5,weight:1,ships:2,deepChance:.55}
  };
  const TUTORIAL_STAGES=['intro','wall','repair-result','after-repair','wait','settlement','after-settlement','health','done'];
  const CONFIG = {
    version:8, maxStamina:4, maxFacilityLevel:4, waterRecovery:1, napRecovery:2, tiredFailureChance:.3, deepHealthRiskChance:.5,
    purchases:{lens:{name:'透镜室',price:140},control:{name:'控制室',price:160},generator:{name:'发电站',price:200},tv:{name:'电视',price:80},board:{name:'信息看板',price:30}},
    noticeboardUnlockDay:3,
    upgrades:{quantities:[5,4,3],money:{wall:[100,250,600],lens:[140,350,800],control:[160,400,900],generator:[180,450,1000]}},
    honorThresholds:[0,12,30,70,130,220],
    featureUnlocks:{safe:2,tv:4,lens:3,generator:3,control:5,deep:6},
    milestoneLevelCaps:[1,2,2,3,3,4],
    shipRarityWeights:[[100,0,0,0],[90,10,0,0],[80,18,2,0],[70,24,6,0],[62,27,10,1],[55,28,13,4]],
    supplyUnlocks:{food:[1,3,5],material:[1,3,5],junk:[1,2,4,6]},
    lootTables:{
      fishing:[['food',1,100],['food',2,60],['food',3,20],['material',1,40],['material',2,10],['junk',1,200],['junk',2,80]],
      safe:[['food',1,40],['food',2,10],['material',1,100],['material',2,60],['junk',1,200],['junk',2,80]],
      deep:[['food',1,10],['food',2,40],['food',3,80],['material',1,80],['material',2,200],['material',3,50],['junk',1,80],['junk',2,200],['junk',3,100],['junk',4,40]]
    },
    maintenance:{quantities:[5,3,2],recovery:[15,20,30],wallStoneBelow:40},
    salvageCost:1, deepSalvageCost:1, facilityCost:1, watchMinimumStamina:1,
    conditionThresholds:[80,60,20,0],
    lightPoints:{correct:0,wrong:-65,off:-55},
    // 仅保留现有船数初值，数量与荣誉无关；开放时段由里程碑决定。
    shipCounts:[{through:2,count:2},{through:4,count:3},{through:6,count:4},{through:9,count:5}],
    shipCountVariation:1,
    trade:{slots:[2,3,4],sellPercent:60,traders:{food:{name:'食品商',mode:'buy'},materials:{name:'材料商',mode:'buy'},sell:{name:'收购商',mode:'sell'}}},
    prices:{...Catalog.PRICES,food1:18,food2:30,food3:42,foodSlow:36,kelp:18,fish:30,crab:42,conch:36},
    stock:{...Catalog.STOCK,food1:6,food2:4,food3:2,foodSlow:3,...SEAFOOD_EMPTY},
    bands:[
      {min:120,name:'卓越引航',multiplier:1.3,honor:5,tone:'great'},
      {min:100,name:'安全通过',multiplier:1,honor:2,tone:'good'},
      {min:80,name:'谨慎通过',multiplier:.5,honor:0,tone:'warn'},
      {min:0,name:'引航失误',multiplier:0,honor:-2,tone:'bad'}
    ],
    facilities:{
      lens:{name:'灯塔室 · 透镜',short:'透镜',material:'glass',initial:84,decay:4,states:['明亮','磨损','裂开','破碎'],points:[10,-10,-25,-45],description:'用玻璃维护透镜，影响傍晚与深夜的照明评分。'},
      control:{name:'控制室',short:'控制室',material:'wire',initial:88,decay:2,states:['优秀','良好','破损','故障'],points:[10,-5,-15,-20],description:'用电线维护控制设备；故障时不能切换射灯颜色，但不会直接熄灯。'},
      wall:{name:'灯塔墙体',short:'墙体',material:'pigment',initial:68,decay:3,states:['全新','暗淡','脱落','损毁'],points:[0,-20,-40,-60],description:'状态较低时先用石块修补，之后用颜料维护。影响日间通航。'},
      generator:{name:'发电站',short:'发电站',material:'metal',initial:96,decay:1,states:['优秀','良好','破损','故障'],points:[10,-5,-25,-45],description:'用金属维护设备；故障会导致射灯未亮，日中修复后要等次日日初恢复供电。'}
    }
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const round = value => Math.round(value*10)/10;
  // 天气、船期及奖励使用独立种子；查看预告和日中行动不改变未来结果。
  function dailyRandom(day,seed,salt){
    let value=(Math.imul(day,2654435761)^(seed>>>0)^salt)>>>0;
    return ()=>{value=(value+0x6d2b79f5)>>>0;let t=value;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  }
  function weighted(entries,random){
    let roll=random()*entries.reduce((sum,[,weight])=>sum+weight,0);
    for(const [id,weight]of entries){roll-=weight;if(roll<0)return id;}return entries.at(-1)[0];
  }
  function weatherFor(day,seed=12112026){
    if(day<=2)return day===1?'clear':'cloudy';
    return weighted(Object.entries(WEATHER).map(([id,w])=>[id,w.weight]),dailyRandom(day,seed,0x57454154));
  }
  const isLightSlot = slot => slot >= 4;
  function owns(state,id){return state.owned[id]===true;}
  function fullFacilityAccess(state){return state.gmUnlocked;}
  function featureUnlocked(state,id){
    if(fullFacilityAccess(state))return true;
    if(id==='board')return state.day>=CONFIG.noticeboardUnlockDay;
    if(id==='tv'&&(!owns(state,'board')||!featureUnlocked(state,'board')))return false;
    return getHonorLevel(state)>=(CONFIG.featureUnlocks[id]||1);
  }
  const DISCOVERABLE_CONTENT=['safe','deep','lens','generator','control','board','tv','trade'];
  function unseenContent(state){
    return DISCOVERABLE_CONTENT.filter(id=>!state.contentSeen.includes(id)&&(id==='trade'?!!merchantFor(state):featureUnlocked(state,id)&&(!CONFIG.purchases[id]||!owns(state,id))));
  }
  function merchantHintPending(state){return state.day>=2&&!!merchantFor(state)&&!state.contentSeen.includes('trade');}
  function facilityLevelCap(state){return fullFacilityAccess(state)?CONFIG.maxFacilityLevel:CONFIG.milestoneLevelCaps[getHonorLevel(state)-1];}
  function hasPower(state) { return featureUnlocked(state,'generator') && owns(state,'generator') && state.powerReady && state.powerDays>0 && state.facilities.generator.condition>=20; }
  function facilityStatus(id,condition){
    const index=CONFIG.conditionThresholds.findIndex(min=>condition>=min),spec=CONFIG.facilities[id];
    return {index,name:spec.states[index],points:spec.points[index]};
  }
  function requiredColor(day,slot,weather=weatherFor(day),controlUnlocked=true) {
    if(day<=2||!controlUnlocked)return 'white';
    if(['downpour','typhoon'].includes(weather))return slot>=5?'red':'amber';
    if(weather==='smog'&&slot===7)return 'amber';
    return 'white';
  }
  function scheduleFor(day,honorLevel=1,weather=weatherFor(day),seed=12112026,allPeriods=false) {
    const level=Number.isInteger(honorLevel)&&honorLevel>=1&&honorLevel<=6?honorLevel:1,periodLevel=allPeriods?6:level;
    const random=dailyRandom(day,seed,0x53484950),rewardRandom=dailyRandom(day,seed,0x52455744),phase=CONFIG.shipCounts.find(p=>day<=p.through),available=periodLevel<3?[0,2,3,1]:periodLevel<5?[0,2,4,3,1]:[0,2,4,5,7,1,6,3];
    const variation=CONFIG.shipCountVariation,count=phase?phase.count:clamp(WEATHER[weather].ships+Math.floor(random()*(variation*2+1))-variation,1,8);
    if(!phase)for(let i=available.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[available[i],available[j]]=[available[j],available[i]];}
    const slots=Array.from({length:count},(_,i)=>available[i%available.length]);
    const make=(slot,index)=>{
      const rarity=weighted(Object.keys(SHIPS).map((id,i)=>[id,CONFIG.shipRarityWeights[level-1][i]]),random);
      const [min,max]=SHIPS[rarity].baseRange,base=min+Math.floor(rewardRandom()*(max-min+1));
      return {id:day+'-'+index,slot,rarity,name:SHIPS[rarity].name,base,color:requiredColor(day,slot,weather,periodLevel>=5)};
    };
    const list=slots.map((slot,i)=>make(slot,i));
    return list.sort((a,b)=>a.slot-b.slot);
  }
  function nextRandom(state) {
    state.seed=(Math.imul(state.seed,1664525)+1013904223)>>>0;
    return state.seed/4294967296;
  }
  function addLog(state,type,text) {
    state.journal.unshift({day:state.day,slot:state.slot,type,text});
    state.journal=state.journal.slice(0,100);
  }
  function getHonorLevel(state){
    let level=state.honorLevel||1;
    CONFIG.honorThresholds.forEach((threshold,i)=>{if(threshold!==null&&state.honor>=threshold)level=Math.max(level,i+1);});
    return level;
  }
  function recordedHonorLevel(state){
    // 旧8／12／20里程碑不是新12／30／70门槛的达成证明。
    let peak=state.honor,cursor=state.honor;
    for(const voyage of state.history||[]){
      if(!Number.isFinite(voyage.actualHonor))break;
      cursor=Math.max(0,cursor-voyage.actualHonor);peak=Math.max(peak,cursor);
    }
    for(const row of state.journal||[]){
      const match=row.type==='milestone'&&row.text?.match(/达到([2-6])级（(\d+)荣誉）/);
      if(match&&CONFIG.honorThresholds[Number(match[1])-1]===Number(match[2]))peak=Math.max(peak,Number(match[2]));
    }
    return getHonorLevel({honor:peak,honorLevel:1});
  }
  function supplySpec(id){
    if(FOODS[id])return {category:'food',tier:Catalog.RARITIES[FOODS[id].rarity].tier};
    if(MATERIALS[id])return {category:'material',tier:MATERIALS[id].tier};
    if(JUNKS[id])return {category:'junk',tier:JUNKS[id].tier};
    return null;
  }
  function itemUnlockLevel(id){const spec=supplySpec(id);return spec?CONFIG.supplyUnlocks[spec.category][spec.tier-1]:Infinity;}
  function isItemUnlocked(state,id){return getHonorLevel(state)>=itemUnlockLevel(id);}
  function unlock(state,report) {
    const previous=state.honorLevel||1;
    state.honorLevel=getHonorLevel(state);
    for(let level=previous+1;level<=state.honorLevel;level++){
      const benefits={2:'低级打捞已开放，设施上限2级',3:'透镜室和发电站可购买，次日起开放傍晚行船',4:(owns(state,'board')?'电视可购买':'已达到电视荣誉门槛，购买信息看板后可购买电视')+'，设施上限3级',5:'控制室可购买，次日起开放深夜行船',6:'危险打捞已开放，设施上限4级'};
      const text='荣誉里程碑：达到'+level+'级（'+CONFIG.honorThresholds[level-1]+'荣誉），'+benefits[level]+'。';report?.notices.push(text);addLog(state,'milestone',text);
    }
    state.unlocks.specialTrade=state.honorLevel>=2;state.unlocks.advancedShips=state.honorLevel>=3;state.unlocks.level3=state.honorLevel>=4;
    if (!state.goalComplete && state.day>=4 && state.honor>=30 && Object.values(state.facilities).some(f=>f.level>=2)) {
      state.goalComplete=true;
      report?.notices.push('试玩目标达成：经营至第4天、荣誉达到30、升级任意设施。可以继续经营。');
    }
  }
  function refuelAtDawn(state,report) {
    if(!featureUnlocked(state,'generator')||!owns(state,'generator')){state.powerReady=false;return;}
    const chosen=state.fuelChoice;
    if(chosen&&state.inventory[chosen]<1)report?.notices.push('预约的'+ITEMS[chosen]+'库存不足；若供能耗尽，将自动选择低稀有度材料。');
    const id=chosen&&state.inventory[chosen]>0?chosen:(state.powerDays<=0?Object.keys(FUELS).find(id=>state.inventory[id]>0):null);
    if(id&&FUELS[id]&&state.inventory[id]>0){
      state.inventory[id]--;state.powerDays+=FUELS[id].days;state.fuelPaid=true;
      const text='日初'+(id===chosen?'按预约投入':'自动投入')+ITEMS[id]+' 1份，增加'+FUELS[id].days+'天供能，当前剩余'+state.powerDays+'天（含今天）。';
      report?.notices.push(text); addLog(state,'fuel',text);
    }
    state.fuelChoice=null;state.fuelPaid=state.powerDays>0;
    state.powerReady=state.fuelPaid&&state.facilities.generator.condition>=20;
    if(!state.powerReady){const text=state.fuelPaid?'发电站在日初处于故障，今天射灯未亮；修复后要等次日日初恢复。':'日初没有可用供能材料，今天射灯未亮；日中获得材料留待次日日初投入。';report?.notices.push(text);addLog(state,'fuel',text);}
  }
  function endDay(state,report){
    const weather=WEATHER[state.weather],loss=[];
    for(const [id,facility]of Object.entries(state.facilities)){
      if(!featureUnlocked(state,id)||!owns(state,id))continue;
      const decay=Math.ceil(CONFIG.facilities[id].decay*weather.decay),before=facility.condition;
      facility.condition=clamp(before-decay,0,100);
      if(facilityStatus(id,facility.condition).index>facilityStatus(id,before).index){state.facilityAlerts[id]=true;state.facilityAlerts.board=true;}
      loss.push({id,decay,actual:before-facility.condition});
    }
    report?.dailyDecay.push({day:state.day,weather:state.weather,loss});
    const text='第'+state.day+'天日末按'+weather.name+'损耗：'+loss.map(v=>CONFIG.facilities[v.id].short+' −'+v.decay).join('、')+'。';
    report?.notices.push(text);addLog(state,'decay',text);
    if(featureUnlocked(state,'generator')&&owns(state,'generator'))state.powerDays=Math.max(0,state.powerDays-1);
  }
  function startDay(state,report) {
    state.weather=weatherFor(state.day,state.worldSeed); state.waterUsed=false;state.foodEffect={active:false,elapsed:0};
    state.market={base:{...CONFIG.stock},special:{...CONFIG.stock,metal1:10,wire1:10,plastic1:10,food1:5,food2:4,food3:3,foodSlow:4}};
    state.schedule=scheduleFor(state.day,getHonorLevel(state),state.weather,state.worldSeed,!!fullFacilityAccess(state));
    refuelAtDawn(state,report);
    if(state.day===2){const text='贸易已开放：下午1、下午2、傍晚1可在码头与联合商队交易。';report?.notices.push(text);addLog(state,'trade',text);}
    if(state.day===CONFIG.noticeboardUnlockDay){const text='信息看板已开放购买：可到家中的电视位置花费'+CONFIG.purchases.board.price+'金币购买，之后从主界面查看灯塔设施状态。';report?.notices.push(text);addLog(state,'feature',text);}
    if(state.day>1){const text='第'+state.day+'天开始：'+WEATHER[state.weather].name+'，船期、贸易库存和饮水次数已更新。';report?.notices.push(text);addLog(state,'day',text);}
    unlock(state,report);
  }
  function initialState(seed) {
    const state={version:8,tutorial:{stage:'intro',line:0},contentSeen:[],honorNotice:null,day:1,slot:0,money:0,honor:0,honorLevel:1,stamina:4,health:1,workStreak:0,foodUsed:false,gmUnlocked:false,legacyFacilityAccess:false,facilityAlerts:{board:false,wall:false,lens:false,control:false,generator:false},
      owned:{wall:true,warehouse:true,lens:false,control:false,generator:false,tv:false,board:false},
      inventory:{...Catalog.EMPTY,...Object.fromEntries(Object.entries(MATERIALS).filter(([,s])=>s.category==='common'&&s.tier===1).map(([id])=>[id,5])),wood:3,coal:1,fuel:1,food1:2,food2:1,food3:0,foodSlow:1,...SEAFOOD_EMPTY},items:{},
      facilities:Object.fromEntries(Object.entries(CONFIG.facilities).map(([id,f])=>[id,{level:1,condition:f.initial}])),
      color:'white',weather:'clear',waterUsed:false,fuelPaid:false,powerDays:0,powerReady:false,fuelChoice:null,nightWorked:false,nightPenaltyPending:false,junkPrices:{},
      unlocks:{specialTrade:false,advancedShips:false,level3:false},goalComplete:false,
      seed:(seed===undefined?12112026:seed)>>>0,worldSeed:(seed===undefined?12112026:seed)>>>0,journal:[],history:[],schedule:[],market:{},actionCount:0};
    state.junkPrices=junkPricesFor(seed===undefined?Math.floor(Math.random()*4294967296):state.seed);startDay(state,null);
    addLog(state,'start','来到小岛。先维护墙体并结束时段，让第一艘船通过；积攒金币购买设施和电视。');
    return state;
  }
  function scoreCeiling(ship){return 100+(isLightSlot(ship.slot)?CONFIG.facilities.lens.points[0]+CONFIG.facilities.control.points[0]+CONFIG.facilities.generator.points[0]+CONFIG.lightPoints.correct:CONFIG.facilities.wall.points[0]);}
  function scoreShip(state,ship,watch=false) {
    const light=isLightSlot(ship.slot),terms=[{name:'基础分',points:100}];
    const add=(name,points)=>terms.push({name,points:round(points)});
    const device=id=>{const value=state.facilities[id].condition,status=facilityStatus(id,value),unlocked=featureUnlocked(state,id),ready=unlocked&&owns(state,id);add(ready?CONFIG.facilities[id].short+'状态 '+value+'% · '+status.name:CONFIG.facilities[id].short+(unlocked?'未购买':'未解锁'),ready?status.points:CONFIG.facilities[id].points.at(-1));};
    let lightState=null;
    if (light) {
      device('lens');device('control');device('generator');
      const auto=watch&&owns(state,'control')&&state.facilities.control.condition>=20;
      lightState=!featureUnlocked(state,'lens')||!owns(state,'lens')||!hasPower(state)?'off':(auto||state.color===ship.color)?'correct':'wrong';
      const label={off:'射灯未亮',correct:(auto?'值守自动匹配':'射灯正确')+' · '+COLORS[ship.color],wrong:'射灯错误 · '+COLORS[state.color]+' / 要求 '+COLORS[ship.color]}[lightState];
      add(label,CONFIG.lightPoints[lightState]);
    } else device('wall');
    const beforeClamp=terms.reduce((sum,t)=>sum+t.points,0),score=Math.max(0,round(beforeClamp));
    if (score!==round(beforeClamp)) add('评分范围限制',score-beforeClamp);
    return {...ship,day:state.day,score,maxScore:scoreCeiling(ship),terms,...rewardFor(score,ship.base),weather:state.weather,light,lightState,watch};
  }
  function rewardFor(score,base){const band=CONFIG.bands.find(b=>score>=b.min);return {band:{...band},money:Math.round(base*band.multiplier),honor:band.honor};}
  function settleSlot(state,report,watch=false) {
    for (const ship of state.schedule.filter(v=>v.slot===state.slot)) {
      const result=scoreShip(state,ship,watch),previousHonor=state.honor;
      state.money+=result.money; state.honor=Math.max(0,state.honor+result.honor);
      result.actualHonor=state.honor-previousHonor;
      state.history.unshift(result); state.history=state.history.slice(0,60);
      report.voyages.push(result);
      addLog(state,'voyage',ship.name+'：'+result.score+'分 / '+result.band.name+'，收入'+result.money+'，荣誉'+(result.actualHonor>=0?'+':'')+result.actualHonor);
      unlock(state,report);
    }
    report.passedSlots.push({day:state.day,slot:state.slot});
    state.foodUsed=false;state.workStreak=0;
    if(state.foodEffect.active){
      state.foodEffect.elapsed++;
      if(state.foodEffect.elapsed>=2){
        state.foodEffect.elapsed=0;const before=state.stamina;
        state.stamina=Math.min(CONFIG.maxStamina,state.stamina+1);
        if(state.stamina>before){report.notices.push('持续饱腹效果：推进两格，恢复1点体力。');addLog(state,'food','持续饱腹效果恢复1点体力。');}
      }
    }
    if (state.slot===SLOTS.length-1) {
      endDay(state,report);state.slot=0;state.day++;startDay(state,report);
    }else state.slot++;
  }
  function settleUntil(state,report,day,slot){
    while(state.day<day||(state.day===day&&state.slot<slot))settleSlot(state,report,false);
  }
  function canWork(state,cost=1){return state.health<3&&(state.health===0||state.stamina>=cost);}
  function changeHealth(state,report,delta,reason){
    const before=state.health;state.health=clamp(before+delta,0,3);
    if(before!==state.health){const text=reason+'：'+HEALTH[before]+' → '+HEALTH[state.health]+'。';report.notices.push(text);addLog(state,'health',text);}
  }
  function useEnergy(state,report,cost){
    if(state.health===0){state.health=1;report.notices.push('精力充沛已使用，本次工作不消耗体力；健康回到正常。');return;}
    state.stamina-=cost;state.workStreak+=cost;
    const reasons=[];
    if(state.workStreak>=2)reasons.push('连续消耗'+state.workStreak+'点体力');
    if(state.stamina===0){report.exhausted=true;reasons.push('体力用光');}
    if(reasons.length)changeHealth(state,report,1,reasons.join('、'));
  }
  function beginLateNight(state,report){
    if(state.nightWorked)return;
    state.nightWorked=true;state.nightPenaltyPending=true;
    report.notices.push('已进入深夜，次日下午1醒来后结算熬夜，健康下降一档。');
  }
  function sleepTo(state,report,day,slot,{nap=false,fullNight=false,reason='sleep'}={}){
    settleUntil(state,report,day,slot);
    const before=state.stamina;
    state.stamina=nap?Math.min(CONFIG.maxStamina,before+CONFIG.napRecovery):CONFIG.maxStamina;
    if(state.nightPenaltyPending){
      state.nightPenaltyPending=false;
      changeHealth(state,report,1,'熬夜（醒来结算）');
    }
    if(!nap){
      if(fullNight)changeHealth(state,report,-1,'睡满整夜');
      else if(state.health===3)changeHealth(state,report,-1,'睡眠后脱离急需休息');
    }
    state.workStreak=0;state.nightWorked=false;state.nightPenaltyPending=false;report.rested=true;report.wakeReason=reason;
    const text='第'+state.day+'天'+SLOTS[state.slot]+'醒来，'+(nap?'小憩恢复'+(state.stamina-before)+'点体力；仍按熬夜处理，健康不提升。':'体力恢复满。');
    report.notices.push(text);addLog(state,'sleep',text);
  }
  function advanceTime(state,report){
    const slot=state.slot,day=state.day;
    if(slot===4||slot>=5)beginLateNight(state,report);
    settleSlot(state,report);
    if(state.day>day&&state.nightWorked)sleepTo(state,report,state.day,2,{reason:'night'});
  }
  function takeNap(state,report){
    if(state.slot>=5){
      beginLateNight(state,report);
      sleepTo(state,report,state.day+1,2,{nap:true,reason:'night-nap'});
    }else{
      // 白天小憩结束当前格并跳过下一格，两格船只照常结算。
      advanceTime(state,report);advanceTime(state,report);
      const before=state.stamina;state.stamina=Math.min(CONFIG.maxStamina,before+CONFIG.napRecovery);
      state.workStreak=0;changeHealth(state,report,-1,'白天小憩');report.rested=true;report.wakeReason='nap';
      report.notices.push('结束当前时段并跳过下一时段，恢复'+(state.stamina-before)+'点体力。');
    }
  }
  function keepWatch(state,report){
    beginLateNight(state,report);const day=state.day;
    while(state.day===day){
        if(state.facilities.control.condition>=20)state.color=requiredColor(state.day,state.slot,state.weather,featureUnlocked(state,'control'));
      settleSlot(state,report,true);
    }
    sleepTo(state,report,state.day,2,{reason:'watch'});
  }
  function merchantFor(state) {
    if(state.day<2&&!fullFacilityAccess(state))return null;
    if(!CONFIG.trade.slots.includes(state.slot))return null;
    const prices={...CONFIG.prices,...Object.fromEntries(Object.keys(JUNKS).map(id=>[id,state.junkPrices[id]*2]))};
    const stock=Object.fromEntries(Object.entries(state.market.base).map(([id,count])=>[id,isItemUnlocked(state,id)?count:0]));
    return {id:'base',name:'联合商队',until:CONFIG.trade.slots.at(-1),traders:clone(CONFIG.trade.traders),stock,prices,sellPrices:Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,JUNKS[k]?state.junkPrices[k]:Math.floor(v*CONFIG.trade.sellPercent/100)]))};
  }
  function costError(state,cost) {
    for (const [id,count] of Object.entries(cost)) {
      const have=id==='money'?state.money:state.inventory[id];
      if (have<count) return (id==='money'?'金钱':ITEMS[id])+'不足，需要 '+count+'，现有 '+have+'。';
    }
    return '';
  }
  function spend(state,cost) {for(const [id,n] of Object.entries(cost))if(id==='money')state.money-=n;else state.inventory[id]-=n;}
  function upgradeCost(id,level) {
    const materials=Catalog.upgradeCost(id,level);if(!materials)return null;
    return {money:CONFIG.upgrades.money[id][level-1],...Object.fromEntries(Object.keys(materials).map(key=>[key,CONFIG.upgrades.quantities[level-1]]))};
  }
  function maintenanceOptions(state,id){
    const facility=CONFIG.facilities[id],current=state.facilities[id];if(!facility||!current)return [];
    if(!featureUnlocked(state,id)||!owns(state,id))return [];
    const type=id==='wall'&&current.condition<CONFIG.maintenance.wallStoneBelow?'stone':facility.material;
    return Array.from({length:Math.min(current.level,3)},(_,i)=>{
      const tier=i+1,material=type+tier,quantity=CONFIG.maintenance.quantities[i],recovery=CONFIG.maintenance.recovery[i];
      return {material,tier,quantity,recovery,actualRecovery:Math.min(100-current.condition,recovery),cost:{[material]:quantity},stamina:1,broken:current.condition===0};
    });
  }
  function maintenanceSpec(state,id,material){
    const options=maintenanceOptions(state,id);
    return material?options.find(o=>o.material===material):options.find(o=>state.inventory[o.material]>=o.quantity)||options[0];
  }
  function maintenanceRecommendations(state){
    const recommendations={};
    for(const id of Object.keys(CONFIG.facilities)){
      if(facilityStatus(id,state.facilities[id].condition).index===0)continue;
      for(const option of maintenanceOptions(state,id))(recommendations[option.material]||=[]).push(id);
    }
    return recommendations;
  }
  function junkPricesFor(seed){
    return Object.fromEntries(Object.entries(JUNKS).map(([id,s])=>{
      let hash=seed>>>0;for(const char of id)hash=(Math.imul(hash^char.charCodeAt(0),16777619)+1013904223)>>>0;
      return [id,s.sellRange[0]+hash%(s.sellRange[1]-s.sellRange[0]+1)];
    }));
  }
  function pick(state,list){return list[Math.floor(nextRandom(state)*list.length)];}
  function lootPool(state,type){
    const source=type==='fishing'?'fishing':'salvage';
    return (CONFIG.lootTables[type]||[]).map(([category,tier,weight])=>({
      category,tier,weight,items:Object.keys(ITEMS).filter(id=>{const spec=supplySpec(id);return spec.category===category&&spec.tier===tier&&(!FOODS[id]||FOODS[id].source===source);})
    }));
  }
  function loot(state,deep,fishing=false) {
    const result={},pool=lootPool(state,fishing?'fishing':deep?'deep':'safe');
    const count=deep?6:3;
    for(let i=0;i<count;i++) {
      // 先按类别／等级权重抽取，再均匀选包装；包装数量不会放大该组概率。
      const group=weighted(pool.map(group=>[group,group.weight]),()=>nextRandom(state)),item=pick(state,group.items);
      result[item]=(result[item]||0)+1;
    }
    for(const [id,count] of Object.entries(result))state.inventory[id]+=count;
    return result;
  }
  function validateState(value) {
    if(!value||![1,2,3,4,5,6,7,8].includes(value.version))throw new Error('存档版本无效');
    value=clone(value);
    if(value.tutorial===undefined)value.tutorial={stage:'done',line:0};
    if(!value.tutorial||!TUTORIAL_STAGES.includes(value.tutorial.stage)||!Number.isInteger(value.tutorial.line)||value.tutorial.line<0||value.tutorial.line>7)throw new Error('存档引导进度无效');
    if(value.version===1){
      if(!Number.isFinite(value.stamina)||value.stamina<0||value.stamina>100)throw new Error('旧存档体力无效');
      value.stamina=clamp(Math.ceil(value.stamina/25),0,CONFIG.maxStamina);
      for(const stock of [value.inventory,...Object.values(value.market||{})]){
        if(!stock||!Number.isInteger(stock.food)||stock.food<0)throw new Error('旧存档食物无效');
        stock.food1=stock.food;stock.food2=0;stock.food3=0;stock.foodSlow=0;delete stock.food;
      }
      value.foodEffect={active:false,elapsed:0};value.version=2;
    }
    if(value.version===2){value.version=3;value.inventory.junk=0;for(const market of Object.values(value.market||{}))market.junk=0;value.items={};}
    if(value.version===3){
      for(const stock of [value.inventory,...Object.values(value.market||{})]){
        if(!stock||typeof stock!=='object')throw new Error('存档物资无效');
        for(const [old,id]of [['parts','metal1'],['paint','pigment1'],['junk','junk-rope']])if(Object.hasOwn(stock,old)){
          if(!Number.isInteger(stock[old])||stock[old]<0)throw new Error('存档旧物资无效');
          stock[id]=(stock[id]||0)+stock[old];delete stock[old];
        }
        for(const id of Object.keys(Catalog.EMPTY))if(!Object.hasOwn(stock,id))stock[id]=0;
      }
      value.powerDays=value.fuelPaid?1:0;delete value.fuelQuota;value.junkPrices=junkPricesFor(value.seed);value.version=4;
    }
    if(value.version===4){
      value.worldSeed=value.seed>>>0;value.fuelChoice=null;
      value.powerReady=value.powerDays>0&&value.facilities?.generator?.condition>=20;
      value.weather=({fog:'smog',storm:'downpour'})[value.weather]||value.weather;
      if(Array.isArray(value.schedule))value.schedule=value.schedule.map(ship=>{
        const rarity=ship.rarity&&SHIPS[ship.rarity]?ship.rarity:ship.base>=65?'orange':ship.base>=40?'purple':ship.base>=30?'blue':'green';
        // 保留v4旧迁移的固定金额，已公布船期不在升级版本时重抽。
        const [min,max]=SHIPS[rarity].baseRange;
        return {...ship,rarity,name:SHIPS[rarity].name,base:(min+max)/2};
      });
      value.version=5;
    }
    if(value.version===5){
      if(value.nightWorked!==undefined&&typeof value.nightWorked!=='boolean')throw new Error('存档深夜活动状态无效');
      value.health=1;value.workStreak=0;value.foodUsed=false;
      value.nightWorked=!!value.nightWorked||value.slot>=5;value.version=6;
    }
    // 旧档保留设施购买记录和原进度，使用资格统一由新里程碑控制。
    if(value.version===6){value.owned={wall:true,warehouse:true,lens:true,control:true,generator:true,tv:true};value.version=7;}
    if(value.version===7){value.gmUnlocked=false;value.legacyFacilityAccess=true;value.version=8;}
    if(typeof value.gmUnlocked!=='boolean'||typeof value.legacyFacilityAccess!=='boolean')throw new Error('存档GM或兼容权限状态无效');
    if(value.honorLevel!==undefined&&(!Number.isInteger(value.honorLevel)||value.honorLevel<1||value.honorLevel>6))throw new Error('存档荣誉等级无效');
    if(value.legacyFacilityAccess){value.honorLevel=recordedHonorLevel(value);value.legacyFacilityAccess=false;}
    if(value.owned&&value.owned.board===undefined)value.owned.board=!!value.gmUnlocked;
    if(value.facilityAlerts===undefined)value.facilityAlerts={board:false,wall:false,lens:false,control:false,generator:false};
    if(value.contentSeen===undefined)value.contentSeen=[];
    if(!Array.isArray(value.contentSeen)||value.contentSeen.some(id=>!DISCOVERABLE_CONTENT.includes(id))||new Set(value.contentSeen).size!==value.contentSeen.length)throw new Error('存档新内容提醒无效');
    if(value.honorNotice===undefined)value.honorNotice=null;
    if(value.honorNotice!==null){const n=value.honorNotice;if(!n||!Number.isInteger(n.from)||!Number.isInteger(n.to)||n.from<1||n.to>6||n.from>=n.to||n.to>getHonorLevel(value))throw new Error('存档荣誉升级提示无效');}
    if(!value.facilityAlerts||typeof value.facilityAlerts!=='object'||Array.isArray(value.facilityAlerts)||['board',...Object.keys(CONFIG.facilities)].some(id=>typeof value.facilityAlerts[id]!=='boolean'))throw new Error('存档设施提醒无效');
    if(!value.owned||typeof value.owned!=='object'||Array.isArray(value.owned)||value.owned.wall!==true||value.owned.warehouse!==true||Object.keys(CONFIG.purchases).some(id=>typeof value.owned[id]!=='boolean'))throw new Error('存档设施购买状态无效');
    // 新海产是v3的兼容扩充：旧存档补零，已有库存、当日饮水和持续效果均保留。
    for(const stock of [value.inventory,...Object.values(value.market||{})]){
      if(stock&&typeof stock==='object')for(const id of Object.keys(SEAFOOD_EMPTY))if(!Object.hasOwn(stock,id))stock[id]=0;
    }
    if(value.nightWorked===undefined)value.nightWorked=false;
    if(typeof value.nightWorked!=='boolean')throw new Error('存档深夜活动状态无效');
    // 旧存档保留已有健康，不补扣旧夜晚；旧v6～v8可能已在进入深夜时扣过。
    const hasNightPenaltyState=value.nightPenaltyPending!==undefined;
    if(!hasNightPenaltyState)value.nightPenaltyPending=false;
    if(typeof value.nightPenaltyPending!=='boolean')throw new Error('存档熬夜待结算状态无效');
    if(!Number.isInteger(value.day)||value.day<1||value.day>10000||!Number.isInteger(value.slot)||value.slot<0||value.slot>7)throw new Error('存档日期无效');
    if(value.slot>=5){
      if(!value.nightWorked&&hasNightPenaltyState)value.nightPenaltyPending=true;
      value.nightWorked=true;
    }
    if(value.nightPenaltyPending&&!value.nightWorked)throw new Error('存档熬夜待结算状态无效');
    if(!Number.isInteger(value.health)||value.health<0||value.health>3||!Number.isInteger(value.workStreak)||value.workStreak<0||value.workStreak>CONFIG.maxStamina||typeof value.foodUsed!=='boolean')throw new Error('存档健康或时段状态无效');
    for(const key of ['money','honor','stamina','seed','actionCount'])if(!Number.isFinite(value[key])||value[key]<0)throw new Error('存档数值无效');
    if(value.honorLevel!==undefined&&(!Number.isInteger(value.honorLevel)||value.honorLevel<1||value.honorLevel>6))throw new Error('存档荣誉等级无效');
    value.honorLevel=getHonorLevel(value);
    if(!Number.isInteger(value.powerDays)||value.powerDays<0||typeof value.waterUsed!=='boolean')throw new Error('存档供电或饮水状态无效');
    if(typeof value.powerReady!=='boolean'||(value.fuelChoice!==null&&!FUELS[value.fuelChoice])||!Number.isInteger(value.worldSeed)||value.worldSeed<0||value.worldSeed>4294967295)throw new Error('存档日初供能或天气种子无效');
    if(!featureUnlocked(value,'generator'))value.powerReady=false;
    value.fuelPaid=value.powerDays>0;
    for(const [id,spec]of Object.entries(JUNKS))if(!Number.isInteger(value.junkPrices?.[id])||value.junkPrices[id]<spec.sellRange[0]||value.junkPrices[id]>spec.sellRange[1])throw new Error('存档垃圾价格无效');
    if(!Number.isInteger(value.stamina)||value.stamina>CONFIG.maxStamina||!WEATHER[value.weather]||!COLORS[value.color])throw new Error('存档状态无效');
    if(!value.foodEffect||typeof value.foodEffect.active!=='boolean'||![0,1].includes(value.foodEffect.elapsed))throw new Error('食物持续效果无效');
    if(!value.items||Array.isArray(value.items)||typeof value.items!=='object'||Object.values(value.items).some(n=>!Number.isInteger(n)||n<0))throw new Error('道具仓库无效');
    for(const id of Object.keys(ITEMS))if(!Number.isInteger(value.inventory?.[id])||value.inventory[id]<0)throw new Error('存档物资无效');
    for(const id of Object.keys(CONFIG.facilities)){const f=value.facilities?.[id];if(!f||!Number.isInteger(f.level)||f.level<1||f.level>4||!Number.isFinite(f.condition)||f.condition<0||f.condition>100)throw new Error('存档设施无效');}
    if(!Array.isArray(value.journal)||!Array.isArray(value.history)||!Array.isArray(value.schedule)||!value.market?.base||!value.market?.special||!value.unlocks)throw new Error('存档结构无效');
    for(const ship of value.schedule)if(!Number.isInteger(ship.slot)||ship.slot<0||ship.slot>7||!COLORS[ship.color]||!Number.isFinite(ship.base)||ship.base<0||typeof ship.name!=='string'||!SHIPS[ship.rarity])throw new Error('存档航次无效');
    for(const market of Object.values(value.market))for(const id of Object.keys(ITEMS))if(!Number.isInteger(market[id])||market[id]<0)throw new Error('存档商船库存无效');
    return clone(value);
  }
  function createGame(options={}) {
    let state=options.state?validateState(options.state):initialState(options.seed);
    function act(type,payload={}) {
      const next=clone(state),report={ok:true,type,title:'',notices:[],voyages:[],dailyDecay:[],passedSlots:[],loot:null,rested:false,exhausted:false,workFailed:false,start:{day:state.day,slot:state.slot}};
      const fail=error=>({ok:false,error});
      let workCost=0;
      const energy=amount=>canWork(next,amount);
      const attemptWork=(cost,label,complete)=>{
        workCost=cost;
        if(next.health===2&&nextRandom(next)<CONFIG.tiredFailureChance){
          report.workFailed=true;report.title='疲惫导致'+label+'失败';
          report.notices.push('本次消耗'+cost+'点体力，工作未完成，材料不消耗、金币不扣除；疲惫时每次工作有30%概率失败。');
        }else complete();
      };
      if(next.health===3&&['water','eat','nap','wait','watch','maintain','upgrade','color','fish','salvage'].includes(type))return fail('急需休息，请选择睡觉到第二天。');
      if(type==='gm-disable'){
        next.gmUnlocked=false;
        if(!featureUnlocked(next,'generator'))next.powerReady=false;
        report.title='GM解锁已关闭，设施恢复荣誉里程碑限制';
        report.notices.push('保留金币、物资、已购买设施及等级；未达到里程碑的设施重新锁定。');
      }else if(type==='gm-unlock-all'||type==='gm-max-all'){
        next.gmUnlocked=true;for(const id of Object.keys(next.owned))next.owned[id]=true;
        if(type==='gm-max-all')for(const f of Object.values(next.facilities))f.level=CONFIG.maxFacilityLevel;
        report.title=type==='gm-max-all'?'GM：全部设施已解锁，四项主要设施已升至4级':'GM：已解锁全部设施与功能';
        report.notices.push('GM权限已保存，不扣金币、材料、体力，不推进时间；发电站仍按次日日初统一供能。');
      }else if(type==='purchase'){
        const id=payload.id,spec=CONFIG.purchases[id];if(!spec)return fail('该设施无需购买或不存在。');
        if(id==='board'&&!featureUnlocked(next,'board'))return fail('信息看板在第'+CONFIG.noticeboardUnlockDay+'天开放购买。');
        if(id==='tv'&&!fullFacilityAccess(next)&&(!owns(next,'board')||!featureUnlocked(next,'board')))return fail('请先购买信息看板，再解锁电视。');
        if(!featureUnlocked(next,id))return fail('需要里程碑'+CONFIG.featureUnlocks[id]+'级解锁'+spec.name+'。');
        if(owns(next,id))return fail('已经拥有'+spec.name+'，无需重复购买。');
        const error=costError(next,{money:spec.price});if(error)return fail(error);
        next.money-=spec.price;next.owned[id]=true;
        report.title='购买'+spec.name+'完成，支付 '+spec.price+' 金钱';
        if(id==='generator')report.notices.push('发电站已购入，次日日初统一投料并判定供电；今天不补投。');
        if(id==='tv')report.notices.push('已开放今天与明天的航行预告。');
        if(id==='board')report.notices.push('信息看板已购买，可从主界面右下角打开；电视位置不再显示信息看板选项。');
      }else if(type==='water') {
        if(next.waterUsed)return fail('今天已经喝过免费清水，明天上午重置。');
        if(next.foodUsed)return fail('本时段已经进食（含清水），推进时段后可以再次进食。');
        if(next.stamina>=CONFIG.maxStamina)return fail('体力已满，清水次数尚未使用。');
        next.waterUsed=true;next.foodUsed=true;const before=next.stamina;next.stamina=Math.min(CONFIG.maxStamina,next.stamina+CONFIG.waterRecovery);
        next.workStreak=0;report.title='喝了清水，恢复 '+(next.stamina-before)+' 体力';
      } else if(type==='eat') {
        const id=payload.food||'food1',food=FOODS[id];
        if(!food)return fail('请选择有效的食物。');
        if(next.foodUsed)return fail('本时段已经进食（含清水），推进时段后可以再次进食。');
        if(next.inventory[id]<1)return fail('没有'+food.name+'，可以打捞、贸易，或小憩恢复体力。');
        if(food.effect==='slow'){
          if(next.foodEffect.active)return fail('今天的持续饱腹效果已经生效，不可叠加。');
          next.inventory[id]--;next.foodEffect={active:true,elapsed:0};
          report.title='吃了'+food.name+'，当天每推进两格恢复1点体力';
        }else{
          if(next.stamina>=CONFIG.maxStamina)return fail('体力已满，无需消耗食物。');
          next.inventory[id]--;const before=next.stamina;next.stamina=Math.min(CONFIG.maxStamina,next.stamina+food.restore);
          report.title='吃了'+food.name+'，恢复 '+(next.stamina-before)+' 点体力';
        }
        next.foodUsed=true;next.workStreak=0;
      } else if(type==='nap') {
        report.title=next.slot>=5?'深夜小憩至次日下午1，恢复2点体力':'小憩：结束当前时段并跳过下一时段';takeNap(next,report);
      } else if(type==='wait') {report.title='结束当前时段';advanceTime(next,report);}
      else if(type==='maintain') {
        const f=CONFIG.facilities[payload.id];if(!f)return fail('设施不存在。');
        if(!featureUnlocked(next,payload.id))return fail('该设施尚未解锁。');
        if(!owns(next,payload.id))return fail('请先购买'+CONFIG.purchases[payload.id].name+'。');
        if(next.facilities[payload.id].condition>=100)return fail('设施状态已满，无需维护。');
        const spec=maintenanceSpec(next,payload.id,payload.material);if(!spec)return fail('所选材料不适用于该设施当前状态或等级。');
        if(!energy(spec.stamina))return fail('体力不足，需要 '+spec.stamina+' 体力。');
        const error=costError(next,spec.cost);if(error)return fail(error);
        attemptWork(spec.stamina,f.short+(spec.broken?'修复':'维护'),()=>{
          spend(next,spec.cost);
          next.facilities[payload.id].condition=Math.min(100,next.facilities[payload.id].condition+spec.recovery);report.title=f.short+(spec.broken?'修复':'维护')+'完成，使用'+ITEMS[spec.material]+' '+spec.quantity+'份，恢复'+spec.actualRecovery+'点状态，当前'+next.facilities[payload.id].condition+'%';
        });
      } else if(type==='upgrade') {
        const f=CONFIG.facilities[payload.id],current=next.facilities[payload.id];if(!f)return fail('设施不存在。');
        if(!featureUnlocked(next,payload.id))return fail('该设施尚未解锁。');
        if(!owns(next,payload.id))return fail('请先购买'+CONFIG.purchases[payload.id].name+'。');
        if(current.level>=facilityLevelCap(next))return fail('已达到当前里程碑的设施等级上限'+facilityLevelCap(next)+'级。');
        if(!energy(CONFIG.facilityCost))return fail('升级需要1点体力。');
        const cost=upgradeCost(payload.id,current.level),error=costError(next,cost);if(error)return fail(error);
        attemptWork(CONFIG.facilityCost,f.short+'升级',()=>{
          spend(next,cost);current.level++;
          report.title=f.short+'升级至 Lv.'+current.level+'；升级效果待定，当前不改变设备状态、评分或衰减';
          report.notices.push('升级费用：支付 '+cost.money+' 金钱；'+Object.entries(cost).filter(([id])=>id!=='money').map(([id,n])=>ITEMS[id]+' '+n+'份').join('、')+'。');
        });
      } else if(type==='refuel'){
        if(!featureUnlocked(next,'generator')||!owns(next,'generator'))return fail('请先解锁并购买发电站。');
        const id=payload.material;if(id!==null&&!FUELS[id])return fail('请选择木材、煤炭或燃料。');
        if(id&&next.inventory[id]<1)return fail('没有可预约的'+ITEMS[id]+'。');
        next.fuelChoice=id;report.title=id?'已预约次日日初投入'+ITEMS[id]+' 1份，供能'+FUELS[id].days+'天；当前不消耗材料':'已取消投料预约；次日日初供能耗尽时自动选择低稀有度材料';
      } else if(type==='color') {
        if(!featureUnlocked(next,'control')||!owns(next,'control'))return fail('请先解锁并购买控制室。');
        if(!COLORS[payload.color])return fail('请选择有效信号光。');
        if(next.facilities.control.condition<20)return fail('控制室故障，需先维护到20状态才能切换射灯颜色。');
        if(next.color===payload.color)return fail('已经是该信号光，无需切换。');
        if(!energy(CONFIG.facilityCost))return fail('切换信号光需要1点体力。');
        attemptWork(CONFIG.facilityCost,'切换信号光',()=>{next.color=payload.color;report.title='信号光切换为'+COLORS[payload.color];});
      } else if(type==='watch') {
        if(!featureUnlocked(next,'control')||!owns(next,'control'))return fail('请先解锁并购买控制室。');
        if(next.slot<5)return fail('深夜1开始后才能选择值守。');
        if(next.stamina<CONFIG.watchMinimumStamina)return fail('至少需要1点体力才能选择值夜班。');
        report.title=next.facilities.control.condition>=20?'值守至天亮，自动匹配各时段信号光':'控制室故障，本夜值守保持原射灯颜色，无法自动切换';keepWatch(next,report);
      } else if(type==='fish') {
        if(!energy(1))return fail('钓鱼需要1点体力。');
        attemptWork(1,'钓鱼',()=>{report.loot=loot(next,false,true);report.title='钓鱼台收获';});
      } else if(type==='salvage') {
        const deep=payload.difficulty==='deep',cost=deep?CONFIG.deepSalvageCost:CONFIG.salvageCost;
        if(!featureUnlocked(next,deep?'deep':'safe'))return fail('需要里程碑'+(deep?6:2)+'级解锁'+(deep?'危险打捞':'低级打捞')+'。');
        if(!energy(cost))return fail('打捞需要 '+cost+' 体力，可以喝水、吃饭或小憩。');
        attemptWork(cost,deep?'外礁探宝':'近滩打捞',()=>{
          if(!deep||nextRandom(next)<WEATHER[next.weather].deepChance) {report.loot=loot(next,deep);report.title=(deep?'外礁探宝':'近滩打捞')+'完成';}
          else {report.loot={};report.title='外礁浪势太急，空手而归';report.notices.push('本次消耗工作体力，已有物资不会丢失。');}
        });
      } else if(type==='trade') {
        const merchant=merchantFor(next);if(!merchant)return fail('当前没有可交易商船，请查看到港预告。');
        const trader=payload.trader;
        if(trader!==undefined&&!CONFIG.trade.traders[trader])return fail('请选择食品商、材料商或收购商。');
        const order=payload.order||{};let total=0,changes=0;
        for(const [id,q] of Object.entries(order)) {
          if(!ITEMS[id]||!Number.isInteger(q)||Math.abs(q)>999)return fail('订单数量无效。');
          if(q&&trader!==undefined&&!(trader==='sell'?q<0:q>0&&(trader==='food'?!!FOODS[id]:!!MATERIALS[id])))return fail('所选商品不属于当前商人的买卖范围。');
          if(JUNKS[id]&&q>0)return fail('垃圾只能出售，不能购买。');
          if(q>0&&!isItemUnlocked(next,id))return fail(ITEMS[id]+'需要荣誉等级'+itemUnlockLevel(id)+'解锁。');
          if(q>merchant.stock[id])return fail(ITEMS[id]+'超出商船库存。');
          if(q<0&&-q>next.inventory[id])return fail('没有足够的'+ITEMS[id]+'可出售。');
          if(q){changes++;total+=q*(q>0?merchant.prices[id]:merchant.sellPrices[id]);}
        }
        if(!changes)return fail('请先在订单中选择买卖数量。');
        if(total>next.money)return fail('订单需要 '+total+' 金钱，现有 '+next.money+'。');
        next.money-=total;
        for(const [id,q] of Object.entries(order)){next.inventory[id]+=q;next.market[merchant.id][id]-=q;}
        report.title=(trader?CONFIG.trade.traders[trader].name+'交易':'整单贸易')+'完成，'+(total>=0?'支付 '+total:'获得 '+(-total))+' 金钱';
      } else if(type==='overnight'||type==='recover') {
        if(type==='recover'&&next.health!==3)return fail('当前无需强制休息。');
        const late=next.nightWorked||next.slot>=5;
        if(late)beginLateNight(next,report);
        report.title=late?'睡觉至次日下午1，恢复满体力':'睡觉至次日上午1，恢复满体力';
        sleepTo(next,report,next.day+1,late?2:0,{fullNight:!late});
      } else return fail('未知操作。');
      addLog(next,'action',report.title);
      if(workCost)useEnergy(next,report,workCost);
      if(type==='salvage'&&payload.difficulty==='deep'&&!report.workFailed){
        const before=next.health,triggered=nextRandom(next)<CONFIG.deepHealthRiskChance;
        if(triggered)changeHealth(next,report,1,'危险打捞风险');
        report.deepHealthRisk={triggered,before,after:next.health};
      }
      if(workCost||['wait','nap','watch','overnight','recover'].includes(type))next.actionCount++;
      unlock(next,report);
      if(report.voyages.length&&next.honorLevel>getHonorLevel(state)){
        report.honorPromotion={from:getHonorLevel(state),to:next.honorLevel};
        next.honorNotice={from:state.honorNotice?.from||report.honorPromotion.from,to:report.honorPromotion.to};
      }
      state=next;
      report.end={day:state.day,slot:state.slot};return report;
    }
    return {
      getState:()=>clone(state),getTutorial:()=>({...state.tutorial}),act,
      updateTutorial(stage,line=0){if(!TUTORIAL_STAGES.includes(stage)||!Number.isInteger(line)||line<0||line>7)throw new Error('引导进度无效');state.tutorial={stage,line};},
      acknowledgeAlert(id){if(!Object.hasOwn(state.facilityAlerts,id)||state.facilityAlerts[id]!==true)return false;state.facilityAlerts[id]=false;return true;},
      acknowledgeContent(ids){const available=unseenContent(state),seen=ids.filter(id=>available.includes(id));if(!seen.length)return false;state.contentSeen.push(...new Set(seen));return true;},
      acknowledgeHonor(){if(!state.honorNotice)return false;state.honorNotice=null;return true;},
      merchant:()=>merchantFor(state),
      preview:()=>state.schedule.filter(ship=>owns(state,'tv')&&featureUnlocked(state,'tv')?ship.slot>=state.slot:ship.slot===state.slot).map(ship=>scoreShip(state,ship,false)),
      forecast:(days=3)=>!owns(state,'tv')||!featureUnlocked(state,'tv')?[]:Array.from({length:days},(_,i)=>{
        const day=state.day+i,weather=i===0?state.weather:weatherFor(day,state.worldSeed);
        return {day,weather,ships:i===0?clone(state.schedule):scheduleFor(day,getHonorLevel(state),weather,state.worldSeed,!!fullFacilityAccess(state)),tradeSlots:day>=2||fullFacilityAccess(state)?[...CONFIG.trade.slots]:[]};
      })
    };
  }
  return {CONFIG,TUTORIAL_STAGES,SLOTS,HEALTH,canWork,owns,featureUnlocked,unseenContent,merchantHintPending,facilityLevelCap,ITEMS,FOOD_EFFECTS,FOODS,MATERIALS,FUELS,JUNKS,RESOURCES,COLORS,SHIPS,WEATHER,createGame,validateState,scoreShip,scoreCeiling,rewardFor,hasPower,facilityStatus,requiredColor,weatherFor,scheduleFor,merchantFor,upgradeCost,maintenanceSpec,maintenanceOptions,maintenanceRecommendations,getHonorLevel,supplySpec,itemUnlockLevel,isItemUnlocked,lootPool};
});

