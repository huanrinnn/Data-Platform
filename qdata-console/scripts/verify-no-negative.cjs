const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN'}
  const j=await (await fetch(BASE+'/dpp/qualityLog/list?pageNum=1&pageSize=60',{headers:H})).json()
  const rows=j.data?.rows||[]
  const neg=rows.filter(r=>Number(r.problemData)<0 || Number(r.score)>100)
  console.log('检查执行记录 '+rows.length+' 条：负数/超100 的记录数='+neg.length)
  for (const r of neg.slice(0,3)) console.log('  ⚠ id='+r.id+' 问题='+r.problemData+' 得分='+r.score)
  const sample=rows.slice(0,5).map(r=>`id=${r.id} 问题=${r.problemData} 得分=${r.score}`)
  console.log('样本: '+sample.join(' | '))
})().catch(e=>console.log('FATAL',e.message))