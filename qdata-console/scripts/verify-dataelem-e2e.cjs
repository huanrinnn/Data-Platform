const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const name='probe_elem_'+Date.now().toString().slice(-5)
  const c1=await (await fetch(BASE+'/dp/dataElem',{method:'POST',headers:H,body:JSON.stringify({name,engName:name,catCode:'A01',type:'1',columnType:'varchar',status:'1',description:'verify'})})).json()
  console.log('① 新建 code='+c1.code+'（接口不回 id）')
  const list=await (await fetch(BASE+'/dp/dataElem/list?pageNum=1&pageSize=500',{headers:H})).json()
  const hit=(list.data?.rows||[]).find(r=>r.engName===name)
  console.log('② 列表回查: id='+hit?.id+' code='+hit?.code+' catCode='+hit?.catCode)
  if(!hit) return
  const e1=await (await fetch(BASE+'/dp/dataElem',{method:'PUT',headers:H,body:JSON.stringify({id:hit.id,name:name+'_改',engName:name,catCode:'A01',type:'1',columnType:'varchar',status:'0',description:'edited'})})).json()
  const back=await (await fetch(BASE+'/dp/dataElem/'+hit.id,{headers:H})).json()
  console.log('③ 编辑 code='+e1.code+' 回读 name='+back.data?.name+' status='+back.data?.status)
  const d1=await (await fetch(BASE+'/dp/dataElem/'+hit.id,{method:'DELETE',headers:H})).json()
  console.log('④ 删除 code='+d1.code)
})().catch(e=>console.log('FATAL',e.message))