# Contributing to Trycord

Thanks for stopping by. Trycord is open source, and contributions are welcome. A few notes before you open an issue or pull request.

## Ground rules

- **Keep changes small and focused.** One concern per pull request. Don't bundle unrelated changes.
- **Don't break what works.** If you're unsure whether a refactor is safe, discuss it in an issue first or keep the change minimal.
- **No fabricated content.** Don't add fake contributors, metrics, testimonials, history, or other misleading project information. Commit messages should describe real changes.
- **Write for the next maintainer.** Use domain names and small modules with clear ownership. Explain non-obvious constraints and tradeoffs, not what the next line of code already says.
- **Match the existing style.** The current web app is React and TypeScript, built with Vite. Extend its existing components and keep compatibility changes in the retained plain-module clients scoped.
- **Keep the tree tidy.** Update the canonical document rather than adding a second copy. Remove superseded notes after moving anything still useful; leave scratch logs, screenshots and one-off local scripts out of commits.
- **Don't add unnecessary dependencies.** If something can be implemented cleanly using the existing stack, prefer that over introducing another package.
- **A control that does nothing is worse than no control.** If a button, a setting or an endpoint is offered, it has to do the thing it says. A feature that is not implemented should be absent or plainly marked as not implemented — not a placeholder that reports success.
- **No new Activity or mode without a dashboard kill switch.** Register an independent, live Boolean switch under Admin → Configuration → Features and availability. New modes default off. Gate entry, matchmaking and gameplay on the server as well as on the launcher; test direct access with the mode and master switched off. Opt-in previews count. Never delete saves when disabling a mode. Document what happens to matches already in progress. For other operator-controlled features, include the dashboard control in the same change.
- **Write the test that would have caught the defect.** A fix without one will be broken again, and the next person will not know what it was.

## The shape of the repository

Start with the product boundary that owns the behavior you want to change.

| Tree | What it is | The rule |
|---|---|---|
| `backend/` | The API, the realtime gateway, the WebSocket server, the public site server | CommonJS, Express, one database module (`src/db/index.js`) that is the only place that speaks SQL dialect |
| `frontend/` | Current web app and legacy clients | `frontend/src/` is the current React app. `packages/` contains shared browser modules; `js/` and `mobile/` hold legacy clients. |
| `public/` | The public website and the legal documents | Plain HTML and CSS with no build step, apart from the generated stylesheet |
| `native/` and `trycord-desktop/` | Native client projects and Electron desktop distribution | Build and test each with its documented toolchain; do not assume web verification covers the native shell. |
| `sdk/trycord-botjs/` | Published bot SDK | Check the package exports and both module builds when changing the public SDK contract. |

The backend's subsystems are one directory each under `backend/src/services/`, and
`backend/src/db/tables/` holds the data model — one module per concern. A new
table is a new module, and it is added to the list in
`backend/src/db/tables/index.js` **in dependency order**: MySQL checks a
referenced table when the referencing one is created, so a table that points at
one declared later cannot be created. There is a test for this.

`docs/services.md` is the map of where every subsystem lives and what boundary
it has. `docs/architecture.md` is the reference for the parts that are easy to
get wrong.

## Workflow

1. Fork the repository and create a branch from `main`, for example:
   - `fix/chat-scroll`
   - `add/invite-expiry`
   - `improve/reconnect-handling`
2. Make your change and keep the diff reviewable.
3. Verify your change locally. At minimum, make sure the affected application starts and the functionality you changed works.
4. Open a pull request against `main` using the provided template.
5. Explain what you changed, why you changed it, and what you tested.

### Repository branches

The repository uses these branches:

- `main` contains the complete project and is what a pull request targets.
- `release/*` carries a release line while it is being prepared.

When contributing, branch from `main` unless a different base branch is explicitly requested.

## Local tooling and source provenance

Shared engineering guidance belongs in this document or the relevant project
documentation. Machine-specific settings and coding-tool instructions are not
project policy and must not go into source, commits or release packages.
Git ignores the local paths; a pull request check also catches accidental staging
with `git add -f`. Run the check locally:

```sh
node frontend/scripts/check-private-development-paths.mjs
```

Adding an ignore rule does not remove a file already tracked. For a confirmed
private file, remove only its index entry with `git rm --cached -- <path>` and
verify the working copy is still there. Do not rewrite shared history. Treat
previously published credentials as exposed and follow [SECURITY.md](SECURITY.md).
Do not strip licenses, citations, attribution, or provenance to hide the tooling
used. Contributors are responsible for understanding and validating their changes
regardless of how the code was written.

## Commit messages

Keep commit messages short, lowercase, and written in the present tense.

Good examples:

```text
fix chat layout on smaller screens
add server discovery endpoint
improve reconnect handling
update community permissions
```

Keep one logical change per commit.

Don't rewrite public history or force-push branches that other contributors are actively using.

## Development setup

### Server

```bat
cd backend
npm install
copy .env.example .env
```

Fill in `JWT_SECRET` and the database configuration as described in `.env.example` and the README.

Then:

```bat
npm run migrate
npm start
```

The development server runs at:

```text
http://localhost:9971
```

### The client

Build the current web app with:

```sh
cd frontend
npm ci
npm run build
```

The build stages the app in `frontend/dist/`. Start the backend to verify
the bundled application against the API and gateway.

The legacy stylesheets are **generated**. Edit the source layer under `frontend/css/`
or `frontend/mobile/css/` and run:

```bat
cd backend
npm run css
```

Never hand-edit `frontend/css/app.css` or `frontend/mobile/css/app.css` —
they are build output, and the next build will overwrite you.

### The native client

The native client is a separate project under `native/`, with its own
toolchain and its own build. It is **not** part of the server's `npm install`
and it does not share a build with the web client. `native/README.md` says
what it needs.

## Tests

```bat
cd backend
npm test
```

That runs everything: the unit tests, the integration tests, the journey
tests and the protocol tests. It takes about half a minute and it never
touches the instance you are serving — the database is a temporary file, the
port is free, and the signing secret is the run's own.

Run the current frontend and legacy browser tests together with
`cd frontend && npm test`. Run the public site checks from the repository
root with `node --test "public/tests/**/*.test.js"`.

**A test has to assert behaviour, not the presence of code.** "The route
exists" is not a test; "the route refuses somebody who is not a member" is.

## Before opening a pull request

Make sure:

- [ ] The change is focused on one purpose.
- [ ] The affected application starts successfully.
- [ ] The changed functionality has been exercised against a running instance, and
      `docs/verification-matrix.md` says how.
- [ ] There is a test for the new behaviour, and for the defect if this is a fix.
- [ ] For UI changes, keyboard navigation, focus, accessible labels and applicable
      reduced-motion behavior were checked in the affected entry point.
- [ ] For data or permission changes, check both allowed and denied behavior and
      keep private data out of logs, error responses and public artifacts.
- [ ] For deployment changes, verify the self-hosted path and describe what operators
      must configure, how to check readiness and what rollback does or does not preserve.
- [ ] You haven't introduced unnecessary dependencies.
- [ ] You haven't added unrelated formatting or refactoring.
- [ ] If you changed the schema, the change is in `db/tables/` and the tables are
      declared after every table they point at.
- [ ] If you changed the environment, the variable is in `backend/.env.example`
      and `tests/integration/environment-template.test.js` is green.
- [ ] Commit messages describe the actual changes.
- [ ] The pull request explains what changed and what was tested.

## Documentation

Documentation is part of the change, not a follow-up. The documents that
matter most, and what each is for:

| Document | What it is |
|---|---|
| `docs/architecture.md` | The reference: where things live, the decisions that are easy to get wrong, and how to verify |
| `docs/services.md` | The service map: what runs in the API process, what runs separately, what is optional |
| `docs/selfhosting.md` | What an operator has to configure, and what breaks when they do not |
| `docs/continuum.md` | The federation protocol, the relay rules, and what does not cross |
| `docs/dashboard.md` | The two dashboard deployment modes and the contract between them |
| `docs/extensions.md` | The extension model, the capability grants, and what the sandbox does and does not do |
| `docs/api/` | The developer platform: the versioned surface, the scopes, the events |
| `docs/audit/` | The security, licensing and performance reviews, each finding marked verified or read |
| [Aether and Activities](docs/aether-maintainers.md) | Engine boundaries, asset provenance, staged-build and title review gates |
| `docs/verification-matrix.md` | Test coverage, verified workflows, and remaining gaps |

## Deployment

The Cloudflare deployment lives in a separate repository,
`trycord/.trycord-cloudflare`, so the static site build is not entangled with
the product. The official website and the API are two deployments of the same
software, which is also why nothing in the client hardcodes the official
domain — a self-hosted instance serves its own client from its own origin.

## Reporting bugs

Use the bug report template when reporting a bug.

Include:

- What you did
- What you expected to happen
- What happened instead
- Operating system
- Trycord version or commit
- Whether you're using the official instance or a self-hosted instance
- Relevant console or server errors

Console and server logs are especially helpful when diagnosing problems.

## Security issues

Please don't open public issues for sensitive security vulnerabilities.

See [SECURITY.md](SECURITY.md) for information about reporting security issues privately.
