"""Merge runtime evidence only if it covers every original catalog ID exactly once."""
from collections import Counter
import json
import os
from pathlib import Path
import re
import subprocess
import sys

def require(ok,problem):
    if not ok:
        raise SystemExit(problem)

labels={
    'starter':'Included HTTP starter',
    'voice':'Mumble TCP and UDP',
    'luanti':'Luanti with local test game',
    'php':'PHP HTTP test file',
    'script':'Test script and transport',
    'binary':'Native transport test binary',
    'java':'Test JAR and transport',
    'consent-only':'Consent only, no game launch'
}
root=Path(sys.argv[1])
panels=json.loads(subprocess.check_output(['node','.github/profiles.mjs']))
kits=json.loads(Path('native/catalog.json').read_text())
records=[]
for i in range(4):
    f=root/f'sysactyl-eggs-{i}'/f'eggs-{i}.json'
    records.extend(json.loads(f.read_text()))
records.sort(key=lambda x:x['id'])
require([r['id'] for r in records]==list(range(1,65)),'Incomplete or duplicated catalog results')
for t,r in zip(panels,records,strict=True):
    gated=t['runtime']=='paper' or kits.get(t['kit'],{}).get('eula',False)
    require(t['id']==r['id'] and t['name']==r['name'] and r['passed'] is True,'Unexpected catalog result')
    require(r['coverage'] in labels and gated==(r['coverage']=='consent-only'),'Incorrect evidence type')
    require('imageId' not in r if gated else re.fullmatch('sha256:[0-9a-f]{64}',r.get('imageId','')),'Invalid runtime image ID')
counts=Counter(r['coverage'] for r in records)
require(counts['consent-only']==16,'Unexpected license boundary')
sha=os.environ['GITHUB_SHA']
summary=['# Sysactyl egg checks','',f'Revision `{sha}`','',
         '48 Docker runtime checks and 16 consent checks passed in this suite. For separate Minecraft runs, see MINECRAFT-TESTS.md.',
         'Test scripts, JARs and binaries verify the runtime and transport. They do not verify vendor game behavior.','',
         '| ID | Profile | Check | Image |','| ---: | --- | --- | --- |']
for r in records:
    summary.append("| {id} | {name} | {kind} | `{image}` |".format(**r,kind=labels[r['coverage']]))
report='\n'.join(summary)+'\n'
with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as log:
    log.write(report)
Path('Sysactyl-Egg-Checks.md').write_text(report)
Path('Sysactyl-Egg-Checks.json').write_text(json.dumps({'commit':sha,'coverage':counts,'profiles':records},indent=2)+'\n')
print('Verified 64 distinct profiles for',sha)
print(dict(counts))
