const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const stateRoot=path.join(os.tmpdir(),'codex-decision-review-v2');
const hash=text=>crypto.createHash('sha256').update(String(text).replace(/\r\n/g,'\n').trim()).digest('hex');
const folder=(session,turn)=>path.join(stateRoot,hash(session+'|'+turn));
const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2));
function validReview(r){
 return r&&['approve','revise','not_applicable'].includes(r.verdict)&&typeof r.summary==='string'&&
  typeof r.parent_session_id==='string'&&typeof r.parent_turn_id==='string'&&
  typeof r.candidate_sha256==='string'&&/^[a-f0-9]{64}$/.test(r.candidate_sha256)&&
  Array.isArray(r.findings)&&r.findings.every(f=>['claim','problem','evidence','required_change'].every(k=>typeof f[k]==='string'))&&
  Array.isArray(r.evidence)&&r.evidence.every(v=>typeof v==='string')&&
  (r.verdict==='revise'?r.findings.length>0:r.findings.length===0);
}
function instruction(directory,event){
 return '本轮启用独立评审。会话 '+event.session_id+'，轮次 '+event.turn_id+'。'+
 '请求记录在 '+path.join(directory,'request.json')+'。请阅读 '+path.join(__dirname,'workflow.md')+'。'+
 '将拟交付给用户的完整回答写入 '+path.join(directory,'candidate.md')+
 '，提供必要事实给无父会话上下文的独立评审代理。评审代理按 '+path.join(__dirname,'reviewer.md')+
 ' 和 review-schema.json 输出JSON，由 SubagentStop 记录。修订后须重审对应候选。'+
 '普通修复和事实回答也可由评审判为 not_applicable，勿为评审增加产品功能或要求用户重复确认。'+
 '无评审能力时如实标明，不能自行填一个通过结果。';
}
function rememberRequest(event){
 if(!event.session_id||!event.turn_id)return {systemMessage:'独立评审未启动，宿主未提供会话与轮次标识。'};
 const directory=folder(event.session_id,event.turn_id);fs.mkdirSync(directory,{recursive:true});
 const file=path.join(directory,'request.json');
 if(!fs.existsSync(file))write(file,{session_id:event.session_id,turn_id:event.turn_id,prompt:event.prompt||'',
  transcript_path:event.transcript_path||null,cwd:event.cwd||process.cwd()});
 return {hookSpecificOutput:{hookEventName:'UserPromptSubmit',additionalContext:instruction(directory,event)}};
}
function saveReview(event){
 let review;try{review=JSON.parse(event.last_assistant_message);}catch{return {};}
 if(!validReview(review))return {};
 const directory=folder(review.parent_session_id,review.parent_turn_id),requestFile=path.join(directory,'request.json');
 if(!event.agent_id||!fs.existsSync(requestFile))return {};
 const candidate=path.join(directory,'candidate.md');
 if(!fs.existsSync(candidate)||hash(fs.readFileSync(candidate,'utf8'))!==review.candidate_sha256)return {systemMessage:'子代理评审未记录，候选文件缺失或摘要不匹配。请按工作流的统一摘要命令重算。'};
 write(path.join(directory,'review.json'),{agent_id:event.agent_id,review});
 return {};
}
function continueOrWarn(directory,event,reason){
 const file=path.join(directory,'retries.json');
 let attempts=0;try{attempts=JSON.parse(fs.readFileSync(file,'utf8')).attempts;}catch{}
 write(file,{attempts:attempts+1,reason});
 if(attempts>=2)return {systemMessage:'独立评审未通过或未完成，已达自动回跳上限。本轮不得标记为已审查。'+reason};
 return {decision:'block',reason:reason+'\n'+instruction(directory,event)};
}
function checkStop(event){
 // 仅对已有父请求且当前线程没有用户请求的评审子线程避免递归。
 let report;try{report=JSON.parse(event.last_assistant_message);}catch{}
 if(validReview(report)&&report.parent_session_id!==event.session_id&&
  !fs.existsSync(path.join(folder(event.session_id,event.turn_id),'request.json'))&&
  fs.existsSync(path.join(folder(report.parent_session_id,report.parent_turn_id),'request.json')))return {};
 if(!event.last_assistant_message)return {};
 if(!event.session_id||!event.turn_id)return {systemMessage:'独立评审未执行，宿主缺少会话或轮次标识。'};
 const directory=folder(event.session_id,event.turn_id);
 if(!fs.existsSync(path.join(directory,'request.json')))return {systemMessage:'独立评审未执行，没有本轮请求记录。'};
 let record;try{record=JSON.parse(fs.readFileSync(path.join(directory,'review.json'),'utf8'));}catch{}
 if(!record?.agent_id||!validReview(record.review))return continueOrWarn(directory,event,'本轮尚无独立子代理完成的有效评审。请完成评审后再结束。');
 const r=record.review;
 if(r.candidate_sha256!==hash(event.last_assistant_message))return continueOrWarn(directory,event,'当前答复与已评审候选不同，旧评审不能覆盖新答复。请重审当前候选。');
 if(r.verdict==='revise')return continueOrWarn(directory,event,'独立评审发现实质问题。请核对并修订，或依据证据说明不同判断后重审。'+
  r.findings.map(f=>'\n主张 '+f.claim+'\n问题 '+f.problem+'\n依据 '+f.evidence+'\n需处理 '+f.required_change).join('\n'));
 return {};
}
function dispatch(event){
 if(event.hook_event_name==='UserPromptSubmit')return rememberRequest(event);
 if(event.hook_event_name==='SubagentStop')return saveReview(event);
 if(event.hook_event_name==='Stop')return checkStop(event);
 return {};
}
if(require.main===module){
 if(process.argv[2]==='--candidate-hash'){
  process.stdout.write(hash(fs.readFileSync(process.argv[3],'utf8'))+'\n');
  process.exit(0);
 }
 let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',d=>input+=d);
 process.stdin.on('end',()=>{
  try{process.stdout.write(JSON.stringify(dispatch(JSON.parse(input)))+'\n');}
  catch(e){process.stdout.write(JSON.stringify({systemMessage:'独立评审运行异常，本轮未通过评审。'+String(e)})+'\n');}
 });
}
module.exports={dispatch,validReview,hash,folder};
