// RFC 6238. The authenticator key is sealed with an installation key stored outside SQLite.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function display(raw){
 let out='',n=0,bits=0
 for(const byte of raw){
   n=(n<<8)|byte
   bits+=8
   while(bits>=5){bits-=5;out+=alphabet[(n>>>bits)&31]}
 }
 return out
}

export function totp(raw,step){
 const buf=Buffer.alloc(8)
 buf.writeBigUInt64BE(BigInt(step))
 const h=createHmac('sha1',raw).update(buf).digest()
 const num=h.readUInt32BE(h[19]&15)&0x7fffffff
 return String(num%1000000).padStart(6,'0')
}

export function factors({db,check,get,run,required,config}){
 db.exec(`CREATE TABLE IF NOT EXISTS auth_factors(
    uid INTEGER PRIMARY KEY REFERENCES users, sealed TEXT NOT NULL, session TEXT,
    since INTEGER NOT NULL, last INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_key(id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL);`)
 const available=!!config
 if(required||available||get('SELECT 1 FROM auth_key LIMIT 1')){
   if(!/^[a-f0-9]{64}$/.test(config||''))throw Error('Restore the original SYSACTYL_MFA_KEY from your private .env.')
   const fingerprint=createHash('sha256').update(config).digest('hex')
   run('INSERT OR IGNORE INTO auth_key VALUES(1,?)',fingerprint)
   if(get('SELECT fingerprint FROM auth_key WHERE id=1').fingerprint!==fingerprint)throw Error('MFA encryption key differs from the installed key.')
 }
 const key=available?Buffer.from(config,'hex'):null
 const record=id=>get('SELECT * FROM auth_factors WHERE uid=?',id)
 const enabled=id=>!!get('SELECT uid FROM auth_factors WHERE uid=? AND session IS NULL',id)
 const mandatory=user=>required&&user.role!=='Customer'
 const needs=user=>mandatory(user)&&!enabled(user.id)
 function seal(id,raw){
   const iv=randomBytes(12)
   const cipher=createCipheriv('aes-256-gcm',key,iv)
   cipher.setAAD(Buffer.from('sysactyl-factor-'+id))
   const bytes=Buffer.concat([cipher.update(raw),cipher.final()])
   return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64')
 }
 function open(rec){
   const blob=Buffer.from(rec.sealed,'base64')
   const d=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12))
   d.setAAD(Buffer.from('sysactyl-factor-'+rec.uid))
   d.setAuthTag(blob.subarray(12,28))
   return Buffer.concat([d.update(blob.subarray(28)),d.final()])
 }
 function begin(id,k){
   check(available&&!enabled(id),'Authenticator setup unavailable.')
   run('INSERT OR REPLACE INTO auth_factors VALUES(?,?,?,?,?)',id,seal(id,randomBytes(20)),k,Date.now(),-1)
 }
 function pending(id,k){
   const rec=record(id)
   if(rec?.session===k&&rec.since>Date.now()-600000)return rec
 }
 function consume(rec,code){
   check(typeof code==='string'&&/^\d{6}$/.test(code),'Enter the six-digit authenticator code.',401)
   const secret=open(rec),now=Math.floor(Date.now()/30000)
   let used=-1
   for(const step of [now-1,now,now+1]){
     if(timingSafeEqual(Buffer.from(totp(secret,step)),Buffer.from(code))&&step>rec.last)used=step
   }
   check(used>=0,'Invalid or already used code. Wait for the next code and try again.',401)
   check(run('UPDATE auth_factors SET last=?,session=NULL WHERE uid=? AND last=?',used,rec.uid,rec.last).changes===1,'Sign in again.',401)
 }
 function verify(id,code){
   const rec=record(id)
   if(rec&&rec.session===null)consume(rec,code)
 }
 function confirm(id,k,code){
   const rec=pending(id,k)
   check(rec,'Setup expired. Start again.')
   consume(rec,code)
 }
 function state(user,k){
   const rec=pending(user.id,k)
   return {available,required:mandatory(user),enabled:enabled(user.id),setup:rec?display(open(rec)):''}
 }
 return {available,enabled,needs,begin,confirm,verify,state,mandatory}
}
