# SmartFlowSocial for StartOS

SmartFlowSocial is an open-source Nostr publishing toolkit for scheduling, analytics, and
Lightning-powered giveaways and contests. The application is public domain under the Unlicense.
This wrapper runs the same official application image for database migrations, the web interface, and the background worker. The
package includes PostgreSQL and Redis and needs no separate StartOS services. StartOS proxies
the web interface on port `3000` over HTTPS. PostgreSQL (`5432`) and Redis (`6379`) use
package loopback. Both metrics ports (`3010` and `3011`) stay inside the package.

> **Security update.** Upgrade StartOS installations built with SmartFlowSocial v1.0.2 or earlier
> to the [latest signed stable package](https://github.com/smartflowsocial/smartflowsocial-startos/releases/latest).
> Back up the service, then use **Update** to preserve its data and installation secrets. Users
> sign in again after upgrading from an affected version.
> [Sign-in advisory and operator guidance](https://github.com/smartflowsocial/smartflowsocial/security/advisories/GHSA-qf5c-3v7x-jh6r)


## Install from GitHub Releases

Choose the release for your StartOS version and CPU. Its notes identify the upstream application,
public OCI index, wrapper revision, and qualification results.

1. Open the [latest stable StartOS release](https://github.com/smartflowsocial/smartflowsocial-startos/releases/latest).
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

The [latest stable release](https://github.com/smartflowsocial/smartflowsocial-startos/releases/latest)
records the application revision, image digest, package checksums and signed AMD64 and ARM64
qualification. See the [v1.0.6_0 release](https://github.com/smartflowsocial/smartflowsocial-startos/releases/tag/v1.0.6_0)
for the earlier upgrade and legacy-session rejection evidence from v1.0.2_1.

## Backup and update

In StartOS, add a target under **System → Backup Targets**, then open **System → Backups → Create**
and select SmartFlowSocial. The package backs up the PostgreSQL database in `postgres`, the jobs
in `redis`, and the installation secrets and optional settings in `config`. Keep the master
password used to encrypt the backup. Rehearse a restore under **System → Backups → Restore** on a
disposable device where SmartFlowSocial is absent.
See the [StartOS backup guide](https://docs.start9.com/start-os/backups.html).

Before an update, wait for the backup report to show a successful SmartFlowSocial item and stop
the service. Open the new package in **Sideload**, choose **Update**, then start the service and
check its health. The package keeps the same service ID and data volumes. v1.0.9 adds dedicated
wallet encryption and broadcast unsubscribe keys to the protected `config` volume. Preserve that
volume with the database and queue data. Existing wallet connections remain readable after the
upgrade. New connections use the dedicated wallet key. The
[wallet recovery guide](https://github.com/smartflowsocial/smartflowsocial/blob/main/docs/operations/wallet-key-cutover.md)
covers migration and pre-upgrade backups.

## Build and qualify a package

1. Set up [StartOS packaging](https://docs.start9.com/packaging/environment-setup.html) and clone
   this repository inside a parent initialized with `start-cli s9pk init-workspace`.
2. Update the application tag and digest together in [startos/release.ts](startos/release.ts)
   using the upstream release's **Publish stable OCI index** Actions summary. Update the StartOS
   package version in [startos/versions/current.ts](startos/versions/current.ts). Preserve the
   service ID, volumes, and version history.
3. Run `npm ci`, `npx tsc --noEmit`, and `make`. Inspect the two manifests and confirm that
   the source revision, package version, architecture and pinned application image are correct.
4. Sign copies of both final files on the authorized signing workstation. Set
   `SFS_STARTOS_IDENTITY` to the existing project identity's local file. Derive and compare its
   public key before signing. Keep the identity outside the checkout with owner-only permissions.

   ```bash
   set -euo pipefail
   test -r "${SFS_STARTOS_IDENTITY:?Set the local project identity}"
   cmp <(start-cli --id-key-path "$SFS_STARTOS_IDENTITY" pubkey | openssl pkey -pubin -outform DER) \
       <(openssl pkey -pubin -in signing/testing-public-key.pem -outform DER)
   start-cli --id-key-path "$SFS_STARTOS_IDENTITY" s9pk sign smartflowsocial_x86_64.s9pk
   start-cli --id-key-path "$SFS_STARTOS_IDENTITY" s9pk sign smartflowsocial_aarch64.s9pk
   ```

5. Run the [native qualification](https://github.com/smartflowsocial/smartflowsocial/blob/main/docs/getting-started/native-packages.md)
   against those exact files on disposable devices that trust the project public key. Compute
   `SHA256SUMS` after signing and after choosing the final release filenames. Publish the qualified
   files, post-signature checksums and the public key in the immutable GitHub release. Record the
   signer fingerprint `SHA256:l/S/rBfANxd6fhrHl3loGnM/dveSCn0mShmmo34jM00`, application digest and
   wrapper revision in its notes.

The [Start9 Community Registry](https://docs.start9.com/packaging/publishing.html) reviews qualified
packages through an email submission and the community-beta pipeline. GitHub Releases provides the
signed packages for sideloading.
