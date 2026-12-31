# Running Sysactyl on Linux

Use the [installation guide](GUIDE.md) for the panel. Fresh guided installs use `/var/www/sysactyl`. Run the commands below from that folder or the original project checkout for an upgrade. Keep the checkout, private configuration and Docker directories outside the web server's public files. Use a dedicated VPS and keep registration closed during setup.

## Choose the eggs to offer

1. Open **Admin → Server eggs**. Search by name, nest or setup method. Review [all 64 profiles](EGGS.md). Disable games that don't suit your machines or network policy.
2. Choose **Manage**. Set the bandwidth in Mbps for new protected deployments. This limit applies in each direction across the server's ports. It uses an nftables drop rule with a short burst allowance. The default is 100 Mbps. Counters under **Server → Network** show bytes dropped above the limit and reset when rules are rebuilt. They do not measure billable monthly traffic.
3. Under **Nodes → Allocations**, add the required consecutive IPv4 ports on a single address. Use a direct DNS alias that resolves to the worker. Allow the matching TCP or UDP protocols at the provider. Ports 2022, 2375, 2376, 3030, 8080 and 9443 are reserved.
4. Request a server using a test account. Check approval, files, boot, external connection, snapshots, restart and cleanup. Record image digests for your deployment. The catalog references tags and external downloads that can change. Recheck after updates.
5. Watch dropped traffic, restarts, failed requests and provider alerts. Suspend an abusive account in Admin. Network rate limits cannot replace upstream filtering or provider abuse monitoring.

## Pair a worker

Workers are optional. The panel can run workloads on its own VPS. Use a different dedicated VM for each remote node, with a routed private IPv4 network or VPN between machines. Limit TCP 9443 to the panel's private IP. Never expose Docker, the agent socket, the worker bundle or its listener to the Internet.

1. On the panel, create a node, initially **Private**. Record its numeric ID. Configure RAM, storage, allocations and a direct public game alias. Leave the original local node selected under Native daemon. Use a different node for the optional external provider.
2. On the panel VPS, replace the example ID and private worker address. Use an authenticated SSH destination and verify its host key. Transfer the server bundle privately.

```bash
cd /var/www/sysactyl
sudo bash manage.sh pair 2 10.0.0.4
sudo scp /var/lib/sysactyl-host/worker-2.json root@10.0.0.4:/root/worker-2.json
```

3. On the **worker** VPS, open a root shell. Check that the transferred bundle is a regular root-owned file with mode 0400 or 0600. Review the bootstrap and run the worker installer. It installs the native service without a second web panel. Keep both machines on matching revisions.

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh) --worker=/root/worker-2.json
```

4. Under **Admin → Native daemon**, verify the new worker. Deploy a test server there as owner. Verify the new container exists on that worker and its external address is reachable. Check the provider firewall before changing node access to Public. Maintenance blocks new deployments and ordinary changes, while stop and credential revocation remain available.
5. Securely archive the pairing material, remove temporary transport copies and plan certificate rotation before 365 days. The panel reads `/var/lib/sysactyl-host/ipc/peer-2.json` and the worker reads `/var/lib/sysactyl-host/listener.json`. Each pair has its own CA and mutual TLS credentials. Keep the client key on the panel and the server key on the worker. Losing the pairing blocks remote control. Jobs stay assigned to their chosen node.

For upgrades, update the panel first. Worker health requests carry the destination node ID. An older panel cannot run a health check against an upgraded worker.

To update a dedicated worker from a clean official checkout, take a backup, enable maintenance and stop its servers first. Check the revision on the panel. Fetch that revision on the worker and verify the commit before applying it. Keep the worker and panel on the same reviewed revision. To reapply the worker service after updating the checkout, use the installed identity on the worker.

```bash
cd /var/www/sysactyl
sudo bash install.sh --worker=/var/lib/sysactyl-host/listener.json
```

Check worker health on the panel, turn off maintenance and run `sudo bash manage.sh verify` from the panel checkout. Verification checks both live and suspended deployments. It requires the updated worker code. The `--local` option skips public HTTPS checks but still contacts assigned workers.

For rotation, pause workloads and close SFTP before enabling maintenance. Move the old client, server bundle and listener files into root-only storage on their respective machines, keeping the old IDs. Repeat pairing with the same node ID. On a worker already containing servers, use its original checkout and `sudo bash install.sh --worker=/root/worker-2.json`. Restart the worker service and verify it before ending maintenance. Restore the saved identities together if rotation fails. For a suspected compromise, block network access first and replace both credentials.

## Optional gVisor sandbox

On a fresh protected node, follow the [gVisor Docker setup](https://gvisor.dev/docs/user_guide/install/) to register the `runsc` runtime. Keep deployments paused and run this before creating any servers.

```bash
sudo bash manage.sh sandbox
sudo systemctl status sysactyl-host.service
```

The command checks for existing containers, starts a disposable sandbox probe, and enables a persistent runtime requirement in `/var/lib/sysactyl-host/require-runsc`. Missing runtime support blocks protected starts. The game workload runs in the sandbox. The host controller and file helpers remain separate trusted services. Check compatibility with each game and your provider's kernel. Use VM boundaries for untrusted tenants.

## Encrypted off-host copies

Set up [Restic](https://restic.readthedocs.io/en/stable/) on **each** protected host. Use a separate repository or prefix per node, a private password stored outside the repository, and restricted storage credentials. A second copy of the password belongs in an independent recovery vault. For SFTP, configure a root-owned SSH key and verify the backup server host key first. For compatible object storage use the provider's Restic backend variables. Never commit these files.

```bash
sudo apt-get install restic
sudo install -d -m 0700 /etc/sysactyl
sudoedit /etc/sysactyl/restic.pass
sudoedit /etc/sysactyl/restic.env
sudo chmod 0600 /etc/sysactyl/restic.pass /etc/sysactyl/restic.env
```

Put the long random repository password alone in `restic.pass`. Set the actual storage destination in `restic.env`. These are systemd environment entries.

```ini
RESTIC_REPOSITORY=sftp:backup@backup.example.com:/srv/backup/sysactyl-panel
RESTIC_PASSWORD_FILE=/etc/sysactyl/restic.pass
```

Initialize **only a new, empty repository** once. For an existing repository start with `manage.sh copies` to confirm access.

```bash
sudo systemd-run --wait --pipe --collect -p EnvironmentFile=/etc/sysactyl/restic.env /usr/bin/restic init
sudo bash manage.sh offsite
sudo bash manage.sh copies
sudo systemctl list-timers sysactyl-offsite.timer
```

The first successful backup and repository check enable a nightly timer around 03:15 server time. The panel exports a checked database before each copy. All nodes include existing completed game snapshots and their checksum files. **Create game snapshots separately** by stopping a game, closing SFTP and opening Backups. This job does not stop running games, copy live worlds, upload your .env or include TLS credentials. It reports missing snapshots in the system journal. A worker with no archives cannot make a backup yet.

Monitor `journalctl -u sysactyl-offsite.service`. Schedule independent full data checks and retention with your storage provider. This service never expires or prunes remote backups. Budget storage accordingly.

### Rehearse a recovery

Use the snapshot ID from `sudo bash manage.sh copies`. Restore into a new root-only staging folder on the host with room for the archives and the uncompressed database.

```bash
sudo bash manage.sh recover 01234567
```

Restic verifies the restored files. Sysactyl checks the database and compressed archives and compares game digests where present. This leaves active services unchanged. Match volume IDs against the preserved database. Inspect recovered game archives in an isolated environment as an unprivileged user. Never unpack a customer archive as root. Use the [recovery instructions](SECURITY.md#backups-and-recovery) before promoting any database. A full node rebuild also needs its protected data, configuration and key material. Keep coordinated cold VM backups and practice a complete restore.

## Upgrade a private native node

The automatic conversion covers the original single-node Compose layout with standard local Docker volumes. A normal code update keeps a private host private. Use a new VPS and a manual stopped-file transfer for custom layouts or incompatible hosts.

1. Rehearse on an isolated copy. Back up the entire VM and original .env. Keep the old database and every game volume. Confirm that the disk can hold the old volumes, a second panel volume, two preallocated filesystems per server and the host reserve.
2. Run `sudo bash manage.sh update` from the original official checkout. Keep customers offline. Resolve failed, suspended or pending jobs. Close all SFTP sessions and stop every game. Keep each server record and allocation intact.
3. Run `sudo bash manage.sh migrate` and read the confirmation. Conversion stops the panel and legacy daemon. The helper reads the old volumes through read-only mounts, checks regular files by digest, rejects links and devices, validates SQLite and switches .env to a second app volume. A record and the old .env are kept in a root-only migration directory under `/var/lib/sysactyl-host`.
4. Re-enroll staff if needed. Sessions and API tokens are revoked. Automatic customer approval is disabled. The queue recreates the containers without seeding or starting them. Compare files, snapshots and ports. Start one test server, then verify the remainder individually. Run `sudo bash manage.sh verify` and make an off-host recovery copy before reopening.
5. If copying fails, inspect the migration record and available space before retrying. Incomplete staging volumes may consume disk space. If .env is unchanged, the original services can be restarted using `sudo docker compose up -d`. After a switch, keep the old and new installations isolated. Stop new workloads, preserve new changes and restore the pre-migration VM for rollback. Never start both against the same ports.

## Upgrading Minecraft hosts to 1.0.1

1. Take an off-host copy of the database, configuration, server files and worker identities. Schedule a maintenance window and pause deployments. Update the panel first, then all paired workers before allowing new deployments. Run `sudo bash manage.sh verify` in the panel checkout.
2. Remove automated Minecraft Start or Restart calls that use server keys. Those calls now return HTTP 403. Users start servers in Console and confirm the EULA. Metrics and Stop remain available. For custom Java servers, use a Minecraft-labelled template. Migrate unlabelled JAR deployments that actually run Minecraft to a marked profile.
3. Check the allocation before creating a new Bedrock server. The worker publishes the same port over TCP for NetherNet signalling and UDP for shared gameplay. Set the allocation alias to the reachable IPv4 address behind NAT. If the bind address is private or unspecified and no IP alias is supplied, the container uses its public IPv4 discovery service. See the [image configuration](https://github.com/itzg/docker-minecraft-bedrock-server#nethernet). Test a client from outside the network and check the advertised address.
4. Existing Bedrock containers keep the old UDP layout. To migrate, stop the old server, make a snapshot and copy its worlds and configuration off-host. Create a separate Bedrock server on another allocation, wait for initial setup, then stop it. Transfer compatible worlds, allowlist and permissions through SFTP. Retain the new transport and port settings when merging properties. Confirm the world name, start it and test joining and saving with a current client. Keep the original stopped and available for rollback until the new copy is verified.

## Upgrading to 1.0.2

1. Close registration, pause deployments and schedule maintenance. Take off-host backups of the database, game data, configuration, worker credentials and recovery keys. Confirm a restore on an isolated copy. From the original checkout run `sudo bash manage.sh update`. Update paired workers before resuming traffic.
2. Review Minecraft uploads under Admin → Server eggs. New deployments reserve at least 3 GiB RAM and 3 GiB disk, or 4 GiB disk for Arclight and Mohist. Sponge now uses Java 21. Check plugin and world compatibility on a copy before moving an older server. On existing installations, explicitly disable Mohist for new requests. No running game or existing customer allocation is automatically replaced.
3. Run `sudo bash manage.sh audit` in the panel checkout. Investigate any failures before reopening registration. A legacy console warning means the original Docker configuration can disconnect input after one command. A normal restart preserves that configuration.
4. To migrate a legacy console, stop the old game, close SFTP, take a snapshot and copy the data off the node. Create a new deployment on a spare allocation with sufficient resources. Stop it, transfer compatible files over SFTP and retain the new binding and security settings. Start the new copy through Console. Verify consecutive commands, a player join and persistence after a restart. Update players with the new address. Retain the original stopped for rollback until the migration has been verified.

## Source review and release status

Sysactyl uses its own data model, worker protocol and launch profiles. Release checks cover allocation reservations, access control, deployment, maintenance, suspension and snapshot recovery. Review [third-party notices](THIRD-PARTY-NOTICES.md) alongside the [egg catalog](EGGS.md).

Version 1.0.2 covers the self-hosted panel and protected worker with operator-approved workloads. The [first-party review](AUDIT.md) describes the scope of automated checks, including a two-VM deployment and a simulated private link outage. Independent review, production-load testing and a recovery drill on the intended infrastructure remain open for public hosting. Review the [CI run](https://github.com/justweby-dev/sysactyl/actions/workflows/verify.yml) for your commit.
