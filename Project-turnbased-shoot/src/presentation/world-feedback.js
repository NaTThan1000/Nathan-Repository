// ==================== 楼层进入横幅 ====================
let floorBannerTimer = null;
function showFloorBanner(text) {
  const el = document.getElementById('floor-banner');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(floorBannerTimer);
  floorBannerTimer = setTimeout(() => el.classList.remove('show'), 1400);
}

// ==================== 进入楼层黑场过渡 ====================
let floorFadeTimer = null;
let floorFadeBusy = false;

// 黑场渐隐 → 切层（内部会触发渐现）
function fadeIntoFloor(floorNum) {
  if (floorFadeBusy) return;
  const el = document.getElementById('floor-fade');
  if (!el) { enterFloor(floorNum); return; }
  floorFadeBusy = true;
  clearTimeout(floorFadeTimer);
  el.style.transition = 'opacity 0.18s ease';
  el.style.opacity = '1';
  floorFadeTimer = setTimeout(() => {
    floorFadeBusy = false;
    enterFloor(floorNum);
  }, 200);
}

// 切层完成后的黑场渐现
function playFloorFade() {
  const el = document.getElementById('floor-fade');
  if (!el) return;
  // 先瞬间全黑盖住切层瞬间，再渐现
  el.style.transition = 'none';
  el.style.opacity = '1';
  void el.offsetWidth;
  clearTimeout(floorFadeTimer);
  floorFadeTimer = setTimeout(() => {
    el.style.transition = 'opacity 0.5s ease';
    el.style.opacity = '0';
  }, 80);
}

// ==================== 地面道具说明弹窗 ====================
const TOOLTIP_RANGE = 2;   // 距道具 2 格以内显示
let _tooltipKey = '';
let _tooltipPos = '';
function updateItemTooltip() {
  const el = document.getElementById('item-tooltip');
  if (!el) return;
  const hide = () => {
    if (_tooltipKey === '') return;
    _tooltipKey = '';
    _tooltipPos = '';
    el.classList.remove('show');
  };
  if (!gameStarted || gameOver || (transition && transition.active) || !currentRoomGrid || !itemsOnGround.length) { hide(); return; }

  // 取范围内最近的一个道具
  let best = null, bestDist = 99;
  for (const it of itemsOnGround) {
    const d = Math.max(Math.abs(it.col - player.col), Math.abs(it.row - player.row));
    if (d <= TOOLTIP_RANGE && d < bestDist) { best = it; bestDist = d; }
  }
  if (!best) { hide(); return; }

  const key = `${best.id}:${best.cfgId}`;
  if (key !== _tooltipKey) {
    const cfg = ITEMS_DB[best.cfgId];
    if (!cfg) { hide(); return; }
    const shopSlot = isShopSlotCell(best.col, best.row) ? getShopSlotAt(best.col, best.row) : null;
    const priceLine = shopSlot ? `<div class="tt-price">价格 ${shopSlot.price} 金</div>` : '';
    const ownedLine = canPickupItem(best.cfgId) ? '' : '<div class="tt-desc">（已拥有）</div>';
    el.className = (cfg.quality || 'common') + ' show';
    el.innerHTML = `<div class="tt-name">${cfg.name}</div><div class="tt-desc">${cfg.desc || ''}</div>${priceLine}${ownedLine}`;
    _tooltipKey = key;
  }

  const pp = project(best.px, best.py);
  const board=canvas.getBoundingClientRect(),parent=el.offsetParent.getBoundingClientRect();
  const left=Math.max(board.left+6,8),right=Math.min(board.right-6,innerWidth-8);
  const top=Math.max(board.top+6,8),bottom=Math.min(board.bottom-6,innerHeight-8);
  if(right<=left||bottom<=top){hide();return;}
  el.style.maxWidth=Math.min(260,right-left)+'px';
  el.style.maxHeight=(bottom-top)+'px';
  el.style.overflowY='auto';
  const box=el.getBoundingClientRect(),scale=board.width/GAME_W;
  const anchor={x:board.left+pp.x*scale,y:board.top+pp.y*scale};
  const x=Math.max(left,Math.min(right-box.width,anchor.x-box.width/2));
  const above=anchor.y-box.height-12;
  const y=Math.max(top,Math.min(bottom-box.height,above>=top?above:anchor.y+12));
  const pos = `${x-parent.left},${y-parent.top}`;
  if (pos !== _tooltipPos) {
    _tooltipPos = pos;
    el.style.left = (x-parent.left) + 'px';
    el.style.top = (y-parent.top) + 'px';
  }
}

// 背包说明脱离侧栏的窄宽度，并在屏幕边缘自动翻转和限位。
function placeInventoryTooltip(slot,tooltip){
 tooltip.style.display='block';
 tooltip.style.position='fixed';
 tooltip.style.bottom=tooltip.style.right='auto';
 tooltip.style.transform='none';
 tooltip.style.maxWidth=Math.min(260,innerWidth-16)+'px';
 tooltip.style.maxHeight=(innerHeight-16)+'px';
 tooltip.style.overflowY='auto';
 const anchor=slot.getBoundingClientRect(),box=tooltip.getBoundingClientRect();
 tooltip.style.left=Math.max(8,Math.min(innerWidth-8-box.width,anchor.right-box.width))+'px';
 const above=anchor.top-box.height-8;
 tooltip.style.top=Math.max(8,Math.min(innerHeight-8-box.height,above>=8?above:anchor.bottom+8))+'px';
}
function refreshInventoryTooltips(){
 for(const slot of document.querySelectorAll('#item-bar .item-slot')){
  const tooltip=slot.querySelector('.item-tooltip');
  if(tooltip?.style.display==='block')placeInventoryTooltip(slot,tooltip);
 }
}
window.addEventListener('resize',refreshInventoryTooltips);
window.addEventListener('scroll',refreshInventoryTooltips,true);
