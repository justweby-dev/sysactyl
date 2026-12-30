"""Optional interactive Cloudflare helper. No credentials in arguments, files or child processes."""
import getpass
import ipaddress
import json
import re
import socket
import sys
import urllib.request
import urllib.parse
import urllib.error


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None


def main(host):
    if not re.fullmatch(r'[a-z0-9.-]{3,253}',host):
        sys.exit('Invalid hostname.')
    try:
        addresses=socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)
        print('  DNS already resolves to',', '.join(sorted({row[4][0] for row in addresses})))
        print('  Verify this points at your VPS. Existing DNS records are left alone.')
        return
    except socket.gaierror:
        pass
    print('  DNS does not resolve yet. Create an A record for',host,'with the VPS IPv4.')
    if input('  Create a DNS-only A record via Cloudflare now? [y/N] ').lower()!='y':
        return
    address=ipaddress.IPv4Address(input('  Public IPv4 of this VPS: ').strip())
    if not address.is_global or address.is_multicast:
        sys.exit('A public IPv4 address is required.')
    key=getpass.getpass('  Cloudflare token with Zone Read and DNS Edit for this zone (hidden): ').strip()
    opener=urllib.request.build_opener(Direct)
    def api(path,body=None):
        req=urllib.request.Request('https://api.cloudflare.com/client/v4/'+path,
          headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},
          data=json.dumps(body).encode() if body else None)
        with opener.open(req,timeout=12) as res:
            obj=json.load(res)
            if not obj.get('success'):
                sys.exit('The DNS provider rejected this operation.')
            return obj['result']
    parts=host.split('.')
    for i in range(len(parts)-1):
        zone='.'.join(parts[i:])
        found=api('zones?name='+urllib.parse.quote(zone))
        if found:
            break
    if not found or len(found)!=1 or found[0]['name']!=zone:
        sys.exit('Zone unavailable. Create the record manually.')
    records='zones/'+found[0]['id']+'/dns_records'
    if api(records+'?name='+urllib.parse.quote(host)):
        sys.exit('There are existing records for this hostname. No changes made.')
    if input('  Create '+host+' pointing to '+str(address)+'? [y/N] ').lower()=='y':
        api(records,{'type':'A','name':host,'content':str(address),'ttl':1,'proxied':False})
        print('  Record created. DNS propagation can take time.')


if __name__=='__main__':
    try:
        main(sys.argv[1])
    except (ValueError, OSError, EOFError, urllib.error.URLError):
        sys.exit('Could not configure DNS. Add the A record in your provider dashboard.')
