# Sysactyl Community guide

Sysactyl Community 0.3 alpha is a self-hosted account, credit, ticket and server management panel. It uses one Node.js 24 service and SQLite. You need a separate game host to run real servers. The project code is free under the MIT license. Hosting, domain registration, bandwidth and external services may cost money.

## 01 · Connect to the VPS

Open Command Prompt or PowerShell on Windows. Use the SSH username and IP issued by your VPS provider. Compare the server fingerprint with the provider's console before accepting a first connection.

```powershell
ssh youruser@your-vps-ip
```

Run the remaining Linux commands inside the VPS session. Use a Linux account with sudo and Git. A fresh Ubuntu VPS with Docker Engine and Docker Compose v2 is the simplest path. If Git is missing on Ubuntu, install it first.

```sh
sudo apt-get update && sudo apt-get install -y git curl
docker compose version
```

If Docker or Compose is missing, the installer offers available apt packages. If your release lacks Compose v2, follow Docker's official installation instructions and retry. Do not install a competing Docker distribution on an existing production host.

## 02 · Point a domain at the VPS

Choose a hostname you control, for example cloud.example.com. In DNS add an A record named cloud with your public VPS IPv4 address. Add AAAA only if IPv6 reaches this VPS. With Cloudflare, use DNS only for initial testing. Keep SSH access available. In default mode TCP ports 80 and 443 must reach Caddy. Keep 3030 private. Check DNS on the VPS and compare the address with your provider.

```sh
getent ahosts cloud.example.com
sudo ss -ltn
```

The project owner's example uses the DNS zone swyve.lol with record name getsysactyl. Other hosts must use their own name. Do not point an existing service at a new VPS unless you intend to move it.

## 03 · Install from GitHub

Replace cloud.example.com with your hostname. Run once in a directory with no existing sysactyl folder. Review install.sh before running it with elevated privileges. The installer prints the target origin, checks its files and creates a private .env. It builds the panel container, initializes the database and starts the services. The installer does not edit DNS.

```sh
git clone https://github.com/justweby-dev/sysactyl.git && cd sysactyl && sudo bash install.sh cloud.example.com
```

For the project owner, the first installation command is below.

```sh
git clone https://github.com/justweby-dev/sysactyl.git && cd sysactyl && sudo bash install.sh getsysactyl.swyve.lol
```

Use only one command. To inspect the configuration before installing, run bash install.sh cloud.example.com --check inside a checkout. A check does not validate DNS, Docker or TLS. If the clone succeeded and a later step failed, enter the existing checkout and rerun only the installer. Existing volumes and the owner account are reused. The standard Compose project name is sysactyl. Use one instance per VPS with this configuration.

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
}
```

Check syntax before reloading. If you already have Caddy, use the site block in the README instead.

```sh
sudo nginx -t && sudo systemctl reload nginx
```

## 05 · Verify and sign in

Keep the first setup output private. Save the generated password. Visit the exact HTTPS hostname, sign in as owner and change the password under Account. Public sign-up starts disabled. Check the login page and the public installer route before sharing the hostname.

```sh
sudo docker compose ps
curl -fsSL https://cloud.example.com/install.sh | head -n 5
```

Only after the project owner's DNS and HTTPS are working can others use this second installation path. The hostname at the end belongs to the new operator. The downloaded script clones the main branch. Inspect it before running it. A GitHub clone works independently of that domain.

```sh
curl -fsSL https://getsysactyl.swyve.lol/install.sh -o sysactyl-install.sh
less sysactyl-install.sh
bash sysactyl-install.sh cloud.example.com
```

## 06 · Set up the community

Set the brand and announcement in Workspace. Review registration before opening it. Use Users & credits to create a customer and a staff account. For a trial, give the customer 500 credits with a clear reason. Under Prices & rewards set the daily award, sign-up amount and prices. Use Vouchers for a limited code.

Log in as the customer in a second browser profile. Claim the daily reward in Wallet, then use Store, Cart, Confirm purchase and Orders. Buying a slot raises the account limit. Check the credit ledger and remaining capacity. There is no cash checkout, ad verification or Linkvertise payout in this version.

## 07 · Nodes, allocations and server requests

Under Free plan & uptime set default quotas, the queue switch, the displayed uptime description and the external Pterodactyl HTTPS origin. The uptime field describes your plan. Enforce runtime separately on the host.

Create a node in Nodes. Save its location, hostname, ports and capacities. Open the individual node's Allocations page. Add an IP you control and an available port or range. Example ports are 25565 and 25570-25575. This inventory does not bind ports or configure Wings. Verify the real allocation on the game host.

As the customer choose Servers and Request server. Enter the name, game, RAM and storage. As owner review Server queue. Provision the game server on Pterodactyl and grant the customer appropriate access there. Link its eight-character server ID from the console URL. Once Ready, assign its allocation under the selected node. The customer can then open their external console from Servers.

## 08 · Players and moderation

Choose Servers, a Ready server, Players and Update roster. Enter Java player names separated by commas or paste the names from the list command. Type NONE for an empty roster. To include metrics use one player per line. A snapshot is manual. Refresh it when players join or leave.

```text
Alex | 36 | 48 | Overworld | survival
Sam | 81 | 12 | The Nether | creative
```

Fields are name, ping in milliseconds, minutes online, world and game mode. The snapshot replaces online status. Importing an active player clears that profile's local ban flag. It does not unban them in Minecraft. To manage an offline user, add an offline profile.

Use search, click Manage and review a whisper, kick, ban, pardon, allowlist change or game mode change. Whispers need text. Kicks and bans need a reason. Check the target and command. By default, run it yourself in the external console, verify the result, then select Mark applied. Cancel a wrong command. History keeps up to 100 entries per server. Whisper content is hidden in history. Pending commands are stored in the database until closed. Do not send secrets.

## 09 · Optional console connection

Keep manual mode unless you have verified the game server is Minecraft Java. Create a dedicated Pterodactyl client credential with only the necessary server access and command permission. Never use an application admin key. On the VPS edit the private .env file with sudoedit .env. Keep DOMAIN and COMPOSE_PROFILES. Add the three settings shown below with your own values.

```text
PTERO_PLAYER_URL=https://panel.example.com
PTERO_PLAYER_BINDINGS=1=a1b2c3d4,2=b2c3d4e5
PTERO_PLAYER_KEY=replace-with-a-restricted-client-key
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

In the installation folder run this backup sequence while the application is stopped. It copies the entire SQLite directory from the named volume. Store this archive and a separate protected copy of .env off the VPS. Never publish either file. If a backup fails, start the app again before investigating. Verify a backup in an isolated test instance before relying on it.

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
git pull --ff-only
sudo docker compose up -d --build
sudo docker compose ps
```

For a lost owner password, run the following privately. Existing owner sessions are invalidated. Sign in with the new password and change it in Account.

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
