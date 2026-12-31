# Sysactyl Community guide

Sysactyl Community 1.0.2 hosts servers on your Linux VPS using its native Docker daemon. Cloud is optional. Start with chapters 1 through 5, then see chapters 19 and 20. The project code is free under the MIT license. Hosting, domain registration, bandwidth and external services may cost money.

## 01 · Connect to the VPS

Open Command Prompt or PowerShell on Windows. Use the SSH username and IP issued by your VPS provider. Compare the server fingerprint with the provider's console before accepting a first connection.

```powershell
ssh youruser@your-vps-ip
```

Use a dedicated VPS with systemd, cgroup v2, rootful Docker, loop devices, Python 3.10+, nftables and ext4 tools. Start with Ubuntu 24.04 and enough space for the operating system, backups and twice the sum of sold disk plans. Chapter 19 explains the limits. Run the remaining Linux commands inside the VPS session. Use a Linux account with sudo and Git. A fresh Ubuntu VPS with Docker Engine and Docker Compose v2 is the simplest path. If Git is missing on Ubuntu, install it first.

```sh
sudo apt-get update && sudo apt-get install -y git curl
docker compose version
```

On a fresh Ubuntu or Debian VPS, the installer can install Docker and Compose with apt. If Compose is unavailable, it asks before adding Docker's official apt repository. An existing Docker installation needs its matching Compose plugin. The installer leaves existing package sources intact.

## 02 · Point a domain at the VPS

Choose a hostname you control, for example cloud.example.com. In DNS add an A record named cloud with your public VPS IPv4 address. Add AAAA only if IPv6 reaches this VPS. With Cloudflare, use DNS only for initial testing. Keep SSH access available. In default mode TCP ports 80 and 443 must reach Caddy. Keep 3030 private. Check DNS on the VPS and compare the address with your provider.

```sh
getent ahosts cloud.example.com
sudo ss -ltn
```

The project owner's example uses the DNS zone swyve.lol with record name getsysactyl. Other hosts must use their own name. Do not point an existing service at a new VPS unless you intend to move it.

## 03 · Install from GitHub

For guided setup, run this command in your VPS terminal. Press Enter for the standalone panel and daemon, or choose 2 for Cloud. Enter your own hostname when prompted.

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh)
```

To skip the menu, replace cloud.example.com with your hostname in the next command. Run this inside Bash on your Linux VPS from a directory you control, such as your home folder. Review get.sh and install.sh in the official repository before running them. Running get.sh without a hostname opens a menu. Append --proxy when another service owns ports 80 or 443. The installer prints the target origin, checks its files and creates a private .env. It builds the panel container, initializes the database and starts the services. Guided mode can create a missing Cloudflare DNS record with your approval.

```sh
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh) cloud.example.com
```

For the project owner, this command preselects the standalone panel and daemon with guided DNS setup. Add --cloud to include Cloud.

```sh
bash <(curl -fsSL https://raw.githubusercontent.com/justweby-dev/sysactyl/main/get.sh) getsysactyl.swyve.lol --guided
```

Choose one installation command. After installation, use sudo bash /var/www/sysactyl/manage.sh to manage the default checkout. Run bash manage.sh for status, backups, updates, restart, logs or resuming a stopped installation. To inspect the configuration before installing, run bash install.sh cloud.example.com --check inside a checkout. A check does not validate DNS, Docker or TLS. If the clone succeeded and a later step failed, enter the existing checkout and rerun only the installer. Existing volumes and the owner account are reused. The standard Compose project name is sysactyl. Use one instance per VPS with this configuration.

## 04 · If Nginx or Caddy already serves other websites

From the checkout choose this alternative on first setup. It keeps Sysactyl on the loopback port and leaves the existing web server in control of HTTPS.

```sh
sudo bash install.sh cloud.example.com --proxy
```

Use a separate HTTPS virtual host for your selected name. With existing Nginx, insert this location in that host's configuration and provide a valid certificate. Use your existing certificate tooling. Keep your other virtual hosts intact.

```nginx
location / {
    proxy_pass http://127.0.0.1:3030;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

Check syntax before reloading. If you already have Caddy, use the site block in the README instead.

```sh
sudo nginx -t && sudo systemctl reload nginx
```

## 05 · Verify and sign in

Keep the first setup output private. Save the generated password. Visit the exact HTTPS hostname, sign in as owner and change the password under Account. Protected installations require owner and staff enrollment under Account. Add the private setup key to your authenticator as a time-based account and confirm its six-digit code. Save an encrypted backup of .env. Run bash manage.sh verify in the installation folder. Public sign-up starts disabled. Check the login page and the public installer route before sharing the hostname.

```sh
sudo docker compose ps
curl -fsSL https://cloud.example.com/install.sh | head -n 5
```

After DNS, HTTPS and the installer check succeed, a curl request at the root of the domain opens the setup script. A browser gets the panel. The explicit /install.sh path always serves the script. Bypass page caching and browser challenges for the installer. Confirm the response is the expected Bash file before sharing the command. Other operators should enter their own hostname at the prompt.

```sh
bash <(curl -s https://getsysactyl.swyve.lol)
```

To save the installer for inspection first, use the following alternative. The downloaded script clones the main branch.

```sh
curl -fsSL https://getsysactyl.swyve.lol/install.sh -o sysactyl-install.sh
less sysactyl-install.sh
bash sysactyl-install.sh cloud.example.com
```

## 06 · Set up the community

Set the brand and announcement in Workspace. Review registration before opening it. Use Users or Users & credits to create a customer and a staff account. If Cloud is enabled, for a trial give the customer 500 credits with a clear reason. Under Prices & rewards set the daily award, sign-up amount and prices. Use Vouchers for a limited code.

Log in as the customer in a second browser profile. Claim the daily reward in Wallet, then use Store, Cart, Confirm purchase and Orders. Buying a slot raises the account limit. Check the credit ledger and remaining capacity. Credits are internal units. There is no cash checkout. Chapter 16 covers optional video and Linkvertise rewards.

## 07 · Nodes, allocations and server requests

For native mode, use the local node and request form in chapter 19. The rest of this chapter describes optional external hosting.

Under Free plan & uptime set default quotas, the queue switch, the displayed uptime description and the external panel’s HTTPS origin. The uptime field describes your plan. Enforce runtime separately on the host.

Create a node in Nodes. Save its location, hostname, ports and capacities. Open the individual node's Allocations page. Add an IP you control and an available port or range. Example ports are 25565 and 25570-25575. This inventory does not bind ports or configure the remote daemon. Verify the real allocation on the game host.

As the customer choose Servers and Request server. Enter the name, game, RAM and storage. For automatic deployment follow chapter 14. For a manual request open Server queue as owner. Provision the game server on your external panel and grant the customer appropriate access there. Link its eight-character server ID from the console URL. Once Ready, assign its allocation under the selected node. The customer can then open their external console from Servers.

## 08 · Players and moderation

For a live Paper server see chapter 15. For manual tracking choose Servers, a Ready server, Players and Update roster. Enter Java player names separated by commas or paste the names from the list command. Type NONE for an empty roster. To include metrics use one player per line. A snapshot is manual. Refresh it when players join or leave.

```text
Alex | 36 | 48 | Overworld | survival
Sam | 81 | 12 | The Nether | creative
```

Fields are name, ping in milliseconds, minutes online, world and game mode. The snapshot replaces online status. Importing an active player clears that profile's local ban flag. It does not unban them in Minecraft. To manage an offline user, add an offline profile.

Use search, click Manage and review a whisper, kick, ban, pardon, allowlist change or game mode change. Whispers need text. Kicks and bans need a reason. Check the target and command. By default, run it yourself in the external console, verify the result, then select Mark applied. Cancel a wrong command. History keeps up to 100 entries per server. Whisper content is hidden in history. Pending commands are stored in the database until closed. Do not send secrets.

## 09 · Optional console connection

For native Minecraft servers, reviewed commands go straight to the local process. These external API steps apply to legacy connections.

Keep manual mode unless you have verified the game server is Minecraft Java. Create a dedicated external client credential with only the necessary server access and command permission. Never use an application admin key. On the VPS edit the private .env file with sudoedit .env. Keep DOMAIN and COMPOSE_PROFILES. Add the three settings shown below with your own values.

```text
REMOTE_PLAYER_URL=https://panel.example.com
REMOTE_PLAYER_BINDINGS=1=a1b2c3d4,2=b2c3d4e5
REMOTE_PLAYER_KEY=replace-with-a-restricted-client-key
```

The origin must match Free plan & uptime exactly with no final slash. Bindings pair the local numeric server ID with the external eight-character ID. List only servers you have authorized. Keep .env outside Git. Restart the app with the new environment.

```sh
sudo docker compose up -d --force-recreate app
```

A correctly bound customer sees Send to console during review. The panel attempts one command. Check the console before confirming or repeating anything. A timeout can still mean the command reached the game. Remove a binding before reassigning a server. Revoke the client key if exposed.

## 10 · Customize all five policies

Owner accounts can open Policy editor. Save the hosting brand, legal operator, public website and support contact. Those details update shared placeholders on all pages immediately. Choose one of three hosting documents or two Sysactyl documents. Replace the example text with your real practices. Use ## and a space for headings. Supported placeholders are {{host}}, {{operator}}, {{website}} and {{contact}}.

Save draft, open Saved preview, review, check the publishing box and publish. View public page from a signed-out browser. The editor records a date and version. Load previous version or Load template into the draft to revise it, then publish again. A draft stays private. A default template is visible until a reviewed version replaces it.

Review actual providers, storage locations, retention and backup schedules, contact details, paid terms, cancellation rights and refund procedures with qualified local advice. These texts are starting points. The panel terms cover the hosted instance. The MIT license covers the source code.

## 11 · Tickets, adjustments and themes

Customers can open Tickets, choose Billing & credits, and submit a refund review with the order reference. Staff use Support inbox to assign a ticket, add a private note and respond. The owner can correct an internal credit balance in Users & credits with a reason. Verify the adjustment in Wallet. Cash paid elsewhere must be handled through the relevant payment channel.

Appearance lets each account select Ember, Iris, Lagoon, Sky, Sakura or Frost and a solid or dotted background. The duck logo returns to the dashboard. On phones open the navigation drawer for owner pages.

## 12 · Backup, update and recovery

Protected hosts make a checked database backup every six hours. Run bash manage.sh backup for an additional snapshot. The latest twelve are stored in /var/backups/sysactyl. Copy them off-host and separately protect the original .env and game files. Each gzip archive contains a SQLite database with sessions and native API keys removed. Read SECURITY.md in the repository for recovery.

The following tar commands are for legacy archives only. On a legacy install run bash manage.sh backup in the installation folder to create a private archive under ~/sysactyl-backups. The backup command briefly pauses the service and checks for the database in the archive. Run sudo bash manage.sh update for a backed-up fast-forward update. On earlier versions, or for a manual archive, run this backup sequence while the application is stopped. It copies the entire SQLite directory from the named volume. Store this archive and a separate protected copy of .env off the VPS. Never publish either file. If a backup fails, start the app again before investigating. Verify a backup in an isolated test instance before relying on it.

```sh
umask 077
sudo docker compose stop app
sudo docker compose run --rm -T --no-deps app tar -C /app/data -czf - . > "$HOME/sysactyl-$(date +%Y%m%d-%H%M%S).tar.gz"
sudo docker compose start app
```

To restore, build an isolated installation first, stop its app and use a fresh data volume. Inspect your trusted archive and verify it contains the SQLite database. Restore into the clean volume only. Do not mix old and new SQLite side files. Replace the example archive path.

```sh
tar -tzf "$HOME/your-backup.tar.gz"
sudo docker compose stop app
sudo docker compose run --rm -T --no-deps app tar -C /app/data -xzf - < "$HOME/your-backup.tar.gz"
sudo docker compose up -d
```

For updates record your current commit, take a backup, then review the latest code and rebuild. Check the containers, sign-in and one existing record. Do not delete the Docker volumes when updating.

```sh
git rev-parse HEAD
bash manage.sh update
bash manage.sh status
```

For a lost owner password, run the following privately. This resets the owner authenticator and invalidates owner sessions and API keys. Enroll a new authenticator when you sign in. Sign in with the new password and change it in Account.

```sh
sudo docker compose stop app
sudo docker compose run --rm -T --no-deps app node server.mjs reset-owner
sudo docker compose start app
```

## 13 · Troubleshooting

If the site is unreachable, compare both A and AAAA records with the VPS and check the host firewall and provider firewall. In edge mode inspect Caddy. In proxy mode inspect the existing proxy. A 502 often means the proxy cannot reach the application.

```sh
sudo docker compose ps
sudo docker compose logs --tail=60 app
sudo docker compose logs --tail=60 caddy
```

Use the Caddy command only in edge mode. An unexpected hostname or rejected form usually means the browser URL, DOMAIN, forwarded Host or HTTPS origin disagree. A missing Players button means the server has not been linked as Ready. A missing Send to console button means one of the optional connection settings or the server binding is absent or mismatched.

If the public installer link does not work, use the GitHub installation path. When reporting an issue include the current commit, OS, installation mode, steps to reproduce and redacted logs. Exclude .env, tokens, cookies, private customer details, passwords and database files.

## 14 · Automated external deployments

This optional connector works with an existing 1.x-compatible Application API, a working remote node, a tested egg and free allocations. The provider installs and runs the game on that node. Native hosting requires no external panel or linked account.

First create a dedicated Application API key for the user and allocation lookups and for reading and creating servers. Restrict the key to the Sysactyl host where possible. Keep the key on the VPS. The console connection in chapter 9 uses a separate client key. Use a test node with conservative quotas first.

In the Sysactyl installation folder run sudoedit .env. Keep DOMAIN and COMPOSE_PROFILES, add these settings with your own values and save. The origin must be HTTPS with no trailing slash, API path or credentials.

```text
REMOTE_APP_URL=https://panel.example.com
REMOTE_APP_KEY=your-private-application-key
```

```sh
sudo chmod 600 .env
sudo docker compose up -d --force-recreate app
```

As owner, open Free plan & uptime. Set the same HTTPS origin, enable the queue and set safe slot, RAM and disk limits. Under Nodes add the local node with its real capacity. Add an unassigned allocation with the exact IP and port used by your provider. Do not use the allocation alias as the IP.

Open Users & credits, select a customer and verify the numeric remote user ID belongs to that person. Link a regular account. An administrator account cannot be used as a deployment target.

Open Provisioning at /automation and select Deployment profile at /profile. Map the local node to the external node ID. Set a plan name, numeric egg ID, CPU percentage, permitted Docker image and startup command. Copy the required non-secret egg variables into the environment field as a JSON object of strings. Use {} only if the egg has no required variables. Profile values are saved in the panel database. Choose whether to start after install, enable automatic provisioning and save.

Sign in as a linked customer and request the automatic plan from Servers. Choose a small trial server, then inspect Provisioning as owner. Waiting means the worker has a queued request. Checking means a reserved request needs confirmation from the remote panel. Installing means the remote worker is still preparing files. Ready links the game console. Verify the remote owner, port and resource limits there before inviting customers.

If a server goes to Review, open your remote panel and search for the external ID shown on the job. Check remote API permissions, node status, egg variables and allocation availability. Use Check remote to reconcile a reserved request. A timeout may have occurred after creation. Release a reservation only after confirming there is no remote server with that external ID. For an unsubmitted job you can retry using the current profile after correcting its settings.

One automatic deployment profile is active at a time. Manual requests can use other templates. Pausing the worker pauses further checks and submissions. It does not undo a request already sent. Retire remote servers on the remote host before releasing their local links. The uptime label alone does not enforce a schedule.

## 15 · Live Paper players

The live feed targets Minecraft Java on Paper 1.21.4 with Java 21. It sends an outbound HTTPS request every 100 ticks, roughly five seconds at normal speed. Allow the game server to reach the panel hostname over HTTPS. Keep clocks synchronized on both servers. No extra inbound port is needed.

The downloadable alpha JAR was built against Paper's API with Maven and Java 21. Its SHA-256 is f53b3d42ff402289078555a4d7ba32046696a9066289c08b78cdf1e8e589b8f3. Test it on a private server before production. To build from source instead, run the following from the repository root and use paper/target/SysactylLive.jar on the game server.

```sh
cd paper
mvn clean package
```

Open Servers, select a Ready server you control, open Players and expand Live player feed. Select Download plugin for the bundled build or use your own Maven build. Stop the game server. Put one copy in plugins/SysactylLive.jar.

Choose Download settings. Create the folder plugins/SysactylLive and put the private file at plugins/SysactylLive/settings.properties. Generating another settings file revokes the previous token. Never post this file in tickets, screenshots or Git. Start Paper and check the game console for the feed startup message.

Join the game and reopen Players. Check names, ping, minutes, worlds, game modes, capacity and TPS. The browser pauses polling while you edit or review an action. The feed accepts up to 500 players with standard Java names. Live snapshots expire from the view after 30 seconds. Manual profiles and moderation records can persist. Stats are reported by the game host and should not determine credit payouts.

If the feed is stale, check the plugin load message, current settings file, system clocks, certificate, firewall and reverse proxy forwarding of Authorization. Disconnect invalidates the key. Remove the plugin or stop it on the game server as well. Chapter 9 covers moderation commands separately.

## 16 · Verified ad and Linkvertise rewards

Both providers start disabled. Use only campaigns where your provider explicitly allows these rewards for your audience. Review age, region and consent requirements. Update the published policies to match your choices before switching anything on. Existing custom policies remain under your control.

For video ads create a Lootably placement with Offers API access and whole-number currency rewards. Configure the approved, pending and rejected conversion webhooks to POST to the same endpoint below. Use the placement's webhook secret of at least 16 characters. The backend checks the secret, type, placement, customer identifier and transaction ID. It uses the currency reward returned by the provider.

```text
https://cloud.example.com/rewards/lootably
```

For Linkvertise create an eligible link with Anti-Bypassing enabled. Set its final destination to the second address below. Substitute your exact Sysactyl hostname. Use a dedicated publisher setup because the verification response only confirms a code. Do not share this verification token with unrelated links.

```text
https://cloud.example.com/rewards/linkvertise
```

In the Sysactyl folder run sudoedit .env. Keep the installer settings, add only the providers you use and replace the examples. LINKVERTISE_URL is the public monetized link, separate from the destination above. Use the exact URL. Keep all API keys, tokens and webhook secrets private.

```text
LOOTABLY_PLACEMENT_ID=your-placement
LOOTABLY_API_KEY=your-private-offers-key
LOOTABLY_WEBHOOK_SECRET=your-private-webhook-secret
LINKVERTISE_URL=https://linkvertise.com/your-publisher/your-task
LINKVERTISE_TOKEN=your-private-anti-bypassing-token
```

```sh
sudo docker compose up -d --force-recreate app
```

In Compose the app trusts the last X-Forwarded-For entry. Keep port 3030 private, preserve Host and have your trusted HTTPS proxy overwrite the client IP header. With several upstream proxies, configure trusted sources at the edge first. Avoid logging the hash query parameter on the Linkvertise callback path.

Open /campaigns as owner. Check the displayed callback addresses. Enable each configured campaign, set Linkvertise credits and cooldown and set the combined daily limit. A configured badge checks for local settings only. Use provider-approved test procedures to verify a completion before opening access.

Customers choose Earn credits from Wallet. Load video ads sends the visitor IP, user agent and a random account identifier to Lootably to find single-step videos. Availability varies. A click or video timer cannot issue credit. Pending conversions wait for approval. Each approved transaction can be credited once.

For Linkvertise start a task from Earn credits, follow the link and return in the same signed-in browser within 30 minutes. The provider must add a valid hash to the return URL. Sysactyl checks the code with Linkvertise before accepting it. A code can be used once. If verification fails, restart the task instead of copying a return URL between accounts.

Check the wallet and Reward events at /conversions together. The daily cap resets at midnight UTC. Verified events that exceed the limit or belong to an inactive account go to Review. Release credits only after checking the account and limit. If a credited conversion is later rejected it becomes Disputed. Investigate it in the provider dashboard before making any manual balance adjustment. Turning off video offers blocks new loads. Existing authenticated conversion callbacks can still settle.

## 17 · Monitor live resources

Open Admin → Panel health as the owner. Allow three seconds for the first measurement and two measurements for the first network rate. No API key is required for this page. CPU is the Sysactyl process's CPU time, with one logical core at 100%. RAM is resident process memory. Network measures bytes per second received and sent on the panel's HTTP sockets. Storage totals the SQLite database, write-ahead log and shared memory files. These measurements cover the app only. The VPS can also have unrelated workloads.

Native servers collect measurements directly from Docker. Open Performance on an assigned server. The following steps are only for externally managed servers. Configure the exact HTTPS address of your remote panel under /hosting. Use an account that can view resources for the intended servers. Generate a dedicated Client API key for that account. Keep its permissions narrow and keep this key separate from the Application API and console keys.

On the VPS, edit the private .env file in your Sysactyl checkout. Replace the example values, omit the trailing slash and keep the file out of Git. Leave REMOTE_METRICS_BINDINGS empty for servers successfully provisioned by Sysactyl with the matching game panel and customer binding. For manual links, explicitly pair each local server ID with the eight-character identifier from the connected game server's URL. Confirm the customer and remote server match before granting access.

```dotenv
REMOTE_METRICS_URL=https://games.example.com
REMOTE_METRICS_KEY=replace-with-a-client-key
REMOTE_METRICS_BINDINGS=1=a1b2c3d4,2=b2c3d4e5
```

Recreate the app so it reads the changes. On a direct Node installation, set the environment variables for the service and restart it.

```bash
sudo docker compose up -d --force-recreate app
```

Open /monitors as owner or open Servers → an assigned server → Performance as the customer. Game readings come from the external Client API. Sysactyl refreshes at most once per server every 20 seconds while a graph is open. Multiple viewers share the same sample. Confirm CPU, memory and disk against the provider dashboard. Wait for another sample and compare the network rates during a transfer. If access is denied, check the Client key and account visibility. If disconnected, verify the origin, server state, identifier and binding. Never paste a key into a ticket.

Choose 1, 5, 15 or 60 minutes. Open any chart to inspect its latest readings. Hover, touch or use the arrow keys to read a point. Pause freezes the view. CSV exports the selected interval with UTC timestamps, percentages, bytes and bytes per second. History lasts up to an hour in memory and clears when the app restarts. Network counters need a new baseline after a reset. A gap means a measurement is missing. The service keeps up to 512 game histories and can evict an older history when full.

## 18 · Navigate the workspace

When enabled, Cloud opens your overview, resource limits, wallet, shop and support. The Sysactyl logo returns to Cloud. Check My requests for the history of server requests. Credit history and Orders have separate pages.

Open Servers for your game servers, network details, performance and players. An empty installation has no servers until the host approves or provisions a request. Native servers have a Console tab. External servers link to their existing provider.

Admin is for owners. Open Nodes to manage allocations inside a node. Deployment profiles, integration status, reward settings, verified reward events and account management each have their own page. Staff can use the support inbox. Customers can only view their own assigned game server graphs.

Use Find a page, Ctrl+K or Command+K to jump to an available page. On phones use the bottom tabs and the navigation menu. In Appearance choose a theme and dot pattern. Your device's reduced motion setting disables entry, scrolling and background animations.

## 19 · Deploy on a standalone VPS

A fresh installation runs Sysactyl Panel, the Sysactyl daemon and a private SQLite database. Docker runs the servers. Native hosting works independently. The panel hosts workloads locally and can pair additional protected nodes over a private network. Remote records stay inactive until you pair them. See OPERATIONS.md in the repository for setup, restricted access and credential rotation. Keep sign-ups and automatic customer approval off until you trust the people who will run code on this host.

Connect by SSH and run the GitHub bootstrap from chapter 3 without arguments. Select 1 for just the panel and daemon or 2 to add Cloud. Enter your hostname. When DNS is missing and Python 3 is installed, you can choose to create a DNS-only A record via Cloudflare. You supply the public IPv4 address and a token for Zone Read and DNS Edit for the selected zone. The prompt hides the token. It is never saved by Sysactyl. The helper asks for confirmation and leaves existing records intact. With any other provider, add an A record pointing to the VPS. Remove stale AAAA records if the host has no working IPv6. Do not use the Cloudflare HTTP proxy for ordinary game ports.

Allow TCP 80 and 443 in the VPS provider firewall. Caddy handles the certificate on a fresh host. If ports are occupied, use the proxy instructions in chapter 4. The installer sets up dedicated tenant firewall tables. Keep provider firewall rules and your existing web proxy under your control. Save the owner password shown at setup and change it after you sign in. If setup is interrupted after the account exists, resume from bash manage.sh and use chapter 13 if you lost the password.

Open Admin, Native daemon. Confirm the Docker connection, then open Nodes, Local VPS, Allocations. First launch on an empty database creates IPv4 slots 25565 through 25574 on all IPv4 interfaces, with the panel hostname as the display alias. Change aliases to a direct game hostname if necessary. Creating slots does not open ports. Grant only required inbound traffic at your provider. Edit capacities under the local node. Protected mode schedules up to 80% of RAM after reserving 1 GiB, and 40% of available disk after reserving the host margin. Set NATIVE_HOST, NATIVE_BIND and NATIVE_PORTS before the first launch to override initial ports. Subsequent changes belong in Nodes.

Open Servers and choose Request server. Pick Node.js service with 1 GiB RAM and 1 GiB disk for a quick test. An owner request goes straight into the worker. Customer requests wait for Server queue approval unless you turn on automatic approval. The worker reserves capacity and one or more free ports, then prepares the container. Upload-based profiles wait for files and a manual start. If it needs capacity, add a port or adjust the node. If Docker fails, fix the problem and choose Retry in Server queue. Reload the server overview to see its status. Ready means the container exists. Open Console to check the running process. Type status to test the Node starter. Visit its assigned address using HTTP to see Server online.

Node.js 24 and Python 3.12 include small HTTP starters. Replace the entry file in Files and restart. Use the PORT environment variable. Java 21 custom JAR deployments stay stopped until you upload the JAR shown on Startup. For Paper, select the version, review the Minecraft EULA yourself and accept it only if you agree. The installer checks the Paper build digest before writing server.jar. Minecraft also needs external downloads on its first launch. Check the console for completion and use chapter 15 for the optional live player plugin. The daemon sends reviewed commands directly to native server input.

When you request a Minecraft server or click Start or Restart, check the server name, open the Minecraft EULA link and read it. If you agree, tick the empty box and press the action button. Cancel or press Escape to leave the server alone. Each action asks again, even for an owner. Approving or retrying a Minecraft deployment also requires confirmation. Stopping stays available without acceptance. Recovery after a crash or host restart follows the existing restart policy.

For an unlabelled Java profile, select My JAR runs a Minecraft server before submitting the request. When creating a custom JAR template or external Minecraft provisioning plan, enable its Minecraft option. Sysactyl can ask on requests it handles. An external panel controls its own console.

For a new Bedrock deployment, allow TCP and UDP on the same assigned port. Use the reachable public IPv4 address as the allocation alias if the host is behind NAT. Older UDP-only servers retain their original configuration. Read OPERATIONS.md before moving an existing world.

Open Admin → Server eggs for 64 bundled profiles grouped by nest. Search by name, view required protocols and minimum resources, set limits and enable or disable individual entries. Download a Sysactyl JSON profile from any egg detail page. Under Servers → Request server, filter by game, bot, runtime or setup method. Verify UDP as well as TCP allocations. See EGGS.md for the full list. Create or disable native templates with a fixed runtime, CPU percentage, entry file, internal TCP port and restart policy. Existing deployments keep their original settings. This release does not import third-party egg scripts or accept arbitrary Docker images. Performance reads container CPU, RAM, traffic and data volume size while viewed. Allow two readings for network rates. Stopped containers report zero CPU and RAM.

The Files page supports folders, text edits up to 1 MiB, uploads and downloads up to 16 MiB, rename and delete. An existing name blocks accidental upload replacement. To transfer larger files, open SFTP and paste only an Ed25519 public key. Use the displayed host, temporary TCP port, username player and your local private key. Check the host fingerprint. Allow the temporary port only from your own IP at the provider. Close SFTP when done. It expires after 30 minutes.

Stop the game and close SFTP before taking or restoring one of the three local snapshots. Restore replaces current files. Make an off-host copy using SFTP first. The panel database backup does not include game data or snapshots. Permanent removal in Admin requires typing DELETE followed by a space and the server number. This destroys game data and snapshots and only then releases the port and customer quota.

On a server's API page, the assigned customer can generate a 30-day token. The next token replaces the old one. Use HTTPS with a Bearer token and application/json. POST an empty JSON object to /api/native/1/metrics after replacing 1 with your server ID. For Minecraft, a token can call metrics and stop. Start and restart from Console to confirm the EULA. Other servers also support start and restart with the token. Revoke it when done. Do not include it in screenshots or client-side JavaScript.

Protected mode gives each server separate fixed-size data and backup filesystems. A 10 GiB plan reserves 20 GiB on the VPS. Filesystem metadata reduces usable space. Up to three snapshots share the backup volume. Leave room for both versions when restoring. The installer checks that the kernel refuses an allocation over the limit. Older or private installations still use periodic measurements. Never expose those volumes to untrusted customers.

The root host service manages Docker and a dedicated nftables table. Containers share the host kernel. Tenant connections to local services and private networks are restricted. Outbound public HTTP, HTTPS and selected DNS are permitted. Verify that each workload works under this policy. Use separate machines for workloads needing stronger isolation.

Run bash manage.sh verify before approving customer deployments. Check firewall rules, off-host recovery, external monitoring and abuse controls separately. See SECURITY.md in the repository. No independent audit has been completed.

### Preparing a Minecraft upload

For a compatibility check, use an ordinary account in a clean Linux checkout, separate from the panel and its secrets. You need Python 3.10 or newer. CraftBukkit additionally needs a JDK 17 installation and Git. Review the applicable upstream terms and the [tested versions](MINECRAFT-TESTS.md) first.

```bash
mkdir -m 700 "$HOME/sysactyl-builds"
python3 tools/minecraft_build.py folia "$HOME/sysactyl-builds"
```

1. Choose `folia`, `leaf`, `pufferfish`, `sponge`, `arclight` or `craftbukkit`. The tool checks the pinned download and writes the expected name into an existing directory. For CraftBukkit the pinned download is BuildTools. It compiles a private copy locally. Keep generated JARs private. A changed publisher checksum or an existing output file stops the tool.
2. Request the matching egg. The lab used 4 GiB RAM and 5 GiB disk per deployment. Budget more for active worlds, players and mods. Use SFTP to transfer the JAR to the root of the stopped server. Check the filename under Startup and close SFTP.
3. Start from Console and read the agreement. Wait for the ready message, then send `list`. Join from a licensed client over your actual game address. Check `list` again, make a world change, leave and restart. Reconnect and verify the change. Always keep account verification enabled on a publicly accessible game.
4. Stop the server, snapshot it and test restoration on an isolated copy. Confirm current upstream support and security updates before rollout. The tool reproduces the tested versions. It does not track upstream updates.

Mohist is retired and disabled on fresh installs. The compatibility lab tests it on an isolated machine. Review the setting under Admin → Server eggs when upgrading an existing installation.

## 20 · Choose Cloud and upgrade safely

Installer option 1 gives you Servers, Console, Files, Backups, performance, tickets and Admin. Store and reward routes are disabled. Option 2 includes the credit economy, store, cart and Cloud dashboard. Selecting Cloud does not activate publisher accounts. Chapters 6 and 16 explain the optional rewards setup.

From the checkout, use one of these commands to change the Cloud preference. The app container restarts. Existing balances, orders and game files are kept. Resolve pending ad campaigns before disabling Cloud, because reward callbacks are blocked while it is off.

```bash
bash manage.sh cloud-on
bash manage.sh cloud-off
```

A 0.6 native node keeps its original storage after an update. To move a stock layout to protected hosting, take a complete independent backup and follow the offline migration steps in OPERATIONS.md. For custom layouts use a fresh VPS and the transfer steps in SECURITY.md. Do not point the new agent at an old data directory.

Upgrading from 0.5 preserves the existing installation and leaves its Cloud enabled. First back up .env and your data separately. Run the update and review its changes, then enable the local daemon if you want it to manage new servers. The extra service receives the local Docker socket. Existing external links keep using their original provider. There is no automatic import of external game files.

```bash
cd /var/www/sysactyl
bash manage.sh update
bash manage.sh native
```

If you already have nodes or active servers, create a local node with its own unused allocations and select that node under Admin, Native daemon. Do not reuse live external ports. For migrations, stop the old server, keep a backup, transfer the files to a compatible stopped native deployment, and verify the new process and game connection before changing any public address or retiring the old server.
