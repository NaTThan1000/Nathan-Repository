
/* 材料、稀有度与沉船杂物目录。维护和供能数值由经营规则配置。 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.BeaconMaterials=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const RARITIES={
    green:{name:'绿色',tier:1,sellRange:[2,6]},
    blue:{name:'蓝色',tier:2,sellRange:[8,16]},
    purple:{name:'紫色',tier:3,sellRange:[20,40]},
    orange:{name:'橙色',tier:4,sellRange:[50,90]}
  };
  const MATERIAL_TYPES={
    glass:{name:'玻璃',icon:'glass',category:'common',price:10},
    metal:{name:'金属',icon:'metal',category:'common',price:16},
    rubber:{name:'橡胶',icon:'rubber',category:'common',price:10},
    wire:{name:'电线',icon:'wire',category:'common',price:12},
    pigment:{name:'颜料',icon:'paint',category:'common',price:13},
    stone:{name:'石块',icon:'stone',category:'common',price:5},
    plastic:{name:'塑料',icon:'plastic',category:'common',price:8},
    wood:{name:'木材',icon:'wood',category:'fuel',price:5,rarity:'green',tier:1,days:1},
    coal:{name:'煤炭',icon:'coal',category:'fuel',price:10,rarity:'blue',tier:2,days:2},
    fuel:{name:'燃料',icon:'fuel',category:'fuel',price:15,rarity:'purple',tier:3,days:3}
  };
  const MATERIALS={};
  for(const [type,spec]of Object.entries(MATERIAL_TYPES)){
    if(spec.category==='fuel'){MATERIALS[type]={...spec,type};continue;}
    for(let tier=1;tier<=3;tier++){
      const id=type+tier,rarity=['green','blue','purple'][tier-1];
      MATERIALS[id]={...spec,type,tier,rarity,name:'【'+tier+'级】'+spec.name,price:spec.price*[1,3,7][tier-1]};
    }
  }
  const FUELS=Object.fromEntries(Object.entries(MATERIALS).filter(([,s])=>s.category==='fuel'));
  // 包装独立于稀有度。杂物只有出售用途，不进入任何维护或升级配方。
  const JUNK_PACKAGES={
    green:[
      ['rope','断裂缆绳','rope'],['cloth','破帆布','cloth'],['splinter','船板碎片','wood'],
      ['nails','锈蚀铁钉','metal'],['net','破渔网','net'],['bottle','空玻璃瓶','bottle'],
      ['buoy','褪色浮标','buoy'],['sack','旧麻袋','cloth'],['cork','散落软木塞','wood'],['tin','压扁铁皮盒','junk']
    ],
    blue:[
      ['compass','进水指南针','compass'],['bell','锈蚀船铃','bell'],['porthole','裂纹舷窗','porthole'],
      ['pulley','卡死滑轮','pulley'],['lifejacket','破损救生衣','cloth'],['lamp','损坏航灯','lamp'],
      ['capstan','断裂绞盘柄','metal'],['binoculars','破损望远镜','binoculars'],['gauge','失灵压力表','compass'],['cutlery','旧餐具盒','junk']
    ],
    purple:[
      ['sextant','残缺六分仪','sextant'],['wheel','雕花舵轮残片','wheel'],['chronometer','停摆航海钟','clock'],
      ['plate','铜制船名牌','plate'],['figurehead','船首雕像残片','figurehead'],['teapot','银色旧茶壶','pot'],
      ['inkwell','黄铜墨水瓶','bottle'],['spyglass','折损单筒镜','binoculars'],['musicbox','进水八音盒','junk'],['ceramic','彩绘瓷盘碎片','plate']
    ],
    orange:[
      ['captainwatch','船长怀表','clock'],['gildedbell','鎏金船铃','bell'],['silvercompass','银壳航海罗盘','compass'],
      ['ceremonialsword','礼仪佩剑残片','sword'],['jewelbox','镶饰首饰盒','junk'],['seal','商会印章','seal'],
      ['porcelain','古瓷花瓶','pot'],['medal','纪念航海勋章','medal'],['ivoryhandle','象牙色手杖柄','figurehead'],['goldplate','镀金船徽','plate']
    ]
  };
  const JUNKS={};
  for(const [rarity,packages]of Object.entries(JUNK_PACKAGES))for(const [key,name,icon]of packages){
    JUNKS['junk-'+key]={name,icon,rarity,tier:RARITIES[rarity].tier,category:'junk',sellRange:[...RARITIES[rarity].sellRange]};
  }
  const RESOURCES={...MATERIALS,...JUNKS};
  const EMPTY=Object.fromEntries(Object.keys(RESOURCES).map(id=>[id,0]));
  const PRICES=Object.fromEntries(Object.entries(MATERIALS).map(([id,s])=>[id,s.price]));
  const STOCK=Object.fromEntries(Object.entries(RESOURCES).map(([id,s])=>[id,s.category==='junk'?0:(s.category==='common'?[10,6,4]:[8,4,2])[s.tier-1]]));
  const UPGRADE_TYPES={lens:['metal','plastic','glass'],control:['metal','plastic','rubber'],wall:['stone','plastic','pigment'],generator:['metal','plastic','wire']};
  function upgradeCost(id,level){
    if(!UPGRADE_TYPES[id]||!Number.isInteger(level)||level<1||level>=4)return null;
    return Object.fromEntries(UPGRADE_TYPES[id].map(type=>[type+level,1]));
  }
  return {RARITIES,MATERIAL_TYPES,MATERIALS,FUELS,JUNKS,RESOURCES,EMPTY,PRICES,STOCK,UPGRADE_TYPES,upgradeCost};
});

