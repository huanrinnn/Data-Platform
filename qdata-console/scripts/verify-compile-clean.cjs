const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const cases=[
    {t:'单步·去空格', body:{column:'phone',steps:[{code:'TRIM_SPACE'}]}},
    {t:'两步叠加',    body:{column:'phone',steps:[{code:'TRIM_SPACE'},{code:'LENGTH_LIMIT',params:{maxLen:11}}]}},
    {t:'正则+截断',   body:{column:'phone',steps:[{code:'TRIM_SPACE'},{code:'REGEX_REPLACE',params:{pattern:'[^0-9]',replacement:''}},{code:'LENGTH_LIMIT',params:{maxLen:11}}]}},
    {t:'空值替换',    body:{column:'city',steps:[{code:'EMPTY_REPLACE',params:{defaultValue:'-'}}]}},
  ]
  for (const c of cases) {
    const r=await (await fetch(BASE+'/att/cleanRule/compile',{method:'POST',headers:H,body:JSON.stringify(c.body)})).json()
    console.log(c.t+' → '+r.data)
  }
})().catch(e=>console.log('FATAL',e.message))