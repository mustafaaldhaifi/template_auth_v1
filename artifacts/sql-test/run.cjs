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
async function main(){
const features=require(dist+'features')
const {Users_T_MS:u}=require(dist+'lib/auth/database/users')
const {readPasswordAccount:lookup}=require(dist+'lib/db/neon/db')
const {loginSchema}=require(dist+'lib/auth/login/schemas')
const parse=identifier=>loginSchema.safeParse({identifier,password:'Example123!',platform_id:3})
assert.equal(parse('مستخدم').success,false)
assert.equal(parse('Alice_99').data.identifier.value,'alice_99')
for(const f of fs.readdirSync(base+'database').sort()){
await db.exec(fs.readFileSync(base+'database/'+f,'utf8'))
if(f.startsWith('0002')){
const [row]=await sql`insert into users(id,first_name,last_name) values(gen_random_uuid(),'A','B') returning id`
assert.equal((await u.readProfile(row.id)).username,undefined)
}}
features.AUTH_FEATURES={...features.AUTH_FEATURES,usernameLogin:true}
const [old]=await sql`select id from users`
async function signup(email,username){
const payload={first_name:'Alice',last_name:'Test',password_hash:await require(dist+'lib/auth/crypto/cryptoms').hashValue('Example123!'),username}
const [code]=await sql`insert into sent_codes(id,hash_code,expire_after,identifier,device_id,type,payload) values(gen_random_uuid(),'hash',now()+interval '1 hour',${email},1,'signup',${JSON.stringify(payload)}) returning *`
return u.completeSignup(code,payload)}
assert.equal(await signup('a@example.com','alice_99'),'CREATED')
assert.equal(await signup('b@example.com','alice_99'),'USERNAME_TAKEN')
assert.equal(await signup('c@example.com'),'CREATED')
features.AUTH_FEATURES.usernameRequired=true
assert.equal(await signup('d@example.com'),'USERNAME_REQUIRED')
const account=await lookup(parse('Alice_99').data.identifier)
assert.ok(account.id)
const keys=[]
require(dist+'lib/security/rate-limiter').checkRateLimit=async (_,key,fn)=>{keys.push(key.value);return fn()}
const {passwordStrategy}=require(dist+'lib/auth/login/strategies/password')
for(const alias of ['Alice_99','a@example.com']){
assert.equal((await passwordStrategy(parse(alias).data)).id,account.id)
assert.equal(await passwordStrategy({...parse(alias).data,password:'wrong'}),null)
}
assert.equal(new Set(keys).size,1)
assert.equal(await passwordStrategy(parse('missing_22').data),null)
assert.deepEqual(account,await lookup(parse('a@example.com').data.identifier))
assert.equal(await u.setUsername(old.id,'alice_99'),'USERNAME_TAKEN')
assert.equal(await u.setUsername(old.id,'another'),'SAVED')
assert.equal(await u.setUsername(old.id,'changed'),'USERNAME_COOLDOWN')
await sql`update users set username_changed_at=now()-interval '31 days' where id=${old.id}`
assert.equal(await u.setUsername(old.id,'changed'),'SAVED')
assert.equal((await u.readProfile(old.id)).username,'changed')
console.log('PostgreSQL tests passed')
}
main().catch(e=>{console.error(e.stack?.slice(0,700));process.exitCode=1}).finally(()=>db.close())