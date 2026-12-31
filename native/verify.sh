#!/usr/bin/env bash
# Run from manage.sh. Only inspect the installation and its own HTTPS endpoints.
set -euo pipefail
[[ "$EUID" == 0 && -f .env && ! -L .env ]] || { echo 'Use bash manage.sh verify from the installation folder.' >&2; exit 1; }
mode="${1:-}"
grep -Fxq 'COMPOSE_FILE=compose.yaml:compose.host.yaml' .env || { echo 'Protected hosting is not installed. Read SECURITY.md before accepting customers.'; exit 1; }
host=$(sed -n 's/^DOMAIN=//p' .env)
[[ "$host" =~ ^[a-z0-9.-]+$ ]]
systemctl is-active --quiet sysactyl-host.service || { echo 'Protected service offline. Inspect journalctl -u sysactyl-host.service.'; exit 1; }
/usr/bin/python3 -EsB /opt/sysactyl-host/isolation.py --status
systemctl is-active --quiet sysactyl-backup.timer || { echo 'Database backup timer is inactive.'; exit 1; }
[[ "$(systemctl show -p Result --value sysactyl-backup.service)" == success ]]
latest=$(find /var/backups/sysactyl -maxdepth 1 -type f -name 'panel-*.sqlite.gz' -mmin -480 -print | sort | tail -1)
[[ -n "$latest" ]] || { echo 'No database backup in the last eight hours. Run bash manage.sh backup.'; exit 1; }
gzip -t "$latest"
echo '  OK · Database backup timer and latest gzip archive'
docker compose exec -T app node --input-type=module <<'CHECKNODE'
import {DatabaseSync} from 'node:sqlite'
import {send} from './native.mjs'
const db=new DatabaseSync('/app/data/sysactyl.sqlite',{readOnly:true})
function check(ok,message){if(!ok){console.error(message);process.exit(1)}}
check(process.env.SYSACTYL_HOST_GUARD==='1','Panel is not using the host service.')
check(db.prepare('PRAGMA quick_check').get().quick_check==='ok','Database integrity check failed.')
check(!db.prepare('PRAGMA foreign_key_check').get(),'Database references are inconsistent.')
check(!db.prepare("SELECT 1 FROM users u WHERE u.active=1 AND u.role<>'Customer' AND NOT EXISTS(SELECT 1 FROM auth_factors a WHERE a.uid=u.id AND a.session IS NULL)").get(),'Complete two-step sign-in for all active staff.')
check(!db.prepare("SELECT 1 FROM native_jobs WHERE phase IN ('Suspending','Failed','Removal failed','Deploying','Removing')").get(),'Check pending or failed operations under Admin > Server queue.')
const active=db.prepare("SELECT sid,phase,node,spec FROM native_jobs WHERE phase IN ('Ready','Suspended')").all()
const primary=db.prepare('SELECT node FROM native_settings WHERE id=1').get()?.node
const socket='/run/sysactyl/control.sock'
const workers=new Set()
for(const job of active){
 const spec=JSON.parse(job.spec)
 check(spec?.guarded===true,'A server uses legacy storage. Migrate before opening registration.')
 check((spec.peer||primary)===job.node && (!spec.peer || spec.peer!==primary),'Server #'+job.sid+' has inconsistent placement.')
 try{
   if(spec.peer&&!workers.has(spec.peer)){
     const health=await send(socket,'health',null,{},spec.peer)
     check(health.protected,'Remote worker protection unavailable.')
     workers.add(spec.peer)
   }
   const result=await send(socket,'verify',spec,{})
   check(result.verified===true,'Server #'+job.sid+' needs isolation verification.')
   if(result.consolePersistent===false)console.warn('  Warning · Server #'+job.sid+' has a legacy console. See OPERATIONS.md before recreating it.')
   check(job.phase!=='Suspended'||!result.running,'Suspended server #'+job.sid+' is still running.')
 }catch{
   check(false,'Cannot verify server #'+job.sid+'. Check connectivity, worker version, storage and isolation settings.')
 }
}
db.close()
console.log('  OK · Verified '+active.length+' deployments across '+workers.size+' remote workers and the panel host.')
console.log('  OK · Database integrity, staff enrollment and deployment profiles')
CHECKNODE
if [[ "$mode" == --local ]]; then
  echo '  Local checks only. Public DNS, HTTPS and external backups still require verification.'
  exit 0
fi
echo "  Checking https://$host"
curl --proto '=https' -fsS --max-time 15 "https://$host/login" | grep -F 'action="/login"' >/dev/null
for route in / /install.sh; do
  curl --proto '=https' -fsS --max-time 15 "https://$host$route" | cmp get.sh -
done
echo '  OK · Public HTTPS login and matching installer endpoints'
echo '  Check external backups, recovery, provider firewall and workload isolation before opening registration.'
