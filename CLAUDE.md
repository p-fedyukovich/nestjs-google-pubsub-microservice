# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`nestjs-google-pubsub-microservice` is a published npm library: a custom NestJS microservice transport for Google Cloud Pub/Sub. It ships a server strategy (`GCPubSubServer`) and a client proxy (`GCPubSubClient`). NestJS 12, `@google-cloud/pubsub` 4–6, and `rxjs` are **peer dependencies**. They appear only in `devDependencies` and must not be moved to `dependencies`. The library supports Node 22.12+ (`engines`). Development and CI (PR checks and releases) run on the active Node LTS, set in `.nvmrc` (26); the workflows read it through `node-version-file`. `buffer-equal-constant-time` (via `google-auth-library` → `jws` → `jwa`) crashes on load under Node 26, but `jwa` 2.x only requires it as a fallback when `crypto.timingSafeEqual` is missing, so it is never loaded on Node.

Tests run on Vitest, because NestJS 12 packages are ESM-only and Jest can load them only with `--experimental-vm-modules`. Vitest does not type-check: `npm run typecheck` runs `tsc --noEmit` over `tsconfig.json` (lib + unit specs) and `tests/tsconfig.json` (e2e), and CI runs it. Tests run the TypeScript sources, not the CommonJS `dist` that consumers `require()`, so CI also loads `dist` with `require()` after the build. A `compatibility` job in `pr.yml` runs the suites on Node 22.12 with `@google-cloud/pubsub` 4, 5 and 6. Specs are compiled with SWC (`unplugin-swc`) so decorator metadata is emitted. Test globals (`describe`, `it`, `beforeEach`, …) come from Vitest's `globals: true`.

## Commands

```bash
npm run build          # tsc -p tsconfig.build.json → dist/ (excludes *.spec.ts; only dist/ is published via "files")
npm run lint           # eslint --fix over lib/**/*.ts (flat config in eslint.config.mjs)
npm run format         # prettier over all .ts
npm test               # unit tests: vitest (vitest.config.mts), lib/**/*.spec.ts colocated with sources
npm run typecheck      # tsc --noEmit over the lib/unit-spec and e2e projects
npm run test:e2e       # e2e tests in tests/e2e (tests/vitest.e2e.config.mts, files run sequentially; needs Pub/Sub emulator, see below)
```

Run a single test file or test case:

```bash
npm test -- lib/gc-pubsub.server.spec.ts -t "handleMessage"
npm run test:e2e -- tests/e2e/sum-gc-pubsub.spec.ts
```

E2E tests need the Pub/Sub emulator on `localhost:8681`:

```bash
docker compose up -d
```

The emulator image in `docker-compose.yml` is pinned to a specific `google-cloud-cli:<version>-emulators` tag. Google removes old tags over time, so if the pull fails with `not found`, bump the tag to a current one. The e2e controllers set `apiEndpoint: 'localhost:8681'` and `projectId: 'microservice'` directly. CI also sets `PUBSUB_EMULATOR_HOST=localhost:8681`.

## Architecture

All library code is in `lib/`. `lib/index.ts` is the public API surface. `gc-pubsub.utils.ts` and `gc-pubsub.events.ts` are not re-exported from it.

- **`GCPubSubServer`** (extends Nest `Server`, implements `CustomTransportStrategy`): `listen()` creates or validates one topic and one subscription, then calls `handleMessage` for each message. A message with no pattern (neither the `pattern` attribute nor one in the deserialized body) goes to the `getPattern` option when it is set: a pattern it returns makes the message an event whose data is the whole body (parsed JSON, or the raw `Buffer` if the body is not JSON), without the deserializer, since non-Nest bodies such as CloudEvents have `data`/`id` fields it would read as a packet. `undefined` leaves the message to the usual path; a throw logs and drops it. Packets with no `id` are events and go to `handleEvent`. Packets with an `id` are RPC requests: the id is checked with `assertValidPacketId`, a request without a `replyTo` **attribute** is logged and dropped before its handler runs, and the handler runs through Nest's `handleRequest` (processing hooks, error reply when it rejects). The response is published to the topic named in `replyTo`, with the attributes `id`, `stream` and `seq`: the replies to one request are numbered 0, 1, 2, … (`seq`) in the order Nest publishes them, under a random `stream` id per handled request, since several servers can answer one request (the broadcast e2e test). A reply that fails to publish gives its number to the next one, so the client never waits on a gap. Patterns are stringified with `getPatternAsString`. Each reply `Topic` instance is cached in `replyTopics` (a `Map` by name) so that `close()` flushes the same instances that batched the replies. Event listeners registered with `on()` before `listen()` are queued in `pendingEventListeners` and attached once the subscription exists.
- **`GCPubSubClient`** (extends Nest `ClientProxy`): `connect()` creates or validates the request topic. If both `replyTopic` and `replySubscription` are set, it also creates the reply topic/subscription and listens on it. Without both of them, `send()` (RPC) never receives a response and only `emit()` (events) works. `handleResponse` matches replies to pending callbacks in `routingMap` by correlation id, taken from the message attribute `id` or from the body. Pub/Sub does not keep replies in order, so replies with a `seq` attribute go through `emitInOrder`, which holds them in `replySequences` (per request, then per `stream`) until every earlier one of the same stream was emitted, and drops redelivered ones. Without it, a stream's last (`isDisposed`) reply could complete the observable before the earlier values arrive. Replies without `seq` (older servers) are emitted as they arrive. The ordering-key alternative was not used: it only works on reply subscriptions created with message ordering, so existing deployments would keep the race. A reply that matches no pending request, or can't be read, is acked and dropped (as Nest's built-in transports do), never nacked: every client instance has to have its own reply topic and subscription (README, "Multiple client instances"), so the reply belongs to no other instance.
- **Wire format**: there are two modes, controlled by the client's `useAttributes`. By default the whole serialized packet `{pattern, data, id}` is the JSON body. With `useAttributes: true`, only `data` goes in the body and `pattern`/`id`/`replyTo` go in message attributes, which supports non-Nest consumers and subscription filters. The server handles both: it checks `attributes.pattern` first. If you change one side, keep both formats working on both sides.
- **Resource provisioning** (the same in client and server): `init` (default `true`) creates topics and subscriptions and ignores gRPC code `ALREADY_EXISTS` (6). With `init: false`, `checkExistence` (default `true`) only verifies that they exist and throws if they don't. With both set to `false`, the resources are used as they are. `topicInit` and `topicCheckExistence` override them for the topic named in `topic` only (the reply topic and all subscriptions keep following `init`/`checkExistence`), and default to their values; they let a server attach a subscription to a topic in another project it can't create or read. `subscriptionFilter` (server) and `replySubscriptionFilter` (client) are applied only when a subscription is created through `PubSub.createSubscription`. They have no effect on a subscription that already exists.
- **`scopedEnvKey`** is prepended to every topic and subscription name on both client and server (`scopeName` in `gc-pubsub.utils.ts`), so developers can share one Pub/Sub project. Full resource names (starting with `projects/`) are left as they are: they name one exact resource, often a topic in another project (`topicInit`), where a prefix would make the name invalid.
- **Ack behavior**: with `noAck` (default `true`), the server acks after the handler runs (`processMessage`). If `handleMessage` throws, it nacks, so Pub/Sub redelivers the message immediately. That applies to events: a request whose handler rejects has already been answered with an error by `handleRequest`, so `handleMessage` swallows the rejection and the request is acked. Redelivering it would run the handler again and publish another reply for an id the client no longer waits for. With `noAck: false`, handlers ack manually through `GCPubSubContext.getMessage().ack()`. A message whose body is not JSON is logged and dropped without being dispatched, unless `getPattern` gives it a pattern. Under `noAck` it is still acked.
- **Shutdown**: the server's `close()` sets `isClosing` (messages received from then on are not dispatched, nor acked or nacked), waits up to `gracePeriod` for the handlers in flight (`waitForHandlersInFlight`) and then for their acks (`waitForMessagesInFlight`, same deadline), and only then closes its subscription, flushes the reply topics and closes the `PubSub` client. The subscription must stay open until the acks are made: `@google-cloud/pubsub` closes with `NackImmediately` by default, which nacks every message still being handled; the client's `close()` flushes its topic, then closes its reply subscription and the `PubSub` client. Both go through the callback-to-promise helpers in `gc-pubsub.utils.ts`. Consumers have to call `client.close()` in `onApplicationShutdown`, or acks/publishes can be lost.

Defaults for every option are in `gc-pubsub.constants.ts`. The README options table is the user-facing documentation, so update it when you add an option to `GCPubSubOptions`.

E2E fixtures: `tests/src/*.controller.ts` are HTTP controllers that wrap a `GCPubSubClient`. The `tests/e2e/*.spec.ts` specs start a Nest app with `GCPubSubServer` connected as a microservice and drive it over HTTP using supertest. Assertions use chai-style chains (`expect(x).to.be.true`, `.to.eql(...)`) on Vitest's global `expect`, which is built on chai; `chai` itself is not a dependency. Vitest has no `done` callback, so write async tests with `async`/`await`.

## Conventions

- Commits must follow Conventional Commits (commitlint, Angular preset, enforced by the husky `commit-msg` hook in `.husky/`). `npm run cm` opens commitizen. The husky pre-commit hook runs prettier on staged `.ts` files through lint-staged.
- Releases are automated: semantic-release runs on push to `master` (`.github/workflows/release.yml`, config in the `release` section of `package.json`). The commit type decides the version bump: a breaking change (`!` or a `BREAKING CHANGE:` footer, any type) → major, `feat` → minor, `fix` and `build(deps)` → patch. The explicit breaking rule in `releaseRules` is required: without it the custom `build(deps)` rule would turn a breaking `build(deps)` commit into a patch. Other types (`ci`, `chore`, `docs`, `build` without `deps`, …) don't release. Choose commit types with that in mind.
- semantic-release and its plugins are not devDependencies: the npm CLI bundled in `@semantic-release/npm` carries vulnerable `tar`/`minimatch` copies that `npm audit` reports and `overrides` cannot replace. They have their own `release/package.json` and lockfile, which `release.yml` installs with `npm ci --prefix release`; bump them there (`npm install --prefix release <pkg>@<version>`).
- After each release, semantic-release itself commits `package.json`, `package-lock.json` and `CHANGELOG.md` back to `master` as `chore(release): X.Y.Z [skip ci]`. Don't edit `version` or `CHANGELOG.md` by hand.
- Never write the literal skip markers (`[skip ci]`, `[ci skip]`, `[no ci]`) anywhere in your own commit messages, including the body. GitHub skips all workflows for that commit, so a PR gets no checks.
- Release auth uses no long-lived secrets. npm publishes through trusted publishing (OIDC), set up on npmjs.com for `release.yml`. GitHub access uses the job's built-in `GITHUB_TOKEN`. The job needs `permissions` with `contents`, `issues`, `pull-requests` write and `id-token: write`. Renaming `release.yml` breaks npm publishing until the trusted publisher on npmjs.com is updated.
- TypeScript has `strict: true` but `strictNullChecks: false`.
