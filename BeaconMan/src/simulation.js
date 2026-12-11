/* BeaconMan 基础经营规则。浏览器与 Node 共用，所有数值集中于 CONFIG。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BeaconSimulation = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SLOTS = ['上午1', '上午2', '下午1', '下午2', '傍晚1', '深夜1', '深夜2', '深夜3'];
  const FOODS = {
    food1:{name:'干粮',restore:1,description:'立即恢复1点体力'},
    food2:{name:'便当',restore:2,description:'立即恢复2点体力'},
    food3:{name:'热餐',restore:3,description:'立即恢复3点体力'},
    foodSlow:{name:'炖汤',restore:0,description:'当天每推进2格恢复1点体力'}
  };
  const ITEMS = {fuel:'燃料',wood:'木料',parts:'零件',paint:'涂料',junk:'海漂垃圾',...Object.fromEntries(Object.entries(FOODS).map(([id,f])=>[id,f.name]))};
  const COLORS = {white:'白光',amber:'暖黄光',red:'红光'};
  const WEATHER = {
    clear:{name:'晴朗',amplifier:1,lens:2,control:3,wall:8,generator:1,deepChance:.9},
    cloudy:{name:'阴天',amplifier:1.2,lens:3,control:4,wall:11,generator:1,deepChance:.82},
    fog:{name:'浓雾',amplifier:1.6,lens:6,control:5,wall:14,generator:2,deepChance:.7},
    storm:{name:'风暴',amplifier:2,lens:10,control:7,wall:22,generator:4,deepChance:.55}
  };
  const CONFIG = {
    version:3, maxStamina:4, waterRecovery:1, napRecovery:2,
    salvageCost:1, deepSalvageCost:1, facilityCost:1, watchMinimumStamina:1,
    weatherSequence:['clear','cloudy','fog','storm','clear','fog','cloudy'],
    prices:{fuel:12,wood:5,parts:16,paint:13,junk:2,food1:18,food2:30,food3:42,foodSlow:36},
    stock:{fuel:8,wood:12,parts:6,paint:5,junk:0,food1:6,food2:4,food3:2,foodSlow:3},
    bands:[
      {min:125,name:'卓越引航',multiplier:1.6,honor:5,tone:'great'},
      {min:105,name:'顺利通过',multiplier:1.25,honor:3,tone:'good'},
      {min:85,name:'安全通过',multiplier:1,honor:2,tone:'good'},
      {min:60,name:'谨慎通过',multiplier:.5,honor:0,tone:'warn'},
      {min:0,name:'引航失误',multiplier:0,honor:-2,tone:'bad'}
    ],
    facilities:{
      lens:{name:'灯塔室 · 透镜',short:'透镜',stamina:1,cost:{},repairStamina:1,repairCost:{parts:2},initial:84,description:'影响傍晚与深夜的照明评分；清水清理，不耗材料。完全损坏时需零件修复。',upgrade:{money:80,parts:3,wood:2}},
      control:{name:'控制室',short:'控制室',stamina:1,cost:{parts:1},repairStamina:1,repairCost:{parts:2},initial:88,description:'免费查询船期；校准设备、切换信号光；深夜可值守。',upgrade:{money:90,parts:3,wood:2}},
      wall:{name:'灯塔墙体',short:'墙体',stamina:1,cost:{paint:2,wood:1},repairStamina:1,repairCost:{paint:3,wood:2},initial:68,description:'影响上午、下午的通航；涂装受天气侵蚀较快。',upgrade:{money:85,paint:3,wood:3}},
      generator:{name:'发电站',short:'发电站',stamina:1,cost:{parts:3,wood:2},repairStamina:1,repairCost:{parts:4,wood:3},initial:96,description:'供电是灯光运行的前提；停电时可深夜人工值守。',upgrade:{money:110,parts:4,wood:4}}
    }
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const round = value => Math.round(value*10)/10;
  const weatherFor = day => CONFIG.weatherSequence[(day-1)%CONFIG.weatherSequence.length];
  const isLightSlot = slot => slot >= 4;
  function needFuel(state) { return state.facilities.generator.level >= 2 ? 1 : 2; }
  function hasPower(state) { return state.fuelPaid && state.facilities.generator.condition > 0; }
  function requiredColor(day,slot) {
    if(day<=2)return 'white';
    const weather=weatherFor(day);
    if(weather==='storm')return slot>=5?'red':'amber';
    if(weather==='fog'&&slot===7)return 'amber';
    return 'white';
  }
  function scheduleFor(day,advanced) {
    const list = [
      {id:day+'-0-a',slot:0,name:'沿岸渔船',base:24},
      {id:day+'-2-a',slot:2,name:'近海货轮',base:36},
      {id:day+'-4-a',slot:4,name:'晚归客轮',base:44},
      {id:day+'-5-a',slot:5,name:'夜航渔船',base:30},
      {id:day+'-7-a',slot:7,name:'外海货轮',base:48}
    ];
    if (day%2===0) list.push({id:day+'-5-b',slot:5,name:'同行补给艇',base:24});
    if (advanced) list.push({id:day+'-3-v',slot:3,name:'远洋考察船',base:68,advanced:true});
    return list.sort((a,b)=>a.slot-b.slot).map(ship=>({...ship,color:requiredColor(day,ship.slot)}));
  }
  function nextRandom(state) {
    state.seed=(Math.imul(state.seed,1664525)+1013904223)>>>0;
    return state.seed/4294967296;
  }
  function addLog(state,type,text) {
    state.journal.unshift({day:state.day,slot:state.slot,type,text});
    state.journal=state.journal.slice(0,100);
  }
  function unlock(state,report) {
    for (const [key,threshold,name] of [['specialTrade',8,'特殊商船'],['advancedShips',12,'额外高级航次'],['level3',20,'设施三级上限']]) {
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
  function refuel(state,report) {
    if (!state.fuelPaid && state.inventory.fuel>=state.fuelQuota) {
      state.inventory.fuel-=state.fuelQuota; state.fuelPaid=true;
      const text='已投入当天燃料 '+state.fuelQuota+' 份，覆盖当天全部灯光时段。';
      report?.notices.push(text); addLog(state,'fuel',text);
    }
  }
  function startDay(state,report,first=false) {
    state.weather=weatherFor(state.day); state.waterUsed=false;state.foodEffect={active:false,elapsed:0};
    state.fuelPaid=false; state.fuelQuota=needFuel(state);
    state.market={base:{...CONFIG.stock},special:{fuel:5,wood:8,parts:10,paint:8,junk:0,food1:5,food2:4,food3:3,foodSlow:4}};
    state.schedule=scheduleFor(state.day,state.unlocks.advancedShips);
    if (!first) {
      const weather=WEATHER[state.weather];
      for (const [id,facility] of Object.entries(state.facilities)) {
        const decay=Math.max(1,weather[id]-(facility.level-1)*2);
        facility.condition=clamp(facility.condition-decay,0,100);
      }
      if (state.facilities.generator.condition>0 && state.facilities.generator.condition<25 && nextRandom(state)<.35) {
        state.facilities.generator.condition=0;
        report?.notices.push('老旧发电站发生故障，需要修复或深夜值守。');
      }
      addLog(state,'day','新的一天：'+weather.name+'；每日设备衰减已结算。');
      report?.notices.push('第'+state.day+'天 '+weather.name+'：天气、设备衰减、饮水次数已按日更新。');
    }
    refuel(state,report);
    if (!state.fuelPaid) { const text='当天燃料不足，需要补足 '+state.fuelQuota+' 份；未投入前无电。';report?.notices.push(text);addLog(state,'fuel',text); }
    unlock(state,report);
  }
  function initialState(seed) {
    const state={version:3,day:1,slot:0,money:36,honor:0,stamina:4,
      inventory:{fuel:4,wood:5,parts:3,paint:3,junk:0,food1:2,food2:1,food3:0,foodSlow:1},items:{},
      facilities:Object.fromEntries(Object.entries(CONFIG.facilities).map(([id,f])=>[id,{level:1,condition:f.initial}])),
      color:'white',weather:'clear',waterUsed:false,fuelPaid:false,fuelQuota:2,nightWorked:false,
      unlocks:{specialTrade:false,advancedShips:false,level3:false},goalComplete:false,
      seed:(seed===undefined?12112026:seed)>>>0,journal:[],history:[],schedule:[],market:{},actionCount:0};
    startDay(state,null,true);
    addLog(state,'start','来到小岛。先查看船期，维护墙体，帮助第一艘船通过。');
    return state;
  }
  function conditionBonus(facility,small=false) {
    const c=facility.condition;
    const base=c>=85?10:c>=65?0:c>=40?-15:c>0?-35:-60;
    return (small?base*.5:base)+(facility.level-1)*(small?4:6);
  }
  function scoreShip(state,ship,watch=false) {
    const light=isLightSlot(ship.slot),terms=[{name:'基础分',points:100}];
    const add=(name,points)=>terms.push({name,points:round(points)});
    if (light) {
      add('透镜状态 '+state.facilities.lens.condition+'%',conditionBonus(state.facilities.lens));
      add('控制室状态 '+state.facilities.control.condition+'%',conditionBonus(state.facilities.control,true));
      add(watch?'值守自动匹配 '+COLORS[ship.color]:'信号光 '+COLORS[state.color]+' / 要求 '+COLORS[ship.color],(watch||state.color===ship.color)?10:-20);
      if (hasPower(state)) add('发电站运行状态',state.facilities.generator.condition<40?-10:0);
    } else add('墙体涂装 '+state.facilities.wall.condition+'%',conditionBonus(state.facilities.wall));
    let raw=terms.reduce((sum,t)=>sum+t.points,0);
    if (light && !hasPower(state)) {
      const limit=watch?85:35;
      const capped=Math.min(raw,limit);
      add(watch?'停电人工引航：保障上限85分':'无电且无人值守：上限35分',capped-raw);
      raw=capped;
    }
    const amp=WEATHER[state.weather].amplifier;
    add(WEATHER[state.weather].name+'：偏离100分的部分 ×'+amp,(raw-100)*(amp-1));
    const beforeClamp=terms.reduce((sum,t)=>sum+t.points,0),score=round(clamp(beforeClamp,0,180));
    if (score!==round(beforeClamp)) add('评分范围限制',score-beforeClamp);
    const band=CONFIG.bands.find(b=>score>=b.min);
    return {...ship,day:state.day,score,terms,band:{...band},money:Math.round(ship.base*band.multiplier),honor:band.honor,weather:state.weather,light,watch};
  }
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
        if(state.stamina>before){report.notices.push('炖汤持续效果：推进两格，恢复1点体力。');addLog(state,'food','炖汤持续效果恢复1点体力。');}
      }
    }
    state.slot++;
    if (state.slot>=SLOTS.length) {
      state.slot=0;state.day++;startDay(state,report);
    }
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
        state.color=requiredColor(state.day,state.slot);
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
    let id=null,name='';
    if (state.slot>=1&&state.slot<=3) {id='base';name='定期补给船';}
    if (state.unlocks.specialTrade&&state.day%3===0&&state.slot>=3&&state.slot<=4) {id='special';name='远航工匠商船';}
    if (!id) return null;
    const prices={...CONFIG.prices};
    if (id==='special') {prices.parts=12;prices.paint=10;prices.fuel=14;}
    return {id,name,until:id==='base'?3:4,stock:{...state.market[id]},prices,sellPrices:Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,Math.floor(v*.5)]))};
  }
  function costError(state,cost) {
    for (const [id,count] of Object.entries(cost)) {
      const have=id==='money'?state.money:state.inventory[id];
      if (have<count) return (id==='money'?'金钱':ITEMS[id])+'不足，需要 '+count+'，现有 '+have+'。';
    }
    return '';
  }
  function spend(state,cost) {for(const [id,n] of Object.entries(cost))if(id==='money')state.money-=n;else state.inventory[id]-=n;}
  function upgradeCost(id,level) {return Object.fromEntries(Object.entries(CONFIG.facilities[id].upgrade).map(([k,v])=>[k,v*(level===1?1:2)]));}
  function maintenanceSpec(state,id) {const f=CONFIG.facilities[id],broken=state.facilities[id].condition===0;return {cost:broken?f.repairCost:f.cost,stamina:broken?f.repairStamina:f.stamina,broken};}
  function loot(state,deep,fishing=false) {
    const table=fishing?[['food1',.30],['food2',.20],['food3',.10],['foodSlow',.10],['fuel',.05],['wood',.05],['parts',.025],['paint',.025],['junk',.15]]:[['fuel',.27],['wood',.25],['parts',.20],['paint',.16],['food1',.05],['food2',.03],['food3',.02],['foodSlow',.02]],result={};
    const count=deep?6:3;
    for(let i=0;i<count;i++) {
      let roll=nextRandom(state),item='foodSlow';
      for(const [id,p] of table){roll-=p;if(roll<0){item=id;break;}}
      result[item]=(result[item]||0)+1;
    }
    for(const [id,count] of Object.entries(result))state.inventory[id]+=count;
    return result;
  }
  function validateState(value) {
    if(!value||![1,2,3].includes(value.version))throw new Error('存档版本无效');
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
    if(value.nightWorked===undefined)value.nightWorked=false;
    if(typeof value.nightWorked!=='boolean')throw new Error('存档深夜活动状态无效');
    if(!Number.isInteger(value.day)||value.day<1||value.day>10000||!Number.isInteger(value.slot)||value.slot<0||value.slot>7)throw new Error('存档日期无效');
    // 到达深夜2、3必然已经经过深夜耗时行动，兼容未记录熬夜标记的旧存档。
    if(value.slot>5)value.nightWorked=true;
    for(const key of ['money','honor','stamina','seed','fuelQuota','actionCount'])if(!Number.isFinite(value[key])||value[key]<0)throw new Error('存档数值无效');
    if(!Number.isInteger(value.stamina)||value.stamina>CONFIG.maxStamina||!WEATHER[value.weather]||!COLORS[value.color])throw new Error('存档状态无效');
    if(!value.foodEffect||typeof value.foodEffect.active!=='boolean'||![0,1].includes(value.foodEffect.elapsed))throw new Error('食物持续效果无效');
    if(!value.items||Array.isArray(value.items)||typeof value.items!=='object'||Object.values(value.items).some(n=>!Number.isInteger(n)||n<0))throw new Error('道具仓库无效');
    for(const id of Object.keys(ITEMS))if(!Number.isInteger(value.inventory?.[id])||value.inventory[id]<0)throw new Error('存档物资无效');
    for(const id of Object.keys(CONFIG.facilities)){const f=value.facilities?.[id];if(!f||!Number.isInteger(f.level)||f.level<1||f.level>3||!Number.isFinite(f.condition)||f.condition<0||f.condition>100)throw new Error('存档设施无效');}
    if(!Array.isArray(value.journal)||!Array.isArray(value.history)||!Array.isArray(value.schedule)||!value.market?.base||!value.market?.special||!value.unlocks)throw new Error('存档结构无效');
    for(const ship of value.schedule)if(!Number.isInteger(ship.slot)||ship.slot<0||ship.slot>7||!COLORS[ship.color]||!Number.isFinite(ship.base)||ship.base<0||typeof ship.name!=='string')throw new Error('存档航次无效');
    for(const market of Object.values(value.market))for(const id of Object.keys(ITEMS))if(!Number.isInteger(market[id])||market[id]<0)throw new Error('存档商船库存无效');
    return clone(value);
  }
  function createGame(options={}) {
    let state=options.state?validateState(options.state):initialState(options.seed);
    function act(type,payload={}) {
      const next=clone(state),report={ok:true,type,title:'',notices:[],voyages:[],passedSlots:[],loot:null,rested:false,exhausted:false,start:{day:state.day,slot:state.slot}};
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
        if(id==='foodSlow'){
          if(next.foodEffect.active)return fail('今天的炖汤效果已经生效，不可叠加。');
          next.inventory[id]--;next.foodEffect={active:true,elapsed:0};
          report.title='喝了炖汤，当天每推进两格恢复1点体力';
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
        const spec=maintenanceSpec(next,payload.id);
        if(!energy(spec.stamina))return fail('体力不足，需要 '+spec.stamina+' 体力。');
        const error=costError(next,spec.cost);if(error)return fail(error);
        spend(next,spec.cost);next.stamina-=spec.stamina;
        next.facilities[payload.id].condition=100;report.title=f.short+(spec.broken?'修复完成':'维护完成')+'，状态恢复至100%';
      } else if(type==='upgrade') {
        const f=CONFIG.facilities[payload.id],current=next.facilities[payload.id];if(!f)return fail('设施不存在。');
        if(current.level>=3)return fail('设施已达到原型最高等级。');
        if(current.level>=2&&!next.unlocks.level3)return fail('达到20荣誉里程碑，解锁三级设施。');
        if(!energy(CONFIG.facilityCost))return fail('升级需要1点体力。');
        const cost=upgradeCost(payload.id,current.level),error=costError(next,cost);if(error)return fail(error);
        spend(next,cost);next.stamina-=CONFIG.facilityCost;current.level++;current.condition=100;
        report.title=f.short+'升级至 Lv.'+current.level;
        if(payload.id==='generator')report.notices.push('发电站升级后，下一天起日耗燃料为1份；当天已投入的燃料不重复扣除。');
      } else if(type==='color') {
        if(!COLORS[payload.color])return fail('请选择有效信号光。');
        if(next.color===payload.color)return fail('已经是该信号光，无需花费时间。');
        if(!energy(CONFIG.facilityCost))return fail('切换信号光需要1点体力。');
        next.color=payload.color;next.stamina-=CONFIG.facilityCost;report.title='信号光切换为'+COLORS[payload.color];
      } else if(type==='watch') {
        if(next.slot<5)return fail('深夜1开始后才能选择值守。');
        if(!energy(CONFIG.watchMinimumStamina))return fail('至少需要1点体力才能选择值夜班。');
        watch=true;report.title='值守至天亮，自动匹配各时段信号光';
      } else if(type==='fish') {
        if(!energy(1))return fail('钓鱼需要1点体力。');
        next.stamina--;report.loot=loot(next,false,true);report.title='钓鱼台收获，以随机食物为主';
      } else if(type==='salvage') {
        const deep=payload.difficulty==='deep',cost=deep?CONFIG.deepSalvageCost:CONFIG.salvageCost;
        if(!energy(cost))return fail('打捞需要 '+cost+' 体力，可以喝水、吃饭或小憩。');
        next.stamina-=cost;
        if(!deep||nextRandom(next)<WEATHER[next.weather].deepChance) {report.loot=loot(next,deep);report.title=(deep?'外礁探宝':'近滩打捞')+'完成';}
        else {report.loot={};report.title='外礁浪势太急，空手而归';report.notices.push('损失本次时间与体力，已有物资不会丢失。');}
      } else if(type==='trade') {
        const merchant=merchantFor(next);if(!merchant)return fail('当前没有可交易商船，请查看到港预告。');
        const order=payload.order||{};let total=0,changes=0;
        for(const [id,q] of Object.entries(order)) {
          if(!ITEMS[id]||!Number.isInteger(q)||Math.abs(q)>999)return fail('订单数量无效。');
          if(q>merchant.stock[id])return fail(ITEMS[id]+'超出商船库存。');
          if(q<0&&-q>next.inventory[id])return fail('没有足够的'+ITEMS[id]+'可出售。');
          if(q){changes++;total+=q*(q>0?merchant.prices[id]:merchant.sellPrices[id]);}
        }
        if(!changes)return fail('请先在订单中选择买卖数量。');
        if(total>next.money)return fail('订单需要 '+total+' 金钱，现有 '+next.money+'。');
        next.money-=total;
        for(const [id,q] of Object.entries(order)){next.inventory[id]+=q;next.market[merchant.id][id]-=q;}
        report.title='整单贸易完成，'+(total>=0?'支付 '+total:'获得 '+(-total))+' 金钱';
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
      refuel(next,report);
      addLog(next,'action',report.title);
      if(time){report.exhausted=state.stamina>0&&next.stamina===0;next.actionCount++;finishTimeAction(next,report,watch);}
      unlock(next,report);state=next;
      report.end={day:state.day,slot:state.slot};return report;
    }
    return {
      getState:()=>clone(state),act,
      merchant:()=>merchantFor(state),
      preview:()=>state.schedule.filter(ship=>ship.slot>=state.slot).map(ship=>scoreShip(state,ship,false)),
      forecast:(days=3)=>Array.from({length:days},(_,i)=>({day:state.day+i,weather:weatherFor(state.day+i),ships:i===0?clone(state.schedule):scheduleFor(state.day+i,state.unlocks.advancedShips),special:state.unlocks.specialTrade&&(state.day+i)%3===0}))
    };
  }
  return {CONFIG,SLOTS,ITEMS,FOODS,COLORS,WEATHER,createGame,validateState,scoreShip,hasPower,weatherFor,scheduleFor,merchantFor,upgradeCost,maintenanceSpec};
});
