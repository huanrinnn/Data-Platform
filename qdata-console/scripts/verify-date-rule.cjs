const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const r=await (await fetch(BASE+'/att/cleanRule/compile',{method:'POST',headers:H,body:JSON.stringify({
    column:'birthday',
    steps:[{code:'DATE_FORMAT_NORMALIZE',params:{outFormat:'%Y-%m-%d'}}]
  })})).json()
  const sql=String(r.data||'')
  console.log('编译结果长度='+sql.length)
  console.log('含 4 种格式尝试: '+['%Y%m%d','%Y-%m-%d','%Y/%m/%d','%Y-%m-%d %H:%i:%s'].every(f=>sql.includes(f)))
  console.log('有 COALESCE 兜底: '+sql.includes('COALESCE'))
  console.log('末尾回落原值: '+/,\s*birthday\)$/.test(sql))
})().catch(e=>console.log('FATAL',e.message))