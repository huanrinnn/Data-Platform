const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  // 1) 数据元列表
  const elems=await (await fetch(BASE+'/dp/dataElem/getDpDataElemList',{headers:H})).json()
  const list=elems.data||[]
  console.log('① 数据元: code='+elems.code+' 条数='+list.length+(list[0]?' 首个='+list[0].name+'#'+list[0].id:''))
  if(!list.length){console.log('无数据元，闭环无法验证');return}
  const elem=list[0]
  // 2) 数据元预设规则
  const rules=await (await fetch(BASE+'/dp/dataElemRuleRel/list?pageNum=1&pageSize=50&dataElemId='+elem.id,{headers:H})).json()
  const ruleRows=rules.data?.rows||[]
  console.log('② 数据元规则: code='+rules.code+' 条数='+ruleRows.length+(ruleRow(ruleRows[0])))
  function ruleRow(r){return r?' 首个='+(r.ruleName||r.ruleCode||'')+'('+(r.ruleCode||'')+')':''}
  // 3) 生成质量任务（与前端同样结构）
  const asset={id:34,tableName:'ods_app_customers',datasourceId:13,name:'ODS-客户'}
  const allColumns=['customer_id','customer_code','full_name','gender','phone','email','id_card','birth_date','city','registered_at','status']
  const evaColumns=allColumns.map(n=>({name:n,label:n}))
  const qRules=[]
  for (const r of (ruleRows.length?ruleRows:[{ruleCode:'NOT_NULL_VALIDATION',ruleName:'字段非空',dimensionType:'1'}])) {
    qRules.push({name:'customer_id_'+(r.ruleName||r.ruleCode),ruleCode:r.ruleCode||'NOT_NULL_VALIDATION',ruleName:r.ruleName||r.ruleCode,ruleType:r.ruleCode||'NOT_NULL_VALIDATION',dimensionType:String(r.dimensionType||'1'),warningLevel:'2',status:'1',evaColumn:'customer_id',objName:'资产质量_'+asset.tableName,tableName:asset.tableName,datasourceId:asset.datasourceId,rule:JSON.stringify({evaColumns})})
  }
  const created=await (await fetch(BASE+'/dpp/qualityTask',{method:'POST',headers:H,body:JSON.stringify({taskName:'loop_test_'+Date.now().toString().slice(-5),catCode:'-1',status:'0',priority:'medium',workerGroup:'default',strategy:'PARALLEL',cycle:'0 0 2 * * ?',dppQualityTaskObjSaveReqVO:[{name:'资产质量_'+asset.tableName,datasourceId:asset.datasourceId,tableName:asset.tableName}],dppQualityTaskEvaluateSaveReqVO:qRules})})).json()
  console.log('③ 生成质量任务: code='+created.code+' id='+JSON.stringify(created.data))
  const qid=Number(created.data||0)
  if(qid){
    const back=await (await fetch(BASE+'/dpp/qualityTask/'+qid,{headers:H})).json()
    console.log('④ 回读任务: 对象='+((back.data?.dppQualityTaskObjSaveReqVO||[]).length)+' 规则='+((back.data?.dppQualityTaskEvaluateSaveReqVO||[]).length+''))
    const offline=await (await fetch(BASE+'/dpp/qualityTask/updateDppQualityTaskStatus',{method:'POST',headers:H,body:JSON.stringify({id:qid,status:'0'})})).json()
    const del=await (await fetch(BASE+'/dpp/qualityTask/'+qid,{method:'DELETE',headers:H})).json()
    console.log('⑤ 清理: 下线code='+offline.code+' 删除code='+del.code)
  }
})()