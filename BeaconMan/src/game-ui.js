(function(){
  'use strict';
  const Sim=window.BeaconSimulation;
  const {CONFIG,SLOTS,ITEMS,FOODS,MATERIALS,FUELS,JUNKS,RESOURCES,COLORS,WEATHER}=Sim;
  const SAVE_KEY='beaconman-game-v5';
  const NIGHT_ACTIONS=new Set(['maintain','upgrade','color','watch','fish','salvage','nap','wait']);
  const NIGHT_WARNING='如果深夜进行活动，第二天将在下午2时起床，确认是否进行？';
  let game,active=null,params={},stack=[],report=null,inventoryTab='food',facilityContext=null;
  const emptyTradeCarts=()=>({buy:{},sell:{}});
  let tradeTab='buy',tradeCarts=emptyTradeCarts(),selectedItem=null,warehousePage=0;
  const $=id=>document.getElementById(id);
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signed=value=>(value>0?'+':'')+value;
  const shipName=ship=>'<span class="ship-name"'+(Sim.SHIPS[ship.rarity]?' data-rarity="'+ship.rarity+'"':'')+'>'+esc(ship.name)+'</span>';
  const weatherName=id=>WEATHER[id]?.name||({fog:'浓雾',storm:'风暴'})[id]||id;
  const resourceIcon=id=>window.BeaconIcons.svg(id);
  const coinAmount=value=>'<span class="coin-amount" aria-label="'+esc(value)+'金币">'+esc(value)+resourceIcon('money')+'</span>';
  function moneyText(value){
    const text=String(value),amounts=new Map();
    const patterns=[/(?:支付|收入|单价|卖价|售价|小计|基础收益)\s*([+-]?\d+(?:\.\d+)?)/g,/([+-]?\d+(?:\.\d+)?)\s*(?:金钱|金币)/g,/(?:金钱|金币)\s*([+-]?\d+(?:\.\d+)?)/g];
    if(/订单需要|金钱不足|金币不足/.test(text))patterns.push(/(?:需要|现有)\s*([+-]?\d+(?:\.\d+)?)/g);
    for(const pattern of patterns)for(const match of text.matchAll(pattern)){
      const start=match.index+match[0].indexOf(match[1]),end=start+match[1].length,unit=text.slice(end).match(/^\s*(?:金钱|金币)/);
      amounts.set(start,{start,end:end+(unit?unit[0].length:0),value:match[1]});
    }
    let html='',cursor=0;
    for(const amount of [...amounts.values()].sort((a,b)=>a.start-b.start)){
      if(amount.start<cursor)continue;
      html+=esc(text.slice(cursor,amount.start))+coinAmount(amount.value);cursor=amount.end;
    }
    return html+esc(text.slice(cursor));
  }
  const itemName=(id,name=ITEMS[id]||id)=>JUNKS[id]?'<span class="item-name">'+window.BeaconIcons.svg('trash','trash-name-icon')+'<span class="item-name-text">'+esc(name)+'</span></span>':esc(name);
  const costText=cost=>Object.keys(cost).length?'<div class="material-costs">'+Object.entries(cost).map(([id,n])=>'<span class="cost-resource">'+resourceIcon(id)+'<span>'+(id==='money'?'金钱':ITEMS[id])+' <b>'+(id==='money'?coinAmount(n):n)+'</b></span></span>').join('')+'</div>':'<small class="no-material">不消耗材料</small>';
  function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(game.getState()));return true;}catch(e){return false;}}
  function load(){try{const raw=localStorage.getItem(SAVE_KEY)||localStorage.getItem('beaconman-game-v4')||localStorage.getItem('beaconman-game-v3')||localStorage.getItem('beaconman-game-v2')||localStorage.getItem('beaconman-game-v1');if(raw){game=Sim.createGame({state:JSON.parse(raw)});return true;}}catch(e){console.warn('经营存档未加载：'+e.message);}game=Sim.createGame();return false;}
  function notify(text){const el=active==='inventory'?$('warehouse-error'):$('game-error');if(el){el.hidden=false;el.innerHTML=moneyText(text);el.scrollIntoView({block:'nearest'});}}
  function phaseIcon(slot){
    const phase=slot<2?'morning':slot<4?'afternoon':slot===4?'evening':'night';
    const sun='<circle cx="16" cy="16" r="6"/><path d="M16 3v3m0 20v3M3 16h3m20 0h3M6.8 6.8l2.1 2.1m14.2 14.2 2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/>';
    const horizon='<path d="M4 23h24M8 19a8 8 0 0 1 16 0M16 3v4M5 10l3 3m16 0 3-3"/>';
    const graphic=phase==='night'?'<path d="M25 21A12 12 0 0 1 11 5a12 12 0 1 0 14 16Z"/><path d="M24 5v6m-3-3h6"/>':phase==='afternoon'?sun:horizon+(phase==='morning'?'<path d="M16 19V11m-3 3 3-3 3 3"/>':'<path d="M16 11v8m-3-3 3 3 3-3"/>');
    return '<svg class="phase-icon" data-phase="'+phase+'" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+graphic+'</svg>';
  }
  function timeRing(state){
    const point=(radius,angle)=>{const a=angle*Math.PI/180;return [130+radius*Math.cos(a),130+radius*Math.sin(a)].map(n=>n.toFixed(2)).join(' ');};
    const sectors=SLOTS.map((name,i)=>{
      const start=-180+i*45+1.5,end=-180+(i+1)*45-1.5,mid=-180+(i+.5)*45;
      const path='M '+point(98,start)+' A 98 98 0 0 1 '+point(98,end)+' L '+point(64,end)+' A 64 64 0 0 0 '+point(64,start)+' Z';
      const label=point(115,mid).split(' ');
      const count=state.schedule.filter(v=>v.slot===i).length,position=point(81,mid);
      const ship=count?'<g class="time-voyage-marker '+(i<state.slot?'past':'')+'" data-voyage-slot="'+i+'" data-voyage-count="'+count+'" transform="translate('+position+')"><title>'+name+'：'+count+'艘船</title><g class="time-ship-art" fill="none" stroke="#466052" stroke-width=".65" stroke-linejoin="round" transform="translate('+(count>1?'-15 -7':'-11 -9')+') scale('+(count>1?'.39':'.5')+')">'+window.BeaconIcons.glyph('ship')+'</g>'+(count>1?'<text x="4" y="3" class="time-voyage-count">x'+count+'</text>':'')+'</g>':'';
      return '<path class="time-segment '+(i<4?'day ':'night ')+(i<state.slot?'consumed':'available')+(i===state.slot?' current':'')+'" data-time-segment="'+i+'" data-period="'+(i<4?'day':'night')+'" data-status="'+(i<state.slot?'consumed':'available')+'" d="'+path+'"><title>'+name+(i<state.slot?'：已消耗':'：尚未消耗')+'</title></path>'+ship+'<text class="time-segment-label '+(i<state.slot?'past':'')+'" data-time-label="'+i+'" x="'+label[0]+'" y="'+label[1]+'" text-anchor="middle" dominant-baseline="middle">'+name+'</text>';
    }).join('');
    return '<div class="time-ring"><svg viewBox="0 0 260 260" role="img" aria-label="第'+state.day+'天，当前'+SLOTS[state.slot]+'，剩余'+(8-state.slot)+'个时段">'+sectors+'</svg><div class="time-ring-center">'+phaseIcon(state.slot)+'<strong>'+SLOTS[state.slot]+'</strong><small>第 '+state.day+' 天</small></div></div>';
  }
  function energyMeter(state,compact=false){
    return '<div class="'+(compact?'panel-energy':'energy-card')+'" role="meter" aria-label="角色体力" aria-valuemin="0" aria-valuemax="4" aria-valuenow="'+state.stamina+'" title="剩余'+state.stamina+'点体力"><span class="energy-name">体力</span><div class="energy-track">'+Array.from({length:4},(_,i)=>'<i class="energy-cell '+(i<state.stamina?'full':'')+'" aria-hidden="true"></i>').join('')+'</div></div>';
  }
  function updateScene(){window.dispatchEvent(new CustomEvent('beacon:game-state',{detail:game.getState()}));}
  function sizeMenus(){document.documentElement.style.setProperty('--mobile-menu-top',Math.ceil(document.querySelector('.game-hud').getBoundingClientRect().bottom+14)+'px');}
  function nightNote(state){
    if(state.slot<5)return '';
    return '<div class="game-note">'+(state.nightWorked?'本夜已进行深夜活动，之后无论主动睡觉、体力耗尽或活动到天亮，均在次日下午2开始时醒来。':'深夜进行耗时行动后，需补觉至次日下午2；未进行深夜行动直接上床，可在次日上午1醒来。')+' 深夜仍可逐格继续行动；值夜班自动完成余夜。</div>';
  }
  function hud(){
    const s=game.getState(),power=Sim.hasPower(s),next=s.schedule.find(v=>v.slot>=s.slot);
    $('game-clock').innerHTML='<div class="temporal-main">'+timeRing(s)+energyMeter(s)+'</div><div class="time-environment">'+WEATHER[s.weather].name+' · '+(s.slot>=4?'灯光指引':'墙体指引')+' · '+(power?'当日供电就绪':'当日无电')+'</div>'+(s.foodEffect.active?'<div class="food-effect-badge">持续饱腹 · 再推进'+(2-s.foodEffect.elapsed)+'格恢复体力</div>':'')+(s.nightWorked?'<div class="food-effect-badge night-rest-badge">本夜已熬夜 · 次日下午2起床</div>':'');
    const level=Sim.getHonorLevel(s);
    $('game-resources').innerHTML=[['money','金钱',s.money],['honor','荣誉',s.honor]].map(([id,name,n])=>'<div class="game-resource" data-resource="'+id+'"><span class="status-icon">'+(id==='honor'?'<small class="honor-level" title="荣誉等级决定打捞和贸易的补给解锁；5、6级晋升条件待定">等级'+level+'</small>':'')+resourceIcon(id)+'</span><span class="resource-caption"><span>'+name+'</span><b>'+(id==='money'?coinAmount(n):n)+'</b></span></div>').join('');
    const goal=s.goalComplete?'试玩目标已达成':'让灯塔重新运转';
    const minis=Object.entries(CONFIG.facilities).map(([id,f])=>'<div class="facility-mini" title="'+Sim.facilityStatus(id,s.facilities[id].condition).name+'"><span>'+f.short+'</span><i><span style="width:'+s.facilities[id].condition+'%"></span></i><em>'+s.facilities[id].condition+'</em></div>').join('');
    $('game-rail').innerHTML='<div class="overline">KEEP THE LIGHT</div><h2>'+goal+'</h2><p>'+(s.goalComplete?'可以继续经营、试验其他安排。':'经营至第4天 · 荣誉30 · 任意设施升至2级')+'</p><div class="ship-next"><div class="overline">下一航次</div>'+(next?'<b>'+SLOTS[next.slot]+' · '+shipName(next)+'</b><p>'+(next.slot>=4?'需要 '+COLORS[next.color]:'日间墙体指引')+' · 基础收益 '+coinAmount(next.base)+'</p>':'<p>本日航次已结束</p>')+'</div>'+minis+'<p class="small">剩余供能 '+s.powerDays+' 天（含今天）<br>每天开始前统一供能；日中不补投<br>次日投料：'+(s.fuelChoice?ITEMS[s.fuelChoice]+' 1份':'耗尽时自动选低稀有度')+'</p>';
    sizeMenus();updateScene();
  }
  const button=(text,action,extra='',className='',disabled=false)=>'<button type="button" data-action="'+action+'" '+extra+' class="'+className+'" '+(disabled?'disabled':'')+'>'+text+'</button>';
  function itemTile(id,count,{name=ITEMS[id]||id,action=null,title=name+' ×'+count,className='',disabled=false,sellPrice=null}={}){
    const rarity=id==='water'?'green':FOODS[id]?.rarity||RESOURCES[id]?.rarity;
    const attributes='data-item="'+esc(id)+'" '+(rarity?'data-rarity="'+rarity+'" ':'')+'title="'+esc(title)+'"';
    if(sellPrice!==null)className+=' sell-priced';
    const body=resourceIcon(id==='water'||ITEMS[id]?id:'backpack')+'<span class="slot-name">'+itemName(id,name)+'</span>'+(count===null?'':'<b class="slot-count">'+esc(count)+'</b>')+(sellPrice===null?'':'<span class="slot-price" data-sell-price="'+sellPrice+'">'+coinAmount(sellPrice)+'</span>');
    return action?button(body,action,attributes,'inventory-cell item-tile '+className,disabled):'<div class="item-tile '+className+'" '+attributes+' role="listitem">'+body+'</div>';
  }
  function dialog(title,kicker,subtitle,body){
    $('game-modal').hidden=false;document.body.classList.add('game-modal-open');
    $('game-modal-title').textContent=title;$('game-modal-kicker').textContent=kicker;$('game-modal-subtitle').textContent=subtitle;
    $('game-modal-body').innerHTML='<div class="game-error" id="game-error" role="status" hidden></div>'+body;
    window.dispatchEvent(new Event('beacon:ui-block'));
  }
  function close(){active=null;params={};stack=[];facilityContext=null;tradeCarts=emptyTradeCarts();$('game-modal').hidden=true;document.body.classList.remove('game-modal-open','storage-only','trade-open','warehouse-visible');$('warehouse-panel').hidden=true;updateScene();$('scene').focus({preventScroll:true});}
  function focusMenu(){const scope=active==='inventory'?$('warehouse-panel'):$('game-modal-body');(scope.querySelector('[data-default]:not(:disabled)')||scope.querySelector('.primary:not(:disabled)')||scope.querySelector('.inventory-cell.selected:not(:disabled)')||scope.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});}
  function open(kind,nextParams={},push=true){if(active&&push)stack.push({kind:active,params:{...params},inventoryTab,context:facilityContext});else if(!active)stack=[];active=kind;params=nextParams;render();focusMenu();}
  function back(){const previous=stack.pop();if(!previous){close();return;}active=previous.kind;params=previous.params;inventoryTab=previous.inventoryTab;facilityContext=previous.context;render();focusMenu();}
  function inventory(){dialog('仓库背包','STORAGE / INVENTORY','查看物品不消耗时间。','');}
  function warehouse(){
    const panel=$('warehouse-panel'),show=active==='inventory'||active==='trade';panel.hidden=!show;if(!show)return;
    const s=game.getState(),merchant=game.merchant(),canEat=active==='inventory'&&params.kitchen&&facilityContext?.id==='kitchen'&&window.beaconWorld.getState().area==='home',selling=active==='trade'&&tradeTab==='sell';
    const entries=(inventoryTab==='items'?Object.entries(s.items):Object.entries(s.inventory).filter(([id])=>inventoryTab==='food'?!!FOODS[id]:inventoryTab==='power'?!!FUELS[id]:!FOODS[id]&&!FUELS[id])).filter(([,n])=>n>0);
    const rarityOrder=['green','blue','purple','orange'],rank=id=>rarityOrder.indexOf(FOODS[id]?.rarity||RESOURCES[id]?.rarity);
    // 先按稀有度整体排序，再分页；同档保持原有顺序，清水始终置顶。
    entries.sort(([a],[b])=>rank(a)-rank(b));
    if(inventoryTab==='food')entries.unshift(['water',1]);
    const pages=Math.max(1,Math.ceil(entries.length/40));warehousePage=Math.min(warehousePage,pages-1);const page=entries.slice(warehousePage*40,warehousePage*40+40);
    if(!page.some(([id])=>id===selectedItem))selectedItem=page[0]?.[0]||null;
    const top=$('warehouse-scroll')?.scrollTop||0;
    const cells=Array.from({length:40},(_,i)=>{const item=page[i];if(!item)return '<div class="inventory-cell item-tile empty" aria-hidden="true"></div>';
      const [id,n]=item,water=id==='water',food=FOODS[id],resource=RESOURCES[id],name=water?'清水':ITEMS[id]||id,chosen=-(tradeCarts.sell[id]||0),disabled=water?(selling||s.waterUsed):selling&&(!ITEMS[id]||n<=chosen);
      const description=water?(s.waterUsed?'今日已饮用，明天恢复':'每天免费一次，恢复1点体力'):(food?.description||(JUNKS[id]?'仅可出售':FUELS[id]?'每份供电'+FUELS[id].days+'天':resource?'设施材料':'对外出售物品'));
      return itemTile(id,water?(s.waterUsed?'0/1':'1/1'):n,{name,action:selling?'sell-add':'inventory-select',title:name+' · '+(water?description:'×'+n+(description?' · '+description:''))+(selling&&chosen?' · 已选'+chosen:''),className:(id===selectedItem?'selected ':'')+(water&&s.waterUsed?'daily-used':''),disabled,sellPrice:selling&&ITEMS[id]?merchant.sellPrices[id]:null});
    }).join('');
    const water=selectedItem==='water',food=FOODS[selectedItem],n=s.inventory[selectedItem]||s.items[selectedItem]||0;
    const resourceDescription=JUNKS[selectedItem]?'仅可出售 · 当前卖价'+coinAmount(s.junkPrices[selectedItem])+' · 本档价格范围'+JUNKS[selectedItem].sellRange.map(coinAmount).join('～'):FUELS[selectedItem]?'发电站消耗品 · 每份供电'+FUELS[selectedItem].days+'天':MATERIALS[selectedItem]?'通用材料 · '+MATERIALS[selectedItem].tier+'级':'';
    const detail=water?'<strong>清水</strong><span>每天免费一次 · 立即恢复1点体力</span><span>'+(s.waterUsed?'今日已饮用，明天恢复。':'剩余1次 · 在厨房饮用，不消耗时间。')+'</span>':selectedItem?'<strong>'+itemName(selectedItem)+'</strong><span>持有 '+n+(selling&&ITEMS[selectedItem]?' · 卖价 '+coinAmount(merchant.sellPrices[selectedItem]):'')+(food?' · '+food.description:'')+'</span>'+(food?'<span>'+food.packaging+'</span>':resourceDescription?'<span>'+resourceDescription+'</span>':''):'<span>'+(inventoryTab==='items'?'尚未获得道具':'当前页暂无物品')+'</span>';
    const eat=canEat&&food?button('食用 · '+food.description,'eat','data-food="'+selectedItem+'"','primary',n<1||(food.effect==='slow'?s.foodEffect.active:s.stamina>=4)):canEat&&water?button(s.waterUsed?'今日已饮水 · 明天恢复':'饮用清水 · 恢复1点','water','','primary',s.waterUsed||s.stamina>=4):'';
    panel.innerHTML='<header class="warehouse-head"><div><small>STORAGE</small><h2>'+(canEat?'厨房 · 仓库':'仓库背包')+'</h2></div>'+(active==='inventory'?button('×','back','aria-label="关闭仓库"','warehouse-close'):'<span class="game-pill">'+(selling?'点选出售':'物品库存')+'</span>')+'</header><div class="game-tabs inventory-tabs">'+[['food','食物'],['materials','材料'],['power','发电'],['items','道具']].map(([id,name])=>button(name,'inventory-tab','data-tab="'+id+'"',inventoryTab===id?'selected':'')).join('')+'</div><p class="warehouse-tip">'+(selling?'点击物品加入卖出清单；清水不可出售。':canEat?'选中食物后食用；清水格每天免费饮用一次。':'点击查看物品；食物和清水需在家中厨房使用。')+'</p><div class="game-error" id="warehouse-error" role="status" hidden></div><div class="warehouse-scroll" id="warehouse-scroll"><div class="inventory-grid">'+cells+'</div></div><footer class="warehouse-footer"><div class="warehouse-detail">'+detail+'</div>'+eat+'<div class="warehouse-pages"><small>4列 × 10行 · 同类叠加</small>'+(pages>1?button('‹','inventory-page','data-delta="-1"','',warehousePage===0)+'<span>'+(warehousePage+1)+'/'+pages+'</span>'+button('›','inventory-page','data-delta="1"','',warehousePage===pages-1):'')+'</div></footer>';
    $('warehouse-scroll').scrollTop=top;panel.setAttribute('role',active==='inventory'?'dialog':'region');panel.setAttribute('aria-modal',active==='inventory'?'true':'false');
  }
  function syncPanels(){document.body.classList.toggle('storage-only',active==='inventory');document.body.classList.toggle('trade-open',active==='trade');document.body.classList.toggle('warehouse-visible',active==='inventory'||active==='trade');warehouse();}
  function bed(){const s=game.getState(),wake=s.nightWorked?'次日下午2':'次日上午1';dialog('床 · 休息','HOME / REST','选择休息方式，回车确认，Esc取消。',nightNote(s)+'<div class="game-grid"><div class="game-card"><h3>小憩</h3><p>推进1格，恢复2点体力。满体力也可以选择。深夜小憩同样计入深夜活动。</p>'+button('确认小憩 · 1格','nap','',s.slot<5?'primary':'')+'</div><div class="game-card"><h3>睡觉</h3><p>深夜专属。自动结算本夜剩余航次，'+wake+'开始时醒来，恢复满4点体力。</p>'+button(s.slot>=5?'确认睡到'+wake:'深夜才能睡觉','overnight','',s.slot>=5?'primary':'',s.slot<5)+'</div></div>');}
  function television(){
    const s=game.getState(),days=game.forecast(2),rarities=Object.keys(Sim.SHIPS);
    const sections=days.map((day,index)=>{
      const label=index?'明天':'今天',title=label+'（第'+day.day+'天）';
      const cards=SLOTS.map((slot,i)=>{
        const ships=day.ships.filter(ship=>ship.slot===i).sort((a,b)=>rarities.indexOf(a.rarity)-rarities.indexOf(b.rarity));
        const icons=ships.map(ship=>'<span class="forecast-ship" data-rarity="'+esc(ship.rarity)+'" data-ship-id="'+esc(ship.id||'')+'" role="img" aria-label="'+esc(ship.name)+'" title="'+esc(ship.name)+'">'+resourceIcon('ship')+'</span>').join('');
        const current=index===0&&i===s.slot,past=index===0&&i<s.slot;
        return '<article class="forecast-card'+(past?' past':'')+(current?' current':'')+'" data-day="'+day.day+'" data-slot="'+i+'" data-period="'+(i<4?'day':'night')+'" aria-label="'+title+' '+slot+'，'+ships.length+'艘船"'+(current?' aria-current="time"':'')+'><h4>'+slot+'</h4><div class="forecast-vessels">'+icons+'</div></article>';
      }).join('');
      return '<section class="forecast-day" data-day="'+day.day+'" aria-labelledby="forecast-day-'+day.day+'"><header class="forecast-day-head"><h3 id="forecast-day-'+day.day+'">'+title+'</h3><span class="forecast-weather" data-weather="'+day.weather+'">'+window.BeaconIcons.svg('weather-'+day.weather,'weather-icon')+'<span>'+WEATHER[day.weather].name+'</span></span></header><div class="forecast-grid">'+cards+'</div></section>';
    }).join('');
    dialog('电视 · 航行时间表','HOME / FORECAST','今天与明天，每排四个时段。','<div class="forecast-board">'+sections+'</div>');
  }
  function towerMenu(){dialog('灯塔','LIGHTHOUSE / ROOMS','选择一个区域，回车进入。','<div class="room-list">'+[['lens','透镜室','照明透镜与清洁维护'],['control','控制室','灯光控制与深夜值班'],['wall','墙体','日间航标与涂装']].map(([id,name,description])=>button('<strong>'+name+'</strong><span>'+description+'</span>','tower-room','data-room="'+id+'"')).join('')+'</div>');}
  function facilityBody(id){
    const s=game.getState(),f=CONFIG.facilities[id],v=s.facilities[id],max=v.level>=CONFIG.maxFacilityLevel,cost=Sim.upgradeCost(id,v.level),status=Sim.facilityStatus(id,v.condition);
    const maintenance=Sim.maintenanceOptions(s,id).map(o=>'<div class="maintenance-choice" data-material-choice="'+o.material+'">'+costText(o.cost)+'<span>恢复'+o.recovery+'点 · 本次可恢复'+o.actualRecovery+'点</span>'+button('使用'+ITEMS[o.material]+' · 1格','maintain','data-id="'+id+'" data-material="'+o.material+'"','',v.condition>=100||s.stamina<1||s.inventory[o.material]<1)+'</div>').join('');
    return '<div class="game-card"><span class="game-pill">Lv.'+v.level+' / 4 · '+status.name+'</span><div class="game-state">'+v.condition+'<small>/ 100 状态</small></div><p>'+f.description+'</p><p>当前行船评分 '+signed(status.points)+' · 今日结束损耗 '+Math.ceil(f.decay*WEATHER[s.weather].decay)+'<br>状态区间：'+f.states.map((name,i)=>name+' '+['80–100','60–79','20–59','0–19'][i]+'（'+signed(f.points[i])+'）').join('；')+'</p><h3>'+(v.condition===0?'修复':'维护')+'</h3><p>每次1份材料、1格时间、1点体力；支持当前等级及以下材料，最高三级。</p><div class="maintenance-choices">'+maintenance+'</div><div class="game-divider"></div><h3>升级</h3>'+(cost?costText(cost):'')+'<p>等级上限4；升级耗1格时间、1点体力。升级效果待定，当前不改变设备状态、评分、衰减或供能。</p>'+button(max?'已达到4级上限':'确认升级至 Lv.'+(v.level+1),'upgrade','data-id="'+id+'"','primary',max||s.stamina<1||(cost&&Object.entries(cost).some(([key,n])=>s.inventory[key]<n)))+'</div>';
  }
  function room(){
    const id=params.room,name={lens:'透镜室',control:'控制室',wall:'墙体'}[id],s=game.getState();
    const control=id==='control'?'<div class="game-card"><h3>射灯颜色</h3><p>当前设置：'+COLORS[s.color]+' · '+(Sim.hasPower(s)?'射灯已亮':'今天射灯未亮')+'<br>正确 0分；错误 −65分；未亮 −55分。切换耗1格、1点体力。'+(s.facilities.control.condition<20?'控制室故障，需先维护才能切换颜色。':'')+'</p><div class="game-actions">'+Object.entries(COLORS).map(([color,label])=>button(label+(s.color===color?' · 当前':''),'color','data-color="'+color+'"','',s.color===color||s.stamina<1||s.facilities.control.condition<20)).join('')+'</div></div><div class="game-card"><h3>值夜班</h3><p>至少保留1点体力，自动匹配余夜信号光；次日下午2醒来。供电不足时仍未亮；控制室故障时保持原色。</p>'+button(s.slot>=5?'确认值夜班':'深夜才能值班','watch','','',s.slot<5||s.stamina<1)+'</div>':'';
    dialog(name,'LIGHTHOUSE / '+id.toUpperCase(),'Esc返回灯塔列表。',nightNote(s)+control+facilityBody(id));
  }
  function generator(){
    const s=game.getState();
    const fuels='<div class="game-card"><h3>日初供能</h3><p>剩余供能'+s.powerDays+'天（含今天） · '+(Sim.hasPower(s)?'今天射灯供电正常':'今天射灯未亮')+'。<br>在这里预约次日开始前投入1份材料，可累加供能天数。选择不耗时、不扣库存；日中获得材料或修好发电站，均要等次日日初。<br>当前预约：'+(s.fuelChoice?ITEMS[s.fuelChoice]+' 1份':'无；供能耗尽时自动按木材、煤炭、燃料选择')+'</p><div class="fuel-choices">'+Object.entries(FUELS).map(([id,f])=>button(resourceIcon(id)+ITEMS[id]+' ×'+s.inventory[id]+'<small>预约次日1份 · 供能'+f.days+'天</small>','refuel','data-material="'+id+'" data-rarity="'+f.rarity+'"',s.fuelChoice===id?'selected':'',s.inventory[id]<1||s.fuelChoice===id)).join('')+'</div>'+button('取消预约 · 自动选择','refuel','data-material=""','',!s.fuelChoice)+'</div>';
    dialog('发电站','LIGHTHOUSE / GENERATOR','第'+s.day+'天 '+SLOTS[s.slot],nightNote(s)+fuels+facilityBody('generator'));
  }
  function beachWork(){
    const id=params.facility,s=game.getState(),fishing=id==='fishing',deep=id==='salvage-deep',name=fishing?'钓鱼台':deep?'大型垃圾堆':'小型垃圾堆';
    const description=(fishing?'获得3份随机收获，可能包含海产食物、1～2级材料和1～2级海漂垃圾。':deep?'成功获得6份沉船补给，可能包含1～3级食物、1～3级材料和1～4级垃圾；失败空手而归。今天成功率'+Math.round(WEATHER[s.weather].deepChance*100)+'%。':'稳定获得3份沉船补给，可能包含1～2级食物、1～2级材料和1～2级垃圾。')+' 当前荣誉等级'+Sim.getHonorLevel(s)+'，只会获得已解锁的补给。';
    dialog(name,'BEACH / WORK','每次工作消耗1格时间和1点体力。',nightNote(s)+'<div class="game-card"><h3>'+name+'</h3><p>'+description+'</p>'+(s.stamina===1?'<div class="game-note">本次将用完体力，工作结算后会强制休息。</div>':'')+button(fishing?'确认钓鱼':deep?'确认危险打捞':'确认低级打捞',fishing?'fish':'salvage',fishing?'':'data-difficulty="'+(deep?'deep':'safe')+'"','primary',s.stamina<1)+'</div>');
  }
  function dock(){
    const s=game.getState(),merchant=game.merchant();
    if(!merchant){close();return;}
    const buy=tradeTab==='buy',cart=tradeCarts[tradeTab],total=Object.entries(cart).reduce((n,[id,q])=>n+q*(buy?merchant.prices[id]:merchant.sellPrices[id]),0),count=Object.values(cart).reduce((n,q)=>n+Math.abs(q),0);
    const tabs='<div class="game-tabs trade-tabs">'+[['buy','买入'],['sell','卖出']].map(([id,name])=>button(name,'trade-tab','data-tab="'+id+'"',tradeTab===id?'selected':'')).join('')+'</div>';
    const purchaseCard=([id,name])=>{
      const q=cart[id]||0,stock=merchant.stock[id];
      return '<article class="shop-item" data-shop-item="'+id+'">'+itemTile(id,null,{title:name,className:'shop-tile'+(q?' selected':'')})+'<div class="shop-item-meta"><span>单价 <b>'+coinAmount(merchant.prices[id])+'</b></span><span>库存 '+stock+'</span></div><div class="quantity-stepper">'+button('−','trade-adjust','data-item="'+id+'" data-delta="-1" aria-label="减少购买'+name+'"','',q<=0)+'<output data-quantity="'+id+'">'+q+'</output>'+button('+','trade-adjust','data-item="'+id+'" data-delta="1" aria-label="增加购买'+name+'"','',q>=stock)+'</div></article>';
    };
    const purchases=buy?[['food','食品',FOODS],['materials','材料',MATERIALS]].map(([id,name,items])=>{
      const goods=Object.entries(ITEMS).filter(([key])=>items[key]&&merchant.stock[key]>0);
      return '<section class="purchase-section" data-category="'+id+'"><h3 class="purchase-section-title">'+name+'</h3>'+(goods.length?'<div class="shop-grid">'+goods.map(purchaseCard).join('')+'</div>':'<p class="shop-empty">暂时售罄</p>')+'</section>';
    }).join(''):'';
    const sales=buy?'':Object.entries(cart).filter(([,q])=>q<0).map(([id,q])=>'<article class="sell-line" data-sell-item="'+id+'">'+button(resourceIcon(id)+'<span><strong>'+itemName(id)+'</strong><small>单价 '+coinAmount(merchant.sellPrices[id])+' · 小计 '+coinAmount(-q*merchant.sellPrices[id])+'</small></span>','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"','sell-item-remove')+'<div class="quantity-stepper">'+button('−','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"')+'<output data-quantity="'+id+'">'+(-q)+'</output>'+button('+','sell-add','data-item="'+id+'" aria-label="增加出售'+ITEMS[id]+'"','',-q>=s.inventory[id])+'</div></article>').join('');
    dialog(merchant.name+' · '+(buy?'买入':'收购商'),'DOCK / '+(buy?'BUY':'SELL'),'交易不推进时间，不消耗能量。',tabs+'<div class="trade-instruction">'+(buy?'食品商与材料商的商品统一选购，用 + / − 调整数量。':'收购商回收物品。从右侧仓库点选加入清单；点击清单中的商品或 − 减少数量。')+'</div><div class="'+(buy?'purchase-catalog':'sell-list')+'">'+(buy?purchases:sales||'<div class="empty-order">尚未选择商品<br><small>从右侧仓库点选要出售的物品。</small></div>')+'</div><div class="game-total"><div><p id="game-order-label">'+(buy?'购买':'卖出')+' '+count+' 件'+(buy&&total>s.money?' · 金钱不足':'')+'</p><b id="game-order-total">'+(buy?'支付 ':'获得 ')+coinAmount(Math.abs(total))+'</b></div>'+button(buy?'确认购买':'确认售卖','trade','','primary',count===0||(buy&&total>s.money))+'</div><p class="trade-departure">每日'+CONFIG.trade.slots.map(i=>SLOTS[i]).join('、')+'固定出现；买入与卖出清单分别保留，当前页签独立结算。</p>');
  }
  function adjustTrade(id,delta){
    if(active!=='trade'||!ITEMS[id])return;const s=game.getState(),merchant=game.merchant();if(!merchant){close();return;}
    const cart=tradeCarts[tradeTab],old=Math.abs(cart[id]||0),limit=Math.min(999,tradeTab!=='sell'?merchant.stock[id]:s.inventory[id]),n=Math.max(0,Math.min(limit,old+delta));
    if(n)cart[id]=tradeTab!=='sell'?n:-n;else delete cart[id];
    const scroller=$('game-modal-body').querySelector('.purchase-catalog,.sell-list'),top=scroller?.scrollTop||0;render();const next=$('game-modal-body').querySelector('.purchase-catalog,.sell-list');if(next)next.scrollTop=top;
  }
  function voyageCard(v){
    return '<div class="game-voyage"><div class="game-voyage-head"><div><h3>'+shipName(v)+'</h3><small>第'+v.day+'天 '+SLOTS[v.slot]+' · '+weatherName(v.weather)+'</small></div><div class="score">'+v.score+'<small>分</small></div></div><div class="game-score-lines">'+v.terms.map(t=>'<div><span>'+esc(t.name)+'</span><b class="'+(t.points<0?'minus':'')+'">'+signed(t.points)+'</b></div>').join('')+'</div><div class="game-reward"><span><span class="game-pill '+v.band.tone+'">'+esc(v.band.name)+'</span> 基础'+coinAmount(v.base)+' × '+v.band.multiplier+'</span><span><strong>'+coinAmount('+'+v.money)+'</strong> · <strong>'+signed(v.actualHonor??v.honor)+'</strong> 荣誉</span></div></div>';
  }
  function result(){
    const s=game.getState();
    const drops=report.loot?(Object.keys(report.loot).length?'<div class="game-loot loot-grid" role="list" aria-label="获得的物品">'+Object.entries(report.loot).map(([id,n])=>itemTile(id,n)).join('')+'</div>':'<p class="loot-empty">本次未获得补给</p>'):'';
    const notices=report.notices.map(t=>'<div class="game-note blue">'+moneyText(t)+'</div>').join('');
    const passed=report.passedSlots.length?'第'+report.start.day+'天 '+SLOTS[report.start.slot]+' → 第'+s.day+'天 '+SLOTS[s.slot]:'时间未推进';
    dialog('工作记录','ACTION / VOYAGE REPORT',passed,'<div class="game-report-title">'+moneyText(report.title)+'</div>'+drops+notices+(report.voyages.length?report.voyages.map(voyageCard).join(''):(report.type==='trade'?'<p>交易不推进时间、不消耗能量；当前时段的行船尚未结算。</p>':'<p>本次没有船只经过。设施状态与物资变化已保存。</p>'))+'<div class="game-footer">'+button('继续安排','return','','primary')+button('返回场景','close')+'</div>');
  }
  function journal(){const s=game.getState();dialog('守塔日志','LOGBOOK / RESULTS','经营记录与逐项评分','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.history.slice(0,12).map(voyageCard).join('')+(!s.history.length?'<p>还没有已结算的航次。维护一次设施，见证第一艘船通过。</p>':''));}
  function help(){dialog('接手这座灯塔','BEACONMAN / 操作与规则','空格交互 · 回车确认 · Esc逐层返回。','<div class="game-welcome"><h3>走进区域，靠近设施，再开始工作。</h3><ol><li>WASD／方向键移动，Shift奔跑。小岛四区均可按空格进入独立场景；场景内靠近设施按空格交互。</li><li>菜单用上下键或Tab选择、回车确认；空格不会执行菜单操作。Esc关闭当前菜单，再按Esc返回小岛。</li><li>仓库背包分食物、材料、发电、道具；木材、煤炭、燃料归入发电。随时可查看，吃饭需走到家中厨房；床可小憩或深夜睡觉；电视提供今天与明天的八格预告。</li><li>工作每格消耗1点体力；最后一点用完后强制休息两格，落点为深夜且本夜未活动则睡到次日上午1。小憩一格恢复2点。</li><li>深夜可逐格行动；本夜一旦进行了耗时行动，之后主动睡觉、体力耗尽或活动到天亮，均强制补觉到次日下午2开始，恢复满体力。</li><li>控制室深夜值班至少保留1点体力，自动完成余夜，次日下午2醒来。贸易不推进时间、不消耗能量；食品商、材料商、收购商每天下午1、下午2、傍晚1合并到港。</li><li>沙滩三处设施：钓鱼台可获得海产食物、材料与垃圾；小型垃圾堆进行低级打捞，大型垃圾堆进行危险打捞。补给等级按荣誉等级解锁，商店供货遵循同样限制。无商船时码头没有贸易交互。</li></ol><p>行船基础分100：日间只看墙体，傍晚与深夜看透镜、控制室、发电站及射灯。80–100状态处于最好一档。低于80分无收入；80–99分获得一半；100–119分基础收入；120分起获得1.3倍。</p><p>日末按当天的天气损耗设备，次日开始前统一供能。发电站可以预约次日投料；日中不补投，日中修好也要等次日恢复射灯。控制室故障不能换色，但不会直接熄灯。</p><p>四种设施均可维护并升至4级；升级效果待定。存档自动保存在当前浏览器，布局编辑仍可用。</p></div><div class="game-footer">'+button('开始探索','back','','primary')+'</div>');}
  function nightConfirmation(){const s=game.getState();dialog('深夜活动确认','NIGHT / CONFIRM','第'+s.day+'天 '+SLOTS[s.slot],'<div class="game-note night-confirm-message">'+NIGHT_WARNING+'</div><div class="game-footer">'+button('确认进行','night-proceed','','primary')+button('取消','night-cancel')+'</div>');}
  function render(){if(active==='inventory')inventory();else if(active==='bed')bed();else if(active==='tv')television();else if(active==='tower')towerMenu();else if(active==='room')room();else if(active==='generator')generator();else if(active==='work')beachWork();else if(active==='trade')dock();else if(active==='night-confirm')nightConfirmation();else if(active==='report')result();else if(active==='journal')journal();else if(active==='help')help();else if(active==='restart')dialog('开始新一轮','NEW GAME','只重置经营进度，小岛布局草稿会保留。','<p>当前经营存档将被新的第1天进度替换。</p><div class="game-footer">'+button('确认开始新一轮','restart-confirm','','danger')+button('取消','back')+'</div>');syncPanels();}
  function perform(type,payload={},nightConfirmed=false){
    const world=window.beaconWorld.getState(),context=facilityContext,state=game.getState();
    if(['eat','water'].includes(type)&&!(world.area==='home'&&context?.id==='kitchen'&&active==='inventory'&&params.kitchen)){notify('请走到家中厨房交互后进食。');return;}
    if(['nap','overnight'].includes(type)&&!(world.area==='home'&&context?.id==='bed'&&active==='bed')){notify('请走到家中的床边选择休息。');return;}
    if(type==='watch'&&!(world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room==='control')){notify('请进入灯塔控制室选择值夜班。');return;}
    if(type==='color'&&!(world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room==='control')){notify('请进入灯塔控制室切换射灯颜色。');return;}
    if(['maintain','upgrade'].includes(type)&&!(world.area==='lighthouse'&&((context?.id==='generator'&&payload.id==='generator'&&active==='generator')||(context?.id==='tower'&&active==='room'&&params.room===payload.id)))){notify('请靠近对应设施交互。');return;}
    if(type==='refuel'&&!(world.area==='lighthouse'&&context?.id==='generator'&&active==='generator')){notify('请在发电站投入供电材料。');return;}
    if(type==='fish'&&context?.id!=='fishing'){notify('请靠近钓鱼台。');return;}
    if(type==='salvage'&&context?.id!==(payload.difficulty==='deep'?'salvage-deep':'salvage-safe')){notify('请靠近对应垃圾堆。');return;}
    if(type==='trade'&&!(world.area==='dock'&&context?.id==='merchant')){notify('请靠近在港商船。');return;}
    if(!nightConfirmed&&state.slot>=5&&!state.nightWorked&&NIGHT_ACTIONS.has(type)){open('night-confirm',{type,payload});return;}
    const previous=active?{kind:active,params:{...params},inventoryTab,context:facilityContext}:null,out=game.act(type,payload);
    if(!out.ok){notify(out.error);return;}
    if(type==='trade'){
      tradeCarts[tradeTab]={};const s=game.getState(),merchant=game.merchant();
      for(const mode of ['buy','sell'])for(const [id,q]of Object.entries(tradeCarts[mode])){const limit=mode!=='sell'?(merchant?.stock[id]||0):s.inventory[id],n=Math.min(Math.abs(q),limit);if(n)tradeCarts[mode][id]=mode!=='sell'?n:-n;else delete tradeCarts[mode][id];}
    }else tradeCarts=emptyTradeCarts();
    if(out.rested){window.dispatchEvent(new Event('beacon:wake'));facilityContext={area:'home',id:'bed'};stack=[{kind:'bed',params:{},inventoryTab,context:facilityContext}];}
    if(!save())out.notices.push('浏览器未允许自动存档，请保持本页打开。');
    hud();
    if(type==='water'||type==='eat'||type==='refuel'){
      render();focusMenu();
      return;
    }
    if(!out.rested&&previous)stack.push(previous);
    report=out;active='report';params={};render();focusMenu();
    if(out.voyages.length)window.dispatchEvent(new CustomEvent('beacon:voyages',{detail:out.voyages}));
  }
  function handleAction(event){
    const target=event.target.closest('[data-action]');if(!target||target.disabled)return;
    const action=target.dataset.action;
    if(action==='night-proceed'){
      if(active!=='night-confirm')return;
      const pending=params;back();perform(pending.type,pending.payload,true);
    }
    else if(action==='night-cancel')back();
    else if(['maintain','upgrade'].includes(action))perform(action,{id:target.dataset.id,material:target.dataset.material});
    else if(action==='refuel')perform('refuel',{material:target.dataset.material||null});
    else if(action==='color')perform('color',{color:target.dataset.color});
    else if(action==='salvage')perform('salvage',{difficulty:target.dataset.difficulty});
    else if(action==='trade')perform('trade',{...(tradeTab==='sell'?{trader:'sell'}:{}),order:{...tradeCarts[tradeTab]}});
    else if(action==='trade-tab'){tradeTab=target.dataset.tab;render();focusMenu();}
    else if(action==='trade-adjust'){adjustTrade(target.dataset.item,Number(target.dataset.delta));$('game-modal-body').querySelector('[data-action="trade-adjust"][data-item="'+target.dataset.item+'"][data-delta="'+target.dataset.delta+'"]:not(:disabled)')?.focus({preventScroll:true});}
    else if(action==='sell-add'&&active==='trade'&&tradeTab==='sell'){selectedItem=target.dataset.item;adjustTrade(target.dataset.item,1);$('warehouse-panel').querySelector('[data-item="'+target.dataset.item+'"]:not(:disabled)')?.focus({preventScroll:true});}
    else if(action==='sell-remove'&&active==='trade'&&tradeTab==='sell'){adjustTrade(target.dataset.item,-1);$('game-modal-body').querySelector('[data-action="sell-remove"][data-item="'+target.dataset.item+'"]')?.focus({preventScroll:true});}
    else if(action==='eat')perform('eat',{food:target.dataset.food||'food1'});
    else if(['water','nap','wait','watch','overnight','fish'].includes(action))perform(action);
    else if(action==='close')close();
    else if(action==='return'||action==='back')back();
    else if(action==='inventory'){inventoryTab='food';warehousePage=0;selectedItem=null;open('inventory',{});}
    else if(action==='inventory-tab'){inventoryTab=target.dataset.tab;warehousePage=0;selectedItem=null;if($('warehouse-scroll'))$('warehouse-scroll').scrollTop=0;warehouse();$('warehouse-panel').querySelector('[data-tab="'+inventoryTab+'"]')?.focus({preventScroll:true});}
    else if(action==='inventory-select'){selectedItem=target.dataset.item;warehouse();$('warehouse-panel').querySelector('[data-item="'+CSS.escape(selectedItem)+'"]')?.focus({preventScroll:true});}
    else if(action==='inventory-page'){warehousePage+=Number(target.dataset.delta);selectedItem=null;if($('warehouse-scroll'))$('warehouse-scroll').scrollTop=0;warehouse();}
    else if(action==='tower-room')open('room',{room:target.dataset.room});
    else if(action==='help'||action==='journal'||action==='restart')open(action);
    else if(action==='journal-voyages')journal();
    else if(action==='journal-actions'){
      const s=game.getState();dialog('工作日志','LOGBOOK / DAILY ACTIONS','每日结算、行动与解锁记录','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.journal.map(row=>'<div class="game-journal-entry"><small>第'+row.day+'天 '+SLOTS[row.slot]+'</small>'+moneyText(row.text)+'</div>').join(''));
    } else if(action==='restart-confirm'){close();game=Sim.createGame();save();window.dispatchEvent(new Event('beacon:return-island'));window.dispatchEvent(new Event('beacon:reset-world'));hud();open('help');}
  }
  function init(){
    const loaded=load();
    window.addEventListener('resize',sizeMenus);
    document.addEventListener('click',handleAction);
    $('game-close').addEventListener('click',back);
    $('game-modal').addEventListener('click',event=>{if(event.target===$('game-modal'))back();});
    let warehouseDrag=null,suppressWarehouseClick=0;
    $('warehouse-panel').addEventListener('pointerdown',event=>{if(event.pointerType==='mouse'&&event.button===0&&event.target.closest('#warehouse-scroll'))warehouseDrag={id:event.pointerId,y:event.clientY,top:$('warehouse-scroll').scrollTop,moved:false};});
    $('warehouse-panel').addEventListener('pointermove',event=>{const d=warehouseDrag;if(!d||d.id!==event.pointerId)return;if(Math.abs(event.clientY-d.y)>6)d.moved=true;if(d.moved){event.preventDefault();$('warehouse-panel').setPointerCapture(event.pointerId);$('warehouse-scroll').scrollTop=d.top+d.y-event.clientY;}});
    const endWarehouseDrag=event=>{if(!warehouseDrag)return;if(warehouseDrag.moved)suppressWarehouseClick=performance.now()+200;if($('warehouse-panel').hasPointerCapture(event.pointerId))$('warehouse-panel').releasePointerCapture(event.pointerId);warehouseDrag=null;};
    $('warehouse-panel').addEventListener('pointerup',endWarehouseDrag);$('warehouse-panel').addEventListener('pointercancel',endWarehouseDrag);
    $('warehouse-panel').addEventListener('click',event=>{if(performance.now()<suppressWarehouseClick){event.preventDefault();event.stopImmediatePropagation();}},true);
    $('camera-settings').addEventListener('toggle',event=>document.body.classList.toggle('camera-settings-open',event.target.open));
    window.addEventListener('beacon:area-changed',()=>{if(active)close();});
    window.addEventListener('beacon:interact',event=>{
      const {area,id}=event.detail;if(window.beaconWorld.getState().area!==area)return;
      facilityContext={area,id};stack=[];
      if(id==='tower')open('tower');else if(id==='generator')open('generator');else if(id==='bed')open('bed');
      else if(id==='kitchen'){inventoryTab='food';selectedItem=null;warehousePage=0;open('inventory',{kitchen:true});}
      else if(id==='tv')open('tv');
      else if(id==='merchant'&&game.merchant()){tradeTab='buy';tradeCarts=emptyTradeCarts();open('trade');}
      else if(['fishing','salvage-safe','salvage-deep'].includes(id))open('work',{facility:id});
    });
    window.addEventListener('keydown',event=>{
      if(!active){if(event.code==='Space'&&event.target.closest('button,summary,input')){event.preventDefault();event.stopImmediatePropagation();}return;}
      if(event.code==='Escape'){event.preventDefault();event.stopImmediatePropagation();back();return;}
      if(event.code==='Space'){event.preventDefault();event.stopImmediatePropagation();return;}
      if(event.code==='Enter'||event.code==='NumpadEnter'){
        event.preventDefault();event.stopImmediatePropagation();if(event.repeat)return;
        const selected=document.activeElement;
        if(selected.matches('button:not(:disabled),summary'))selected.click();
        else ($('game-modal-body').querySelector('[data-action="trade"]:not(:disabled),.primary:not(:disabled),button:not(:disabled)'))?.click();
        return;
      }
      if(['ArrowUp','ArrowDown'].includes(event.code)&&!event.target.matches('input')){
        const choices=[...$('game-modal').querySelectorAll('button:not(:disabled)')].filter(el=>el.offsetParent!==null),at=choices.indexOf(document.activeElement);
        if(choices.length){event.preventDefault();event.stopImmediatePropagation();choices[(at+(event.code==='ArrowDown'?1:-1)+choices.length)%choices.length].focus();}return;
      }
      if(event.code==='Tab'){
        const focusable=[...$('game-modal').querySelectorAll('button:not(:disabled),input:not(:disabled),summary')].filter(el=>el.offsetParent!==null);
        const first=focusable[0],last=focusable.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    },true);
    Object.defineProperty(window,'beaconGameUI',{value:{isOpen:()=>!!active,close,getState:()=>({view:active,params:{...params},depth:stack.length,inventoryTab,context:facilityContext,tradeTab})}});
    Object.defineProperty(window,'beaconGame',{value:{getState:()=>game.getState(),preview:()=>game.preview(),getConfig:()=>JSON.parse(JSON.stringify(CONFIG))}});
    document.querySelector('.inventory-shortcut').innerHTML=resourceIcon('backpack')+'<span>仓库背包<small>食物 · 材料 · 道具</small></span>';
    hud();save();
    if(game.getState().stamina===0){report=game.act('recover');window.dispatchEvent(new Event('beacon:wake'));facilityContext={area:'home',id:'bed'};stack=[{kind:'bed',params:{},inventoryTab,context:facilityContext}];active='report';render();focusMenu();save();}
    else if(!loaded)open('help');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
