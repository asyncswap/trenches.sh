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
bun postbuild.ts # legal pages, headers, card image
```

`postbuild.ts` writes `/terms`, `/privacy` and `/license` as real files, since
static hosting has no router. Those pages render `../rust-bot/docs/*.md`,
imported as text at build time — the site and the app's own docs come from one
source.

## Deploy

```sh
bunx wrangler pages deploy dist --project-name trenches
```

## Notes

- Display face is [Departure Mono](https://departuremono.com) (SIL OFL), self-hosted.
- No third-party requests at runtime.
