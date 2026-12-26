const path=require('node:path');
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const script=path.join(__dirname,'review-hook.cjs');
const command=process.platform==='win32'?
 'powershell.exe -NoProfile -NonInteractive -Command "& '+quote(process.execPath)+' '+quote(script)+'"':
 quote(process.execPath)+' '+quote(script);
const handler={type:'command',command,timeout:10,statusMessage:'核对独立评审记录'};
process.stdout.write(JSON.stringify({
 description:'独立建议评审。每轮注入流程，实际子代理回调记录评审，结束前核对候选。',
 hooks:Object.fromEntries(['UserPromptSubmit','SubagentStop','Stop'].map(event=>[event,[{hooks:[handler]}]]))
},null,2)+'\n');
