// 切换正式规则与旧版对照，沿用当前场地布置。
function selectArenaAttackRules() {
  const realtime=arenaControl('rules').value==='realtime';
  rtSetMode(realtime);
  RT.gun=arenaControl('gun').value;
  arenaOptions();
  stepAttackVariantsEnabled = realtime || arenaControl('rules').value === 'interrupt';
  updateStepCombatHelp(stepAttackVariantsEnabled);
  arenaLoad(arena.editing);
}
