"""Temporary public-key-only SFTP endpoint with a single mounted game directory."""
import os
import subprocess
from pathlib import Path

os.umask(0o077)
Path('/run/sshd').mkdir(exist_ok=True)
Path('/run/player.pub').write_text(os.environ['PLAYER_KEY'] + '\n')
os.chmod('/run/player.pub', 0o644)
subprocess.run(['ssh-keygen', '-q', '-t', 'ed25519', '-N', '', '-f', '/run/host'], check=True)
Path('/run/config').write_text("""Port 2222
HostKey /run/host
PidFile /run/sshd.pid
UsePAM no
PermitRootLogin no
PermitEmptyPasswords no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
PubkeyAuthentication yes
AuthorizedKeysFile /run/player.pub
AllowUsers player
ChrootDirectory /jail
Subsystem sftp internal-sftp
ForceCommand internal-sftp -d /data -u 0027
DisableForwarding yes
PermitTTY no
PermitUserRC no
MaxSessions 2
LoginGraceTime 20
""")
os.execvp('timeout', ['timeout', '-k', '5', '1800', '/usr/sbin/sshd', '-D', '-e', '-f', '/run/config'])
