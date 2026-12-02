const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms))
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const maxId=async()=>{const j=await (await fetch(BASE+'/dpp/qualityLog/list?pageNum=1&pageSize=50&qualityId=14',{headers:H})).json();return ((j.data?.rows)||[]).reduce((m,r)=>Math.max(m,Number(r.id)),0)}
  const before=await maxId(); console.log('执行前最大日志 id =', before)
  const run=await (await fetch(BASE+'/dpp/qualityTask/startDppQualityTask/14',{method:'PUT',headers:H})).json()
  console.log('执行返回 code='+run.code)
  for(let i=1;i<=6;i++){await sleep(2000);const now=await maxId();console.log('第'+i+'次(2s)：maxId='+now+(now>before?'  ← 检测到新记录':' '));if(now>before)break}
})()