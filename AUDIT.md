# Sysactyl 1.0.2 · security review and test scope

Review date 2026-12-31. This is a first-party source and configuration review with automated regression tests. The public repository contains the changes and the checks that exercise them. No customer infrastructure, private game builds or production credentials were used.

## Release boundary

The supported core is a self-hosted panel and protected Linux worker on dedicated hosts with operator-approved workloads. Sign-up and automatic deployment start closed. Cloud, external rewards, game binaries and optional sandbox runtimes depend on the operator's configuration.

**Before admitting untrusted customers**, arrange independent security review, run a load and recovery exercise on the intended infrastructure, and follow [the operator checklist](SECURITY.md). Keep registration closed until those checks are complete. There is no independent audit opinion, cross-provider availability guarantee, or certification for public hosting.

## Findings and changes

| Area | What changed | Regression evidence |
| --- | --- | --- |
| Panel and backup verification | Check the live panel user, device access, capabilities, resource limits, local port, mounts, log policy, secret file permissions and login headers. Decompress the newest backup into a private temporary directory and check the owner, SQLite integrity and foreign keys. | [Operator audit](native/audit.py), negative configuration fixtures and the protected installer test |
| Console lifecycle | Use explicit Docker Engine creation settings for persistent input. Check the returned container identity before start. Warn about old console settings during verification. Let CraftBukkit finish saving before enforcing a manual stop or restart. | Three sequential Node commands in the installer test and [Minecraft lifecycle checks](MINECRAFT-TESTS.md) |
| Minecraft consent | Require a fresh session-bound decision for each request, approval, deployment retry and interactive power-on. Reject bearer starts and discard the one-use value before dispatch. | Browser checks for 16 profiles and custom Java, cross-account and replay checks, optional external plan fixture and [live game tests](MINECRAFT-TESTS.md) |
| Container settings | Check the effective user, capabilities, read-only root, process, CPU and memory limits, log rotation, temporary storage, network, published ports and tenant mount before deployment or a requested start. A mismatch blocks startup. Stop and removal remain available. | Synthetic policy records in [controls.test.py](native/controls.test.py) and live container inspection in [check-eggs.py](.github/check-eggs.py) |
| Storage | Reject images declaring volumes outside the metered data path. Resolve each local image to its ID before creating the container. Require existing validated storage for migrated deployments. | Image-policy tests, live quota exhaustion and offline conversion in [native.test.mjs](native.test.mjs) |
| Worker identity | Check the destination on health checks and workload requests. Load only private, root-owned, single-link worker bundles. Limit simultaneous connections and request bodies on the control service. | Identity, certificate and target tests plus [the VM test](.github/two-hosts.sh) |
| Downloads | Restrict initial and redirected Paper URLs to approved HTTPS hosts, preserve the size and checksum checks and disable inherited proxy routing for this download. | Offline URL and redirect policy cases. No game download or license acceptance is part of the test. |
| Verification | Check database references and active server placement. Ask each assigned host to verify its mounts, network policy and container settings. Flag running suspended workloads. | [Operator checks](native/verify.sh) run on an installation with both local and remote workloads. |
| Build and release | Use full commit IDs for workflow actions, disable persisted checkout credentials, limit release and migration runs to official main pushes and require explicit opt-in for the separate game lab, and check all catalog IDs before packaging evidence. | [Verification workflow](.github/workflows/verify.yml) and [evidence validation](.github/coverage.py) |

## Tests and evidence

Open the [workflow run for the revision](https://github.com/justweby-dev/sysactyl/actions/workflows/verify.yml) and check its commit ID before using the results. The **Sysactyl-Egg-Checks** artifact contains a readable table and a JSON file with the commit, profile IDs, coverage categories and runtime image IDs. Retention on Actions is limited.

| Test | Scope |
| --- | --- |
| Accounts and panel | Authentication, time-based second factor, session revocation, permissions, scoped tokens, ticket ownership, credit ledger, checkout, queues, Cloud switches and installer endpoints |
| Host | Real Docker, separate game and snapshot storage, a 1 GiB filesystem filled to the kernel limit, host access restrictions, console, SFTP, power controls, restart and cleanup |
| Recovery | Restore file content from a game snapshot, verify the database copy, exercise an encrypted Restic backup and recovery in a local test repository, and convert a private installation on a fresh runner |
| Two Linux hosts | Install the panel on a hosted Ubuntu VM and a worker on a second Ubuntu VM with a private link, independent boot ID and separate Docker engine. Exercise mutual TLS, placement, HTTP, traffic, metrics, console, files, restore, maintenance, disconnection, reconnection and deletion. Both VMs share a physical failure domain. |
| Short load checks | 1,536 authenticated page reads with 24 concurrent clients plus requests to two active services. Measure again on the actual CPU, disk and Internet connection. |
| Browser | Desktop and mobile layout, filters, exports and consent prompts. Review the screenshot artifact for the exact build. |
| Integrations | Paper plugin compilation, test provider responses and callback handling. Microsoft authentication, actual provider payouts, customer DNS and production service credentials remain untested. |

### Panel load

The [first five-minute run](https://github.com/justweby-dev/sysactyl/actions/runs/52962339234/job/163977982795) used a fresh protected panel, Cloud, two real Node services and an HTTPS proxy on loopback. The runner exposed 4 CPUs and 15,984 MiB of RAM. The panel had a 768 MiB memory limit and peaked at 48 MiB in that run. This is a bounded workload of about ten requests per second on average. It includes a simultaneous visit from all 50 accounts every minute.

| Request group | Count | Median | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| All requests | 3,000 | 2 ms | 66 ms | 110 ms |
| Authenticated pages | 2,822 | 2 ms | 63 ms | 87 ms |
| Cart, checkout and ticket writes | 150 | 3 ms | 4 ms | 7 ms |
| Live metrics | 28 | 1,034 ms | 1,937 ms | 1,939 ms |

All responses met the status and identity checks. Each of 50 customers received one order, one ledger debit and one ticket. Each account had 900 credits and 6 GiB of disk entitlement after checkout. There were no leftover cart entries or SQLite integrity errors.

The [load job](.github/load-lab.mjs) repeats this workload for the release and exports **Sysactyl-Load.json** with its exact commit and timings. It uses pre-created sessions and excludes login, MFA, email, external providers and WAN latency. The test budget is under 1 second at p95 for pages and writes and under 8 seconds for live metrics. Each request has a 10-second inactivity timeout. No sustained capacity limit can be inferred from the result. Test peak concurrency, game load, downtime and the real proxy on representative staging hosts before opening registration.

### All 64 catalog profiles

The following table covers routine release verification. A [separate opt-in test](MINECRAFT-TESTS.md) exercises real Minecraft servers. It runs only after an operator explicitly accepts the EULA for that run.

| Count | Check performed |
| ---: | --- |
| 3 | Bundled Node.js, Python and static starters return the expected HTTP page |
| 1 | Mumble accepts TCP and answers its UDP status request |
| 1 | Luanti launches a minimal test game and opens its UDP listener |
| 2 | PHP executes an HTTP test file |
| 12 | JVM starts a test JAR using the profile's arguments and answers transport checks |
| 7 | Script runtimes execute a test service and answer transport checks |
| 22 | A test executable exercises the entrypoint path and published TCP or UDP ports in the chosen image |
| 16 | Minecraft profiles require consent. The browser leaves the checkbox clear, the panel rejects a request without approval and the worker rejects missing consent. No game process starts. |

The first seven rows cover 48 container launches. A successful transport test proves the test program ran and the selected ports responded. Test vendor-specific startup, authentication, player connections, mods, saves and license terms before enabling any commercial offering.

## Reproduce and operate

From a clean checkout with Node 24, Python 3.10+ and OpenSSL, run the local checks below. Docker installation, conversion, browser and VM jobs run in disposable environments on GitHub. Never run those installation jobs on a customer machine.

```bash
npm test
python3 native/controls.test.py -v
python3 .github/check-eggs.py --list
```

On an installed host, finish staff MFA enrollment, then use the verification command from the panel checkout. Update the panel before its paired workers and verify once both use the same release.

```bash
cd /var/www/sysactyl
sudo bash manage.sh backup
sudo bash manage.sh audit
```

## Remaining operational risks

- Tenant containers use the host kernel. Keep each trust boundary on dedicated infrastructure and evaluate the optional sandbox on representative workloads.
- The first pull resolves registry tags. Record and review the image IDs on your own host. Existing images and installed OS packages require a separate patch process.
- Local snapshots share the host's failure domain. Test restoration with independent, encrypted copies of the database, files, worker identities and installation secrets.
- A private link can fail while games keep running. Monitor workers and use provider controls for emergency isolation. Rehearse certificate rotation and loss of a host.
- No customer's public panel, live provider account or customer network was tested. Report security concerns privately using [the reporting instructions](SECURITY.md#reporting-a-security-problem).

## References

- [Docker Engine security](https://docs.docker.com/engine/security/)
- [Docker resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
