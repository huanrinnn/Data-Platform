const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN'}
  const all=[]
  for (const qs of ['','&assetFlag=1']) {
    const j=await (await fetch(BASE+'/dpp/qualityTask/list?pageNum=1&pageSize=100'+qs,{headers:H})).json()
    for (const r of (j.data?.rows||[])) if(!all.some(a=>a.id===r.id)) all.push(r)
  }
  console.log('任务数='+all.length)
  for (const t of all) {
    const d=await (await fetch(BASE+'/dpp/qualityTask/'+t.id,{headers:H})).json()
    const detailRules=(d.data?.dppQualityTaskEvaluateRespVOS||[]).length
    const detailObjs=(d.data?.dppQualityTaskObjSaveReqVO||[]).length
    if (t.taskEvaluateNum !== detailRules) {
      console.log(`⚠ 任务${t.id} ${t.taskName}: 列表规则数=${t.taskEvaluateNum} 详情=${detailRules} 对象=${detailObjs}`)
    }
  }
  console.log('比对完成')
})().catch(e=>console.log('FATAL',e.message))