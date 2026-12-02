const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const base={name:'探针数据元',engName:'probe_elem_x',type:'1',columnType:'varchar',status:'1',description:'verify'}
  for (const extra of [{}, {personCharge:'admin', contactNumber:'13800000000'}, {catCode:'A01'}, {personCharge:'admin',catCode:'A01',contactNumber:'13800000000'}]) {
    const r=await (await fetch(BASE+'/dp/dataElem',{method:'POST',headers:H,body:JSON.stringify({...base,...extra})})).json()
    console.log(JSON.stringify(extra)+' → code='+r.code+' msg='+JSON.stringify(r.msg)+' id='+JSON.stringify(r.data))
    if(r.code===200 && r.data){ await fetch(BASE+'/dp/dataElem/'+r.data,{method:'DELETE',headers:H}); break }
  }
})().catch(e=>console.log('FATAL',e.message))