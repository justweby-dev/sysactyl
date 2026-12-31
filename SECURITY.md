# Operating Sysactyl 1.0.2

This release includes a protected host profile with optional private workers. Decide which workloads you can accept before opening registration. The host runs customer binaries in containers on a shared kernel. Use a separate VM for each trust boundary if customers can run arbitrary unreviewed software. The [first-party review](AUDIT.md) covers specific controls. There has been no independent security audit. Before accepting arbitrary customer workloads, complete an independent review, production-load test and recovery drill on your own infrastructure.

## Before onboarding customers

1. Start on a dedicated Ubuntu 24.04 or Debian 12+ VM with systemd, cgroup v2, local rootful Docker with seccomp, Compose v2, Python 3.10+, loop devices, ext4 tools and nftables. Use a filesystem that supports preallocation. A practical starting point is 4 GiB RAM and 40 GiB free for a small test server. Plan additional capacity for the operating system, application, container images and logs.
2. Review the source revision you are installing. Protect the GitHub account and main branch, restrict who can change the bootstrap, and keep the checkout writable only by a trusted operator. The host service runs as root. Never give panel customers SSH accounts, Docker access, access to the installation folder or access to the host service socket.
3. Use the standard installer. It reserves the `sxv` interface prefix, the `sysactyl_guard` and `sysactyl_meter` nftables tables, `/var/lib/sysactyl-host`, `/opt/sysactyl-host` and the Compose project `sysactyl`. Keep those names dedicated to this installation. The `--private` profile uses named volumes and periodic measurements. Restrict that profile to trusted testing.
4. Allow web ports 80 and 443, the exact assigned TCP and UDP game ports and restricted administrative SSH at your provider firewall. Keep 3030 private. Limit temporary SFTP access to the intended client wherever possible. Keep SSH private keys off the VPS. Verify the host fingerprint shown in the panel. Docker port publishing can interact with local firewall rules. Check your provider rules from outside the VPS.
5. Configure an HTTPS hostname. Only trust a reverse proxy you control to overwrite the client address. Protect login, server APIs and installer paths from shared caching. The bundled Caddy handles certificates after DNS is correct. Restrict game DNS to an address intended for customer workloads.
6. Change the first owner password. Enroll a time-based six-digit authenticator under Account. Staff have the same requirement. Customers can opt in. Back up the private `.env` including `SYSACTYL_MFA_KEY` separately from SQLite. Losing that key prevents existing authenticators from working. Never publish it. Use the owner reset procedure in chapter 12 only from a trusted administrative shell.
7. Leave sign-up and automatic customer deployment disabled while validating your VM. Review node capacity, templates and ports. Run `sudo bash manage.sh audit` from the checkout after staff MFA enrollment and the first scheduled backup. It checks the host service, tenant rules, backup timer and archive freshness, database, staff enrollment, deployment placement, active worker isolation, server storage profiles, HTTPS login and installer responses. The audit also inspects the running panel, private `.env` permissions, login headers and a temporary read-only copy of the latest compressed SQLite backup. Leave disk space for the uncompressed copy. `sudo bash manage.sh audit --local` skips public HTTPS checks. A successful audit leaves provider filtering, account verification, capacity and off-host recovery to be tested on the target deployment.
8. Launch a small test workload. Verify the actual game protocol from outside the host. Exercise power actions, suspension, SFTP, restore, reboot and the workload's required Internet destinations. Set provider billing limits and arrange bandwidth abuse monitoring and DDoS filtering. Configure external alerts for service failure, boot failures, backup freshness, disk and inode pressure, failed deployments and certificate expiration. Test the alert path.
9. Save independent off-host copies of panel data, game data and secrets. Restore them into an isolated environment before accepting paying customers. Publish accurate policies and a private channel for incident reports.

## Minecraft controls

Every manual Minecraft Start or Restart in Sysactyl requires an explicit confirmation. This includes an owner working on a customer server. The request, approval and deployment retry each have their own confirmation. The panel checks the authenticated session, action and target, consumes a one-use value with a 60-second lifetime and records the account, action, target and time in the audit log. A cancelled prompt sends no power command. Server tokens can still stop a Minecraft server and read metrics.

The confirmation applies to interactive controls. A session holder can intentionally submit confirmation through HTTP. Protect sessions and the worker socket. Boot and failure recovery follow the server restart policy. External control panels manage their own power actions. Mark custom JARs and external profiles that run Minecraft, including old profiles with generic names. Sysactyl cannot determine the contents of arbitrary user code. Disable generic runtimes for customers who should only use managed profiles.

## What the host enforces

The panel uses a local Unix socket or a paired private worker with mutual TLS. Keep port 9443 private. Follow [the operator guide](OPERATIONS.md) to rotate credentials and configure optional sandboxing. The protected service uses the local Docker engine and host mounts. Games run as UID 1000 with a read-only image, dropped capabilities, no new privileges, capped CPU, RAM, processes, temporary storage and container logs. The game mounts only its data directory. Short-lived file helpers and public-key SFTP use the same filesystem. A separate volume holds up to three local snapshots.

Each plan reserves **twice the specified disk size**. A 10 GiB plan allocates one 10 GiB ext4 image for game files and one 10 GiB ext4 image for all snapshots combined. Filesystem overhead and inode limits reduce usable space. Deleting files frees space inside that server. Removing the deployment recovers the images. The host keeps a free-space reserve at allocation time. Other host applications, images, database growth and logs can still consume it. Monitor the underlying disk. Thin-provisioned storage also needs upstream capacity monitoring.

The installer tests a disposable mount and an allocation beyond its size. An incompatible host fails the check. Protected starts validate the mount's size, backing image and flags. Recovery after reboot reattaches existing images before resuming marked services. A missing image blocks startup. Keep the mount and image directories private. Never modify, copy or detach a live backing image.

The dedicated nftables table blocks new tenant connections to the host and restricts forwarded traffic from managed bridges. Replies to inbound connections are allowed. The default outbound policy allows IPv4 HTTP and HTTPS to public destinations and DNS to 1.1.1.1 and 1.0.0.1. Private and metadata ranges and new outbound IPv6 connections are restricted. Inspect provider-specific networks and metadata endpoints separately. The policy can interrupt workloads using databases, custom ports or same-host callbacks. A per-bridge bandwidth limit drops excess traffic in each direction. It provides no monthly quota or DDoS protection.

When the service detects a changed firewall policy it attempts to stop managed containers. Existing containers can keep running if the service itself is unavailable. Monitor both Docker and systemd. Restrict upstream networking during an incident. After correcting the policy, restart the host service and verify the node before resuming. Owner and staff sign-in requires MFA on the protected profile. Suspending an account cancels browser sessions and API keys and queues a server stop and SFTP closure. Verify the terminal state under Admin → Queue. If the control service is offline, use provider isolation until shutdown is confirmed.

## Backups and recovery

[Encrypted off-host copies](OPERATIONS.md#encrypted-off-host-copies) are opt-in and require a Restic destination. Protected installations schedule verified SQLite snapshots every six hours and keep the newest twelve local archives under `/var/backups/sysactyl`. Sessions, pending authenticator setup and native API keys are excluded from the restored copy. The database still contains confidential customer and integration data. Encrypt off-host backups and restrict access. Run `bash manage.sh backup` to make a snapshot now. Inspect `journalctl -u sysactyl-backup.service` for errors.

For recovery, use a clean isolated host at the same revision and the original private configuration. Keep its application stopped. Decompress the trusted .sqlite.gz backup into an empty staging directory as sysactyl.sqlite. Verify SQLite integrity, foreign keys and the expected accounts. Only then place the checked database in an empty app data volume owned by UID 1000 with mode 0600. Never combine it with stale SQLite WAL files. Resume only after matching the node state and all storage images to the same recovery point. Revoke restored third-party keys and review balances, queue state, pending jobs and service assignments.

SQLite archives exclude game files, Docker metadata, snapshots, TLS and configuration. Keep coordinated offline server exports or cold VM backups. Local snapshots share a failure domain with the VPS. A restore stages replacement files in the game filesystem before swapping, so leave enough free space for both versions. Use a separate recovery host if the volume is too full. Practice restoration and record actual recovery times.

## Updates and migration

From an existing installation take backups first and run `bash manage.sh update`. This preserves the selected storage profile. Confirm the host service was rebuilt with `bash manage.sh resume` when updating from an older installer. Use `bash manage.sh verify` to check the result. Keep the OS, Docker and runtime images patched. Updating the panel alone does not replace running customer images.

0.6 native volumes do not gain hard limits through a code update. For the stock layout, follow the [offline conversion guide](OPERATIONS.md#upgrade-a-private-native-node). For a manual migration use a fresh protected VPS. Stop and export each game, deploy its matching template there, stop the new workload, transfer the verified files and test it before switching DNS. Preserve the old host until every customer, balance and server assignment has been reconciled. Externally managed servers retain their existing access controls and deployment records.

## Reporting a security problem

Send a private report to the operator or use GitHub private vulnerability reporting if the repository has it enabled. Include the version, affected component, impact and redacted diagnostic information. Avoid posting credentials, customer files, database copies or sensitive details in a public issue.

## Technical references

- [Docker security model](https://docs.docker.com/engine/security/)
- [Docker packet filtering](https://docs.docker.com/engine/network/firewall-iptables/)
- [Linux filesystem mounts](https://man7.org/linux/man-pages/man8/mount.8.html)
- [nftables manual](https://netfilter.org/projects/nftables/manpage.html)
- [Time-based one-time passwords, RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)
- [OWASP multifactor authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)
