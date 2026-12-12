/* BeaconMan 基础经营规则。浏览器与 Node 共用，所有数值集中于 CONFIG。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./materials.js'));
  else root.BeaconSimulation = factory(root.BeaconMaterials);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Catalog) {
  'use strict';
  const {MATERIALS,FUELS,JUNKS,RESOURCES}=Catalog;
  const SLOTS = ['上午1', '上午2', '下午1', '下午2', '傍晚1', '深夜1', '深夜2', '深夜3'];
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
  const COLORS = {white:'白光',amber:'暖黄光',red:'红光'};
  const SHIPS = {
    green:{name:'沿岸渔船',base:20,weight:55},
    blue:{name:'商贸货轮',base:35,weight:28},
    purple:{name:'远洋客轮',base:55,weight:13},
    orange:{name:'科考船',base:80,weight:4}
  };
  const WEATHER = {
    clear:{name:'晴天',decay:1,weight:45,ships:7,deepChance:.9},
    cloudy:{name:'阴天',decay:1.2,weight:30,ships:6,deepChance:.82},
    rain:{name:'下雨',decay:2,weight:15,ships:5,deepChance:.75},
    downpour:{name:'暴雨',decay:3,weight:6,ships:4,deepChance:.65},
    smog:{name:'雾霾',decay:4,weight:3,ships:3,deepChance:.7},
    typhoon:{name:'台风',decay:5,weight:1,ships:2,deepChance:.55}
  };
  const CONFIG = {
    version:5, maxStamina:4, maxFacilityLevel:4, waterRecovery:1, napRecovery:2,
    // 1～4级暂沿用现有荣誉里程碑；5、6级晋升条件待定，先预留等级与补给解锁。
    honorThresholds:[0,8,12,20,null,null],
    supplyUnlocks:{food:[1,3,5],material:[1,3,5],junk:[1,2,4,6]},
    lootTables:{
      fishing:[['food',1,100],['food',2,60],['food',3,20],['material',1,40],['material',2,10],['junk',1,200],['junk',2,80]],
      safe:[['food',1,40],['food',2,10],['material',1,100],['material',2,60],['junk',1,200],['junk',2,80]],
      deep:[['food',1,10],['food',2,40],['food',3,80],['material',1,80],['material',2,200],['material',3,50],['junk',1,80],['junk',2,200],['junk',3,100],['junk',4,40]]
    },
    maintenance:{quantity:1,recovery:[25,50,75],wallStoneBelow:40},
    salvageCost:1, deepSalvageCost:1, facilityCost:1, watchMinimumStamina:1,
    conditionThresholds:[80,60,20,0],
    lightPoints:{correct:0,wrong:-65,off:-55},
    // 试玩节奏初值，阶段日期和船数待后续细定；前期不受天气影响。
    shipProgression:[
      {through:2,slots:[0,2],allowed:[0,1,2,3]},
      {through:4,slots:[0,2,3],allowed:[0,1,2,3]},
      {through:6,slots:[0,2,3,4],allowed:[0,1,2,3,4]},
      {through:9,slots:[0,2,3,4,5],allowed:[0,1,2,3,4,5]}
    ],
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
      lens:{name:'灯塔室 · 透镜',short:'透镜',material:'glass',initial:84,decay:8,states:['明亮','磨损','裂开','破碎'],points:[10,-10,-25,-45],description:'用玻璃维护透镜，影响傍晚与深夜的照明评分。'},
      control:{name:'控制室',short:'控制室',material:'wire',initial:88,decay:4,states:['优秀','良好','破损','故障'],points:[10,-5,-25,-45],description:'用电线维护控制设备；故障时不能切换射灯颜色，但不会直接熄灯。'},
      wall:{name:'灯塔墙体',short:'墙体',material:'pigment',initial:68,decay:5,states:['全新','暗淡','脱落','损毁'],points:[0,-20,-40,-60],description:'状态较低时先用石块修补，之后用颜料维护。影响日间通航。'},
      generator:{name:'发电站',short:'发电站',material:'metal',initial:96,decay:2,states:['优秀','良好','破损','故障'],points:[10,-5,-25,-45],description:'用金属维护设备；故障会导致射灯未亮，日中修复后要等次日日初恢复供电。'}
    }
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const round = value => Math.round(value*10)/10;
  // 天气、船期使用独立种子；查看预告和日中行动不改变未来结果。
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
  function hasPower(state) { return state.powerReady && state.powerDays>0 && state.facilities.generator.condition>=20; }
  function facilityStatus(id,condition){
    const index=CONFIG.conditionThresholds.findIndex(min=>condition>=min),spec=CONFIG.facilities[id];
    return {index,name:spec.states[index],points:spec.points[index]};
  }
  function requiredColor(day,slot,weather=weatherFor(day)) {
    if(day<=2)return 'white';
    if(['downpour','typhoon'].includes(weather))return slot>=5?'red':'amber';
    if(weather==='smog'&&slot===7)return 'amber';
    return 'white';
  }
  function scheduleFor(day,advanced,weather=weatherFor(day),seed=12112026) {
    const random=dailyRandom(day,seed,0x53484950),phase=CONFIG.shipProgression.find(p=>day<=p.through),available=[0,2,4,5,7,1,6,3];
    if(!phase)for(let i=available.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[available[i],available[j]]=[available[j],available[i]];}
    const variation=CONFIG.shipCountVariation,count=phase?phase.slots.length:clamp(WEATHER[weather].ships+Math.floor(random()*(variation*2+1))-variation,1,8);
    const slots=phase?[...phase.slots]:available.slice(0,count),allowed=phase?phase.allowed:available;
    const make=(slot,index,extra=false)=>{
      const rarity=weighted(Object.entries(SHIPS).filter(([id])=>!extra||id!=='green').map(([id,s])=>[id,s.weight]),random);
      return {id:day+'-'+index,slot,rarity,name:SHIPS[rarity].name,base:SHIPS[rarity].base,color:requiredColor(day,slot,weather),...(extra?{advanced:true}:{})};
    };
    const list=slots.map((slot,i)=>make(slot,i));
    if(advanced)list.push(make(allowed[Math.floor(random()*allowed.length)],'advanced',true));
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
    const legacy=state.unlocks||{};
    let level=Math.max(state.honorLevel||1,legacy.specialTrade?2:1,legacy.advancedShips?3:1,legacy.level3?4:1);
    CONFIG.honorThresholds.forEach((threshold,i)=>{if(threshold!==null&&state.honor>=threshold)level=Math.max(level,i+1);});
    return level;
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
    state.honorLevel=getHonorLevel(state);
    for (const [key,threshold,name] of [['specialTrade',8,'荣誉等级2'],['advancedShips',12,'额外高级航次'],['level3',20,'荣誉等级4']]) {
      if (!state.unlocks[key] && state.honor>=threshold) {
        state.unlocks[key]=true; report?.notices.push('荣誉里程碑：已解锁'+name+'。');
        addLog(state,'milestone','解锁'+name+'，已达成的解锁永久保留。');
      }
    }
    if (!state.goalComplete && state.day>=4 && state.honor>=30 && Object.values(state.facilities).some(f=>f.level>=2)) {
      state.goalComplete=true;
      report?.notices.push('试玩目标达成：经营至第4天、荣誉达到30、升级任意设施。可以继续经营。');
    }
  }
  function refuelAtDawn(state,report) {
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
      const decay=Math.ceil(CONFIG.facilities[id].decay*weather.decay),before=facility.condition;
      facility.condition=clamp(before-decay,0,100);
      loss.push({id,decay,actual:before-facility.condition});
    }
    report?.dailyDecay.push({day:state.day,weather:state.weather,loss});
    const text='第'+state.day+'天日末按'+weather.name+'损耗：'+loss.map(v=>CONFIG.facilities[v.id].short+' −'+v.decay).join('、')+'。';
    report?.notices.push(text);addLog(state,'decay',text);
    state.powerDays=Math.max(0,state.powerDays-1);
  }
  function startDay(state,report) {
    state.weather=weatherFor(state.day,state.worldSeed); state.waterUsed=false;state.foodEffect={active:false,elapsed:0};
    state.market={base:{...CONFIG.stock},special:{...CONFIG.stock,metal1:10,wire1:10,plastic1:10,food1:5,food2:4,food3:3,foodSlow:4}};
    state.schedule=scheduleFor(state.day,state.unlocks.advancedShips,state.weather,state.worldSeed);
    refuelAtDawn(state,report);
    if(state.day>1){const text='第'+state.day+'天开始：'+WEATHER[state.weather].name+'，船期、贸易库存和饮水次数已更新。';report?.notices.push(text);addLog(state,'day',text);}
    unlock(state,report);
  }
  function initialState(seed) {
    const state={version:5,day:1,slot:0,money:0,honor:0,honorLevel:1,stamina:4,
      inventory:{...Catalog.EMPTY,...Object.fromEntries(Object.entries(MATERIALS).filter(([,s])=>s.category==='common'&&s.tier===1).map(([id])=>[id,3])),wood:3,coal:1,fuel:1,food1:2,food2:1,food3:0,foodSlow:1,...SEAFOOD_EMPTY},items:{},
      facilities:Object.fromEntries(Object.entries(CONFIG.facilities).map(([id,f])=>[id,{level:1,condition:f.initial}])),
      color:'white',weather:'clear',waterUsed:false,fuelPaid:false,powerDays:0,powerReady:false,fuelChoice:null,nightWorked:false,junkPrices:{},
      unlocks:{specialTrade:false,advancedShips:false,level3:false},goalComplete:false,
      seed:(seed===undefined?12112026:seed)>>>0,worldSeed:(seed===undefined?12112026:seed)>>>0,journal:[],history:[],schedule:[],market:{},actionCount:0};
    state.junkPrices=junkPricesFor(seed===undefined?Math.floor(Math.random()*4294967296):state.seed);startDay(state,null);
    addLog(state,'start','来到小岛。先查看船期，维护墙体，帮助第一艘船通过。');
    return state;
  }
  function scoreShip(state,ship,watch=false) {
    const light=isLightSlot(ship.slot),terms=[{name:'基础分',points:100}];
    const add=(name,points)=>terms.push({name,points:round(points)});
    const device=id=>{const value=state.facilities[id].condition,status=facilityStatus(id,value);add(CONFIG.facilities[id].short+'状态 '+value+'% · '+status.name,status.points);};
    let lightState=null;
    if (light) {
      device('lens');device('control');device('generator');
      const auto=watch&&state.facilities.control.condition>=20;
      lightState=!hasPower(state)?'off':(auto||state.color===ship.color)?'correct':'wrong';
      const label={off:'射灯未亮',correct:(auto?'值守自动匹配':'射灯正确')+' · '+COLORS[ship.color],wrong:'射灯错误 · '+COLORS[state.color]+' / 要求 '+COLORS[ship.color]}[lightState];
      add(label,CONFIG.lightPoints[lightState]);
    } else device('wall');
    const beforeClamp=terms.reduce((sum,t)=>sum+t.points,0),score=Math.max(0,round(beforeClamp));
    if (score!==round(beforeClamp)) add('评分范围限制',score-beforeClamp);
    return {...ship,day:state.day,score,terms,...rewardFor(score,ship.base),weather:state.weather,light,lightState,watch};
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
  function recoverNight(state,report,day){
    settleUntil(state,report,day,3);
    state.stamina=CONFIG.maxStamina;state.nightWorked=false;report.rested=true;report.wakeReason='night';
    const text='本夜进行过深夜活动，强制补觉至第'+state.day+'天'+SLOTS[state.slot]+'开始，体力恢复满。';
    report.notices.push(text);addLog(state,'sleep',text);
  }
  function recoverExhaustion(state,report){
    const nightWorked=state.nightWorked,wakeDay=state.day+(state.slot>=5?1:0);
    report.rested=true;report.wakeReason='exhaustion';
    for(let i=0;i<2;i++)settleSlot(state,report,false);
    if(nightWorked)settleUntil(state,report,wakeDay,3);
    else if(state.slot>=5)settleUntil(state,report,state.day+1,0);
    state.stamina=CONFIG.maxStamina;state.nightWorked=false;
    const text='体力耗尽，强制休息两格；'+(nightWorked?'本夜已进行深夜活动，继续补觉至次日下午2开始。':'若落点是深夜则继续睡到次日上午。')+'第'+state.day+'天'+SLOTS[state.slot]+'醒来，体力恢复满。';
    report.notices.push(text);addLog(state,'sleep',text);
  }
  function finishTimeAction(state,report,watch=false) {
    if (watch) {
      const day=state.day;
      while(state.day===day) {
        if(state.facilities.control.condition>=20)state.color=requiredColor(state.day,state.slot,state.weather);
        settleSlot(state,report,true);
      }
      settleUntil(state,report,state.day,3);
      state.stamina=CONFIG.maxStamina;state.nightWorked=false;report.rested=true;report.wakeReason='watch';
      report.notices.push('值夜班自动结束本夜；跳过次日上午1、上午2、下午1，下午2醒来并恢复满体力。');
      addLog(state,'sleep','值夜班后下午2醒来，体力恢复满。');
    } else {
      const day=state.day;
      if(state.slot>=5&&!state.nightWorked){
        state.nightWorked=true;
        report.notices.push('已进行深夜活动；本夜仍可逐格继续行动，之后将强制补觉到次日下午2开始。');
      }
      settleSlot(state,report,false);
      if(report.exhausted)recoverExhaustion(state,report);
      else if(state.day>day&&state.nightWorked)recoverNight(state,report,state.day);
    }
    unlock(state,report);
  }
  function merchantFor(state) {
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
  function upgradeCost(id,level) {return Catalog.upgradeCost(id,level);}
  function maintenanceOptions(state,id){
    const facility=CONFIG.facilities[id],current=state.facilities[id];if(!facility||!current)return [];
    const type=id==='wall'&&current.condition<CONFIG.maintenance.wallStoneBelow?'stone':facility.material;
    return Array.from({length:Math.min(current.level,3)},(_,i)=>{
      const tier=i+1,material=type+tier,recovery=CONFIG.maintenance.recovery[i];
      return {material,tier,recovery,actualRecovery:Math.min(100-current.condition,recovery),cost:{[material]:CONFIG.maintenance.quantity},stamina:1,broken:current.condition===0};
    });
  }
  function maintenanceSpec(state,id,material){
    const options=maintenanceOptions(state,id);
    return material?options.find(o=>o.material===material):options.find(o=>state.inventory[o.material]>=CONFIG.maintenance.quantity)||options[0];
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
    return (CONFIG.lootTables[type]||[]).filter(([category,tier])=>getHonorLevel(state)>=CONFIG.supplyUnlocks[category][tier-1]).map(([category,tier,weight])=>({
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
    if(!value||![1,2,3,4,5].includes(value.version))throw new Error('存档版本无效');
    value=clone(value);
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
        return {...ship,rarity,name:SHIPS[rarity].name,base:SHIPS[rarity].base};
      });
      value.version=5;
    }
    // 新海产是v3的兼容扩充：旧存档补零，已有库存、当日饮水和持续效果均保留。
    for(const stock of [value.inventory,...Object.values(value.market||{})]){
      if(stock&&typeof stock==='object')for(const id of Object.keys(SEAFOOD_EMPTY))if(!Object.hasOwn(stock,id))stock[id]=0;
    }
    if(value.nightWorked===undefined)value.nightWorked=false;
    if(typeof value.nightWorked!=='boolean')throw new Error('存档深夜活动状态无效');
    if(!Number.isInteger(value.day)||value.day<1||value.day>10000||!Number.isInteger(value.slot)||value.slot<0||value.slot>7)throw new Error('存档日期无效');
    // 到达深夜2、3必然已经经过深夜耗时行动，兼容未记录熬夜标记的旧存档。
    if(value.slot>5)value.nightWorked=true;
    for(const key of ['money','honor','stamina','seed','actionCount'])if(!Number.isFinite(value[key])||value[key]<0)throw new Error('存档数值无效');
    if(value.honorLevel!==undefined&&(!Number.isInteger(value.honorLevel)||value.honorLevel<1||value.honorLevel>6))throw new Error('存档荣誉等级无效');
    value.honorLevel=getHonorLevel(value);
    if(!Number.isInteger(value.powerDays)||value.powerDays<0||typeof value.waterUsed!=='boolean')throw new Error('存档供电或饮水状态无效');
    if(typeof value.powerReady!=='boolean'||(value.fuelChoice!==null&&!FUELS[value.fuelChoice])||!Number.isInteger(value.worldSeed)||value.worldSeed<0||value.worldSeed>4294967295)throw new Error('存档日初供能或天气种子无效');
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
      const next=clone(state),report={ok:true,type,title:'',notices:[],voyages:[],dailyDecay:[],passedSlots:[],loot:null,rested:false,exhausted:false,start:{day:state.day,slot:state.slot}};
      const fail=error=>({ok:false,error});
      let time=true,watch=false;
      const energy=amount=>next.stamina>=amount;
      if(type==='water') {
        if(next.waterUsed)return fail('今天已经喝过免费清水，明天上午重置。');
        if(next.stamina>=CONFIG.maxStamina)return fail('体力已满，清水次数尚未使用。');
        next.waterUsed=true;const before=next.stamina;next.stamina=Math.min(CONFIG.maxStamina,next.stamina+CONFIG.waterRecovery);
        report.title='喝了清水，恢复 '+(next.stamina-before)+' 体力';time=false;
      } else if(type==='eat') {
        const id=payload.food||'food1',food=FOODS[id];
        if(!food)return fail('请选择有效的食物。');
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
        time=false;
      } else if(type==='nap') {
        const before=next.stamina;next.stamina=Math.min(CONFIG.maxStamina,next.stamina+CONFIG.napRecovery);report.title='小憩，恢复 '+(next.stamina-before)+' 点体力';
      } else if(type==='wait') report.title='跳过当前时段';
      else if(type==='maintain') {
        const f=CONFIG.facilities[payload.id];if(!f)return fail('设施不存在。');
        if(next.facilities[payload.id].condition>=100)return fail('设施状态已满，无需维护。');
        const spec=maintenanceSpec(next,payload.id,payload.material);if(!spec)return fail('所选材料不适用于该设施当前状态或等级。');
        if(!energy(spec.stamina))return fail('体力不足，需要 '+spec.stamina+' 体力。');
        const error=costError(next,spec.cost);if(error)return fail(error);
        spend(next,spec.cost);next.stamina-=spec.stamina;
        next.facilities[payload.id].condition=Math.min(100,next.facilities[payload.id].condition+spec.recovery);report.title=f.short+(spec.broken?'修复':'维护')+'完成，使用'+ITEMS[spec.material]+'，恢复'+spec.actualRecovery+'点状态，当前'+next.facilities[payload.id].condition+'%';
      } else if(type==='upgrade') {
        const f=CONFIG.facilities[payload.id],current=next.facilities[payload.id];if(!f)return fail('设施不存在。');
        if(current.level>=CONFIG.maxFacilityLevel)return fail('设施已达到4级上限。');
        if(!energy(CONFIG.facilityCost))return fail('升级需要1点体力。');
        const cost=upgradeCost(payload.id,current.level),error=costError(next,cost);if(error)return fail(error);
        spend(next,cost);next.stamina-=CONFIG.facilityCost;current.level++;
        report.title=f.short+'升级至 Lv.'+current.level+'；升级效果待定，当前不改变设备状态、评分或衰减';
      } else if(type==='refuel'){
        const id=payload.material;if(id!==null&&!FUELS[id])return fail('请选择木材、煤炭或燃料。');
        if(id&&next.inventory[id]<1)return fail('没有可预约的'+ITEMS[id]+'。');
        next.fuelChoice=id;report.title=id?'已预约次日日初投入'+ITEMS[id]+' 1份，供能'+FUELS[id].days+'天；当前不消耗材料':'已取消投料预约；次日日初供能耗尽时自动选择低稀有度材料';time=false;
      } else if(type==='color') {
        if(!COLORS[payload.color])return fail('请选择有效信号光。');
        if(next.facilities.control.condition<20)return fail('控制室故障，需先维护到20状态才能切换射灯颜色。');
        if(next.color===payload.color)return fail('已经是该信号光，无需花费时间。');
        if(!energy(CONFIG.facilityCost))return fail('切换信号光需要1点体力。');
        next.color=payload.color;next.stamina-=CONFIG.facilityCost;report.title='信号光切换为'+COLORS[payload.color];
      } else if(type==='watch') {
        if(next.slot<5)return fail('深夜1开始后才能选择值守。');
        if(!energy(CONFIG.watchMinimumStamina))return fail('至少需要1点体力才能选择值夜班。');
        watch=true;report.title=next.facilities.control.condition>=20?'值守至天亮，自动匹配各时段信号光':'控制室故障，本夜值守保持原射灯颜色，无法自动切换';
      } else if(type==='fish') {
        if(!energy(1))return fail('钓鱼需要1点体力。');
        next.stamina--;report.loot=loot(next,false,true);report.title='钓鱼台收获';
      } else if(type==='salvage') {
        const deep=payload.difficulty==='deep',cost=deep?CONFIG.deepSalvageCost:CONFIG.salvageCost;
        if(!energy(cost))return fail('打捞需要 '+cost+' 体力，可以喝水、吃饭或小憩。');
        next.stamina-=cost;
        if(!deep||nextRandom(next)<WEATHER[next.weather].deepChance) {report.loot=loot(next,deep);report.title=(deep?'外礁探宝':'近滩打捞')+'完成';}
        else {report.loot={};report.title='外礁浪势太急，空手而归';report.notices.push('损失本次时间与体力，已有物资不会丢失。');}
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
        report.title=(trader?CONFIG.trade.traders[trader].name+'交易':'整单贸易')+'完成，'+(total>=0?'支付 '+total:'获得 '+(-total))+' 金钱';time=false;
      } else if(type==='overnight') {
        if(next.slot<5)return fail('深夜1开始后可以正常过夜。');
        const day=next.day,late=next.nightWorked;report.title=late?'深夜活动后补觉至次日下午2，恢复满体力':'睡觉至次日上午1，恢复满体力';
        if(late)recoverNight(next,report,day+1);
        else settleUntil(next,report,day+1,0);
        next.stamina=CONFIG.maxStamina;next.nightWorked=false;
        report.rested=true;report.wakeReason='sleep';
        time=false;
      } else if(type==='recover'){
        if(next.stamina!==0)return fail('当前无需强制休息。');
        recoverExhaustion(next,report);report.title='体力耗尽后的强制休息';time=false;
      } else return fail('未知操作。');
      addLog(next,'action',report.title);
      if(time){report.exhausted=state.stamina>0&&next.stamina===0;next.actionCount++;finishTimeAction(next,report,watch);}
      unlock(next,report);state=next;
      report.end={day:state.day,slot:state.slot};return report;
    }
    return {
      getState:()=>clone(state),act,
      merchant:()=>merchantFor(state),
      preview:()=>state.schedule.filter(ship=>ship.slot>=state.slot).map(ship=>scoreShip(state,ship,false)),
      forecast:(days=3)=>Array.from({length:days},(_,i)=>{
        const day=state.day+i,weather=i===0?state.weather:weatherFor(day,state.worldSeed);
        return {day,weather,ships:i===0?clone(state.schedule):scheduleFor(day,state.unlocks.advancedShips,weather,state.worldSeed),tradeSlots:[...CONFIG.trade.slots]};
      })
    };
  }
  return {CONFIG,SLOTS,ITEMS,FOOD_EFFECTS,FOODS,MATERIALS,FUELS,JUNKS,RESOURCES,COLORS,SHIPS,WEATHER,createGame,validateState,scoreShip,rewardFor,hasPower,facilityStatus,requiredColor,weatherFor,scheduleFor,merchantFor,upgradeCost,maintenanceSpec,maintenanceOptions,getHonorLevel,supplySpec,itemUnlockLevel,isItemUnlocked,lootPool};
});
