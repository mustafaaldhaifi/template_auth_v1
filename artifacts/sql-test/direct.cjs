const fs=require('fs'),assert=require('assert/strict'),{PGlite}=require('@electric-sql/pglite')
for(const name of fs.readdirSync('../auth').filter(n=>n.startsWith('auth-')))fs.cpSync('../auth/'+name,'node_modules/@mustafaaldhaifi/'+name,{recursive:true})
const base='./node_modules/@mustafaaldhaifi/auth-server/', dist=base+'dist/'
process.env.NEON_DATABASE_URL='postgres://fake:fake@localhost/test'
const db=new PGlite()
async function run(tx,q){let i=0;return (await tx.query(q.text.replace(/\?/g,()=>'$'+(++i)),q.params)).rows}
function sql(strings,...values){
const params=[]
const text=strings.reduce((s,str,i)=>{if(!i)return str;const v=values[i-1];if(v?.params){params.push(...v.params);return s+v.text+str}params.push(v);return s+'?'+str},'')
return {text,params,then(a,b){return run(db,this).then(a,b)}}}
sql.transaction=list=>db.transaction(async tx=>{const out=[];for(const q of list)out.push(await run(tx,q));return out})
const neon=require('@neondatabase/serverless')
require.cache[require.resolve('@neondatabase/serverless')].exports={...neon,neon:()=>sql}
process.env.AUTH_FEATURES_JSON=JSON.stringify({usernameLogin:true,usernameRequired:true,emailLogin:false,phoneLogin:false,googleLogin:false})
const {NextRequest}=require('next/server')
const {createAuthClient}=require('@mustafaaldhaifi/auth-client')
const {AUTH_ERRORS}=require('@mustafaaldhaifi/auth-types')
let blocked=false
require(dist+'lib/security/rate-limiter').checkRateLimit=async (route,keys)=>{
assert.equal(route,'register');assert.ok(keys.device&&keys.ip)
return blocked?new Response('{}',{status:429}):null}
require(dist+'lib/auth/security/turnstile').verifyTurnstile=async (token,action)=>token==='ok'&&action==='register'?null:new Response('{}',{status:403})
require(dist+'lib/auth/jwt/jwtms').createJWT=async()=> 'local-token'
const {POST}=require('@mustafaaldhaifi/auth-server/register')
const origin='https://test.example'
const request=(data)=>POST(new NextRequest(origin+'/api/register',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)}))
async function main(){
for(const f of fs.readdirSync(base+'database').sort()) await db.exec(fs.readFileSync(base+'database/'+f,'utf8'))
const sample={username:'Test_Name',first_name:'Test',last_name:'User',password:'Example123!',platform_id:3,device_detail:{name:'web',os_version:'test'},turnstile_token:'ok'}
blocked=true
assert.equal((await request(sample)).status,429)
blocked=false
assert.equal((await request({...sample,turnstile_token:'bad'})).status,403)
for(const data of [{username:undefined},{username:'اختبار'},{identifier:'test@example.com'},{password:'bad'}])assert.ok(!(await request({...sample,...data})).ok)
assert.equal((await sql`select id from users`).length,0)
for(const platform of [3,1]){
const map=new Map()
const storage={getItem:async k=>map.get(k)??null,setItem:async(k,v)=>map.set(k,v),removeItem:async k=>map.delete(k)}
const client=createAuthClient({platform,origin,storage,deviceDetail:()=>sample.device_detail,fetch:async(url,init)=>{
assert.ok(url.endsWith('/api/register'))
const data=JSON.parse(init.body)
assert.equal(data.identifier,undefined)
const res=await request(data)
if(platform===3&&res.ok)assert.match(res.headers.get('set-cookie'),/HttpOnly/)
if(!res.ok)console.log('failure',res.status,await res.clone().text())
return res}})
const input={first:'Test',last:'User',username:platform===3?'Test_Name':'Native_Test',password:sample.password}
assert.equal(await client.registerUsername(input,'ok'),'Test')
assert.equal((await client.readSession()).first_name,'Test')
assert.equal(Boolean((await client.readSession()).tokens),platform!==3)
}
assert.equal((await (await request({...sample,username:'TEST_NAME'})).json()).code,AUTH_ERRORS.USERNAME_TAKEN)
const [device]=await sql`select intallation_id from devices where platform_id=3`
assert.ok(!(await request({...sample,username:'mismatch',platform_id:1,installation_id:device.intallation_id})).ok)
for(const table of ['users','user_passwords','auth_sessions','devices','sent_codes','user_emails','user_phones']){
const count=(await db.query('select count(*)::int as n from '+table)).rows[0].n
assert.equal(count,['users','user_passwords','auth_sessions','devices'].includes(table)?2:0,table)}
const record=await require(dist+'lib/db/neon/db').readPasswordAccount({type:'username',value:'test_name'})
assert.ok(await require(dist+'lib/auth/crypto/cryptoms').verifyValue(sample.password,record.password_hash))
console.log('Direct web/native signup, credentials, device rollback, conflict, protection and zero codes passed')
}
main().catch(e=>{console.error(e.stack?.slice(0,700));process.exitCode=1}).finally(()=>db.close())