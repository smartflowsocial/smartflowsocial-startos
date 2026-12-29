# SmartFlowSocial for StartOS

SmartFlowSocial is a Nostr publishing and scheduling service. This wrapper runs the same official
application image for database migrations, the web interface, and the background worker. The
package includes PostgreSQL and Redis and needs no separate StartOS services. StartOS proxies
the web interface on port `3000` over HTTPS. PostgreSQL (`5432`) and Redis (`6379`) use
package loopback. Both metrics ports (`3010` and `3011`) stay inside the package.

> **Security update.** StartOS packages built with SmartFlowSocial v1.0.2 or earlier are affected
> by a critical sign-in vulnerability. A patched, signed StartOS package is pending qualification.
> Keep an existing installation behind private ingress controls and preserve its data and backups.
> For a new installation, use the [current patched Docker release](https://github.com/smartflowsocial/smartflowsocial/releases/latest)
> or the [Umbrel community release](https://github.com/smartflowsocial/smartflowsocial-umbrel/releases/latest).
> See the [security advisory and operator guidance](https://github.com/smartflowsocial/smartflowsocial/security/advisories/GHSA-qf5c-3v7x-jh6r).

## Install from GitHub Releases

Choose the release for your StartOS version and CPU. Its notes identify the upstream application,
public OCI index, wrapper revision, and qualification results.

1. Open [GitHub Releases](https://github.com/smartflowsocial/smartflowsocial-startos/releases).
   Download the `x86_64` file for AMD64 or the `aarch64` file for ARM64, along with `SHA256SUMS`.
   Run `shasum -a 256 <downloaded-file.s9pk>` or `sha256sum <downloaded-file.s9pk>` and compare
   the result with the matching line in `SHA256SUMS`.
2. Compare **Signed by** with the release's fingerprint and the
   [project public key](signing/testing-public-key.pem). To register the key, open
   **System → Trusted Keys → Add key**, paste the PEM, and enable trust for packages only.
   The same key signs the original testing package and its successor.
3. Select **Sideload**, upload the matching package, and select **Install**. Start the service and
   check all four health indicators. See the [StartOS sideloading guide](https://docs.start9.com/start-os/sideloading.html).
4. Open the **SmartFlowSocial** interface over trusted HTTPS and sign in with a NIP-07 or NIP-46 signer.

StartOS generates the installation secrets. The service uses self-hosted mode and needs no hosted
SmartFlowSocial credentials. **Configure optional integrations** under **Actions & Config**
supports NostrMash, Primal Cache, object storage, and Blastr. On the newer package revision, type
`true` for **Private relay publishing** to allow private Nostr relay addresses on a trusted network.
The default keeps private relay addresses blocked. Blossom and Lightning wallets remain optional.

## Qualification

The [v1.0.2_1 release](https://github.com/smartflowsocial/smartflowsocial-startos/releases/tag/v1.0.2_1)
contains the prior qualification record and checksums for the superseded package. The environments
below used native CPU execution, disposable signers and an isolated relay. Qualification evidence
for the patched release will appear with its signed packages.

| Architecture | StartOS environment | Service memory, idle / pending jobs | Whole-guest CPU, idle / pending jobs |
| --- | --- | ---: | ---: |
| AMD64 | KVM on AMD64 Linux | 727 / 737 MiB | 0.7% / 10.0% |
| ARM64 | QEMU with Apple Hypervisor on ARM64 | 709 / 740 MiB | 1.1% / 3.5% |

Both architectures passed signed sideloading, first-run migrations, all four health checks,
trusted application HTTPS, NIP-07 and NIP-46 fixtures, and optional configuration without hosted
credentials. Probes from outside the service found the PostgreSQL, Redis, and metrics ports closed.
The resource figures are samples with a small test workload.

The upgrade from the testing package preserved installation secrets, optional settings, the signed
browser session, a draft, queue, template, and two pending signed events with their Redis jobs.
Those events reached the isolated relay once each and appeared in Published. Analytics loaded.
Separate native backup and restore checks recovered the signed revision and retained the test data,
configuration, and session. A focused AMD64 native restore brought back two future-due signed
events and their pending Redis jobs. Both events reached the isolated relay once each and appeared
in Published. On ARM64 the restore rehearsal verified saved event records after the original due
times, with the test relay offline.

- [AMD64 upgrade, signer, and isolated publishing evidence](https://github.com/smartflowsocial/smartflowsocial-startos/actions/runs/52163032721)
- [AMD64 native backup and restoration](https://github.com/smartflowsocial/smartflowsocial-startos/actions/runs/52164335815)
- [AMD64 scheduled delivery after native restoration](https://github.com/smartflowsocial/smartflowsocial-startos/actions/runs/52170538455)

## Backup and update

In StartOS, add a target under **System → Backup Targets**, then open **System → Backups → Create**
and select SmartFlowSocial. The package backs up the PostgreSQL database in `postgres`, the jobs
in `redis`, and the installation secrets and optional settings in `config`. Keep the master
password used to encrypt the backup. Rehearse a restore under **System → Backups → Restore** on a
disposable device where SmartFlowSocial is absent.
See the [StartOS backup guide](https://docs.start9.com/start-os/backups.html).

Before an update, wait for the backup report to show a successful SmartFlowSocial item and stop
the service. Open the new package in **Sideload**, choose **Update**, then start the service and
check its health. The update from the testing package keeps the same service ID and data volumes.

## Build and qualify a package

1. Set up [StartOS packaging](https://docs.start9.com/packaging/environment-setup.html) and clone
   this repository inside a parent initialized with `start-cli s9pk init-workspace`.
2. Update the application tag and digest together in [startos/release.ts](startos/release.ts)
   using the upstream release's **Publish stable OCI index** Actions summary. Update the StartOS
   package version in [startos/versions/current.ts](startos/versions/current.ts). Preserve the
   service ID, volumes, and version history.
3. Run `npm ci`, `npx tsc --noEmit`, and `make`. Sign the final architecture-specific files with
   `start-cli --id-key-path /path/to/identity s9pk sign <file.s9pk>`.
4. Follow the [platform qualification procedure](https://github.com/smartflowsocial/smartflowsocial/blob/main/docs/getting-started/native-packages.md)
   on disposable StartOS installations before publishing a stable package. Record the upstream
   commit, OCI index digest, package revision, checksums, and signing key with the release.

The [Start9 Community Registry](https://docs.start9.com/packaging/publishing.html) reviews qualified
packages through an email submission and the community-beta pipeline. GitHub Releases provides the
signed packages for sideloading.
