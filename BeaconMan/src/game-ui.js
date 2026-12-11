(function(){
  'use strict';
  const Sim=window.BeaconSimulation;
  const {CONFIG,SLOTS,ITEMS,FOODS,COLORS,WEATHER}=Sim;
  const SAVE_KEY='beaconman-game-v3';
  const NIGHT_ACTIONS=new Set(['maintain','upgrade','color','watch','fish','salvage','trade','nap','wait']);
  const NIGHT_WARNING='如果深夜进行活动，第二天将在下午2时起床，确认是否进行？';
  let game,active=null,params={},stack=[],report=null,inventoryTab='food',forecastOffset=0,facilityContext=null;
  let tradeTab='buy',tradeCarts={buy:{},sell:{}},selectedItem=null,warehousePage=0;
  const $=id=>document.getElementById(id);
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signed=value=>(value>0?'+':'')+value;
  const resourceIcon=id=>window.BeaconIcons.svg(id);
  const costText=cost=>Object.keys(cost).length?'<div class="material-costs">'+Object.entries(cost).map(([id,n])=>'<span class="cost-resource">'+resourceIcon(id)+'<span>'+(id==='money'?'金钱':ITEMS[id])+' <b>'+n+'</b></span></span>').join('')+'</div>':'<small class="no-material">不消耗材料</small>';
  function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(game.getState()));return true;}catch(e){return false;}}
  function load(){try{const raw=localStorage.getItem(SAVE_KEY)||localStorage.getItem('beaconman-game-v2')||localStorage.getItem('beaconman-game-v1');if(raw){game=Sim.createGame({state:JSON.parse(raw)});return true;}}catch(e){console.warn('经营存档未加载：'+e.message);}game=Sim.createGame();return false;}
  function notify(text){const el=active==='inventory'?$('warehouse-error'):$('game-error');if(el){el.hidden=false;el.textContent=text;el.scrollIntoView({block:'nearest'});}}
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
      return '<path class="time-segment '+(i<state.slot?'consumed':'available')+(i===state.slot?' current':'')+'" data-time-segment="'+i+'" data-status="'+(i<state.slot?'consumed':'available')+'" d="'+path+'"><title>'+name+(i<state.slot?'：已消耗':'：尚未消耗')+'</title></path>'+ship+'<text class="time-segment-label '+(i<state.slot?'past':'')+'" data-time-label="'+i+'" x="'+label[0]+'" y="'+label[1]+'" text-anchor="middle" dominant-baseline="middle">'+name+'</text>';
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
    $('game-clock').innerHTML='<div class="temporal-main">'+timeRing(s)+energyMeter(s)+'</div><div class="time-environment">'+WEATHER[s.weather].name+' · '+(s.slot>=4?'灯光指引':'墙体指引')+' · '+(power?'当日供电就绪':'当日无电')+'</div>'+(s.foodEffect.active?'<div class="food-effect-badge">炖汤生效 · 再推进'+(2-s.foodEffect.elapsed)+'格恢复体力</div>':'')+(s.nightWorked?'<div class="food-effect-badge night-rest-badge">本夜已熬夜 · 次日下午2起床</div>':'');
    const level=1+[s.unlocks.specialTrade,s.unlocks.advancedShips,s.unlocks.level3].filter(Boolean).length;
    $('game-resources').innerHTML=[['money','金钱',s.money],['honor','荣誉',s.honor]].map(([id,name,n])=>'<div class="game-resource" data-resource="'+id+'"><span class="status-icon">'+(id==='honor'?'<small class="honor-level" title="荣誉8、12、20解锁后依次提升等级">等级'+level+'</small>':'')+resourceIcon(id)+'</span><span class="resource-caption"><span>'+name+'</span><b>'+n+'</b></span></div>').join('');
    const goal=s.goalComplete?'试玩目标已达成':'让灯塔重新运转';
    const minis=Object.entries(CONFIG.facilities).map(([id,f])=>'<div class="facility-mini"><span>'+f.short+'</span><i><span style="width:'+s.facilities[id].condition+'%"></span></i><em>'+s.facilities[id].condition+'</em></div>').join('');
    $('game-rail').innerHTML='<div class="overline">KEEP THE LIGHT</div><h2>'+goal+'</h2><p>'+(s.goalComplete?'可以继续经营、试验其他安排。':'经营至第4天 · 荣誉30 · 任意设施升至2级')+'</p><div class="ship-next"><div class="overline">下一航次</div>'+(next?'<b>'+SLOTS[next.slot]+' · '+esc(next.name)+'</b><p>'+(next.slot>=4?'需要 '+COLORS[next.color]:'日间墙体指引')+' · 基础收益 '+next.base+'</p>':'<p>本日航次已结束</p>')+'</div>'+minis+'<p class="small">燃料按天投入 '+s.fuelQuota+' 份<br>'+(s.fuelPaid?'今日已扣除，不会重复扣除':'补足后自动投入，立即供当天使用')+'</p>';
    sizeMenus();updateScene();
  }
  const button=(text,action,extra='',className='',disabled=false)=>'<button type="button" data-action="'+action+'" '+extra+' class="'+className+'" '+(disabled?'disabled':'')+'>'+text+'</button>';
  function dialog(title,kicker,subtitle,body){
    $('game-modal').hidden=false;document.body.classList.add('game-modal-open');
    $('game-modal-title').textContent=title;$('game-modal-kicker').textContent=kicker;$('game-modal-subtitle').textContent=subtitle;
    $('game-modal-body').innerHTML='<div class="game-error" id="game-error" role="status" hidden></div>'+body;
    window.dispatchEvent(new Event('beacon:ui-block'));
  }
  function close(){active=null;params={};stack=[];facilityContext=null;tradeCarts={buy:{},sell:{}};$('game-modal').hidden=true;document.body.classList.remove('game-modal-open','storage-only','trade-open','warehouse-visible');$('warehouse-panel').hidden=true;updateScene();$('scene').focus({preventScroll:true});}
  function focusMenu(){const scope=active==='inventory'?$('warehouse-panel'):$('game-modal-body');(scope.querySelector('[data-default]:not(:disabled)')||scope.querySelector('.primary:not(:disabled)')||scope.querySelector('.inventory-cell.selected:not(:disabled)')||scope.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});}
  function open(kind,nextParams={},push=true){if(active&&push)stack.push({kind:active,params:{...params},inventoryTab,forecastOffset,context:facilityContext});else if(!active)stack=[];active=kind;params=nextParams;render();focusMenu();}
  function back(){const previous=stack.pop();if(!previous){close();return;}active=previous.kind;params=previous.params;inventoryTab=previous.inventoryTab;forecastOffset=previous.forecastOffset;facilityContext=previous.context;render();focusMenu();}
  function inventory(){dialog('仓库背包','STORAGE / INVENTORY','查看物品不消耗时间。','');}
  function warehouse(){
    const panel=$('warehouse-panel'),show=active==='inventory'||active==='trade';panel.hidden=!show;if(!show)return;
    const s=game.getState(),merchant=game.merchant(),canEat=active==='inventory'&&params.kitchen&&facilityContext?.id==='kitchen'&&window.beaconWorld.getState().area==='home',selling=active==='trade'&&tradeTab==='sell';
    const entries=(inventoryTab==='items'?Object.entries(s.items):Object.entries(s.inventory).filter(([id])=>inventoryTab==='food'?!!FOODS[id]:!FOODS[id])).filter(([,n])=>n>0);
    const pages=Math.max(1,Math.ceil(entries.length/40));warehousePage=Math.min(warehousePage,pages-1);const page=entries.slice(warehousePage*40,warehousePage*40+40);
    if(!page.some(([id])=>id===selectedItem))selectedItem=page[0]?.[0]||null;
    const top=$('warehouse-scroll')?.scrollTop||0;
    const cells=Array.from({length:40},(_,i)=>{const item=page[i];if(!item)return '<div class="inventory-cell empty" aria-hidden="true"></div>';
      const [id,n]=item,name=ITEMS[id]||id,chosen=-(tradeCarts.sell[id]||0),disabled=selling&&(!ITEMS[id]||n<=chosen);
      return button(resourceIcon(ITEMS[id]?id:'backpack')+'<span class="slot-name">'+esc(name)+'</span><b class="slot-count">'+n+'</b>'+(selling&&chosen?'<small class="slot-reserved">已选'+chosen+'</small>':''),selling?'sell-add':'inventory-select','data-item="'+esc(id)+'" title="'+esc(name)+' ×'+n+(selling&&ITEMS[id]?' · 单价'+merchant.sellPrices[id]:'')+'"','inventory-cell '+(id===selectedItem?'selected':''),disabled);
    }).join('');
    const food=FOODS[selectedItem],n=s.inventory[selectedItem]||s.items[selectedItem]||0;
    const detail=selectedItem?'<strong>'+esc(ITEMS[selectedItem]||selectedItem)+'</strong><span>持有 '+n+(selling&&ITEMS[selectedItem]?' · 卖价 '+merchant.sellPrices[selectedItem]:food?' · '+food.description:'')+'</span>':'<span>'+(inventoryTab==='items'?'尚未获得道具':'当前页暂无物品')+'</span>';
    const eat=canEat&&food?button('食用 · '+food.description,'eat','data-food="'+selectedItem+'"','primary',n<1||(selectedItem==='foodSlow'?s.foodEffect.active:s.stamina>=4)):'';
    panel.innerHTML='<header class="warehouse-head"><div><small>STORAGE</small><h2>'+(canEat?'厨房 · 仓库':'仓库背包')+'</h2></div>'+(active==='inventory'?button('×','back','aria-label="关闭仓库"','warehouse-close'):'<span class="game-pill">'+(selling?'点选出售':'物品库存')+'</span>')+'</header><div class="game-tabs inventory-tabs">'+[['food','食物'],['materials','材料'],['items','道具']].map(([id,name])=>button(name,'inventory-tab','data-tab="'+id+'"',inventoryTab===id?'selected':'')).join('')+'</div><p class="warehouse-tip">'+(selling?'点击物品加入卖出清单；在中间清单点击减少。':canEat?'选中食物后食用；饮水每天免费一次。':'点击查看物品；食物需在家中厨房食用。')+'</p><div class="game-error" id="warehouse-error" role="status" hidden></div><div class="warehouse-scroll" id="warehouse-scroll"><div class="inventory-grid">'+cells+'</div></div><footer class="warehouse-footer"><div class="warehouse-detail">'+detail+'</div>'+eat+(canEat?button(s.waterUsed?'今日已饮水':'免费喝水 · 恢复1点','water','','',s.waterUsed||s.stamina>=4):'')+'<div class="warehouse-pages"><small>4列 × 10行 · 同类叠加</small>'+(pages>1?button('‹','inventory-page','data-delta="-1"','',warehousePage===0)+'<span>'+(warehousePage+1)+'/'+pages+'</span>'+button('›','inventory-page','data-delta="1"','',warehousePage===pages-1):'')+'</div></footer>';
    $('warehouse-scroll').scrollTop=top;panel.setAttribute('role',active==='inventory'?'dialog':'region');panel.setAttribute('aria-modal',active==='inventory'?'true':'false');
  }
  function syncPanels(){document.body.classList.toggle('storage-only',active==='inventory');document.body.classList.toggle('trade-open',active==='trade');document.body.classList.toggle('warehouse-visible',active==='inventory'||active==='trade');warehouse();}
  function bed(){const s=game.getState(),wake=s.nightWorked?'次日下午2':'次日上午1';dialog('床 · 休息','HOME / REST','选择休息方式，回车确认，Esc取消。',nightNote(s)+'<div class="game-grid"><div class="game-card"><h3>小憩</h3><p>推进1格，恢复2点体力。满体力也可以选择。深夜小憩同样计入深夜活动。</p>'+button('确认小憩 · 1格','nap','',s.slot<5?'primary':'')+'</div><div class="game-card"><h3>睡觉</h3><p>深夜专属。自动结算本夜剩余航次，'+wake+'开始时醒来，恢复满4点体力。</p>'+button(s.slot>=5?'确认睡到'+wake:'深夜才能睡觉','overnight','',s.slot>=5?'primary':'',s.slot<5)+'</div></div>');}
  function television(){
    const s=game.getState(),days=game.forecast(2),day=days[forecastOffset];
    const tabs='<div class="game-tabs">'+days.map((d,i)=>button((i?'明天':'今天')+' · 第'+d.day+'天','forecast','data-index="'+i+'"',i===forecastOffset?'selected':'')).join('')+'</div>';
    const rows=SLOTS.map((slot,i)=>{const ships=day.ships.filter(v=>v.slot===i);return '<tr class="'+(forecastOffset===0&&i<s.slot?'past':'')+'"><td>'+slot+'</td><td>'+(ships.length?ships.map(v=>esc(v.name)).join('<br>'):'<small>无航次</small>')+'</td><td>'+(ships.length?(i>=4?COLORS[ships[0].color]:'墙体指引'):'')+'</td></tr>';}).join('');
    dialog('电视 · 航行时间表','HOME / FORECAST','仅展示今天和明天，每日八个时段。',tabs+'<div class="game-note blue">第'+day.day+'天 · '+WEATHER[day.weather].name+'</div><table class="game-table"><thead><tr><th>时间</th><th>行船预告</th><th>指引</th></tr></thead><tbody>'+rows+'</tbody></table>');
  }
  function towerMenu(){dialog('灯塔','LIGHTHOUSE / ROOMS','选择一个区域，回车进入。','<div class="room-list">'+[['lens','透镜室','照明透镜与清洁维护'],['control','控制室','灯光控制与深夜值班'],['wall','墙体','日间航标与涂装']].map(([id,name,description])=>button('<strong>'+name+'</strong><span>'+description+'</span>','tower-room','data-room="'+id+'"')).join('')+'</div>');}
  function room(){const id=params.room,name={lens:'透镜室',control:'控制室',wall:'墙体'}[id],s=game.getState();dialog(name,'LIGHTHOUSE / '+id.toUpperCase(),'Esc返回灯塔列表。',id==='control'?'<div class="game-card"><h3>值夜班</h3><p>至少保留1点体力，深夜才能选择。自动匹配本夜各时段信号光；结束余夜后，次日下午2醒来并恢复满体力。</p>'+button(s.slot>=5?'确认值夜班':'深夜才能值班','watch','','primary',s.slot<5||s.stamina<1)+'</div><p>控制室其他操作暂未开放。</p>':'<div class="game-card"><h3>'+name+'</h3><p>详细操作暂未开放。</p>'+button('返回灯塔列表','back')+'</div>');}
  function generator(){
    const s=game.getState(),id='generator',f=CONFIG.facilities[id],v=s.facilities[id],spec=Sim.maintenanceSpec(s,id),max=v.level>=3,locked=v.level===2&&!s.unlocks.level3;
    dialog('发电站','LIGHTHOUSE / GENERATOR','第'+s.day+'天 '+SLOTS[s.slot],nightNote(s)+'<div class="game-card"><span class="game-pill">Lv.'+v.level+'</span><div class="game-state">'+v.condition+'<small>% 状态</small></div><p>'+f.description+'</p><div class="game-cost">'+(spec.broken?'修复':'维护')+'：1格 / 1点体力'+costText(spec.cost)+'</div><div class="game-actions">'+button(spec.broken?'确认修复':'确认维护','maintain','data-id="generator"','primary',v.condition===100)+'</div><div class="game-divider"></div><h3>升级</h3>'+costText(Sim.upgradeCost(id,v.level))+'<p>推进1格，消耗1点体力；升级后减缓衰减，2级起次日日耗燃料降为1份。</p>'+button(max?'已满级':locked?'20荣誉解锁三级':'确认升级至 Lv.'+(v.level+1),'upgrade','data-id="generator"','',max||locked)+'</div>');
  }
  function beachWork(){
    const id=params.facility,s=game.getState(),fishing=id==='fishing',deep=id==='salvage-deep',name=fishing?'钓鱼台':deep?'大型垃圾堆':'小型垃圾堆';
    const description=fishing?'获得3份随机收获，以食物为主，也可能获得材料或海漂垃圾。':deep?'成功获得6份补给，失败空手而归；不丢失已有物资。今天成功率'+Math.round(WEATHER[s.weather].deepChance*100)+'%。':'稳定获得3份随机补给，不会空手而归。';
    dialog(name,'BEACH / WORK','每次工作消耗1格时间和1点体力。',nightNote(s)+'<div class="game-card"><h3>'+name+'</h3><p>'+description+'</p>'+(s.stamina===1?'<div class="game-note">本次将用完体力，工作结算后会强制休息。</div>':'')+button(fishing?'确认钓鱼':deep?'确认危险打捞':'确认低风险打捞',fishing?'fish':'salvage',fishing?'':'data-difficulty="'+(deep?'deep':'safe')+'"','primary',s.stamina<1)+'</div>');
  }
  function dock(){
    const s=game.getState(),merchant=game.merchant();
    if(!merchant){close();return;}
    const buy=tradeTab==='buy',cart=tradeCarts[tradeTab],total=Object.entries(cart).reduce((n,[id,q])=>n+q*(buy?merchant.prices[id]:merchant.sellPrices[id]),0),count=Object.values(cart).reduce((n,q)=>n+Math.abs(q),0);
    const tabs='<div class="game-tabs trade-tabs">'+button('买入','trade-tab','data-tab="buy"',buy?'selected':'')+button('卖出','trade-tab','data-tab="sell"',buy?'':'selected')+'</div>';
    const rows=buy?Object.entries(ITEMS).filter(([id])=>merchant.stock[id]>0).map(([id,name])=>{const q=cart[id]||0,stock=merchant.stock[id];return '<article class="shop-item" data-shop-item="'+id+'"><div class="shop-item-title">'+resourceIcon(id)+'<div><strong>'+name+'</strong><small>单价 '+merchant.prices[id]+' · 库存 '+stock+'</small></div></div><div class="quantity-stepper">'+button('−','trade-adjust','data-item="'+id+'" data-delta="-1" aria-label="减少购买'+name+'"','',q<=0)+'<output data-quantity="'+id+'">'+q+'</output>'+button('+','trade-adjust','data-item="'+id+'" data-delta="1" aria-label="增加购买'+name+'"','',q>=stock)+'</div></article>';}).join(''):Object.entries(cart).filter(([,q])=>q<0).map(([id,q])=>'<article class="sell-line" data-sell-item="'+id+'">'+button(resourceIcon(id)+'<span><strong>'+ITEMS[id]+'</strong><small>单价 '+merchant.sellPrices[id]+' · 小计 '+(-q*merchant.sellPrices[id])+'</small></span>','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"','sell-item-remove')+'<div class="quantity-stepper">'+button('−','sell-remove','data-item="'+id+'" aria-label="减少出售'+ITEMS[id]+'"')+'<output data-quantity="'+id+'">'+(-q)+'</output>'+button('+','sell-add','data-item="'+id+'" aria-label="增加出售'+ITEMS[id]+'"','',-q>=s.inventory[id])+'</div></article>').join('');
    dialog(merchant.name,'DOCK / '+(buy?'BUY':'SELL'),'整张订单消耗1格时间，不消耗体力。',nightNote(s)+tabs+'<div class="trade-instruction">'+(buy?'用 + / − 调整购买数量。':'从右侧仓库点击物品加入卖出清单；点击清单中的商品或 − 减少数量。')+'</div><div class="'+(buy?'shop-grid':'sell-list')+'">'+(rows||'<div class="empty-order">尚未选择商品<br><small>从右侧仓库点选要出售的物品。</small></div>')+'</div><div class="game-total"><div><p id="game-order-label">'+(buy?'购买':'卖出')+' '+count+' 件'+(buy&&total>s.money?' · 金钱不足':'')+'</p><b id="game-order-total">'+(buy?'支付 ':'获得 ')+Math.abs(total)+'</b></div>'+button(buy?'确认购买 · 1格':'确认售卖 · 1格','trade','','primary',count===0||(buy&&total>s.money))+'</div><p class="trade-departure">本船停留至 '+SLOTS[merchant.until]+'；当前页签独立结算，未提交的另一页清单保留。</p>');
  }
  function adjustTrade(id,delta){
    if(active!=='trade'||!ITEMS[id])return;const s=game.getState(),merchant=game.merchant();if(!merchant){close();return;}
    const cart=tradeCarts[tradeTab],old=Math.abs(cart[id]||0),limit=Math.min(999,tradeTab==='buy'?merchant.stock[id]:s.inventory[id]),n=Math.max(0,Math.min(limit,old+delta));
    if(n)cart[id]=tradeTab==='buy'?n:-n;else delete cart[id];
    const top=$('game-modal-body').scrollTop;render();$('game-modal-body').scrollTop=top;
  }
  function voyageCard(v){
    return '<div class="game-voyage"><div class="game-voyage-head"><div><h3>'+esc(v.name)+'</h3><small>第'+v.day+'天 '+SLOTS[v.slot]+' · '+WEATHER[v.weather].name+'</small></div><div class="score">'+v.score+'<small>分</small></div></div><div class="game-score-lines">'+v.terms.map(t=>'<div><span>'+esc(t.name)+'</span><b class="'+(t.points<0?'minus':'')+'">'+signed(t.points)+'</b></div>').join('')+'</div><div class="game-reward"><span><span class="game-pill '+v.band.tone+'">'+esc(v.band.name)+'</span> 基础'+v.base+' × '+v.band.multiplier+'</span><span><strong>+'+v.money+'</strong> 金钱 · <strong>'+signed(v.actualHonor??v.honor)+'</strong> 荣誉</span></div></div>';
  }
  function result(){
    const s=game.getState();
    const drops=report.loot?'<div class="game-loot">'+(Object.keys(report.loot).length?Object.entries(report.loot).map(([id,n])=>'<span class="loot-resource">'+resourceIcon(id)+'<span>'+ITEMS[id]+' <b>+'+n+'</b></span></span>').join(''):'<span>本次未获得补给</span>')+'</div>':'';
    const notices=report.notices.map(t=>'<div class="game-note blue">'+esc(t)+'</div>').join('');
    const passed=report.passedSlots.length?'第'+report.start.day+'天 '+SLOTS[report.start.slot]+' → 第'+s.day+'天 '+SLOTS[s.slot]:'时间未推进';
    dialog('工作记录','ACTION / VOYAGE REPORT',passed,'<div class="game-report-title">'+esc(report.title)+'</div>'+drops+notices+(report.voyages.length?report.voyages.map(voyageCard).join(''):'<p>本次没有船只经过。设施状态与物资变化已保存。</p>')+'<div class="game-footer">'+button('继续安排','return','','primary')+button('返回场景','close')+'</div>');
  }
  function journal(){const s=game.getState();dialog('守塔日志','LOGBOOK / RESULTS','经营记录与逐项评分','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.history.slice(0,12).map(voyageCard).join('')+(!s.history.length?'<p>还没有已结算的航次。维护一次设施，见证第一艘船通过。</p>':''));}
  function help(){dialog('接手这座灯塔','BEACONMAN / 操作与规则','空格交互 · 回车确认 · Esc逐层返回。','<div class="game-welcome"><h3>走进区域，靠近设施，再开始工作。</h3><ol><li>WASD／方向键移动，Shift奔跑。小岛四区均可按空格进入独立场景；场景内靠近设施按空格交互。</li><li>菜单用上下键或Tab选择、回车确认；空格不会执行菜单操作。Esc关闭当前菜单，再按Esc返回小岛。</li><li>仓库背包分食物、材料、道具。随时可查看，吃饭需走到家中厨房；床可小憩或深夜睡觉；电视提供今天与明天的八格预告。</li><li>工作每格消耗1点体力；最后一点用完后强制休息两格，落点为深夜且本夜未活动则睡到次日上午1。小憩一格恢复2点。</li><li>深夜可逐格行动；本夜一旦进行了耗时行动，之后主动睡觉、体力耗尽或活动到天亮，均强制补觉到次日下午2开始，恢复满体力。</li><li>控制室深夜值班至少保留1点体力，自动完成余夜，次日下午2醒来。贸易只耗时间，不耗体力。</li><li>沙滩三处设施：钓鱼台以食物为主，小型垃圾堆稳定打捞，大型垃圾堆危险打捞。无商船时码头没有贸易交互。</li></ol><p>灯塔透镜室与墙体的详细操作暂未开放。存档自动保存在当前浏览器，布局编辑仍可用。</p></div><div class="game-footer">'+button('开始探索','back','','primary')+'</div>');}
  function nightConfirmation(){const s=game.getState();dialog('深夜活动确认','NIGHT / CONFIRM','第'+s.day+'天 '+SLOTS[s.slot],'<div class="game-note night-confirm-message">'+NIGHT_WARNING+'</div><div class="game-footer">'+button('确认进行','night-proceed','','primary')+button('取消','night-cancel')+'</div>');}
  function render(){if(active==='inventory')inventory();else if(active==='bed')bed();else if(active==='tv')television();else if(active==='tower')towerMenu();else if(active==='room')room();else if(active==='generator')generator();else if(active==='work')beachWork();else if(active==='trade')dock();else if(active==='night-confirm')nightConfirmation();else if(active==='report')result();else if(active==='journal')journal();else if(active==='help')help();else if(active==='restart')dialog('开始新一轮','NEW GAME','只重置经营进度，小岛布局草稿会保留。','<p>当前经营存档将被新的第1天进度替换。</p><div class="game-footer">'+button('确认开始新一轮','restart-confirm','','danger')+button('取消','back')+'</div>');syncPanels();}
  function perform(type,payload={},nightConfirmed=false){
    const world=window.beaconWorld.getState(),context=facilityContext,state=game.getState();
    if(['eat','water'].includes(type)&&!(world.area==='home'&&context?.id==='kitchen'&&active==='inventory'&&params.kitchen)){notify('请走到家中厨房交互后进食。');return;}
    if(['nap','overnight'].includes(type)&&!(world.area==='home'&&context?.id==='bed'&&active==='bed')){notify('请走到家中的床边选择休息。');return;}
    if(type==='watch'&&!(world.area==='lighthouse'&&context?.id==='tower'&&active==='room'&&params.room==='control')){notify('请进入灯塔控制室选择值夜班。');return;}
    if(['maintain','upgrade'].includes(type)&&!(world.area==='lighthouse'&&context?.id==='generator'&&payload.id==='generator')){notify('请靠近对应设施交互。');return;}
    if(type==='fish'&&context?.id!=='fishing'){notify('请靠近钓鱼台。');return;}
    if(type==='salvage'&&context?.id!==(payload.difficulty==='deep'?'salvage-deep':'salvage-safe')){notify('请靠近对应垃圾堆。');return;}
    if(type==='trade'&&!(world.area==='dock'&&context?.id==='merchant')){notify('请靠近在港商船。');return;}
    if(!nightConfirmed&&state.slot>=5&&!state.nightWorked&&NIGHT_ACTIONS.has(type)){open('night-confirm',{type,payload});return;}
    const previous=active?{kind:active,params:{...params},inventoryTab,forecastOffset,context:facilityContext}:null,out=game.act(type,payload);
    if(!out.ok){notify(out.error);return;}
    if(type==='trade'){
      tradeCarts[tradeTab]={};const s=game.getState(),merchant=game.merchant();
      for(const mode of ['buy','sell'])for(const [id,q]of Object.entries(tradeCarts[mode])){const limit=mode==='buy'?(merchant?.stock[id]||0):s.inventory[id],n=Math.min(Math.abs(q),limit);if(n)tradeCarts[mode][id]=mode==='buy'?n:-n;else delete tradeCarts[mode][id];}
    }else tradeCarts={buy:{},sell:{}};
    if(out.rested){window.dispatchEvent(new Event('beacon:wake'));facilityContext={area:'home',id:'bed'};stack=[{kind:'bed',params:{},inventoryTab,forecastOffset,context:facilityContext}];}
    if(!save())out.notices.push('浏览器未允许自动存档，请保持本页打开。');
    hud();
    if(type==='water'||type==='eat'){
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
    else if(['maintain','upgrade'].includes(action))perform(action,{id:target.dataset.id});
    else if(action==='color')perform('color',{color:target.dataset.color});
    else if(action==='salvage')perform('salvage',{difficulty:target.dataset.difficulty});
    else if(action==='trade')perform('trade',{order:{...tradeCarts[tradeTab]}});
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
    else if(action==='forecast'){forecastOffset=Number(target.dataset.index);render();}
    else if(action==='help'||action==='journal'||action==='restart')open(action);
    else if(action==='journal-voyages')journal();
    else if(action==='journal-actions'){
      const s=game.getState();dialog('工作日志','LOGBOOK / DAILY ACTIONS','每日结算、行动与解锁记录','<div class="game-tabs">'+button('最近通航','journal-voyages')+button('工作日志','journal-actions')+'</div>'+s.journal.map(row=>'<div class="game-journal-entry"><small>第'+row.day+'天 '+SLOTS[row.slot]+'</small>'+esc(row.text)+'</div>').join(''));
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
      else if(id==='tv'){forecastOffset=0;open('tv');}
      else if(id==='merchant'&&game.merchant()){tradeTab='buy';tradeCarts={buy:{},sell:{}};open('trade');}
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
    if(game.getState().stamina===0){report=game.act('recover');window.dispatchEvent(new Event('beacon:wake'));facilityContext={area:'home',id:'bed'};stack=[{kind:'bed',params:{},inventoryTab,forecastOffset,context:facilityContext}];active='report';render();focusMenu();save();}
    else if(!loaded)open('help');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
