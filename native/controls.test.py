"""Regression tests for the node's input and isolation contracts, using only synthetic records."""
from copy import deepcopy
import json
import gzip
import sqlite3
from unittest.mock import patch
import os
from pathlib import Path
import tempfile
import unittest

import agent
import audit
import disk
import peers


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.s=dict(key='a'*32,runtime='node',ip='127.0.0.1',port=28111,inside=3000,
                    entry='index.js',ram=1,disk=1,cpu=100)
        self.name=agent.validate(self.s)
        self.c={
            'Config': {'User':'1000:1000','WorkingDir':'/data'},
            'HostConfig': {
                'NetworkMode':self.name,'CapDrop':['ALL'],'ReadonlyRootfs':True,
                'SecurityOpt':['no-new-privileges:true'],'Tmpfs':{'/tmp':'rw,nosuid,nodev,size=128m,mode=1777'},
                'LogConfig':{'Type':'local','Config':{'max-size':'8m','max-file':'2'}},
                'Memory':2**30,'MemorySwap':2**30,'NanoCpus':10**9,'PidsLimit':256,
                'PortBindings':{'3000/tcp':[{'HostIp':'127.0.0.1','HostPort':'28111'}]}
            },
            'Mounts':[{'Type':'bind','Source':'/test/tenant','Destination':'/data','Propagation':'rprivate','RW':True}]
        }

    def verify(self,c):
        agent.verify_policy(self.name,self.s,c,'/test/tenant')

    def test_bedrock_transport(self):
        s=dict(self.s,kit='bedrock',runtime='kit',ram=3,disk=4,inside=19132,
               entry='bedrock_server',extra=[],eula=True,nethernet=True)
        agent.validate(s)
        _,flags,_=agent.launch(s)
        for proto in ['udp','tcp']:
            self.assertIn('127.0.0.1:28111:19132/'+proto,flags)
        self.assertIn('SERVER_UDP_PORTS=127.0.0.1:28111:19132',flags)
        self.assertIn('TRANSPORT=nethernet',flags)
        s.update(ip='0.0.0.0',advertise='192.0.2.7')
        agent.validate(s)
        self.assertIn('SERVER_UDP_PORTS=192.0.2.7:28111:19132',agent.launch(s)[1])
        with self.assertRaises(agent.Problem):
            agent.validate(dict(s,advertise='0.0.0.0'))
        del s['advertise'],s['nethernet']
        _,legacy,_=agent.launch(s)
        self.assertIn('TRANSPORT=raknet',legacy)
        self.assertIn('0.0.0.0:28111:19132/udp',legacy)
        self.assertNotIn('0.0.0.0:28111:19132/tcp',legacy)

    def test_container_creation(self):
        config=agent.container_config(self.name,self.s,'sha256:'+'1'*64)
        self.assertTrue(config['OpenStdin'])
        self.assertFalse(config['StdinOnce'])
        self.assertFalse(config['AttachStdin'])
        self.assertEqual(config['Cmd'],['node','--','index.js'])
        self.assertEqual(config['ExposedPorts'],{'3000/tcp':{}})
        h=config['HostConfig']
        for key in ['NetworkMode','CapDrop','SecurityOpt','Tmpfs','Memory','MemorySwap','NanoCpus',
                    'LogConfig','PidsLimit','PortBindings','ReadonlyRootfs']:
            self.assertEqual(h[key],self.c['HostConfig'][key])
        old=dict(self.s,runtime='kit',kit='sponge',entry='server.jar',extra=[],inside=25565,eula=True)
        agent.validate(old)
        with self.assertRaises(agent.Problem):
            agent.validate(dict(old,eula=False))

    def test_backup_audit(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            copy=root/'panel-current.sqlite.gz'
            source=root/'db.sqlite'
            db=sqlite3.connect(source)
            try:
                db.executescript("""
                    CREATE TABLE users(id INTEGER PRIMARY KEY,active INTEGER,role TEXT);
                    CREATE TABLE tickets(uid INTEGER REFERENCES users(id));
                    INSERT INTO users VALUES (1,1,'Owner');
                    INSERT INTO tickets VALUES (1);
                """)
                def archive():
                    db.commit()
                    copy.write_bytes(gzip.compress(source.read_bytes()))
                archive()
                original=copy.read_bytes()
                audit.backup_check(copy)
                self.assertEqual(copy.read_bytes(),original)
                db.execute('UPDATE users SET active=0')
                archive()
                with self.assertRaisesRegex(ValueError,'active owner'):
                    audit.backup_check(copy)
                db.execute('UPDATE tickets SET uid=2')
                archive()
                with self.assertRaisesRegex(ValueError,'references'):
                    audit.backup_check(copy)
                copy.write_bytes(original[:len(original)//2])
                with self.assertRaises((EOFError,OSError)):
                    audit.backup_check(copy)
                self.assertEqual(set(root.iterdir()),{source,copy})
            finally:
                db.close()

    def test_graceful_shutdown(self):
        c=dict(self.c,State={'Running':True},Id='a'*64)
        c['HostConfig']['RestartPolicy']={'Name':'on-failure'}
        with patch.object(agent,'docker') as docker,patch.object(agent,'send') as send:
            agent.finish_world(c,{'kit':'craftbukkit'})
            send.assert_called_once_with(c,'stop')
            docker.assert_called_once_with('wait',c['Id'],timeout=20)
            send.reset_mock()
            docker.reset_mock()
            agent.finish_world(c,{'kit':'leaf'})
            c['HostConfig']['RestartPolicy']['Name']='unless-stopped'
            agent.finish_world(c,{'kit':'craftbukkit'})
            send.assert_not_called()
            docker.assert_not_called()
            c['HostConfig']['RestartPolicy']['Name']='no'
            send.side_effect=agent.Problem('Offline')
            agent.finish_world(c,{'kit':'craftbukkit'})
            docker.assert_not_called()

    def test_panel_audit(self):
        c=deepcopy(self.c)
        c['Config']['User']='node'
        c['State']={'Running':True}
        h=c['HostConfig']
        h.update(Privileged=False,PublishAllPorts=False,PidsLimit=160,Memory=768*1024**2,
                 PortBindings={'3030/tcp':[{'HostIp':'127.0.0.1','HostPort':'3030'}]})
        h['LogConfig']['Config']['max-file']='3'
        c['Mounts']=[dict(Type='volume',Destination='/app/data',RW=True),
                     dict(Type='bind',Destination='/run/sysactyl',RW=False,Source='/var/lib/sysactyl-host/ipc')]
        self.assertTrue(audit.service_policy(c))
        for field,value in [('Privileged',True),('Memory',0),('PidsLimit',0),('NetworkMode','host'),
                            ('PortBindings',{}),('CapAdd',['SYS_ADMIN']),('PublishAllPorts',True),
                            ('SecurityOpt',[]),('ReadonlyRootfs',False),('LogConfig',{})]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                audit.service_policy(dict(c,HostConfig={**h,field:value}))
        c['Mounts'][1]['RW']=True
        with self.assertRaises(ValueError):
            audit.service_policy(c)

    def test_effective_runtime_configuration(self):
        self.verify(self.c)
        for field,value in [('Privileged',True),('PidsLimit',0),('ReadonlyRootfs',False),
                            ('NetworkMode','other'),('CapDrop',[]),('SecurityOpt',[]),
                            ('Memory',0),('MemorySwap',0),('NanoCpus',0),('CapAdd',['CHOWN']),
                            ('Tmpfs',{}),('LogConfig',{}),('PortBindings',{}),('PublishAllPorts',True)]:
            with self.subTest(field=field):
                c=deepcopy(self.c)
                c['HostConfig'][field]=value
                with self.assertRaises(agent.Problem):
                    self.verify(c)
        for field,value in [('User','0:0'),('WorkingDir','/')]:
            c=deepcopy(self.c)
            c['Config'][field]=value
            with self.assertRaises(agent.Problem):
                self.verify(c)

    def test_single_tenant_volume(self):
        for m in [[],self.c['Mounts']*2,[dict(self.c['Mounts'][0],Source='/test/second')]]:
            with self.assertRaises(agent.Problem):
                self.verify(dict(self.c,Mounts=m))

    def test_image_volume_policy(self):
        image_id='sha256:'+'b'*64
        def checked(volumes):
            return agent.checked_image(json.dumps([dict(Id=image_id,Config={'Volumes':volumes})]))
        self.assertEqual(checked(None),image_id)
        self.assertEqual(checked({'/data':{}}),image_id)
        with self.assertRaises(agent.Problem):
            checked({'/data':{},'/other':{}})

    def test_worker_binding(self):
        for worker in [None,'2','3']:
            for target in [None,'2','3']:
                for op in ['health','metrics']:
                    body={'op':op,'args':{'worker':target}} if op=='health' else {'op':op,'server':{'peer':target}}
                    if worker==target:
                        agent.validate_target(body,worker)
                    else:
                        with self.assertRaises(agent.Problem):
                            agent.validate_target(body,worker)

    def test_private_identity_import(self):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/'sample.json'
            value=dict(id='2',host='192.168.1.2',ca='sample',key='sample',cert='sample')
            f.write_text(json.dumps(value))
            f.chmod(0o644)
            with self.assertRaises(ValueError):
                peers.load_identity(f)
            f.chmod(0o400)
            if os.getuid()==0:
                self.assertEqual(peers.load_identity(f),value)
            else:
                with self.assertRaises(ValueError):
                    peers.load_identity(f)
            alias=f.with_suffix('.alias')
            alias.symlink_to(f)
            with self.assertRaises(OSError):
                peers.load_identity(alias)

    def test_download_policy(self):
        for host in ['fill','fill-data']:
            url='https://'+host+'.papermc.io/v3/test'
            self.assertEqual(disk.paper_source(url),url)
        for url in ['https://example.org/test','http://fill.papermc.io/test','https://fill.papermc.io/test?query',None]:
            with self.assertRaises(ValueError):
                disk.paper_source(url)
            with self.assertRaises(ValueError):
                disk.PaperRedirect().redirect_request(None,None,302,'',{},url)


if __name__=='__main__':
    unittest.main()
