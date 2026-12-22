// 正式显示层构建；资源、正式显示代码与样式分别维护，不依赖试玩产物。
const fs=require('fs'),path=require('path'),vm=require('vm');
const {buildScrapAssets}=require('./build-scrap-assets.cjs');
const {buildSingleStepArt}=require('./build-single-step-art.cjs');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
async function assembleGame(options={}){
 const assets={...(options.assets||await buildScrapAssets())};
 if(!options.playtest&&!options.legacy)Object.assign(assets,await buildSingleStepArt());
 let runtime=read('src/presentation/scrap-star.js');
 for(const [marker,file] of [
  ['// SCRAP_COMBAT_EFFECTS_STATE','src/presentation/combat-effects-state.js'],
  ['// SCRAP_COMBAT_EFFECTS_HOOKS','src/presentation/combat-effects-hooks.js'],
  ['// SCRAP_WORLD_ART','src/presentation/world-art.js'],
 ]){
  if(runtime.split(marker).length!==2)throw Error('表现模块插入点必须唯一：'+marker);
  runtime=runtime.replace(marker,()=>read(file).trimEnd());
 }
 if(runtime.split('// SCRAP_GAME_ADAPTER').length!==2)throw Error('正式适配插入点必须唯一');
 runtime=runtime.replace('// SCRAP_GAME_ADAPTER',()=>read('src/presentation/scrap-star-game-runtime.js').trimEnd());
 const block='// SCRAP_STAR_GAME_START\nconst SCRAP_ASSETS='+JSON.stringify(assets)+';\n'+runtime+'// SCRAP_STAR_GAME_END';
 const modules=require('../src/modules.cjs');
 if(new Set(modules).size!==modules.length||modules.filter(p=>p==='@presentation').length!==1)throw Error('模块清单重复或显示入口不唯一');
 const script=(options.playtest?read('src/playtest/profile.js'):'')+modules.map(file=>{
  if(file==='@presentation')return block+'\n';
  if(file.includes('..')||path.isAbsolute(file)||!file.endsWith('.js'))throw Error('模块路径非法：'+file);
  if(options.playtest&&file==='runtime/start.js')return read('src/playtest/scenarios.js')+read('src/'+file);
  return read('src/'+file);
 }).join('')+(!options.playtest&&!options.legacy?'\n// SINGLE_STEP_FORMAL_START\n'+
 'const RUN_BUILD_UPDATED_AT='+JSON.stringify(options.updatedAt??new Date().toISOString())+';\n'+
 'const STEP_DIFFICULTY_TEST='+Boolean(options.difficultyTest&&!options.sandbox)+';\n'+
 'const STEP_FULL_RECOVERY_ENABLED='+!options.sandbox+';\n'+
 'const STEP_ATTACK_REWARDS_ENABLED=!STEP_DIFFICULTY_TEST;\n'+
 ['combat/weapon-upgrades.js','combat/single-step-mode.js','combat/single-step-enemies.js','presentation/single-step-presentation.js','combat/single-step-item-effects.js','presentation/run-history.js'].map(f=>read('src/'+f)).join('\n')+'\n'+(options.sandbox?read('src/playtest/custom-arena-enemies.js')+'\n':'')+read('src/combat/single-step-attack-variants.js')+'\n'+read('src/combat/single-step-bosses.js')+'\n// SINGLE_STEP_FORMAL_END\n':'');
 const realtime=(!options.playtest&&!options.legacy)?'\nconst RT_IS_ARENA='+Boolean(options.sandbox)+';\nconst RT_CONFIG='+read('Configs/realtime-grid.json')+';\n'+'const COUNTER_V5_CONFIG='+read('Configs/counter-v5.json')+';\n'+'const COUNTER_ITEMS='+read('Configs/counter-items.json')+';\n'+read('src/combat/counter-items.js')+'\n'+read('src/combat/counter-speed.js')+'\n'+read('src/combat/counter-v5.js')+'\n'+read('src/combat/counter-step.js')+'\n'+read('src/combat/counter-waves.js')+'\n'+read('src/presentation/counter-effects.js')+'\n'+read('src/combat/realtime-grid.js')+'\nconst RT_ENCOUNTERS='+read('Configs/realtime-encounters.json')+';\n'+read('src/combat/realtime-encounters.js')+'\nconst RT_RUN_CONFIG='+read('Configs/realtime-run.json')+';\n'+read('src/combat/realtime-run.js'):'';
 const realtimeEnemies=(!options.playtest&&!options.legacy)?'\n'+read('src/combat/realtime-enemy-actions.js')+'\nconst TO_CONFIG='+read('Configs/timed-onslaught.json')+';\n'+read('src/combat/timed-onslaught.js'):'';
 let html=read('src/game.html');
 if(!options.sandbox&&!options.playtest&&!options.legacy)html=html.replace('id="floor-map-sidebar" hidden','id="floor-map-sidebar"');
 if(options.sandbox)html=html.replace('</head>',()=>'<style>'+read('src/playtest/custom-arena.css')+'</style></head>').replace('/* GAME_SCRIPT */',()=> '/* GAME_SCRIPT */\n'+['custom-arena-rules.js','custom-arena.js','custom-arena-bosses.js'].map(file=>read('src/playtest/'+file)).join('\n')+realtimeEnemies);
 if(html.split('/* GAME_SCRIPT */').length!==2||html.split('<!-- GAME_PRESENTATION_STYLE -->').length!==2)throw Error('页面模板插入点必须唯一');
 html=html.replace('/* GAME_SCRIPT */',()=>script+realtime+(options.sandbox?'':realtimeEnemies)).replace('<!-- GAME_PRESENTATION_STYLE -->',()=>'<style id="scrap-star-game-style">'+read('src/presentation/scrap-star.css')+'</style>');
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 return html;
}
module.exports={assembleGame};
