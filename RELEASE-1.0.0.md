# Sysactyl 1.0.0

Stable release of the self-hosted panel and protected Linux worker for operator-approved workloads. You can run both on one VPS or pair workers over a private network. Cloud remains optional.

## What's included

- The protected installer defaults to `/var/www/sysactyl`. New installs require staff MFA and keep registration closed.
- Servers use dedicated storage for data and snapshots, resource limits, network controls and checks of the effective Docker configuration before startup.
- Worker requests are bound to a node identity. Management checks validate deployed servers on both local and remote hosts.
- The automated suite exercises two separate Ubuntu VMs, simultaneous services, private link interruption, recovery, disk limits, migration and backups.
- The catalog has 64 profiles. 48 use real container runtimes with bundled services or test files. 16 stop at Minecraft consent. The attached report lists each profile's coverage. No commercial game launch, Minecraft session or live ad conversion was verified.

## Install or upgrade

Read the [installation guide](https://github.com/justweby-dev/sysactyl/blob/v1.0.0/GUIDE.md) and [security review](https://github.com/justweby-dev/sysactyl/blob/v1.0.0/AUDIT.md). The release archive contains this exact revision. Verify its checksum, extract it into a trusted folder on a dedicated VPS, and use `sudo bash install.sh your.hostname --public` from there. Replace the hostname with yours. Add `--cloud` if required. The [guided Git installer](https://github.com/justweby-dev/sysactyl#install-on-your-vps) tracks the main branch.

For existing installations, privately back up the host, database and configuration before upgrading. Rename legacy provider prefixes to `REMOTE_APP_*`, `REMOTE_METRICS_*` and `REMOTE_PLAYER_*` in the private environment file. Preserve each suffix and value. Update the panel first, then its paired workers. Check [operations](https://github.com/justweby-dev/sysactyl/blob/v1.0.0/OPERATIONS.md) and run `sudo bash manage.sh verify`. Older private volumes require a separate migration.

## Hosting scope

The review was conducted within the project. Independent security review, production-load testing and a recovery drill on the intended infrastructure remain outstanding for untrusted public hosting. Verify your own provider firewall, HTTPS, third-party integrations and licensed game builds before admitting customers.
