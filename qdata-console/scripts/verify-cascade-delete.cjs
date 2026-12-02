const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const name='cascade_test_'+Date.now().toString().slice(-5)
  const evaColumns=['customer_id','full_name','phone'].map(n=>({name:n,label:n}))
  const created=await (await fetch(BASE+'/dpp/qualityTask',{method:'POST',headers:H,body:JSON.stringify({
    taskName:name,catCode:'-1',status:'0',priority:'medium',workerGroup:'default',strategy:'PARALLEL',cycle:'0 0 2 * * ?',
    dppQualityTaskObjSaveReqVO:[{name:'资产质量_ods_app_customers',datasourceId:13,tableName:'ods_app_customers'}],
    dppQualityTaskEvaluateSaveReqVO:[{name:'full_name_非空',ruleCode:'NOT_NULL_VALIDATION',ruleName:'字段非空',ruleType:'NOT_NULL_VALIDATION',dimensionType:'1',warningLevel:'2',status:'1',evaColumn:'full_name',objName:'资产质量_ods_app_customers',tableName:'ods_app_customers',datasourceId:13,rule:JSON.stringify({evaColumns})}]
  })})).json()
  const id=Number(created.data||0)
  console.log('① 建任务: code='+created.code+' id='+id)
  if(!id) return
  const before=await (await fetch(BASE+'/dpp/qualityTask/'+id,{headers:H})).json()
  console.log('② 删除前: 对象='+((before.data?.dppQualityTaskObjSaveReqVO||[]).length)+' 规则='+((before.data?.dppQualityTaskEvaluateRespVOS||[]).length))
  const del=await (await fetch(BASE+'/dpp/qualityTask/'+id,{method:'DELETE',headers:H})).json()
  console.log('③ 删除: code='+del.code+' msg='+JSON.stringify(del.msg))
  const after=await (await fetch(BASE+'/dpp/qualityTask/'+id,{headers:H})).json()
  console.log('④ 删除后详情: code='+after.code+' 任务是否存在='+(after.data? '是':'否'))
})().catch(e=>console.log('FATAL',e.message))