![Sysactyl Community · Game server hosting](brand/github-header.png)

# Sysactyl Community

**A standalone game and application panel for Linux.** Give players a place to request a server, spend hosting credits, see who is online and open a support ticket. Owners manage the queue, nodes, customers and rewards from the same installation.

[Installation guide](GUIDE.md) · [Egg catalog](EGGS.md) · [Operations](OPERATIONS.md) · [Native deployment](GUIDE.md#19--deploy-on-a-standalone-vps) · [External panel setup](GUIDE.md#14--automated-external-deployments) · [Live players](GUIDE.md#15--live-paper-players) · [Rewards](GUIDE.md#16--verified-ad-and-linkvertise-rewards) · [Live graphs](GUIDE.md#17--monitor-live-resources) · [Brand assets](brand) · [MIT license](LICENSE)

> **1.0.2 · Self-hosted edition** · Host on one VPS or pair protected workers over a private network. Cloud is optional. Native deployments run without an external control panel.
>
> **Protected hosting is the fresh-install default.** Each tenant receives hard storage limits, a separate snapshot filesystem and restricted networking. Owners and staff enroll an authenticator. The privileged service runs on a dedicated host. Public registration starts closed. Review the [security and launch checklist](SECURITY.md) before approving untrusted workloads.
>
> Existing 0.6 native installations keep their named volumes. [Plan a migration](SECURITY.md#updates-and-migration) to gain hard quotas. Read the [security review and test results](AUDIT.md) before opening registration. This release has not had an independent security audit.

## Starting a Minecraft server

Every user, including the owner, gets an unchecked [Minecraft EULA](https://www.minecraft.net/en-us/eula) dialog on each request, deployment approval, retry, manual Start and manual Restart. Cancel leaves the action unsubmitted. Server API keys can stop Minecraft and read metrics. Boot and crash recovery follow the configured restart policy.

[Phone preview](https://github.com/justweby-dev/sysactyl/releases/download/v1.0.2/Sysactyl-Minecraft-Start-Mobile.png) · [Desktop preview](https://github.com/justweby-dev/sysactyl/releases/download/v1.0.2/Sysactyl-Minecraft-Restart.png) · [Minecraft test results](MINECRAFT-TESTS.md) · [Bedrock and custom JAR upgrades](OPERATIONS.md#upgrading-minecraft-hosts-to-101)

## What the release checks cover

The [verification workflow](https://github.com/justweby-dev/sysactyl/actions/workflows/verify.yml) tests installation, authentication, storage limits, backups and a protected worker on a second Linux VM. It also checks the desktop and mobile panel. The per-egg report distinguishes 48 container runtime tests from 16 Minecraft consent checks. The separate [Minecraft lab](MINECRAFT-TESTS.md) uses the nine automatic installers and the seven named server builds. On upload profiles a headless game client joins a private world, receives terrain and leaves. The [load test](AUDIT.md#panel-load) runs 50 active panel sessions against two deployed services. The other profiles use test files where commercial game binaries are required. Test paid account login, game performance and recovery on your own infrastructure before accepting customers.

Use [the build guide](GUIDE.md#preparing-a-minecraft-upload) for private JAR preparation. If you already run Sysactyl, read the [upgrade notes](OPERATIONS.md#upgrading-to-102) before updating your workers.

Use the [versioned release](https://github.com/justweby-dev/sysactyl/releases/tag/v1.0.2) for a fixed source snapshot, checksums, the per-profile report and the measured load results. The one-line installer below follows the main branch.

## Install on your VPS

Use a dedicated systemd VPS with cgroup v2, loop devices, rootful Docker, Python 3.10+, nftables and ext4 support. Plan two GiB of initial physical capacity per GiB sold, plus host and backup space. Point a hostname you control at the VPS. Open SSH, switch to your own home directory and run the command in **Bash**. Review the [bootstrap](get.sh) and [installer](install.sh) before running code with elevated privileges.

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh)
```

Choose a mode and enter your hostname, such as `cloud.example.com`.

| Choose | Use it when | What happens |
| --- | --- | --- |
| **1 · Panel + daemon** | You want independent hosting | Local Docker node, game ports, console, files, SFTP and snapshots |
| **2 · Add Cloud** | You want credits and a storefront | Everything in 1 plus wallet, orders, shop and reward settings |
| **3 · Check** | You want to inspect the release first | Validates the hostname, files and local configuration |
| **0 · Exit** | You want to stop | Leaves the checkout in place |

The bootstrap installs a root-owned checkout at `/var/www/sysactyl`. Keep this directory outside any public web server document root. An explicit checkout stays in its original folder. It offers Git and Docker packages on apt-based systems. A fresh Debian or Ubuntu host can also opt in to Docker's official apt repository when Compose is missing. You need curl, Bash, Git, Docker Engine, Compose v2 and root or sudo access for the install. The installer adds a dedicated tenant firewall table. You control the provider firewall and DNS.

Guided setup offers DNS creation for a missing Cloudflare record, checks the web ports and configures Caddy for HTTPS on a fresh host. Allow the required ports at the provider. When you see **Public installer verified**, you can share the shorter command printed in the terminal. Open that same address in a browser to sign in. For a first deployment open **Servers → Request server**.

**Already know your hostname?** Add `--cloud` for the credit dashboard. Replace the example below. Omit `--proxy` to use bundled Caddy.

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh) cloud.example.com --proxy
```

Save the generated password privately. Open your HTTPS address, sign in as `owner` and change it under **Account**. Set up the authenticator, then run `sudo bash /var/www/sysactyl/manage.sh verify`. Start with manual approval. Open `/guide` for the searchable 20-chapter manual.

<details>
<summary>Inspect a checkout and run a dry check</summary>

```bash
git clone https://github.com/justweby-dev/sysactyl.git
cd sysactyl
less get.sh install.sh compose.yaml
bash install.sh cloud.example.com --check
bash install.sh cloud.example.com
```

The dry check validates local inputs only. Add `--proxy` to both commands for an existing web server.

</details>

<details>
<summary>Connect an existing HTTPS proxy</summary>

For Nginx, see [chapter 4](GUIDE.md#04--if-nginx-or-caddy-already-serves-other-websites). For an existing Caddy installation, add the following site block and reload after checking the configuration.

```caddy
cloud.example.com {
    reverse_proxy 127.0.0.1:3030
}
```

Keep TCP 3030 private. Preserve the request Host and set the client IP header at your trusted proxy. Keep the installer, private pages and callbacks outside shared page caches.

</details>

<details>
<summary>Offer the short installer on your own domain</summary>

After the first GitHub install, the panel returns the login page to web browsers and the bootstrap script to curl at the same address. The explicit `/install.sh` path always serves the script. Under the project hostname, use this form **only after** DNS, HTTPS and the public installer check have passed.

```bash
bash <(curl -s https://getsysactyl.swyve.lol)
```

Each new operator enters their **own** hostname. The installer fetches this repository's main branch. When hosting a fork, review the pinned upstream in `get.sh` and `manage.sh`.

</details>

## What you can run

| Area | Included | Connect separately |
| --- | --- | --- |
| **Native** | Native game and application eggs, deployment queue, power, console, files, snapshots, temporary SFTP and scoped API | Local Docker Engine and registry access |
| **Performance** | Owner-only process CPU, RSS, HTTP traffic and database size every 3 seconds and native container usage on demand. Detail pages and CSV | Client API access for per-game CPU, RAM, network and disk every 20 seconds while viewed |
| **Legacy provisioning** | Match a free IP and port, reserve it, create a server, then check installation status | An external Application API key, remote node, egg and linked customer |
| **Players** | Manual roster, moderation history, bans, allowlists and reviewed commands | Paper plugin for live players, ping, TPS, world and mode. Scoped client key for console actions |
| **Store** | Daily credits, vouchers, adjustable balances, a cart, orders, slots, RAM and disk | No cash checkout. Credits are internal units |
| **Rewards** | Optional video and link tasks, server-side confirmation, cooldowns, daily caps and owner review | Eligible Lootably and Linkvertise publisher accounts |
| **Support** | Customer tickets, staff inbox, private notes and activity history | Owner sets staff access and support details |
| **Identity** | Themes, visual patterns and separate editable hosting and panel policies | Publish your own operator details and retention practices |

Configure providers through the private `.env` file. New external connections use `REMOTE_APP_*`, `REMOTE_METRICS_*` and `REMOTE_PLAYER_*`. Before upgrading either Compose or a direct Node deployment, back up `.env` privately. Rename the legacy provider prefix to `REMOTE_` on each `APP_`, `METRICS_` and `PLAYER_` setting, retaining its suffix and value. Legacy aliases are no longer read. Restart the application and check all configured connections. [Environment reference](.env.example) lists the settings. Keep credentials out of Git, browser code, tickets and screenshots.

## Server eggs

The [catalog](EGGS.md) has **64 eggs** across 16 categories. Thirteen include automatic setup and 51 use files you supply. Open Admin → Server eggs to search, inspect setup requirements, set bandwidth or export any profile as Sysactyl JSON. The 14 default game profiles are included. Several eggs need licensed server files uploaded over SFTP. See [third-party notices](THIRD-PARTY-NOTICES.md).

## See the graphs

Open **Admin → Panel health** after signing in as the owner. The first network rate appears after two readings. Open a server's **Performance** tab for container measurements. Each graph has its own detail page, an interval selector, keyboard inspection and a CSV download. History is kept in memory for up to one hour. [Connect a game server](GUIDE.md#17--monitor-live-resources).

## Upgrade from 0.5 or 0.6

Take an off-host backup first. Run `bash manage.sh update` in the original checkout. For 0.5 without native workloads, `bash manage.sh native` can enable the protected daemon. A 0.6 native node needs a [separate migration](SECURITY.md#updates-and-migration). Your old links and Cloud preference stay in place. [See the upgrade instructions](GUIDE.md#20--choose-cloud-and-upgrade-safely). Use `bash manage.sh cloud-on` or `bash manage.sh cloud-off` to switch the customer dashboard.

## Operate an installation

From the original checkout, open the maintenance menu.

```bash
sudo bash /var/www/sysactyl/manage.sh
```

| Command | Result |
| --- | --- |
| `bash manage.sh status` | Shows services, DNS and HTTP checks |
| `bash manage.sh verify` | Checks the protected node, staff MFA, database, backup freshness and public HTTPS |
| `bash manage.sh backup` | Creates a checked database snapshot. Legacy mode pauses the app for an archive |
| `bash manage.sh update` | Fetches changes, asks before installing, backs up and fast-forwards main |
| `bash manage.sh restart` | Restarts existing containers |
| `bash manage.sh logs` | Shows recent service logs |
| `bash manage.sh resume` | Continues installation with the original hostname and mode |

Keep a separate protected copy of `.env` and an off-host backup. An app archive excludes game files and external services. [Recovery and upgrades](GUIDE.md#12--backup-update-and-recovery) covers earlier versions and resetting the owner password. To apply new environment values use `sudo docker compose up -d --force-recreate app`.

## Develop locally

Use Node.js 24. The panel runs on the built-in HTTP server and SQLite. There are no npm packages to install.

```bash
npm test
npm start
```

Open [the local panel](http://127.0.0.1:3030) on the same machine. The first launch prints an owner password once. The local data directory defaults to `./data`. Keep the same `DATA_DIR` when upgrading. Use a single application process for this alpha.

Local tests start a temporary HTTP server and SQLite database. Run `python3 native/controls.test.py -v` for worker policy tests. External API replies are fixtures. Before public use, verify a real trial deployment, a live player join and leave, and provider-approved test conversions. The [Paper module](paper) targets Java 21 and Paper 1.21.4. The bundled JAR comes from the [Paper API build](https://github.com/justweby-dev/sysactyl/actions/runs/52121849699/job/161168310171). Rebuild from source with `cd paper && mvn clean package`.

## Contribute

Open a [bug report](https://github.com/justweby-dev/sysactyl/issues) with your version, installation mode, expected result and steps to reproduce. Redact logs first. Never post credentials, private user data or a database. For changes, include a regression test and update the operator guide where relevant.

Sysactyl is an independent community project. The code is distributed under [MIT](LICENSE). See [font notices](FONT-LICENSES.txt) for bundled typefaces. The software is free to self-host. Infrastructure, domain registration and provider charges are separate.
