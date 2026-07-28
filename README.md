# trenches.sh

Marketing site for **Trenches**, a terminal trading dashboard.

![Trenches](./og.png)

## Develop

```sh
bun install
bun dev          # http://localhost:3000
```

## Build

```sh
bun run build    # → dist/
```

`build` runs `build.ts` (bundles the two HTML entries) then `postbuild.ts`,
which writes `/terms`, `/privacy` and `/license` as real files — static hosting
has no router, so the `Bun.serve` routes that handle them in dev do not exist in
production. It also copies `og.png` unhashed and writes `_headers`.

The legal pages live in `src/docs/` and are the site's own — the app ships
separate in-app docs, written for someone already running it. Those pages render `../rust-bot/docs/*.md`,
imported as text at build time — the site and the app's own docs come from one
source.

## Deploy

```sh
bunx wrangler pages deploy dist --project-name trenches
```

## Notes

- Display face is [Departure Mono](https://departuremono.com) (SIL OFL), self-hosted.
- No third-party requests at runtime.
