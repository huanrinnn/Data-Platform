const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const list=await (await fetch(BASE+'/da/asset/list?pageNum=1&pageSize=100',{headers:H})).json()
  const rows=list.data?.rows||[]
  const targets=rows.filter(r=>['dwd_app_customers','dwd_customer_profile','dwd_teacher'].includes(String(r.tableName||'')))
  console.log('候选资产: '+targets.map(r=>r.id+':'+r.name+'/'+r.tableName).join(' | '))
  for (const a of targets.slice(0,2)) {
    const p=await (await fetch(BASE+'/da/asset/preview',{method:'POST',headers:H,body:JSON.stringify({id:String(a.id),pageNum:'1',pageSize:'5'})})).json()
    console.log(`资产${a.id} ${a.tableName} 预览: code=${p.code} msg=${String(JSON.stringify(p.msg)).slice(0,260)}`)
  }
})().catch(e=>console.log('FATAL',e.message))