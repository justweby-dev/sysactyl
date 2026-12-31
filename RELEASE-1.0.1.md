# Sysactyl 1.0.1

This patch adds a Minecraft agreement dialog on desktop and mobile. Every user, including the owner, gets a fresh unchecked box for requests, approvals, retries, Start and Restart. Cancel and Escape leave the action unsubmitted. The server validates a one-use confirmation for the signed-in account, session, action and target.

- **Minecraft API change.** Keys retain metrics and stop. Use the panel for start and restart. Configured recovery on boot or failure is unchanged.
- **Java uploads.** Mark custom Minecraft JARs and external plans in the panel. The panel cannot identify arbitrary uploaded software. External providers control their own consoles.
- **Bedrock.** New deployments use NetherNet. Allow TCP and UDP on the assigned port. Existing UDP-only servers keep their original layout. Follow the [upgrade guide](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/OPERATIONS.md#upgrading-minecraft-hosts-to-101) before transferring worlds.
- **Verification.** The release suite checks all 64 profiles, including 48 container launches and 16 Minecraft consent checks. The separate [Minecraft lab](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/MINECRAFT-TESTS.md) documents real launches for the nine automatic profiles and seven upload paths tested with Vanilla JARs. Vendor-specific upload builds and real player connections remain unverified.

[Mobile screenshot](https://github.com/justweby-dev/sysactyl/releases/download/v1.0.1/Sysactyl-Minecraft-Start-Mobile.png) · [Desktop screenshot](https://github.com/justweby-dev/sysactyl/releases/download/v1.0.1/Sysactyl-Minecraft-Restart.png) · [Installation](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/GUIDE.md) · [Security review](https://github.com/justweby-dev/sysactyl/blob/v1.0.1/AUDIT.md)

The stable scope covers self-hosted installations with operator-approved workloads. Back up the host, game files, database and secrets before upgrading. Review the privacy notice for confirmation records. Keep public registration closed until independent security review, production-load testing and recovery exercises on your own infrastructure are complete.
