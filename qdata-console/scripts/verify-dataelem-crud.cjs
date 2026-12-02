const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const list=await (await fetch(BASE+'/dp/dataElem/list?pageNum=1&pageSize=500',{headers:H})).json()
  console.log('① 列表: code='+list.code+' 条数='+((list.data?.rows||[]).length))
  const created=await (await fetch(BASE+'/dp/dataElem',{method:'POST',headers:H,body:JSON.stringify({name:'探针数据元',engName:'probe_elem_x',type:'1',columnType:'varchar',status:'1',description:'verify'})})).json()
  console.log('② 新建: code='+created.code+' id='+JSON.stringify(created.data))
  const id=Number(created.data||0)
  if(id){
    const d=await (await fetch(BASE+'/dp/dataElem/'+id,{headers:H})).json()
    console.log('③ 回读: name='+d.data?.name+' engName='+d.data?.engName)
    const del=await (await fetch(BASE+'/dp/dataElem/'+id,{method:'DELETE',headers:H})).json()
    console.log('④ 删除: code='+del.code)
  }
})().catch(e=>console.log('FATAL',e.message))