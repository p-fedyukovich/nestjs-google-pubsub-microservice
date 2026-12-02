## [12.0.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v11.1.0...v12.0.0) (2026-12-02)

### ⚠ BREAKING CHANGES

* **deps:** client instances can no longer share a reply
  subscription. Give every instance its own replyTopic and
  replySubscription (e.g. suffixed with the pod or host name); a shared
  one makes instances drop each other's replies.
* **deps:** Node.js 22.12 or later is required; Node.js 20 is no
  longer supported.

  * ci: check out sources in the integration job so .nvmrc is present

  upload-artifact skips hidden files by default, so .nvmrc was missing from the build artifact and setup-node failed in integration_tests. Check out the repository before downloading the artifact instead of including hidden files, which would also upload .git.

  * fix(server): use nestjs 12 request handling and drain replies on close

  - Run requests through handleRequest, so processing hooks run for them
    and a rejected handler is answered with an error. The message is
    still nacked under noAck.
  - Check request ids with assertValidPacketId and stringify patterns with
    getPatternAsString, so a deeply nested pattern no longer throws and
    gets redelivered forever.
  - Drop a request without a replyTo attribute before its handler runs.
    It used to add undefined to replyTopics, which made close() throw
    before the PubSub client was closed.
  - Cache each reply Topic in replyTopics (now a Map), so close() flushes
    the instances that batched the replies rather than new, empty ones.
  - close() waits up to the new gracePeriod option (default 10s) for the
    handlers in flight before flushing and closing the client.

  * fix(client): send object patterns as string attributes

  With useAttributes, send() put the pattern into the message attributes
  as it was, so an object pattern such as { cmd: 'sum' } made Pub/Sub
  reject the message. Normalize it to a string, as emit() already does.

  * test(e2e): cover the attributes wire format and reset static flags

  - The useAttributes=true block passed the option to the server, which
    ignores it, so both blocks sent JSON bodies. The controller's client
    now reads a static toggle that the block sets.
  - Reset the IS_NOTIFIED flags before each test, so a notification test
    can't pass on a flag left over from an earlier one.
  - The broadcast handler's stream never completes, so its servers use
    gracePeriod 0 rather than waiting out the default on close().

  * ci: type-check, load the built package and test the support matrix

  - Add npm run typecheck and run it in CI, as Vitest strips types
    without checking them.
  - Load dist with require() after the build: consumers load the
    CommonJS build, while the test suites run the TypeScript sources.
  - Add a compatibility job that runs the unit and e2e suites on Node
    22.12 with @google-cloud/pubsub 4, 5 and 6.

  * ci: lock the release tooling in its own lockfile

  npx -p pinned only the four top-level packages, so the rest of the
  tree was resolved fresh in the job that can publish to npm. Move
  semantic-release and its plugins to release/package.json with a
  lockfile, installed with npm ci --prefix release --ignore-scripts.

  * docs: update claude.md for request handling, shutdown and releases

  * fix(server): ack failed requests and keep acks of drained messages

  A request whose handler rejected was nacked after handleRequest had
  answered it with an error, so Pub/Sub redelivered it at once and every
  redelivery published another error reply: 63 handler calls and 63
  replies in 8 seconds on the emulator. The client nacks replies for ids it
  no longer waits for, so those replies cycled on its reply subscription.
  The request is now acked once the error has been replied. Events still
  nack on failure, so Pub/Sub retries them.

  close() closed the subscription before waiting for the handlers in
  flight. @google-cloud/pubsub closes with NackImmediately by default, so
  the messages being handled were nacked and redelivered even though
  their handlers finished and replied. close() now stops dispatching new
  messages, waits for the handlers and then for their acks within
  gracePeriod, and only then closes the subscription. Messages received
  while closing are neither acked nor nacked, so closing the subscription
  nacks them for redelivery. On the emulator, a request in flight during
  close() is answered once and no longer redelivered.

  * fix(client): ack and drop replies that no pending request waits for

  The client nacked a reply whose id matched no pending request, so that
  client instances sharing one reply subscription would pass it on until
  the instance that sent the request got it. A reply nobody waits for
  (a duplicate, a redelivery, or one that arrived after its request
  stopped waiting or after a restart) was nacked by every instance
  forever. A reply that wasn't JSON was nacked forever too.

  NestJS's built-in transports drop such replies: RMQ (direct reply-to),
  NATS (an inbox per request) and Kafka (a partition per client) route a
  reply to the instance that sent the request, and Redis and MQTT deliver
  every reply to every instance. The Pub/Sub transports for NestJS on npm
  don't implement request-response at all. Do the same here: ack and drop
  an unmatched or unreadable reply. The server already routes each reply
  to the replyTo topic of its request, so an instance with its own reply
  topic and subscription gets only its own replies. The README now says
  so under "Multiple client instances".
* **deps:** requires NestJS 12 and Node.js 20.19+ (Node.js 22+ when
  using @google-cloud/pubsub 6).


  * docs: update claude.md for nestjs 12 and the jest esm setup

  Note the NestJS 12 and pubsub 4-6 peer ranges and the Node 20.19+
  runtime minimum, and that Jest has to run with --experimental-vm-modules
  to load the ESM-only NestJS packages. Run single tests through the npm
  scripts.

  * test: switch from jest to vitest

  NestJS 12 packages are ESM-only. Jest can load them from CommonJS tests
  only through require(esm), which needs Node 24.9+ and the
  --experimental-vm-modules flag. Vitest runs ESM natively, so the flag
  goes away. NestJS's migration guide also recommends Vitest.

  - Replace jest, ts-jest and @types/jest with vitest, unplugin-swc and
    @swc/core. SWC compiles the specs so decorator metadata is emitted.
  - Add vitest.config.mts (unit) and tests/vitest.e2e.config.mts (e2e,
    files run sequentially because they share emulator resources), and
    drop the jest config and tests/jest-e2e.json.
  - Rewrite the four done-callback e2e tests with async/await, since
    Vitest has no done callback.
  - Import supertest as a default import: under ESM a namespace import
    can't be called.
  - Vitest doesn't type-check, so add vitest/globals types to the
    tsconfigs (the build config keeps only node types) and skipLibCheck
    for the e2e tsconfig; both tsc projects pass.
  - Update CLAUDE.md.

  * chore(deps): upgrade dev tooling, drop unused dependencies, clean audit

  npm audit went from 86 vulnerabilities (7 critical) to 0.

  Removed (unused or redundant):
  - release-it (releases use semantic-release), ts-loader (no webpack),
    ts-node and @types/uuid (never imported)
  - chai and @types/chai: Vitest's global expect is chai-based and supports
    the same assertion chains
  - @ryansonshine/commitizen and its cz adapter (an abandoned 2022 fork),
    replaced by commitizen 5 and cz-conventional-changelog
  - reflect-metadata from peerDependencies: the library never imports it,
    and @nestjs/common already requires it
  - semantic-release, its plugins and the conventionalcommits preset: the
    npm CLI bundled in @semantic-release/npm ships vulnerable tar and
    minimatch copies that npm audit reports and overrides cannot replace.
    release.yml now runs them through npx -p with pinned versions.

  Upgraded to current majors: commitlint 21, eslint 10 with
  typescript-eslint 8 (flat config in eslint.config.mjs), husky 9 (hooks in
  .husky/), lint-staged 17, prettier 3.10, sinon 22, supertest 7,
  TypeScript 6 (typescript-eslint does not support 7 yet), semantic-release
  26. tests/tsconfig.json keeps the old strict/rootDir behaviour under
  TypeScript 6's new defaults.

  Lint is clean for the first time: replace the three [@ts-ignore](https://github.com/ts-ignore) comments
  with described [@ts-expect-error](https://github.com/ts-expect-error) ones, drop an unused catch binding and
  turn a short-circuit expression into an if statement in
  gc-pubsub.server.ts. Chai-style assertions are exempt from
  no-unused-expressions in specs.

  CI and releases run on the active Node LTS from .nvmrc (26), which
  semantic-release 26 requires, with current majors of the GitHub actions.
  The Codecov step is removed because no coverage was ever collected.
  buffer-equal-constant-time still crashes on load under Node 26, but jwa
  2.x only loads it when crypto.timingSafeEqual is missing, so the package
  works on Node 26 (verified with a real JWT sign).

  Add an explicit { breaking: true, release: major } release rule.
  Without it the custom build(deps) rule turns a breaking build(deps)
  commit into a patch release.

  * build: require node.js 22.12 or later

  Node.js 20 reached end-of-life in April 2026, and @google-cloud/pubsub 6
  already needs Node.js 22. Raise engines.node to >=22.12.0 and update
  the README.

### Dependencies and Other Build Updates

* **deps:** support nestjs 12 and pubsub 5/6, require node 22.12 ([#63](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/63)) ([3f2a301](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/3f2a3017bf763fd78b66dd60dba6a40ca60cc05d)), closes [#58](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/58) [#59](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/59)
* publish only dist and exclude specs from build ([#60](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/60)) ([2325440](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/23254405da1a1ed968ba399eefa03b9f80ce2c1d))
