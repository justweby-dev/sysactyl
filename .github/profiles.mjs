import {DatabaseSync} from 'node:sqlite'
import {createNative} from '../native.mjs'
const db=new DatabaseSync(':memory:')
const query=method=>(sql,...params)=>db.prepare(sql)[method](...params)
const panel=createNative({db,all:query('all'),get:query('get'),run:query('run'),tx:fn=>fn()},{enabled:false,host:'localhost'})
const profiles=panel.templates()
if(profiles.length!==64 || new Set(profiles.map(r=>r.id)).size!==64) throw Error('Unexpected catalog size')
console.log(JSON.stringify(profiles))
db.close()
