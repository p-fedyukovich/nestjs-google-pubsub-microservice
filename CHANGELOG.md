## [12.8.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.7.1...v12.8.0) (2026-12-06)

### Features

* **client:** create a reply topic and subscription per connection ([7c2bb74](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/7c2bb74409479139e94fa7f81edd84ade3991cfc))

## [12.7.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.7.0...v12.7.1) (2026-12-06)

### Bug Fixes

* keep event listeners across restarts and support them on the client ([c35ddcb](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/c35ddcbfb2615db51cd52079018025ede124c24e))

## [12.7.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.6.2...v12.7.0) (2026-12-06)

### Features

* emit the status of the server and the client ([0583f6e](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/0583f6e1917e1206e53e3188d4f4a6ab13bdb086))

## [12.6.2](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.6.1...v12.6.2) (2026-12-06)

### Bug Fixes

* **client:** acknowledge every reply it receives ([6522583](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/652258397404be9055c943a7591b770d7ac5e941))
* **server:** release the client when listen() fails or runs again ([4054ff2](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/4054ff2d55c9c2363dea389746627ba9a629ec1e))

## [12.6.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.6.0...v12.6.1) (2026-12-06)

### Bug Fixes

* embed the typescript sources in the published source maps ([77ed955](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/77ed955ddec6ad99fd1349fca5db823e9e628efd))
* **server:** release the client and subscription in close() ([4f39d17](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/4f39d17ef2d5ecffaaecef6da1efbe2f0afa52a9))

## [12.6.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.5.1...v12.6.0) (2026-12-06)

### Features

* export separate server and client option types ([#84](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/84)) ([bc0a583](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/bc0a58392d0c53cc70f8b0546778e6dd78b66b72))

## [12.5.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.5.0...v12.5.1) (2026-12-06)

### Bug Fixes

* keep type docs in the package and fail send() without reply options ([#78](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/78)) ([58661a7](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/58661a75bf61d439bc56b0a94a2cc47b4e8af1c8))

## [12.5.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.4.1...v12.5.0) (2026-12-06)

### Features

* drop requests whose timeout ran out ([#76](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/76)) ([989412f](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/989412ffe7726788d310c30b581d2e916b452bcf))

## [12.4.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.4.0...v12.4.1) (2026-12-06)

### Bug Fixes

* leave full resource names unscoped ([#75](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/75)) ([8e9fc37](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/8e9fc373abfb2911bf4d339651d4915507f57db8))

## [12.4.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.3.1...v12.4.0) (2026-12-06)

### Features

* **server:** route messages from non-nest publishers ([#74](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/74)) ([a36f382](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/a36f382937d0eb3771740c3a17ed0763972e85cc))

## [12.3.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.3.0...v12.3.1) (2026-12-06)

### Bug Fixes

* emit streamed replies in the order they were published ([#73](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/73)) ([76cfff5](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/76cfff5b2bd241fcb64f9467474c94876bf4135f))

## [12.3.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.2.0...v12.3.0) (2026-12-06)

### Features

* let the topic be provisioned apart from the subscriptions ([#72](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/72)) ([16623a9](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/16623a94aa59d4dfe722161bd5f38149f83b3ab8))

## [12.2.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.1.2...v12.2.0) (2026-12-06)

### Features

* add settings for the subscriptions the transport creates ([#70](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/70)) ([43180a6](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/43180a6e155838d9fc57bff0827d97dc453189c1))

## [12.1.2](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.1.1...v12.1.2) (2026-12-05)

### Bug Fixes

* **client:** publish primitive payloads in attributes mode ([#69](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/69)) ([fb96067](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/fb96067b3ac27b98325cb6939037ae7ae30218dc))

## [12.1.1](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.1.0...v12.1.1) (2026-12-05)

### Bug Fixes

* **client:** share one connection between concurrent connect() calls ([#68](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/68)) ([5c0ce64](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/5c0ce64b8d9d3b9f6903f05b9d47d3277e6b7b49))

## [12.1.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v12.0.0...v12.1.0) (2026-12-05)

### Features

* publish messages with attributes and ordering keys ([#67](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/67)) ([854fb93](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/854fb93220474d867123b68b5d0429c40f9ceeee))

## [12.0.0](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/compare/v11.1.0...v12.0.0) (2026-12-02)

### ⚠ BREAKING CHANGES

* NestJS 12 is required: the `@nestjs/common`, `@nestjs/core` and `@nestjs/microservices` peers are `^12.0.0`.
* Node.js 22.12 or later is required. Node.js 20 is no longer supported.
* Client instances can no longer share a reply subscription. Give every client instance its own `replyTopic` and `replySubscription`, for example suffixed with the pod or host name. A client acks and drops a reply that none of its pending requests waits for, so instances sharing a reply subscription would drop each other's replies. See [Multiple client instances](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice#multiple-client-instances) in the README.

### Features

* Support NestJS 12 and `@google-cloud/pubsub` 5 and 6. The `@google-cloud/pubsub` peer range is `^4.0.0 || ^5.0.0 || ^6.0.0`. `reflect-metadata` is no longer a peer dependency, since `@nestjs/common` requires it already. Closes [#58](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/58) and [#59](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/59).
* **server:** new `gracePeriod` option (default `10000` ms). On `close()`, the server stops dispatching messages and waits up to this long for the requests and events being handled to finish, publish their replies and be acknowledged, before it closes the subscription. Messages received meanwhile are redelivered, possibly to another instance. A handler whose stream never completes delays shutdown by the whole period.
* **server:** requests run through NestJS's `handleRequest`, so processing hooks run for them.

### Bug Fixes

* **server:** a request whose handler rejects is answered with an error and acknowledged. It used to be nacked and redelivered at once, and every redelivery published another error reply. Events still nack on failure, so Pub/Sub retries them.
* **server:** `close()` no longer nacks the messages being handled. It used to close the subscription first, so a request answered during shutdown was redelivered and handled twice.
* **server:** `close()` flushes the topic instances that batched the replies, instead of new, empty ones.
* **server:** a request without a `replyTo` attribute is logged and dropped before its handler runs. It used to run the handler, fail to send the reply and make `close()` throw before it closed the client.
* **server:** a deeply nested pattern no longer throws and gets redelivered forever, and request ids are validated.
* **client:** with `useAttributes`, `send()` no longer fails for object patterns such as `{ cmd: 'sum' }`. Pub/Sub rejected them as attribute values, so they are now sent as strings, as `emit()` already did.
* **client:** a reply that matches no pending request, or that isn't JSON, is acknowledged and dropped, as NestJS's built-in transports do. It used to be nacked and redelivered forever.

### Dependencies and Other Build Updates

* **deps:** support nestjs 12 and pubsub 5/6, require node 22.12 ([#63](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/63)) ([3f2a301](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/3f2a3017bf763fd78b66dd60dba6a40ca60cc05d)), closes [#58](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/58) [#59](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/59)
* publish only dist and exclude specs from build ([#60](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/issues/60)) ([2325440](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/commit/23254405da1a1ed968ba399eefa03b9f80ce2c1d))
