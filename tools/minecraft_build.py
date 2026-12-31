#!/usr/bin/env python3
"""Fetch a reviewed test build or compile CraftBukkit locally. Never publish the output."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from urllib.parse import urlsplit
from zipfile import ZipFile

FOLIA='f52c408490a0225611e67907a3ca19f7e6da2c6bc899e715d5f46844e7103c39'
# Exact artifacts for reproducible compatibility tests. Recheck upstream support before deployment.
BUILDS={
 'sponge':('SpongeVanilla 1.21.4-14.0.0','server.jar',
    'https://repo.spongepowered.org/repository/maven-public/org/spongepowered/spongevanilla/1.21.4-14.0.0/spongevanilla-1.21.4-14.0.0-universal.jar',
    'fceb029537d5d32a12eb1c94f348f040bbdd28b3651e599661609cdc25dad623'),
 'folia':('Folia 1.21.11 build 14','folia.jar',
    f'https://fill-data.papermc.io/v1/objects/{FOLIA}/folia-1.21.11-14.jar',FOLIA),
 'leaf':('Leaf 1.21.11 build 188','leaf.jar',
    'https://dl-data.leafmc.one/leaf/1.21.11/188/leaf-1.21.11-188.jar',
    'a56cf0f2435825e82caf54a386f0bddc019a5b9c378b22c8dd618aee456e0232'),
 'pufferfish':('Pufferfish 1.21.10 build 39','pufferfish.jar',
    'https://ci.pufferfish.host/job/Pufferfish-1.21/39/artifact/pufferfish-server/build/libs/pufferfish-paperclip-1.21.10-R0.1-SNAPSHOT-mojmap.jar',
    '2e5d8a27f62086948590dd8d7e36761f0c80a0dfb85820e34714d795ca3f99aa'),
 'mohist':('Mohist 1.20.1 build 1060','mohist.jar',
    'https://api.mohistmc.com/project/mohist/1.20.1/builds/1060/download',
    '136a7f82f1108bfaaec89b3fd04f6197962dad10833d0826a18877737d67d64f'),
 'arclight':('Arclight Forge 1.20.1 Trials 1.0.6','arclight.jar',
    'https://github.com/IzzelAliz/Arclight/releases/download/Trials/1.0.6/arclight-forge-1.20.1-1.0.6.jar',
    '40132f12fee21b4487cc995bb00b91b358df4b8162a48e98127a0368cf7e8c91'),
 'craftbukkit':('CraftBukkit 1.20.4 via BuildTools','craftbukkit.jar',
    'https://hub.spigotmc.org/jenkins/job/BuildTools/lastSuccessfulBuild/artifact/target/BuildTools.jar',
    '6b3bf3238be93f5fbb34312cf3451e749247689aa1936d705c4531b5533e5a5f')
}

def check(expr,reason):
    if not expr:
        raise ValueError(reason)

class Publisher(urllib.request.HTTPRedirectHandler):
    def __init__(self,first):
        self.hosts={urlsplit(first).hostname}
        if 'api.mohistmc.com' in self.hosts:
            self.hosts.update({'mohistmc.com','www.mohistmc.com'})
        if self.hosts & {'github.com','hub.spigotmc.org'}:
            self.hosts.update({'github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'})
    def allow(self,url):
        p=urlsplit(url)
        check(p.scheme=='https' and p.hostname in self.hosts and p.port in (443,None) and
              not p.username and not p.password,'Unexpected build origin')
        return url
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return super().redirect_request(req,fp,code,msg,headers,self.allow(newurl))

def resolve(profile,directory):
    check(os.geteuid()!=0,'Use an unprivileged build account on a disposable machine')
    label,name,url,expected=BUILDS[profile]
    policy=Publisher(url)
    req=urllib.request.Request(policy.allow(url),headers={'User-Agent':'Sysactyl/1.0.2 (https://github.com/justweby-dev/sysactyl)'})
    with tempfile.TemporaryDirectory() as td:
        source=Path(td)/'input.jar'
        with urllib.request.build_opener(policy).open(req,timeout=120) as r:
            policy.allow(r.url)
            data=r.read(192*1024**2+1)
        check(len(data)<=192*1024**2 and hashlib.sha256(data).hexdigest()==expected,'Publisher artifact digest changed. Stop and review the release.')
        source.write_bytes(data)
        if profile=='craftbukkit':
            # Only the compiler is downloaded. CraftBukkit is built privately from source.
            env=os.environ.copy()
            if 'JAVA_HOME_17_X64' in env:
                env['JAVA_HOME']=env['JAVA_HOME_17_X64']
                env['PATH']=env['JAVA_HOME']+'/bin:'+env['PATH']
            proc=subprocess.run(['java','-Xmx2G','-jar','input.jar','--rev','1.20.4','--compile','craftbukkit'],
                                cwd=td,env=env,timeout=900,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
            check(proc.returncode==0,'Spigot BuildTools failed. Check Java 17, Git and the upstream build service.')
            source=Path(td)/'craftbukkit-1.20.4.jar'
        with ZipFile(source) as z:
            check(b'Main-Class:' in z.read('META-INF/MANIFEST.MF'),'Not an executable server JAR')
        dest=Path(directory)/name
        with source.open('rb') as src,dest.open('xb') as out:
            shutil.copyfileobj(src,out)
    return dest,label,hashlib.sha256(dest.read_bytes()).hexdigest()

if __name__=='__main__':
    os.umask(0o077)
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('profile',choices=list(BUILDS))
    ap.add_argument('folder',type=Path,help='An existing, private output directory')
    args=ap.parse_args()
    if args.profile=='mohist':
        sys.exit('Mohist is retired. Only the isolated compatibility workflow exercises this profile.')
    path,title,digest=resolve(args.profile,args.folder)
    print(title, path, digest)
