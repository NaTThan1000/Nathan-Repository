// 切换正式规则与旧版对照，沿用当前场地布置。
function selectArenaAttackRules() {
  const mode=arenaControl('rules').value,realtime=['realtime','onslaught'].includes(mode);
  toSetMode(mode);
  RT.gun=mode==='onslaught'?'pistol':arenaControl('gun').value;
  arenaOptions();
  stepAttackVariantsEnabled = realtime || arenaControl('rules').value === 'interrupt';
  updateStepCombatHelp(stepAttackVariantsEnabled);
  arenaLoad(arena.editing);
}
