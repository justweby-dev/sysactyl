# Sysactyl server eggs

Choose **Servers → Request server**. Search the game, select the node and review the minimum RAM, storage and protocols. An owner can use **Admin → Server eggs** to enable an egg, set its bandwidth limit and open a request with the egg selected.

The 64 bundled profiles include 13 automatic setups and 51 upload-based profiles. Four profiles start disabled, including Mohist. Existing hosts retain their own template settings. The minimums are provisioning limits, not performance estimates. Plan for additional disk and memory as worlds grow. Each protected server reserves a second disk of the same size for snapshots.

**Auto** means the daemon starts the container after creating its files. Downloads can continue during first boot. Check the console for the game's ready message. **Upload** means the server stays stopped. Use Files or SFTP for the required assets, preserve Linux executable permissions and start it from Console. You are responsible for applicable licenses. No vendor credentials or commercial game binaries are included.

Each comma-separated port entry consumes another consecutive IPv4 allocation on the same IP. TCP + UDP uses both protocols on one port. Open only the required game ports at your provider. See **Network** for the actual public and container values. Protected egress restrictions can affect Steam or other services using additional ports. Test external connectivity before offering a game. Some Linux server builds require x86-64 or specific shared libraries.

**Default** marks the 14 standard game profiles. Each detail page exports a Sysactyl JSON file describing the reviewed launch configuration and resource requirements. External shell installers are excluded. See [third-party notices](THIRD-PARTY-NOTICES.md).

## Test coverage

The [release report](AUDIT.md#all-64-catalog-profiles) describes each test type. Browse the [latest runs](https://github.com/justweby-dev/sysactyl/actions/workflows/verify.yml) for the **Sysactyl-Egg-Checks** artifact with profile IDs, coverage and image identifiers. The regular suite stops at consent. See the separate [Minecraft run](MINECRAFT-TESTS.md) for game launches and which server files were used. Use licensed files to validate a game before enabling it for customers.

## Applications

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Node.js service | Auto | 1 / 1 | TCP | HTTP starter in index.js using PORT. |
| Python service | Auto | 1 / 1 | TCP | HTTP starter in app.py using PORT. |
| Linux binary · Go or Rust · Disabled | Upload | 1 / 1 | TCP | Supply a compatible executable named server via SFTP. It must listen on PORT. |

## Arena

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Teeworlds | Upload | 1 / 1 | UDP | Upload teeworlds_srv, maps, data and server.cfg with sv_port 8303. Give the executable run permission. |

## Audio services

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Lavalink 4 | Upload | 1 / 1 | TCP | Upload Lavalink.jar and application.yml. Set a unique password and listen on TCP 2333. |

## Bots & workers

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Node.js 22 · bot | Upload | 1 / 1 | TCP | Upload bot.js and bundled dependencies. Put your credentials in a private file outside public web folders. |
| Node.js 24 · bot | Upload | 1 / 1 | TCP | Upload bot.js and bundled dependencies. Put your credentials in a private file outside public web folders. |
| Python 3.11 · bot | Upload | 1 / 1 | TCP | Upload bot.py with vendored dependencies. Keep all bot tokens private. |
| Python 3.12 · bot | Upload | 1 / 1 | TCP | Upload bot.py with vendored dependencies. Keep all bot tokens private. |
| Python 3.13 · bot | Upload | 1 / 1 | TCP | Upload bot.py with vendored dependencies. Keep all bot tokens private. |
| Bun · TypeScript | Upload | 1 / 1 | TCP | Upload main.ts and dependencies. Listen on PORT. |
| Node.js 24 · TypeScript | Upload | 1 / 1 | TCP | Upload a main.ts entry using erasable types and bundled dependencies. |

## Java

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Custom JAR | Upload | 1 / 1 | TCP | Upload server.jar compiled for a Java 21 runtime. |
| Java 8 · custom JAR | Upload | 1 / 1 | TCP | Upload server.jar for Java 8 and configure TCP 25565. |
| Java 11 · custom JAR | Upload | 1 / 1 | TCP | Upload server.jar for Java 11 and configure TCP 25565. |
| Java 17 · custom JAR | Upload | 1 / 1 | TCP | Upload server.jar for Java 17 and configure TCP 25565. |
| Java 25 · custom JAR | Upload | 1 / 1 | TCP | Upload server.jar for Java 25 and configure TCP 25565. |

## Minecraft

Every user sees the [Minecraft EULA](https://www.minecraft.net/en-us/eula) prompt on request, approval, deployment retry, manual Start and manual Restart. Mark custom Java uploads that run Minecraft. Use SFTP for large JAR files.

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Paper 1.21.4 · Default | Auto | 2 / 1 | TCP | Downloads a stable Paper build and checks its SHA-256 digest. |
| Forge Minecraft · Default | Auto | 2 / 3 | TCP | Downloads Forge Minecraft 1.20.1 at first start. Read the Minecraft EULA. |
| Sponge (SpongeVanilla) · Default | Upload | 3 / 3 | TCP | Upload the Java 21 SpongeVanilla universal JAR as server.jar and configure TCP 25565. |
| Vanilla Minecraft · Default | Auto | 2 / 3 | TCP | Downloads Vanilla Minecraft 1.21.4 at first start. Read the Minecraft EULA. |
| Purpur | Auto | 2 / 3 | TCP | Downloads Purpur 1.21.4 at first start. Read the Minecraft EULA. |
| Fabric | Auto | 2 / 3 | TCP | Downloads Fabric 1.21.4 at first start. Read the Minecraft EULA. |
| NeoForge | Auto | 2 / 3 | TCP | Downloads NeoForge 1.21.4 at first start. Read the Minecraft EULA. |
| Spigot | Auto | 2 / 3 | TCP | Downloads Spigot 1.20.4 at first start. Read the Minecraft EULA. |
| Quilt | Auto | 2 / 3 | TCP | Downloads Quilt 1.20.1 at first start. Read the Minecraft EULA. |
| Folia | Upload | 3 / 3 | TCP | Upload folia.jar for Java 21 and configure TCP 25565. |
| Pufferfish | Upload | 3 / 3 | TCP | Upload pufferfish.jar for Java 21 and configure TCP 25565. |
| Leaf | Upload | 3 / 3 | TCP | Upload leaf.jar for Java 21 and configure TCP 25565. |
| Mohist · Disabled | Upload | 3 / 4 | TCP | Retired upstream. Keep disabled on public hosts. The isolated test used mohist.jar on Java 17. |
| Arclight | Upload | 3 / 4 | TCP | Upload arclight.jar for Java 17 and configure TCP 25565. |
| CraftBukkit | Upload | 3 / 3 | TCP | Upload craftbukkit.jar for Java 17 and configure TCP 25565. |
| Minecraft Bedrock · NetherNet | Auto | 2 / 4 | TCP + UDP | Allow both protocols on one assigned port. For NAT use the reachable IPv4 address as the allocation alias. See [migration steps](OPERATIONS.md#upgrading-minecraft-hosts-to-101). |

See [Preparing an upload](GUIDE.md#preparing-a-minecraft-upload) for the build tool and SFTP steps. The [game report](MINECRAFT-TESTS.md) lists the exact builds and resources tested.

## Minecraft proxies

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Bungeecord · Default | Upload | 1 / 1 | TCP | Upload bungeecord.jar for Java 21 and configure TCP 25577. |
| Velocity | Upload | 1 / 1 | TCP | Upload velocity.jar for Java 21 and configure TCP 25577. |
| Waterfall | Upload | 1 / 1 | TCP | Upload waterfall.jar for Java 21 and configure TCP 25577. |
| FlameCord | Upload | 1 / 1 | TCP | Upload flamecord.jar for Java 21 and configure TCP 25577. |
| Geyser Standalone | Upload | 1 / 1 | UDP | Upload geyser.jar for Java 21 and configure TCP 19132. |

## Roleplay

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| FiveM · Linux | Upload | 4 / 12 | TCP + UDP | Upload Linux artifacts with permissions preserved, resources and a private server.cfg containing your Cfx.re key and TCP/UDP endpoints on 30120. Keep credentials out of startup arguments. |

## Rust

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Rust · Default | Upload | 6 / 12 | UDP, UDP | Upload the Linux Rust dedicated server directory. Reserve two UDP allocations. RCON stays private. |

## Sandbox

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Minetest · Luanti | Upload | 2 / 4 | UDP | Install Minetest Game in .minetest/games/minetest and upload minetest.conf. The selected runtime provides the server command. |
| Vintage Story | Upload | 4 / 8 | TCP | Upload a licensed Linux release compatible with .NET 10. Mark VintagestoryServer executable. Server state is kept in state/. |

## Simulation

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Factorio | Upload | 2 / 5 | UDP | Upload the Linux headless build, make bin/x64/factorio executable and provide a matching save at saves/world.zip. |
| Mindustry | Upload | 1 / 2 | TCP + UDP | Upload the server JAR. Set the in-game port to 6567 and use host in Console to launch a map. |
| OpenTTD | Upload | 1 / 2 | TCP + UDP | Upload an executable Linux dedicated build, base graphics and openttd.cfg. Configure a server password before opening access. |

## Source Engine

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Ark: Survival Evolved · Default | Upload | 6 / 30 | UDP, UDP, UDP | Upload ARK dedicated server files. Needs adjacent game ports and a query port. |
| Counter-Strike: Global Offensive · Default | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder csgo, initial map de_dust2. Configure any required token privately in game files. |
| Custom Source Engine Game · Default | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder custom, initial map start. Configure any required token privately in game files. |
| Garrys Mod · Default | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder garrysmod, initial map gm_flatgrass. Configure any required token privately in game files. |
| Insurgency · Default | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder insurgency, initial map sinjar. Configure any required token privately in game files. |
| Team Fortress 2 · Default | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder tf, initial map cp_dustbowl. Configure any required token privately in game files. |
| Counter-Strike: Source | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder cstrike, initial map de_dust2. Configure any required token privately in game files. |
| Day of Defeat: Source | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder dod, initial map dod_anzio. Configure any required token privately in game files. |
| Half-Life 2 Deathmatch | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder hl2mp, initial map dm_lockdown. Configure any required token privately in game files. |
| Left 4 Dead 2 | Upload | 2 / 12 | TCP + UDP | Upload the Linux dedicated server files via SFTP and make srcds_run executable. Game folder left4dead2, initial map c1m1_hotel. Configure any required token privately in game files. |

## Survival

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Palworld | Upload | 16 / 32 | UDP | Upload the Linux dedicated server with executable permissions. Configure PalWorldSettings.ini in Pal/Saved/Config/LinuxServer. Check Steam connectivity on the worker. |
| 7 Days to Die | Upload | 8 / 24 | TCP + UDP, UDP, UDP, UDP | Provide the executable Linux dedicated server and serverconfig.xml. Reserve four consecutive ports. Check Steam connectivity before enabling public registration. |

## Terraria

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Terraria Vanilla | Upload | 2 / 3 | TCP | Upload the Linux Terraria server files. Make TerrariaServer.bin.x86_64 executable. Creates a small world if world.wld is absent. |
| Terraria · TShock | Upload | 2 / 4 | TCP | Upload a Linux TShock release built for .NET 6. Mark TShock.Server executable and complete in-game setup. |

## Voice Servers

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Mumble Server · Default | Auto | 1 / 1 | TCP + UDP | Generates a server configuration. Set your access policy before sharing. |
| Teamspeak3 Server · Default | Upload | 1 / 1 | UDP, TCP | Upload Linux TeamSpeak 3 files and complete the vendor license process. Needs one UDP and one TCP port. |

## Web services

| Egg | Setup | RAM / disk (GiB) | Allocations | First start |
| --- | --- | --- | --- | --- |
| Static website | Auto | 1 / 1 | TCP | Serves the public folder over HTTP. Add HTTPS with a separate proxy. Use for previews. |
| PHP 8.3 · preview · Disabled | Upload | 1 / 1 | TCP | Upload public/index.php for a private development preview. The built-in PHP server is for testing only. |
| PHP 8.4 · preview · Disabled | Upload | 1 / 1 | TCP | Upload public/index.php for a private development preview. The built-in PHP server is for testing only. |

## Implementation references

- [Sysactyl catalog](native/catalog.json) and [native launcher](native/agent.py)
- [Java container settings](https://docker-minecraft-server.readthedocs.io/en/latest/) and [Bedrock transport](https://github.com/itzg/docker-minecraft-bedrock-server#nethernet)
- [Other Linux game startup references](https://github.com/pelican-eggs/games-standalone) and [Steam dedicated server references](https://github.com/pelican-eggs/games-steamcmd)

The suite validates every catalog command and protocol mapping. Docker smoke tests cover the Node.js service and static website. They do not boot every licensed game or verify every third-party image tag.
