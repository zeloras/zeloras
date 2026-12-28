# Site pipeline

Everything published from this repository is generated from a single file:
**[`data/profile.yaml`](../data/profile.yaml)**.

```
data/profile.yaml ──┬─► index.html, team/, cv/, cv/<partner>/   (+ /ru/, /de/, /es/)
                    ├─► README.md                          (GitHub profile)
                    ├─► assets/artifacts/{resume,cv}[.<partner>][.<lang>].md
                    └─► assets/pdf/{resume,cv}[.<partner>][.<lang>].pdf
                          ▲
data/translations/<lang>.yaml (generated, cached by source hash)
```

Generated files carry a `DO NOT EDIT` header. Editing them by hand does nothing:
CI regenerates from the YAML and overwrites the change.

## Changing anything

Edit `data/profile.yaml`, commit, push to `master`. That's the whole workflow —
the GitHub Action rebuilds the pages, markdown and PDFs and commits the result
back. New job, new skill, new phone number, extra language: all one file.

To preview locally first:

```bash
npm ci && npm run build && npm run build:pdf
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run build` | HTML + markdown for every configured language |
| `npm run build:pdf` | The same, plus PDFs for entries whose content changed |
| `npm run check` | Fails if generated files drift from the YAML (runs on PRs) |
| `npm run translate` | Refreshes `data/translations/*.yaml` for stale languages |
| `npm run translate:force` | Re-translates everything, ignoring the cache |

## How the pieces fit

| File | Role |
| --- | --- |
| `data/profile.yaml` | The single source of truth. The only file you edit. |
| `data/translations/<lang>.yaml` | Machine translation cache. Regenerated when the English text changes. |
| `build/build.mjs` | Orchestrator: renders artifacts, writes only what changed, drives PDFs. |
| `build/lib/profile.mjs` | Loads the YAML and overlays a translation for one language. |
| `build/lib/site.mjs` | HTML pages, per language, with nav + language switcher. Team cards come from the `team` list in `data/profile.yaml`. A member with `page` (for example `cv/ponich`) gets a matching CV in every locale. |
| `build/lib/cv.mjs` | Normalizes the founder CV and any partner CVs for HTML, markdown, and PDF renderers. |
| `build/lib/docs.mjs` | `README.md`, `resume.md`, `cv.md`. |
| `build/lib/print.mjs` | Self-contained print HTML behind the PDFs (no web fonts, renders offline). |
| `build/lib/pdf.mjs` | Headless Chrome wrapper. |
| `build/translate.mjs` | Translation via an OpenAI-compatible endpoint. |
| `assets/css/styles.css` | Hand-maintained. Not generated. |

## Adding a language

Add the code to `site.languages` and a display name to `site.language_names`:

```yaml
site:
  languages: [en, ru, de, es, fr]
  language_names:
    fr: Français
```

The next CI run translates it and publishes `/fr/` plus `cv.fr.pdf` and
`resume.fr.pdf`. The language switcher picks it up automatically.

## Translation provider

`build/translate.mjs` posts to an OpenAI-compatible chat-completions endpoint.
Every supported provider speaks that same shape, so switching is configuration,
not code — set `MODELS_PROVIDER`:

| `MODELS_PROVIDER` | Endpoint | Default model | API key |
| --- | --- | --- | --- |
| `ollama` *(default)* | `https://ollama.com/v1/chat/completions` | `gpt-oss:120b` | `OLLAMA_API_KEY` |
| `ollama-local` | `http://localhost:11434/v1/chat/completions` | `gpt-oss:20b` | none |
| `openrouter` | `https://openrouter.ai/api/v1/chat/completions` | `openai/gpt-4o-mini` | `OPENROUTER_API_KEY` |
| `openai` | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` | `OPENAI_API_KEY` |
| `custom` | `MODELS_ENDPOINT` | `MODELS_MODEL` | `MODELS_TOKEN` |

`MODELS_MODEL`, `MODELS_ENDPOINT` and `MODELS_TOKEN` override the preset for the
primary provider. `OPENROUTER_MODEL` and `OPENAI_MODEL` override the fallback
models. CI uses the default `ollama` path and reads `OLLAMA_API_KEY`,
`OPENROUTER_API_KEY`, and `OPENAI_API_KEY`. If Ollama Cloud is missing a key or
returns an error (`401`, `403`, `429`, `5xx`, or a network failure), translation
falls back to OpenRouter and then OpenAI. Run
`MODELS_PROVIDER=ollama-local npm run translate` to work against a local daemon
instead.

> **Why the provider layer exists:** the pipeline originally used GitHub Models
> with the workflow's built-in `GITHUB_TOKEN`. GitHub Models was retired on
> 2026-07-30 and now answers `410 github_models_retirement_brownout`. The model
> layer is a door, not a platform — keep it swappable.

If translation fails, the workflow step is marked failed (`continue-on-error:
true`) and the rest of the build proceeds: affected languages keep their last
cached translation, or stay unpublished if they never had one.

Translations are cached by a SHA-256 of the translatable English strings, so a
language is only re-translated when the source text actually changes. Field
paths listed in `SKIP` (names, URLs, photos, tech stacks, dates, team ids, and
engagement labels such as External Partner) are never sent for translation and
always stay in English.

## PDFs

Rendered by headless Chrome from `build/lib/print.mjs`. `assets/pdf/.manifest.json`
maps each PDF to the hash of the HTML it came from, so unchanged documents are
not re-rendered — that keeps binary churn out of the git history.

Chrome is located via `CHROME_PATH`, then the usual macOS/Linux install paths.
CI installs Google Chrome if the runner image does not already have it.

## CI

`.github/workflows/site.yml`:

- **pull_request** → `npm test` and `npm run check`. Fails if the committed
  output does not match `data/profile.yaml`.
- **push to master / manual dispatch** → translate, build, render PDFs, commit
  the result back as `github-actions[bot]` with `[skip ci]`.

`data/translations/**` is excluded from the push trigger so the bot's own commit
cannot re-trigger the workflow.
