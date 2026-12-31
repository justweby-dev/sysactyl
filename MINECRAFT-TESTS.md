# Sysactyl 1.0.1 · Minecraft test results

**16 server profiles passed in the opt-in lab.** Nine used their automatic installers. Seven used an official Vanilla JAR in the named profile’s Java runtime, transferred under its expected filename. Those seven results cover the upload and hosting path. The named third-party implementations, their loaders and plugins still require separate validation.

This report combines the successful [Java jobs](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136) at [94c083ef](https://github.com/justweby-dev/sysactyl/commit/94c083ef3e15287d12d45f67f03ca2078705269d) with the [Bedrock retest](https://github.com/justweby-dev/sysactyl/actions/runs/52897974887) at [12e3986c](https://github.com/justweby-dev/sysactyl/commit/12e3986cfba549075ba84c516112a507199a1e42). The earlier Bedrock check timed out. Bedrock 1.26.71.1 returned HTTP 200 with no metadata on both boots. The corrected probe records the [documented 2xx capability signal](https://mojang.github.io/bedrock-protocol-docs/guides/nether-net-onboarding-guide/) independently of metadata. The test did not authenticate a player or complete a UDP gameplay session. Results come from disposable pre-release machines. The ordinary release workflow runs the consent checks without starting Minecraft.

## Per-profile results

The RAM column is one live reading in MiB from a 3 GiB container. It does not establish a minimum, peak or safe customer capacity.

| Profile | Server source | Status response | RAM (MiB) | Evidence |
| --- | --- | --- | ---: | --- |
| Vanilla | Automatic | 1.21.4 | 1065 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146117) |
| Paper | Automatic | Paper 1.21.4 | 1281 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146045) |
| Purpur | Automatic | Purpur 1.21.4 | 1523 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146135) |
| Quilt | Automatic | 1.20.1 | 1893 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146043) |
| Spigot | Automatic | Spigot 1.20.4 | 2001 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146058) |
| Forge | Automatic | 1.20.1 | 1546 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759145983) |
| NeoForge | Automatic | 1.21.4 | 1154 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146190) |
| Fabric | Automatic | 1.21.4 | 1194 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759145781) |
| Bedrock | Automatic | NetherNet HTTP 200 (no metadata) | 216 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52897974887/job/163765604791) |
| Leaf | SFTP · Vanilla 1.21.4 | 1.21.4 | 477 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759145781) |
| Pufferfish | SFTP · Vanilla 1.21.4 | 1.21.4 | 469 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146135) |
| Sponge | SFTP · Vanilla 1.16.5 | 1.16.5 | 590 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146045) |
| Mohist | SFTP · Vanilla 1.20.4 | 1.20.4 | 1038 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759145983) |
| Arclight | SFTP · Vanilla 1.20.4 | 1.20.4 | 1005 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146190) |
| CraftBukkit | SFTP · Vanilla 1.20.4 | 1.20.4 | 1032 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146058) |
| Folia | SFTP · Vanilla 1.21.4 | 1.21.4 | 413 | [Passed](https://github.com/justweby-dev/sysactyl/actions/runs/52895982136/job/163759146117) |

## What ran

- Ubuntu runners used the protected installer, system service, real worker socket, Docker, fixed-size storage and loopback port publication. No public game service was exposed.
- The upload cases checked the file size and publisher manifest digest, verified the temporary SFTP host identity and closed access after transfer.
- The test waited for the ready log and a protocol reply. Java used the server list status protocol. Bedrock used NetherNet signalling, checked the advertised port in server.properties and verified TCP and UDP publication.
- The worker returned live RAM and disk use, sent the player list command to the running game, received a player count, restarted the server and verified the new status. After stopping it, the test checked world data, took a snapshot, wrote a marker and restored. The world file digest matched and the marker disappeared. The test removed the snapshot and deployment.
- Separate Chrome tests exercise the panel with an isolated worker fixture. They open the popup for all 16 profiles, cancel, close with Escape, and submit Start and Restart. The HTTP tests also cover a different user, an owner's access, direct API keys, replay and action mismatch.

## Reproduce

Open [Minecraft acceptance](https://github.com/justweby-dev/sysactyl/actions/workflows/minecraft.yml) on the main branch. Review the [Minecraft EULA](https://www.minecraft.net/en-us/eula) and enable the checkbox only if you agree for that run. The checkbox defaults to off. See the [test script](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/.github/minecraft-live.py) and the per-job JSON artifacts. The workflow retains only short-lived result files. No game files or customer secrets are distributed.

## Before public launch

Test actual client joins and saving over your own network, including UDP behind NAT for Bedrock. Validate your specific vendor files, mods, plugins and account services. Recheck vendor downloads and images as they change. Run a sustained load and recovery exercise and obtain an independent security review before accepting untrusted workloads.
