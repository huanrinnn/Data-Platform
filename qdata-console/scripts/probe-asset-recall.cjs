const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const list=await (await fetch(BASE+'/da/asset/list?pageNum=1&pageSize=200&projectCode=141883958809440',{headers:H})).json()
  const rows=list.data?.rows||[]
  const published=rows.find(r=>r.status==='2')
  console.log('已发布资产: id='+(published?.id||'-')+' name='+(published?.name||'-'))
  if (published) {
    const back=await (await fetch(BASE+'/da/asset',{method:'PUT',headers:H,body:JSON.stringify({...published,status:'0'})})).json()
    console.log('撤回(status=0) → code='+back.code+' msg='+JSON.stringify(back.msg))
    const after=await (await fetch(BASE+'/da/asset/'+published.id,{headers:H})).json()
    console.log('回读 status='+after.data?.status)
  }
  // 新资产字段数
  for (const r of rows.slice(-3)) {
    const cols=await (await fetch(BASE+'/da/assetColumn/getColumnByAssetId?assetId='+r.id,{headers:H})).json()
    console.log('资产 '+r.id+' 「'+(r.name||'')+'」 status='+r.status+' 字段数='+((cols.data||[]).length)+' 表='+r.tableName)
  }
})()