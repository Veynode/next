# Releases

A version is the one in `apps/node/package.json`, and a tag with that name:

```sh
git tag v0.2.0 && git push origin v0.2.0
```

[release.yml](.github/workflows/release.yml) then packs it for every kind of computer with [scripts/release.ts](scripts/release.ts), installs and starts it on each, and publishes it to npm. `1.0.0` is what everybody gets from then on; `1.0.0-beta.1` only comes with `npm install -g @veynode/cli@next`. npm is the only place it is kept: `install.sh` gets it from there too. When a run breaks off, as it does when GitHub has no Mac free for `make` within 15 minutes, run only its failed jobs again: each build is another one, and npm does not take a second one of a version.

Started by hand, on any branch, the workflow does the same but publishes nothing. On a Mac with Apple silicon, `bun scripts/release.ts make` and `try` do so too.

## Taking one back

```sh
npm dist-tag add @veynode/cli@0.1.9 latest   # new installs get this one again
npm deprecate @veynode/cli@0.2.0 "Broken: install 0.2.1"
```

Then release what was good under a higher number. One that npm has seen is gone, also after `npm unpublish`.

## Once

- In the repository's settings an environment `release`, for the tags `v*` only, and later, with a certificate of the kind "Developer ID Application", the secrets `APPLE_CODESIGN_P12` and `APPLE_CODESIGN_P12_PASSWORD`. The Mac's programs work without one: macOS asks who made a program only when a browser has downloaded it.
- A package has to be there before npm lets a workflow publish it. So the run of the first tag, best a beta, ends red at `publish`, and that version is published by hand from what it has packed, by a member of npm's organisation `veynode`: `rm -rf dist`, `gh run download <id of that run> -n packages -D dist`, `npm login` (npm shows everybody the mail address of that account), `bun scripts/release.ts publish`. Then, with npm 11.15 or later, for `@veynode/cli` and each `@veynode/cli-<kind>`: `npm trust github <package> --file release.yml --repo Veynode/next --env release --allow-publish`. Run the failed job again: it makes the release on GitHub.
- Within 48 hours release the first version without a `-` by its tag. npm forgets the trust if nothing uses it by then, and gives a package's first version to everybody as `latest`, also a beta.
- `bun run --cwd apps/web deploy` puts `apps/web/hosted` at veynode.com/next/. A release does not need it, only a change to what is in there does.
