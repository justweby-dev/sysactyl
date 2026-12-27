# Sysactyl Community

A self-hosted alpha for small hosting communities. It has a shared SQLite database and three account roles. It includes no live credentials, tracking, ad network or paid dependency.

## Install on a VPS

Read the [step-by-step guide](GUIDE.md). Use a Linux VPS with Git, Docker Engine and Docker Compose v2. On supported Ubuntu systems the installer can offer missing Docker packages through apt. Point the DNS record at this VPS and make TCP 80 and 443 reachable. Review the script before running it. Replace cloud.example.com with a hostname you control.

```sh
git clone https://github.com/justweby-dev/sysactyl.git && cd sysactyl && sudo bash install.sh cloud.example.com
```

Use --proxy after the hostname if you already run an HTTPS reverse proxy. This publishes the app to 127.0.0.1:3030 and skips the bundled Caddy service. See the [proxy example](GUIDE.md#04--if-nginx-or-caddy-already-serves-other-websites). If using the ZIP, enter the extracted folder and run just the installer part.

On a fresh installation the setup command shows a random owner password once. Change it in Account. Open /guide for the full guide and /policies for the owner editor. After HTTPS is working the /install.sh route serves [get.sh](get.sh), a short GitHub bootstrap that takes each new operator's own domain. Keep .env private. Never commit customer records, keys or backups.

## What changed in 0.3

- **Players** opens from every Ready server. Import a Java player snapshot, search, review history, manage bans and allowlists, change game modes or send a private message. Verify commands manually or configure the optional Pterodactyl Client API bridge with explicit bindings in [the guide](GUIDE.md). Online status, ping and duration are manual snapshots.
- **Policy editor** gives owners separate drafts, previews, publication dates and one previous version for [hosting terms](policies/terms.md), [hosting privacy](policies/privacy.md), [refunds](policies/refunds.md), [panel terms](policies/panel-terms.md) and [panel privacy](policies/panel-privacy.md). Public routes are /legal/terms, /legal/privacy, /legal/refunds, /legal/panel-terms and /legal/panel-privacy. Templates are visible by default and labeled for review. Adapt them to your practices and jurisdiction before welcoming customers.
- **Guide** includes 13 searchable public chapters for owners and customers. Visit /guide without a login.

## Start locally

Use Node.js 24. Extract the ZIP, open a terminal in the `sysactyl-community` folder and run

```sh
node server.mjs
```

Visit http://127.0.0.1:3030 in the same machine's browser. The first launch prints the username `owner` and a randomly generated password in your terminal. Change that password under **Account**. Keep your terminal private. If you run the server again it reuses the same database. There are no npm packages to install.

## Test on your VPS from Windows

Use a regular Linux account with Node 24 and unzip installed. From the folder on Windows containing the ZIP, replace the example login with yours in both commands.

```powershell
scp Sysactyl-Community.zip youruser@your-vps:~/
ssh -L 3030:127.0.0.1:3030 youruser@your-vps
```

Then run this on your VPS for a first install.

```sh
unzip Sysactyl-Community.zip && cd sysactyl-community && node server.mjs
```

Keep the SSH window open, then open http://127.0.0.1:3030 in Windows. The tunnel sends your browser connection to the panel on your VPS. Stop with Ctrl+C. For a later launch, use `cd ~/sysactyl-community && node server.mjs`.

## Try the workflow

1. Open **Cloud manager → Users & credits → New user**. Create one customer and one staff member. Send initial passwords privately and have each user change theirs. Alternatively, enable self-registration under **Workspace**. It starts off.
2. Open a customer's **Manage** page. Add credits as a bonus, deduct them or set the balance to an exact amount. The reason appears in the customer's wallet. You can edit resource limits, reset passwords, change a role or suspend access. Suspending access here leaves external servers running.
3. **Prices & rewards** sets the sign-up bonus, daily reward, and prices for server slots, RAM and storage. **Vouchers** creates limited codes. Each account can redeem a code once. Daily rewards reset at midnight UTC. Credits are internal units with no cash value.
4. Sign in as the customer in another browser profile. Open **Wallet**, claim a reward, then use **Store → Cart → Confirm purchase**. Orders increase account limits. The order list and credit ledger show the purchase. No real payments are processed.
5. Open **Request server**. A request reserves one slot, memory and disk. Customers see their position under **Servers**. The owner can pause new requests in **Free plan & uptime**, select resource defaults for new accounts and enter an uptime label. This label describes your schedule. Configure actual start and stop times on the host.
6. To fulfill a request, provision its server separately, give that customer permission on Pterodactyl, and set the HTTPS panel origin under **Free plan & uptime**. Use **Server queue → Link server** with the eight-character ID after `/server/` in that server's URL. **Servers → Open server → Open console** opens Pterodactyl with its own login. Declining or retiring a request returns its reserved quota. Retirement removes the link only. Manage the real server separately.
7. From **Servers → Get support**, submit a ticket. In the staff session use **Support inbox** to assign it, change priority, reply or save an internal note. Return to the customer session and refresh to see the reply. Staff notes stay in staff views. **Ticket settings** controls new tickets, reopening and the open ticket limit.
8. The duck logo returns to the dashboard. On a phone use the bottom tabs and the top-left menu.

## Nodes and themes in 0.2

- Owners can open **Nodes → New node** and enter a location, hostname, daemon and SFTP ports, and capacity. Each node has its own **Overview**, **Settings**, **Configuration**, **Allocations** and **Servers** pages. The overview uses your saved inventory to calculate reservations. Available means you have not marked the node for maintenance.
- Select a node before opening **Allocations**. Add a single IP and ports such as `25565, 25570-25575`. IPv4 and IPv6 are supported. Each batch can include 512 ports. A node holds up to 4,096 records. Optional aliases appear on the customer's server page. The form rejects an entire batch when any entry conflicts.
- Open a free row and select a server already marked Ready in **Server queue**. Linking a port reserves that server's resources on the selected node. A server can hold several ports on one node. Release its ports before moving it. Retiring the server link releases its ports. Only empty nodes can be removed.
- The owner manages inventory here. Actual IP bindings, SFTP and daemon configuration, maintenance windows and firewall rules still belong to the host. Keep the records aligned with your hosting panel. No Wings credentials are needed.
- Go to **Account → Appearance** and choose Ember, Iris, Lagoon, Sky, Sakura or Frost. Pick a solid background, fine dots or bold dots. Choose **Save appearance** to apply the preference to your account across browsers.
- For an upgrade, stop the old process and back up the data directory. Extract the new files into a clean folder, keep the same DATA_DIR or copy the stopped data directory into the new folder, then restart the app. It adds the inventory and preference tables automatically. Your existing accounts, tickets and credits stay in the database.

## Run behind HTTPS

For a native deployment without Docker use one Node process and a persistent directory on a single VPS. The application listens on 127.0.0.1. Keep port 3030 private. For a shared pilot, configure a reverse proxy that terminates HTTPS, preserves the Host header, and forwards to 127.0.0.1:3030. Set PUBLIC_URL to the exact HTTPS origin visitors use. A different origin will cause form submissions to fail.

For an existing Caddy installation with DNS pointing at the VPS, an example site block is

```caddyfile
cloud.example.com {
    reverse_proxy 127.0.0.1:3030
}
```

Launch as an unprivileged user after replacing the example domain.

```sh
PUBLIC_URL=https://cloud.example.com node server.mjs
```

For a persistent Linux service, see `sysactyl.service.example`. Adjust the account, paths, Node binary and domain first. Launch once in a private terminal as the service user with the same DATA_DIR by running `node server.mjs setup`. This creates the first password outside the service log. If the database already has an owner, setup leaves it unchanged. Keep the data directory private and writable by the service user.

## Operations and limits

- Test with `node --test test.mjs`. The test creates a separate temporary database, signs in four accounts and covers tickets, permissions, adjustments, rewards, orders, reservations and console links.
- DATA_DIR defaults to the data folder beside server.mjs. PORT defaults to 3030. To change ports set PORT and update the tunnel or proxy. To back up, stop the app, copy the entire data folder including any SQLite side files to private storage, and restart. Test restoring a copy before relying on it.
- For owner recovery stop the app, run `node server.mjs reset-owner` privately as the same service account with the same DATA_DIR, then restart. This invalidates the owner's sessions. Sign in and change the printed password.
- This is an early release. Use a small group first. Review access controls, retention, backups, registration abuse and request limits before open registration. It has no email verification, automated game provisioning, live Wings connection, ad verification, Linkvertise integration or enforced uptime schedule. Do not use credits for real money.
- Only the separate design preview has simulated infrastructure features. The alpha implements the workflows listed above. They have separate data.
- For distribution, share the clean source archive. Exclude data, logs, environment files and credentials. This repository uses the MIT license in LICENSE. The included fonts retain their notices in FONT-LICENSES.txt. GitHub's guide is at https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository

