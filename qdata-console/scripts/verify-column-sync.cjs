const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  const name='sync_ok_'+Date.now().toString().slice(-5)
  await fetch(BASE+'/da/asset',{method:'POST',headers:H,body:JSON.stringify({name,type:'1',tableType:'1',datasourceId:'13',tableName:'ods_app_customers',source:'3',status:'0'})})
  const list=await (await fetch(BASE+'/da/asset/list?pageNum=1&pageSize=20',{headers:H})).json()
  const hit=(list.data?.rows||[]).find(r=>r.name===name&&r.tableName==='ods_app_customers')
  console.log('回查到新资产 id='+hit?.id)
  if(!hit) return
  const cols=await (await fetch(BASE+'/da/dataSource/columnsList',{method:'POST',headers:H,body:JSON.stringify({id:13,type:'MySql',tableName:'ods_app_customers'})})).json()
  let ok=0
  for (const [i,c] of (cols.data||[]).entries()) {
    const r=await (await fetch(BASE+'/da/assetColumn',{method:'POST',headers:H,body:JSON.stringify({assetId:hit.id,columnName:c.engName,columnComment:c.cnName||undefined,columnType:c.columnType,columnLength:Number(c.columnLength),columnScale:Number(c.columnScale),nullableFlag:c.nullableFlag,pkFlag:c.pkFlag,colPosition:i+1})})).json()
    if(r.code===200) ok++
  }
  const back=await (await fetch(BASE+'/da/assetColumn/getColumnByAssetId?assetId='+hit.id,{headers:H})).json()
  console.log('写入成功 '+ok+' 条，回读字段数='+((back.data||[]).length))
  const prev=await (await fetch(BASE+'/da/asset/preview',{method:'POST',headers:H,body:JSON.stringify({id:hit.id,pageNum:'1',pageSize:'5'})})).json()
  console.log('样例数据: code='+prev.code+' 行数='+((prev.data?.tableData||[]).length))
  const del=await (await fetch(BASE+'/da/asset/'+hit.id,{method:'DELETE',headers:H})).json()
  console.log('清理: code='+del.code)
})()