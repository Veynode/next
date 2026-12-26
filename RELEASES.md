# Releases

Everything goes out from GitHub, by hand: **Actions, Release, Run workflow**, on `main`. Tick what goes out, and choose for whom:

- **Only try**: builds what is ticked, installs and starts the program on every kind of computer, on any branch, and nothing goes out.
- **Prepare**: does the slow part of npm ahead, and nobody gets anything yet: packs the version and gives npm all but the package that people ask for. Later one of the three below, on the same commit, only sends that one. If `main` has moved on by then, raise the version and prepare that.
- **Beta**: npm has the version as `beta`. Only who asks for it gets it, with `npm install -g @veynode/cli@beta`: no computer updates to it by itself. From there a computer goes on to the next higher version of the two below.
- **Testers**: npm has the version as `next`. It comes with `npm install -g @veynode/cli@next`, and to computers that have a beta.
- **Everybody**: npm has it as `latest`.

The gateway, the app and the website are there for everybody at once, whichever of the three it is. So with a beta tick the app only when it works with the programs that people have.

```sh
gh workflow run release.yml -R Veynode/veynode -f for="Everybody (npm latest)" -f npm=true -f gateway=true -f app=true
```

Whatever is ticked, one approval is enough: **Review deployments** is there half a minute after the start, and what is approved then goes out by itself, in the right order, once all before it went well. When a check fails, nobody gets anything. Approve before that or after, as you like.

The checks that ran when the commit was pushed, on Linux and on a Mac, count, so push first, and start the release when you like: it waits for them. The website, the app or the gateway alone take about a minute then. So does the program take a few, unless its runtime is a new one (below): that is built first, and npm then takes minutes to show it. With Prepare before, nobody waits for that.

A version is the one in `apps/node/package.json`: raise it, run `bun install`, which has it in `bun.lock` too, and push that first. [release.yml](.github/workflows/release.yml) packs it for every kind of computer with [scripts/release.ts](scripts/release.ts), publishes it to npm, and makes the tag and the release on GitHub. npm is the only place it is kept: `install.sh` gets it from there too.

The program is in two parts, so that a release is small and quick, and so are the updates:

- the **code**, some 5 MB, in `@veynode/cli`: one for all systems, new with each release;
- the **runtime**, some 45 MB for each system, in `@veynode/cli-<system>@0.0.0-runtime.<sum>`: Bun, and the programs that are not ours or rarely change. Its version is the sum of what it is made from ([scripts/runtime-version.ts](scripts/runtime-version.ts)). Most releases take one that npm has already, and then need no Mac to pack. Raise `REVISION` there when something changes that the sum does not see, such as a certificate.

Up to 0.2.5 npm also gets both together as `@veynode/cli-<system>@<version>`: the updates of versions up to 0.2.1 know nothing else, and get away from there only through one of these. They are only put together from the two, and nobody waits for them. `LAST_WITH_BOTH` in `scripts/release.ts` says which is the last with both: raise it while many still have such a version, which the downloads of these packages on npm tell. Have the app live (`install.sh` and `install.ps1` are in it) before the version after it. From then on a release is one package, and whoever still has a version up to 0.2.1 hears of no update and installs anew.

A commit is packed once: a release takes what Only try, or a release that broke off, has packed of the same commit. A release itself is tried on no computer, to save the machines: only the checks stand before it, and computers update to it by themselves. So start Only try before it after a change of the workflow, of the installers, of the update, of the runtime or of `scripts/release.ts`: nothing else sees that a version does not install or start on one of the systems. Put several changes into one release: npm keeps each version for good, and every computer gets it.

A Mac only packs the runtime for a Mac, when that is new, and runs no tests: those are of the push, on a Mac of GitHub's own. When GitHub had none free then, the release goes out without them; when they failed, it does not, until they are run again there and go well. Only try takes one of GitHub's own. Linux does all else. When GitHub has no Mac free within 15 minutes, [again.yml](.github/workflows/again.yml) starts it again by itself, once what waits for it was approved, and then asks for the approval again. When something else breaks off, run only the failed jobs again, or start it anew on the same commit: npm takes no second build of a version, and both go on with the first.

## Where a version comes from

- npm shows on the page of each package the commit and the run it was built in (provenance), signed by GitHub. `npm audit signatures` checks that.
- `npm view @veynode/cli@<version> gitHead`, and `vn status` on a computer, say the commit.
- `bunx wrangler deployments list` in `apps/web`, `apps/relay-cf` or `apps/website` has the commit as its message. It is the last one that changed something there: a release leaves alone what is live already.

- `sbom.cdx.json`, in each runtime and in `code` of `@veynode/cli`, and both on the page of the release on GitHub, lists what they are made of (CycloneDX). Scanners such as OSV-Scanner read it, to say which known weaknesses are in a version.

None of it is in versions up to 0.2.0-beta.26, which were built on a computer of ours.

## What GitHub needs, once

- npm: each of the six packages (`@veynode/cli`, and `-darwin-arm64`, `-linux-x64`, `-linux-arm64`, `-win32-x64`, `-win32-arm64`) trusts this workflow. The account needs a second factor for it: `npm trust github @veynode/cli --repo Veynode/veynode --file release.yml --env release --allow-publish` with npm 12, and so for the others, or on npmjs.com in the settings of the package.
- Macs of others, for when GitHub has none free: the variable `MACS` of the repository says which attempt runs where, such as `{"2": "blacksmith-6vcpu-macos-15", "3": "warp-macos-15-arm64-6x"}`. All others, and all without it, run on GitHub's. Whoever is named there builds the Mac's programs, so only name whom you trust, and give their GitHub App this one repository.
- The environment `release`: only the branch `main` may use it, and what sends something out waits there until somebody named in it approves on GitHub, once for the whole run, as apps that may write to the repository could start a release too. Its secrets are `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, a token that may edit Workers scripts, D1, and the routes of veynode.com, and nothing else.

## When somebody finds a weakness

Reports come to **Security, Advisories** of the repository on GitHub, and [audit.yml](.github/workflows/audit.yml) fails when one becomes known in a package that Veynode uses. What is promised to whoever reports one is in [SECURITY.md](.github/SECURITY.md).

1. Write down when it was known here: the times below count from then. Answer within 5 days.
2. See it happen, and which versions have it: `sbom.cdx.json` of a version lists its parts. Is it used against people already, or did somebody get at the gateway or at what goes out? Then this goes before all else.
3. Stop what can be stopped at once: roll the token, take the version back (below), or bring back the gateway of before.
4. Mend it in a private fork of the advisory, with a test, and release it. Computers have it within hours.
5. Publish the advisory: what was wrong, which versions, what to do. Ask for a CVE there.

To end the sessions of one account, or of all (leave out the `WHERE`), such as when somebody got at the database. Devices then have to sign in again:

```sh
# veynode.com: first the accounts (in ../backend/apps/gateway), then the devices (in apps/relay-cf)
bunx wrangler d1 execute veynode-cloud-index --remote --command "DELETE FROM session WHERE userId = '<account>'"
bunx wrangler d1 execute veynode-beta-accounts --remote --command "DELETE FROM member WHERE account = '<account>'"
# a gateway of one's own, while it does not run; ~/.veynode/node/gateway/gateway.sqlite
sqlite3 gateway.sqlite "PRAGMA foreign_keys = ON; DELETE FROM session; DELETE FROM member"
```

What is connected at that moment ends when a device of that account next signs in or leaves. Deploying `apps/relay-cf` ends every connection at once.

In a package by somebody else the same goes, and this is how long it may take from the day it is known, until a version without it is out:

| How bad (CVSS), where Veynode uses what is weak | Until |
| --- | --- |
| Used against people already | 3 days |
| Critical, 9 or more | 7 days |
| High, 7 or more | 30 days |
| Anything else | 90 days |

When there is no version of it without the weakness, the package goes, or what is weak in it is switched off. When Veynode does not use what is weak, write down why, with a date, and raise it with the next release. All packages are raised at least every three months, weakness or not.

Where the Cyber Resilience Act counts for Veynode, one that is used against people, or a severe incident, is also reported on ENISA's reporting platform: a first word within 24 hours, more within 72 hours, and the whole within 14 days of the fix (for an incident, within a month). Where data of people got out, the GDPR has 72 hours for the data protection authority. Whether they count is a question for a lawyer, and best asked before.

## Taking one back

```sh
npm dist-tag add @veynode/cli@0.1.9 latest   # new installs get this one again
npm deprecate @veynode/cli@0.2.0 "Broken: install 0.2.1"
```

Computers update themselves within hours of `latest` (one with a beta follows `next` too). Those that have the broken one do not go back to a lower number, so do not wait with the next step.

Then release what was good under a higher number. One that npm has seen is gone, also after `npm unpublish`.

## What is at app.veynode.com/

The web app there, `install.sh` beside it, and the gateway under it are no part of a version: they meet programs of every version.

All of it was at veynode.com/next before, up to 0.2.3, and still answers there: the gateway is the same one with the same accounts, for programs that were not updated, and the app goes on for browsers that are signed in there, as nothing they keep comes along to another address. `/next/api` and the install scripts stay for good. The first time app.veynode.com goes out, the gateway goes first, in a run of its own, then the app, and only then a program that asks there, or the website. A change that needs more than one of them goes out in this order, which the workflow keeps when all are ticked:

1. The gateway, and before it its tables (`migrations/`). All programs that are out use it from then on, so what it says only grows. Where it cannot, and signs them out, have the program tried before, with Only try.
2. The program, until npm has it. The line that the app shows installs `latest`: so for everybody, also when it is a beta.
3. The app. A page that is open gets it when the person comes back to it.

The gateway has no accounts itself. It asks for them, by the binding `ACCOUNTS`, the Worker `veynode-cloud-gateway` of the Veynode before, which has a repository and releases of its own: it has to be there in the same Cloudflare account, and what `packages/relay/src/upstream.ts` asks has to stay in it.

The Apps of the Marketplace are no part of a version either: programs read them from `veynode.com/marketplace/v1/apps.json`, which has a repository of its own, `Veynode/marketplace`. It has to be there before the first program that asks for it.

What the gateway takes away goes the other way round: first the program, then the app, and the gateway last, in a run of its own. A gateway of one's own comes with the program, before or after the other computers have it: so a new program has to say in words what an old gateway cannot do, a new gateway what an old program cannot, and never with 401, or with 403 at `/api/devices`: those sign the program out.

A page that a node serves is always of that node's version; this one is of the last one deployed. So a higher `OLDEST_PROTOCOL` ([packages/protocol](packages/protocol/README.md#messages)) cuts off, the moment the app is deployed, every computer that was not updated since. From 0.2.0-beta.12 on such a computer is updated from the app itself, with a button, or updates by itself while nobody uses it. So npm has to have the program before the app is deployed, or the button finds nothing. An older one needs its person there, with `npm install -g @veynode/cli` and `vn restart`. A higher `PROTOCOL_VERSION` alone cuts off nobody.

`bunx wrangler rollback` in `apps/web` or `apps/relay-cf` brings the one before back. A migration stays, so it only adds. The tables from before `0003_gateway.sql` and the secrets `AUTH_SECRET` and `MAIL_FROM` are only for the versions of the gateway up to 0.2.0-beta.3, which had accounts of their own. Before the relay there is no way by that: Cloudflare goes back to no version without its class. For that, deploy the older source with `"exports": { "Hub": { "type": "durable-object", "state": "deleted" } }` in its `wrangler.jsonc`.

## Once

- In the repository's settings an environment `release`, for the tags `v*` only, and later, with a certificate of the kind "Developer ID Application", the secrets `APPLE_CODESIGN_P12` and `APPLE_CODESIGN_P12_PASSWORD`. The Mac's programs work without one: macOS asks who made a program only when a browser has downloaded it.
- A package has to be there before npm lets a workflow publish it. So the run of the first tag, best a beta, ends red at `publish`, and that version is published by hand from what it has packed, by a member of npm's organisation `veynode`: `rm -rf dist`, `gh run download <id of that run> -n packages -D dist`, `npm login` (npm shows everybody the mail address of that account), `bun scripts/release.ts publish`. Then, with npm 11.15 or later, for `@veynode/cli` and each `@veynode/cli-<kind>`: `npm trust github <package> --file release.yml --repo Veynode/veynode --env release --allow-publish`. Run the failed job again: it makes the release on GitHub.
- Within 48 hours release the first version without a `-` by its tag. npm forgets the trust if nothing uses it by then, and gives a package's first version to everybody as `latest`, also a beta.
