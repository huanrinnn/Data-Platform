const CryptoJS = require('crypto-js')
const KEY = 'AD42F6697B035B75'
const k = CryptoJS.enc.Utf8.parse(KEY)
function enc(plain) {
  return CryptoJS.AES.encrypt(plain, k, { iv: k, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.ZeroPadding }).ciphertext.toString(CryptoJS.enc.Base64)
}
const BASE='http://127.0.0.1:8080', PW='J98%FHF#9h@e88h9fre9'
const net=require('node:net')
function redisGet(key){const cmd=(...p)=>'*'+p.length+'\r\n'+p.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');return new Promise((res,rej)=>{const s=net.connect(16379,'127.0.0.1');let b='',a=false;s.setTimeout(5000);s.on('connect',()=>s.write(cmd('AUTH',PW)));s.on('data',c=>{b+=c.toString();if(!a){if(b.includes('+OK')){a=true;b='';s.write(cmd('GET',key))}return}const m=b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/);if(m){s.end();res(m[2])}});s.on('timeout',()=>{s.destroy();rej(new Error('timeout'))});s.on('error',rej)})}
;(async()=>{
  const cap=await (await fetch(BASE+'/captchaImage')).json()
  const code=cap.captchaEnabled?(await redisGet('captcha_codes:'+cap.uuid)).replace(/^"|"$/g,''):''
  const lg=await (await fetch(BASE+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'qData123',code,uuid:cap.uuid})})).json()
  const H={Authorization:'Bearer '+lg.token,'accept-language':'zh_CN'}
  const sql='select * from ods_app_customers'
  const url=BASE+'/da/dataSource/executeSqlQuery?id=13&pageNum=1&pageSize=5&sqlText='+encodeURIComponent(enc(sql))
  const j=await (await fetch(url,{headers:H})).json()
  console.log('code='+j.code+' total='+(j.data&&j.data.total)+' rows='+(((j.data&&j.data.data)||[]).length))
  console.log('列='+Object.keys((((j.data&&j.data.data)||[])[0])||{}).join(','))
  if(j.msg) console.log('msg='+j.msg)
})()