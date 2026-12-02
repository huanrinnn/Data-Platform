const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(6000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN','Content-Type':'application/json'}
  // 1) 列接口真实返回
  const cols=await (await fetch(BASE+'/da/dataSource/columnsList',{method:'POST',headers:H,body:JSON.stringify({id:13,type:'MySql',tableName:'ods_app_customers'})})).json()
  const list=cols.data||[]
  console.log('columnsList: code='+cols.code+' 条数='+list.length)
  console.log('首条 keys: '+(list[0]?Object.keys(list[0]).join(','):'-'))
  console.log('首条内容: '+JSON.stringify(list[0]))
  // 2) 建资产
  const created=await (await fetch(BASE+'/da/asset',{method:'POST',headers:H,body:JSON.stringify({name:'sync_test_'+Date.now().toString().slice(-5),type:'1',tableType:'1',datasourceId:'13',tableName:'ods_app_customers',source:'3',status:'0'})})).json()
  console.log('\n建资产: code='+created.code+' id='+JSON.stringify(created.data))
  const assetId=Number(created.data||0)
  if(!assetId) return
  // 3) 写一条字段
  const c=list[0]||{}
  const add=await (await fetch(BASE+'/da/assetColumn',{method:'POST',headers:H,body:JSON.stringify({assetId,columnName:c.engName||c.columnName,columnComment:c.cnName,columnType:c.columnType,columnLength:c.columnLength!=null?Number(c.columnLength):undefined,pkFlag:'1',nullableFlag:'0',colPosition:1})})).json()
  console.log('写字段: code='+add.code+' msg='+JSON.stringify(add.msg)+' id='+JSON.stringify(add.data))
  const back=await (await fetch(BASE+'/da/assetColumn/getColumnByAssetId?assetId='+assetId,{headers:H})).json()
  console.log('回读字段数='+((back.data||[]).length))
  const del=await (await fetch(BASE+'/da/asset/'+assetId,{method:'DELETE',headers:H})).json()
  console.log('清理资产: code='+del.code)
})()