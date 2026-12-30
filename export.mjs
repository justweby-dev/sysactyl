// Run as the unprivileged app user. The host backup timer only receives a checked snapshot.
import {DatabaseSync,backup} from 'node:sqlite'
import {mkdtempSync,rmSync,createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {createGzip} from 'node:zlib'
import {join} from 'node:path'
const root=process.env.DATA_DIR||'./data'
const dir=mkdtempSync(join(root,'.snapshot-'))
const target=join(dir,'panel.sqlite')
try{
 const src=new DatabaseSync(join(root,'sysactyl.sqlite'),{readOnly:true})
 try{await backup(src,target)}finally{src.close()}
 const snapshot=new DatabaseSync(target)
 try{
   // A restored database must never resurrect old sessions or automation keys.
   snapshot.exec("PRAGMA journal_mode=DELETE; DELETE FROM sessions; DELETE FROM native_tokens; DELETE FROM auth_factors WHERE session IS NOT NULL;")
   if(snapshot.prepare('PRAGMA quick_check').get().quick_check!=='ok'||snapshot.prepare('PRAGMA foreign_key_check').get())throw Error('Snapshot validation failed')
 }finally{snapshot.close()}
 await pipeline(createReadStream(target),createGzip({level:3}),process.stdout)
}finally{rmSync(dir,{recursive:true,force:true})}
