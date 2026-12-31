# Sysactyl 1.0.2

**Self-hosted stable for operator-approved workloads. Keep public registration closed while validating your hosting environment.**

- Minecraft uploads now have acceptance tests for the actual SpongeVanilla, Folia, Leaf, Pufferfish, CraftBukkit, Arclight and Mohist builds. The lab checks world entry, terrain, player listing, disconnects, restart and restoration. The private build helper verifies six downloads or compilers. Mohist is reserved for isolated compatibility testing and disabled by default on fresh installations.
- New containers keep console input open across multiple commands. CraftBukkit can finish saving before a protected manual shutdown. Existing containers keep their configuration, and verification flags legacy consoles.
- The owner can run `sudo bash manage.sh audit` from the protected installation directory to verify local deployment settings, login headers, placement and the most recent database backup. Public HTTPS checks are enabled by default.
- Release assets include measured panel performance for 50 active sessions, a per-profile table, the Minecraft report, desktop and mobile consent screenshots and checksums. The 64-profile routine suite includes 48 runtime tests and 16 consent checks. Actual Minecraft launches run separately with explicit consent.

## Before opening registration

The game lab uses headless clients on loopback. Panel load uses simulated customers. Run licensed account logins, realistic peak game traffic, provider filtering and off-host recovery drills on the intended infrastructure. The security review is first-party. Obtain independent review before admitting untrusted workloads.

[Upgrade existing hosts](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/OPERATIONS.md#upgrading-to-102) · [Install](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/GUIDE.md) · [Game results](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/MINECRAFT-TESTS.md) · [Security review](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/AUDIT.md) · [Launch checklist](https://github.com/justweby-dev/sysactyl/blob/v1.0.2/SECURITY.md)
