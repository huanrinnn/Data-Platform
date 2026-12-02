const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const name='probe_cascade_'+Date.now().toString().slice(-6)   // 只操作本脚本新建的数据
  await fetch(BASE+'/da/asset',{method:'POST',headers:H,body:JSON.stringify({name,type:'1',tableType:'1',datasourceId:'13',tableName:'ods_app_customers',source:'3',status:'0'})})
  const list=await (await fetch(BASE+'/da/asset/list?pageNum=1&pageSize=50',{headers:H})).json()
  const hit=(list.data?.rows||[]).find(r=>r.name===name)
  if(!hit || !String(hit.name).startsWith('probe_cascade_')) { console.log('未找到测试资产，安全退出'); return }
  console.log('① 测试资产 id='+hit.id)
  const cols=await (await fetch(BASE+'/da/dataSource/columnsList',{method:'POST',headers:H,body:JSON.stringify({id:13,type:'MySql',tableName:'ods_app_customers'})})).json()
  for (const [i,c] of (cols.data||[]).slice(0,4).entries()) {
    await fetch(BASE+'/da/assetColumn',{method:'POST',headers:H,body:JSON.stringify({assetId:hit.id,columnName:c.engName,columnType:c.columnType,columnLength:Number(c.columnLength),nullableFlag:c.nullableFlag,pkFlag:c.pkFlag,colPosition:i+1})})
  }
  const b=await (await fetch(BASE+'/da/assetColumn/getColumnByAssetId?assetId='+hit.id,{headers:H})).json()
  console.log('② 删除前字段数='+((b.data||[]).length))
  const del=await (await fetch(BASE+'/da/asset/'+hit.id,{method:'DELETE',headers:H})).json()
  console.log('③ 删除: code='+del.code)
  const a=await (await fetch(BASE+'/da/assetColumn/getColumnByAssetId?assetId='+hit.id,{headers:H})).json()
  console.log('④ 删除后字段数='+((a.data||[]).length)+'（期望 0）')
})().catch(e=>console.log('FATAL',e.message))