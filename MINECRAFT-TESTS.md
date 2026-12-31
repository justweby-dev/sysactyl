# Sysactyl 1.0.2 · Minecraft acceptance results

**16 server profiles ran on disposable protected hosts.** The seven upload profiles used their named implementations. Each accepted an automated Minecraft client that entered the world and received terrain. The other nine used their own installers and passed server lifecycle checks.

These tests ran on the release candidates linked below. Each VM exposed its game only on loopback. No human players, Microsoft credentials, public game addresses or customer data were used.

## Seven uploaded builds

Each test checked the SSH host fingerprint, uploaded the actual server through SFTP and closed the transfer session. An offline test identity was enabled only inside the isolated lab. The client had to spawn, read a block, appear in the server's player count and console list, disconnect and return the count to zero. Each server then restarted with online mode restored. Real account authentication still needs a licensed client.

| Uploaded implementation | Client version | RAM sample (MiB) | Evidence |
| --- | --- | ---: | --- |
| SpongeVanilla 1.21.4-14.0.0 | 1.21.4 | 1004 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977983389) |
| Folia 1.21.11 build 14 | 1.21.11 | 1128 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977983223) |
| Leaf 1.21.11 build 188 | 1.21.11 | 1252 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963537125/job/163981964859) |
| Pufferfish 1.21.10 build 39 | 1.21.9 | 1059 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977983253) |
| CraftBukkit 1.20.4 via BuildTools | 1.20.4 | 1397 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963371068/job/163981419606) |
| Arclight Forge 1.20.1 Trials 1.0.6 | 1.20.1 | 1413 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977983124) |
| Mohist 1.20.1 build 1060 | 1.20.1 | 1969 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977983282) |

The client library selects a compatible protocol version. Pufferfish reported 1.21.10 and the client identified its compatible protocol as 1.21.9.

**Concurrent play.** Eight headless clients stayed together on a private Leaf world for 121 seconds after joining. All nine checks, spaced 15 seconds apart, returned eight online players. The largest sampled RAM reading was 1322 MiB. All eight left and the count returned to zero. The clients checked nearby blocks and turned in place in a flat, peaceful world. This does not measure exploration, combat, modded play, regional latency or maximum player count.

**CraftBukkit persistence.** In an [earlier test](https://github.com/justweby-dev/sysactyl/actions/runs/52962339223/job/163977982964) the server lost its first world save on shutdown. The corrected worker requests an in-game stop before enforcing a manual Docker stop on protected deployments. The passing run checked for world metadata and a saved player record before the online restart.

**Mohist** is a [retired upstream project](https://mohistmc.com/downloadSoftware?project=mohist&projectVersion=1.20.1). Keep it disabled on public hosts. The compatibility workflow can exercise the original build in isolation.

## Nine automatic installers

| Profile | Status response or build | RAM sample (MiB) | Evidence |
| --- | --- | ---: | --- |
| Vanilla | 1.21.4 | 1226 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699758) |
| Paper | Paper 1.21.4 | 1131 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699758) |
| Purpur | Purpur 1.21.4 | 1694 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699714) |
| Fabric | 1.21.4 | 1404 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699714) |
| Forge | 1.20.1 | 1728 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699380) |
| NeoForge | 1.21.4 | 1292 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699380) |
| Quilt | 1.20.1 | 2072 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699578) |
| Spigot | Spigot 1.20.4 | 2185 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699578) |
| Bedrock | 1.26.71.1 · NetherNet HTTP 200 (no metadata) | 214 | [Job](https://github.com/justweby-dev/sysactyl/actions/runs/52963156233/job/163980699780) |

These jobs sent a real status request and a console player-list command. They did not sign in to play. Bedrock answered a NetherNet signalling request. The lab also checked its advertised address and TCP and UDP port mappings. Test actual gameplay behind your NAT with a supported device before listing the service.

## Shared checks and test setup

- The worker allocated 4 GiB of RAM and 5 GiB of game storage per server with a separate snapshot filesystem. The memory column is a single reading after startup. Size your plans using realistic worlds and traffic.
- After the game was ready the test checked live RAM and storage, console, restart and readiness. It took a stopped-world snapshot, wrote a new file, restored the snapshot and compared the world metadata digest. The extra file had to be gone. Each job removed its test deployment.
- The browser tests exercise the EULA dialog independently. Requests, approvals, deployment retries and manual Start and Restart require fresh confirmation. Routine release checks stop at the consent boundary.
- See [the first-party review](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/AUDIT.md) for panel traffic, quota and multi-host tests. The 50-session panel load ran separately from game clients.

## Uploaded JAR fingerprints

The [build helper](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/tools/minecraft_build.py) lists sources and download digests. CraftBukkit is compiled locally with BuildTools. Its output digest identifies this run and can vary on recompilation. No game JARs are published.

| Profile | SHA-256 of the file used |
| --- | --- |
| SpongeVanilla | `fceb029537d5d32a12eb1c94f348f040bbdd28b3651e599661609cdc25dad623` |
| Folia | `f52c408490a0225611e67907a3ca19f7e6da2c6bc899e715d5f46844e7103c39` |
| Leaf | `a56cf0f2435825e82caf54a386f0bddc019a5b9c378b22c8dd618aee456e0232` |
| Pufferfish | `2e5d8a27f62086948590dd8d7e36761f0c80a0dfb85820e34714d795ca3f99aa` |
| CraftBukkit | `64a2e5ef6abc1612e653c370cc74c163805cce209a7718e0f505f231ad858392` |
| Arclight | `40132f12fee21b4487cc995bb00b91b358df4b8162a48e98127a0368cf7e8c91` |
| Mohist | `136a7f82f1108bfaaec89b3fd04f6197962dad10833d0826a18877737d67d64f` |

## Repeat the test

Open [Minecraft acceptance](https://github.com/justweby-dev/sysactyl/actions/workflows/minecraft.yml) on the main branch. Read the [Minecraft EULA](https://www.minecraft.net/en-us/eula). Run the workflow only if you agree to the terms for that test. Acceptance is off by default. Review the [test code](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/.github/minecraft-live.py) and [operator guide](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/GUIDE.md#preparing-a-minecraft-upload) before deploying a build.

The [previous test report](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/MINECRAFT-TESTS.md) documents the earlier upload checks using Vanilla. Job logs can expire. This report preserves the evidence identifiers and build fingerprints.
