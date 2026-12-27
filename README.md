# SmartFlowSocial for StartOS

SmartFlowSocial is a Nostr publishing and scheduling service. This wrapper runs the same official
application image for database migrations, the web interface, and the background worker. PostgreSQL
and Redis are private to the service.

## Install the testing prerelease

The signed packages target StartOS 0.4.3. AMD64 and ARM64 package builds passed. Full StartOS
runtime qualification is pending. Use a disposable installation or test data, and keep a backup
before testing on a server you use.

1. Open [GitHub Releases](https://github.com/smartflowsocial/smartflowsocial-startos/releases).
   Download the `x86_64` file for AMD64 or the `aarch64` file for ARM64, along with `SHA256SUMS`.
   Run `shasum -a 256 <downloaded-file.s9pk>` or `sha256sum <downloaded-file.s9pk>` and compare
   the result with the matching line in `SHA256SUMS`.
2. Compare the **Signed by** fingerprint with the [project testing public key](signing/testing-public-key.pem)
   and the fingerprint in the release notes. To register the key, open **System → Trusted Keys → Add key**,
   paste the PEM, and enable trust for packages only. See the
   [StartOS sideloading guide](https://docs.start9.com/start-os/0.4.3.x/sideloading.html).
3. Select **Sideload** in StartOS, upload the matching package, and select **Install**. Start the
   service and check that its web and worker health checks pass.
4. Open the **SmartFlowSocial** interface over trusted HTTPS. Use a disposable NIP-07 or NIP-46
   signer and an isolated relay when testing signed publishing.

StartOS generates the installation secrets. The service uses self-hosted mode and needs no
hosted SmartFlowSocial credentials. Use **Configure optional integrations** in the service actions to set
optional endpoints or credentials. Blossom, Blastr, and Lightning wallets are optional.

## Qualification

The ARM64 package passed browser sideloading, initial database migrations, PostgreSQL and Redis
startup, and web and worker health in a disposable StartOS 0.4.3 VM with native ARM64 CPU execution.
The StartOS proxy served the app over HTTPS with the device CA. Browser fixtures passed NIP-07
and NIP-46 sign-in, and Analytics loaded. An optional provider URL persisted through the
configuration-triggered restart without hosted credentials. StartOS created a native backup and
restored the service after uninstalling it. On restart after restoration, all four checks were
healthy and Prisma found no pending migrations. An idle sample for the whole VM reported about
947 MiB of memory in use and 1.7% CPU.

AMD64 passed browser sideloading with the expected signing fingerprint and all four service
health checks in a disposable StartOS KVM guest on native AMD64. The dashboard answered over
HTTPS with the device CA. See the [AMD64 VM run](https://github.com/smartflowsocial/smartflowsocial-startos/actions/runs/52156080496).

Full qualification still requires signed scheduled delivery to an isolated relay and a package
upgrade rehearsal. AMD64 also needs application HTTPS and signer checks, backup restoration,
and resource measurements. Physical Start9 devices were outside the test scope.

## Backup and update

In StartOS, add a target under **System → Backup Targets**, then open **System → Backups → Create**
and select SmartFlowSocial. The package backs up the PostgreSQL database and the Redis and
configuration volumes. Keep the master password used to encrypt the backup. Rehearse a restore
under **System → Backups → Restore** on a disposable device where SmartFlowSocial is absent.
See the [StartOS backup guide](https://docs.start9.com/start-os/0.4.3.x/backups.html).

Before sideloading a newer package, take a fresh backup and read the package release notes.
Sideload checks the service ID and offers **Update** for eligible versions. This first testing
release has no previously published package to upgrade from. Keep test data backed up and follow
the next release's instructions before moving it forward.

## Build and qualify a package

1. Set up [StartOS packaging](https://docs.start9.com/packaging/environment-setup.html) and clone
   this repository inside a parent initialized with `start-cli s9pk init-workspace`.
2. Update the application tag and digest together in [startos/release.ts](startos/release.ts)
   using the upstream release's **Publish stable OCI index** Actions summary. Update the StartOS
   package version in [startos/index.ts](startos/index.ts). Preserve the service ID, volumes, and
   version history.
3. Run `npm ci`, `npx tsc --noEmit`, and `make`. Sign the final architecture-specific files with
   `start-cli --id-key-path /path/to/identity s9pk sign <file.s9pk>`.
4. Follow the [platform qualification procedure](https://github.com/smartflowsocial/smartflowsocial/blob/main/docs/getting-started/native-packages.md)
   on disposable StartOS installations before publishing a stable package. Record the upstream
   commit, OCI index digest, package revision, checksums, and signing key with the release.

The [Start9 Community Registry](https://docs.start9.com/packaging/publishing.html) reviews qualified
packages through an email submission and the community-beta pipeline. GitHub Releases provides the
testing downloads.
