const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  // 清洗规则：新建
  const c=await (await fetch(BASE+'/att/cleanRule',{method:'POST',headers:H,body:JSON.stringify({name:'探针清洗规则',code:'PROBE_CLEAN_X',type:'0',level:'1',strategyKey:'TRIM_SPACE',description:'verify'})})).json()
  console.log('清洗规则 新建: code='+c.code+' id='+JSON.stringify(c.data))
  const id=Number(c.data||0)
  const l1=await (await fetch(BASE+'/att/cleanRule/list?pageNum=1&pageSize=100',{headers:H})).json()
  console.log('清洗规则 列表: 条数='+((l1.data?.rows||[]).length)+'（原 1 条）')
  if(id){
    const e=await (await fetch(BASE+'/att/cleanRule',{method:'PUT',headers:H,body:JSON.stringify({id,name:'探针清洗规则改',code:'PROBE_CLEAN_X',type:'0',level:'2',description:'edited'})})).json()
    const d=await (await fetch(BASE+'/att/cleanRule/'+id,{method:'DELETE',headers:H})).json()
    console.log('清洗规则 编辑code='+e.code+' 删除code='+d.code)
  }
  // 稽查规则：新建
  const a=await (await fetch(BASE+'/att/auditRule',{method:'POST',headers:H,body:JSON.stringify({name:'探针稽查规则',code:'PROBE_AUDIT_X',type:'5',level:'1',qualityDim:'1',description:'verify'})})).json()
  console.log('稽查规则 新建: code='+a.code+' id='+JSON.stringify(a.data))
  const aid=Number(a.data||0)
  if(aid){
    const ad=await (await fetch(BASE+'/att/auditRule/'+aid,{method:'DELETE',headers:H})).json()
    console.log('稽查规则 删除: code='+ad.code)
  }
})().catch(e=>console.log('FATAL',e.message))