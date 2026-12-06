# NestJS Google Cloud Pub/Sub Microservice Transport

<p align="center">
  <a href="https://nestjs.com/" target="_blank"><img src=".github/assets/nestjs.svg" height="100" alt="NestJS logo" /></a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://cloud.google.com/pubsub" target="_blank"><img src=".github/assets/pubsub.svg" height="100" alt="Google Cloud Pub/Sub logo" /></a>
</p>

A [NestJS microservice](https://docs.nestjs.com/microservices/basics) transport for [Google Cloud Pub/Sub](https://cloud.google.com/pubsub). `GCPubSubServer` runs your `@MessagePattern` and `@EventPattern` handlers on messages from a Pub/Sub subscription, and `GCPubSubClient` sends requests with `send()` and events with `emit()`.

- [Installation](#installation)
- [Getting started](#getting-started): [server](#server), [client](#client), [shutdown](#shutdown), [status](#status)
- [Options](#options)
- [Handling messages](#handling-messages): [context](#context), [acknowledgement](#message-acknowledgement), [streamed replies](#streamed-replies), [messages from other publishers](#messages-from-other-publishers)
- [Sending messages](#sending-messages): [message format](#message-format), [attributes and ordering keys](#attributes-and-ordering-keys), [timeouts](#timeouts), [multiple client instances](#multiple-client-instances)
- [Topics and subscriptions](#topics-and-subscriptions): [creating them](#creating-topics-and-subscriptions), [scoped names](#scoped-names), [subscription options](#subscription-options), [topics owned by another project](#topics-owned-by-another-project)

## Installation

```bash
$ npm i --save @google-cloud/pubsub nestjs-google-pubsub-microservice
```

### Compatibility

| `nestjs-google-pubsub-microservice` | NestJS | `@google-cloud/pubsub` |
| ----------------------------------- | ------ | ---------------------- |
| 12.x                                | 12     | 4, 5, 6                |
| 11.x                                | 11     | 4                      |
| 10.x                                | 10     | 4                      |

Version 12.x requires Node.js 22.12+.

## Getting started

### Server

Pass a `GCPubSubServer` as the `strategy` of `createMicroservice()`:

```typescript
const app = await NestFactory.createMicroservice<MicroserviceOptions>(
  ApplicationModule,
  {
    strategy: new GCPubSubServer({
      topic: 'cats_topic',
      subscription: 'cats_subscription',
      client: {
        projectId: 'microservice',
      },
    }),
  },
);
```

The server listens on one subscription of one topic, and creates both if they don't exist (see [Creating topics and subscriptions](#creating-topics-and-subscriptions)). Handlers are declared as with any NestJS transport:

```typescript
@Controller()
export class MathController {
  @MessagePattern('sum')
  sum(@Payload() data: number[]): number {
    return data.reduce((a, b) => a + b, 0);
  }

  @EventPattern('price_changed')
  onPriceChanged(@Payload() price: number) {}
}
```

### Client

```typescript
const client = new GCPubSubClient({
  topic: 'cats_topic',
  replyTopic: 'cats_topic_reply',
  replySubscription: 'cats_subscription_reply',
  client: {
    projectId: 'microservice',
  },
});

client.send('sum', [1, 2, 3]).subscribe((result) => console.log(result));
client.emit('price_changed', 42);
```

The server publishes the response to a request on the client's `replyTopic`, and the client reads it from `replySubscription`. Without both options the client can still `emit()` events, but `send()` fails with an error without publishing the request. Every client instance needs its own reply topic and subscription (see [Multiple client instances](#multiple-client-instances)).

### Shutdown

Close the client when the application shuts down. Otherwise messages it hasn't published yet and acknowledgements it hasn't sent can be lost:

```typescript
export class GCPubSubController implements OnApplicationShutdown {
  client: ClientProxy;

  constructor() {
    this.client = new GCPubSubClient({});
  }

  onApplicationShutdown() {
    return this.client.close();
  }
}
```

On `close()`, the server stops dispatching messages and waits up to `gracePeriod` milliseconds (10 seconds by default) for the requests and events being handled to finish, publish their replies and be acknowledged. Only then does it close the subscription. Messages that arrive in the meantime are redelivered, possibly to another instance.

### Status

Like NestJS's built-in transports, the server and the client emit their status through the `status` observable, with the values of `GCPubSubStatus`:

```typescript
import {
  GCPubSubServer,
  GCPubSubStatus,
} from 'nestjs-google-pubsub-microservice';

const server = new GCPubSubServer({
  topic: 'cats_topic',
  subscription: 'cats_subscription',
});

server.status.subscribe((status) => {
  if (status === GCPubSubStatus.DISCONNECTED) {
    // for example, mark the instance unhealthy
  }
});
```

- `connected`: the server listens to its subscription, or the client's topic and reply subscription are ready.
- `disconnected`: the server or the client was closed, failed to start, or `@google-cloud/pubsub` closed its subscription after an error it doesn't retry, such as the subscription being deleted or access to it being revoked. In the last case the server receives no more messages, or the client no more replies, and the error is logged.

To handle the errors of the subscription yourself, add a listener with `on()`. The server attaches it to its subscription, and the client to its reply subscription, also after `close()` and a new `listen()` or `connect()`:

```typescript
server.on('error', (error) => {
  // report the error
});
```

## Options

`GCPubSubServer` and `GCPubSubClient` take the same options object (`GCPubSubOptions`), so one object can configure both. Some options apply to one side only. To type the options of one side, use `GCPubSubServerOptions` or `GCPubSubClientOptions`, which have the common options and that side's own.

### Common options

| Option                | Default                       | Description                                                                                                                                                                                      |
| --------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `topic`               | `'default_topic'`             | Server: the topic its subscription is attached to. Client: the topic it publishes to                                                                                                             |
| `client`              | `{}`                          | Options of the `PubSub` client ([`ClientConfig`](https://googleapis.dev/nodejs/pubsub/latest/global.html#ClientConfig))                                                                          |
| `publisher`           | `{}`                          | Options of the topics the transport publishes to ([`PublishOptions`](https://googleapis.dev/nodejs/pubsub/latest/global.html#PublishOptions))                                                    |
| `subscriber`          | `{}`                          | Options of the subscription the transport listens to ([`SubscriberOptions`](https://googleapis.dev/nodejs/pubsub/latest/global.html#SubscriberOptions))                                          |
| `noAck`               | `true`                        | Server: if `false`, messages are not acknowledged automatically (see [Message acknowledgement](#message-acknowledgement)). The client ignores it and always acknowledges the replies it receives |
| `init`                | `true`                        | If `false`, topics and subscriptions are not created, only checked (see [Creating topics and subscriptions](#creating-topics-and-subscriptions))                                                 |
| `checkExistence`      | `true`                        | If `false`, topics and subscriptions are not checked, only used. Applies only when `init` is `false`                                                                                             |
| `topicInit`           | the value of `init`           | Overrides `init` for the topic named in `topic` only. The reply topic and the subscriptions still follow `init` (see [Topics owned by another project](#topics-owned-by-another-project))        |
| `topicCheckExistence` | the value of `checkExistence` | Overrides `checkExistence` for the topic named in `topic` only. Applies only when `topicInit` is `false`                                                                                         |
| `scopedEnvKey`        | none                          | Prefix added to every topic and subscription name (see [Scoped names](#scoped-names))                                                                                                            |
| `serializer`          | NestJS default                | Custom serializer, as for NestJS's built-in transports                                                                                                                                           |
| `deserializer`        | NestJS default                | Custom deserializer, as for NestJS's built-in transports                                                                                                                                         |

### Server options

| Option                  | Default                  | Description                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subscription`          | `'default_subscription'` | The subscription the server listens to                                                                                                                                                                                                            |
| `subscriptionFilter`    | none                     | [Filter](https://cloud.google.com/pubsub/docs/subscription-message-filter) the subscription is created with. It has no effect on a subscription that already exists                                                                               |
| `subscriptionOptions`   | `{}`                     | Settings the subscription is created with, such as a dead-letter policy, a retry policy or the ack deadline (see [Subscription options](#subscription-options)). They have no effect on a subscription that already exists                        |
| `enableMessageOrdering` | `false`                  | If `true`, the subscription is created with [message ordering](https://cloud.google.com/pubsub/docs/ordering) enabled. It has no effect on a subscription that already exists (see [Attributes and ordering keys](#attributes-and-ordering-keys)) |
| `gracePeriod`           | `10000`                  | Milliseconds `close()` waits for the messages being handled (see [Shutdown](#shutdown))                                                                                                                                                           |
| `getPattern`            | none                     | Function that gives the pattern of a message that carries none, such as one published by Cloud Storage or Eventarc (see [Messages from other publishers](#messages-from-other-publishers))                                                        |

### Client options

| Option                     | Default | Description                                                                                                                                                                                                                                                                                 |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `replyTopic`               | none    | The topic servers publish responses to. Required for `send()`                                                                                                                                                                                                                               |
| `replySubscription`        | none    | The subscription the client reads responses from. Required for `send()`. Every client instance needs its own (see [Multiple client instances](#multiple-client-instances))                                                                                                                  |
| `ephemeralReplies`         | `false` | If `true`, each connection creates its own reply topic and subscription, named after `replyTopic` and `replySubscription` with a random suffix, and `close()` deletes them. Instances can then share one configuration (see [Multiple client instances](#multiple-client-instances))        |
| `replySubscriptionFilter`  | none    | The same as `subscriptionFilter`, for the reply subscription                                                                                                                                                                                                                                |
| `replySubscriptionOptions` | `{}`    | The same as `subscriptionOptions`, for the reply subscription                                                                                                                                                                                                                               |
| `useAttributes`            | `false` | If `true`, `pattern`, `id` and `replyTo` are sent in message attributes instead of the body (see [Message format](#message-format))                                                                                                                                                         |
| `requestTimeout`           | none    | Milliseconds a request sent with `send()` stays valid for. The client fails it with a `TimeoutError` if its whole response, every value of a stream included, has not arrived by then, and a server that receives it later drops it without running its handler (see [Timeouts](#timeouts)) |

## Handling messages

### Context

A handler can take a `GCPubSubContext` with `@Ctx()`. `getPattern()` returns the pattern of the message:

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  console.log(`Pattern: ${context.getPattern()}`);
}
```

`getMessage()` returns the original Pub/Sub message, with its `attributes`, `data`, `ack()` and `nack()`:

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  console.log(context.getMessage());
}
```

### Message acknowledgement

Pub/Sub redelivers a message until a subscriber [acknowledges](https://cloud.google.com/pubsub/docs/subscriber#at-least-once-delivery) it. By default (`noAck: true`) the server acknowledges a message once its handler has run. If an event handler fails, the server nacks the message and Pub/Sub redelivers it. A request whose handler fails is acknowledged anyway, since the client has already received the error as the response.

To acknowledge messages yourself, set `noAck` to `false` on the server. The client always acknowledges the replies it receives, also when the same options object sets `noAck` to `false`, since no handler sees them:

```typescript
new GCPubSubServer({
  topic: 'cats_topic',
  subscription: 'cats_subscription',
  noAck: false,
  client: {
    projectId: 'microservice',
  },
});
```

The handler then acknowledges the message through the context:

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  const originalMsg = context.getMessage();

  originalMsg.ack();
}
```

### Streamed replies

A `@MessagePattern` handler that returns an Observable answers with one reply per value, and `send()` emits them in the same order. Pub/Sub does not keep messages in order, so the server numbers the replies to a request in a `seq` attribute (`0`, `1`, `2`, …), next to the `id` attribute and a `stream` attribute that tells apart the servers answering the same request (one per subscription of the topic). The client holds a reply until every earlier one from the same server has been emitted. It completes once the last reply and every one before it have arrived, and drops a reply that Pub/Sub delivers again. The reply subscription doesn't need message ordering for this.

A client that receives replies without a `seq` attribute, from a server on an older version of this library or one that isn't NestJS, emits them as they arrive. Their order is then not guaranteed: the last reply can complete the stream before earlier values arrive, which are then dropped.

### Messages from other publishers

The server routes a message by the pattern a Nest client puts in it. A message published by something else, such as a [Cloud Storage notification](https://cloud.google.com/storage/docs/pubsub-notifications), an Eventarc [CloudEvent](https://cloudevents.io/) or another service, carries no pattern and is not dispatched. Give the server a `getPattern` function that reads the pattern from the message, for example from its attributes:

```typescript
const server = new GCPubSubServer({
  topic: 'bucket-notifications',
  subscription: 'thumbnails',
  // Cloud Storage puts the event type in the eventType attribute
  getPattern: (message) => message.attributes.eventType,
});
```

```typescript
@EventPattern('OBJECT_FINALIZE')
onUpload(
  @Payload() object: { bucket: string; name: string },
  @Ctx() context: GCPubSubContext,
) {
  const { bucketId, objectId } = context.getMessage().attributes;
}
```

To send every such message to one handler, return a constant, for example the topic name: `getPattern: () => 'bucket-notifications'`. A CloudEvent published in binary mode has its type in the `ce-type` attribute.

`getPattern` is called only for a message without a pattern, and only on the server. A message it gives a pattern to is handled as an event, never as a request, and the handler receives its whole body: the parsed JSON, or the raw `Buffer` when the body is not JSON or is empty (Cloud Storage notifications with the `NONE` payload format). The deserializer is not used for it, so a body that has `data` or `id` fields, like a CloudEvent in structured mode, is passed as it is. When `getPattern` returns `undefined` the message is handled as before, and when it throws the message is logged and dropped.

## Sending messages

### Message format

By default the client publishes the whole packet (`pattern`, `data` and, for a request, `id`) as JSON in the message body. With `useAttributes: true`, the body holds only the data, and `pattern`, `id` and `replyTo` go in the message attributes. Use it when the consumer is not a NestJS microservice, or to filter a subscription on the pattern. The server reads both formats.

### Attributes and ordering keys

To publish a message with Pub/Sub [attributes](https://cloud.google.com/pubsub/docs/publisher#using-attributes) or an [ordering key](https://cloud.google.com/pubsub/docs/ordering), wrap the data in a `GCPubSubRecord`, for example with `GCPubSubRecordBuilder`. It works with both `send()` and `emit()`:

```typescript
const record = new GCPubSubRecordBuilder({ orderId: 42, status: 'paid' })
  .setOptions({
    attributes: { tenant: 'acme' },
    orderingKey: 'order-42',
  })
  .build();

client.emit('order_updated', record);
```

The handler receives only the data. The attributes and the ordering key are on the original message (see [Context](#context)). Attribute values must be strings. The transport sets the `pattern`, `id`, `replyTo` and `timeout` attributes itself, so a record that sets any of them is rejected with an error. The attributes can be used in a `subscriptionFilter`.

Pub/Sub delivers messages with the same ordering key in the order they were published only if the subscription has message ordering enabled. Set `enableMessageOrdering: true` on the server to create its subscription that way. Message ordering can't be turned on for a subscription that already exists. Messages are still handed to their handlers as soon as they arrive, so async handlers for the same key can run at the same time. To handle one message at a time, limit the subscriber with `subscriber: { flowControl: { maxMessages: 1 } }`.

If a message with an ordering key fails to publish, Pub/Sub rejects every later message with that key until you call `client.resumePublishing(orderingKey)`.

### Timeouts

A request can be given a time to live with the client's `requestTimeout` option, or a single message, request or event, with the `timeout` option of a `GCPubSubRecord`, which takes precedence:

```typescript
const client = new GCPubSubClient({
  topic: 'cats_topic',
  replyTopic: 'cats_topic_reply',
  replySubscription: 'cats_subscription_reply',
  requestTimeout: 5000,
});

client.send('sum', [1, 2, 3]); // valid for 5 seconds
client.send('sum', new GCPubSubRecord([1, 2, 3], { timeout: 500 }));
client.emit('price_changed', new GCPubSubRecord(price, { timeout: 60000 }));
```

The client sends the timeout in milliseconds in the `timeout` attribute of the message. `send()` fails with an RxJS `TimeoutError` if the response has not completed that long after the request was sent, and drops a reply that comes later. The timeout covers the whole response, not the wait for each reply: a handler that returns an Observable must send all of its values in that time, or `send()` fails after the ones that arrived. A server that receives the message after its timeout has run out, counted from when Pub/Sub received it (the message's `publishTime`), drops it without running its handler, logs a warning and acknowledges it, also when `noAck` is `false`. This keeps a server that falls behind, or that comes back after an outage, from handling requests nobody waits for anymore. The timeout is checked only when a message is received: a handler that has started is not stopped. `requestTimeout` does not apply to `emit()`.

The server compares Pub/Sub's clock with its own, so keep its clock in sync. A message from another publisher that has a `timeout` attribute holding a positive number is dropped the same way.

### Multiple client instances

Every client instance that sends requests with `send()` must have its own `replyTopic` and `replySubscription`, for example with the pod or host name as a suffix, or use [ephemeral ones](#ephemeral-reply-topics-and-subscriptions). The server publishes each reply to the `replyTo` topic of the request, so it reaches the instance that sent the request. A client acknowledges and drops a reply whose id none of its pending requests has, like NestJS's built-in transports do: it was answered already, or it stopped waiting. Instances that share a reply subscription would therefore drop each other's replies.

```typescript
const instance = process.env.HOSTNAME; // e.g. the pod name

new GCPubSubClient({
  topic: 'cats_topic',
  replyTopic: `cats_topic_reply_${instance}`,
  replySubscription: `cats_subscription_reply_${instance}`,
});
```

Reply topics and subscriptions created for instances that no longer run are not removed by the library. Clean them up, or give the reply subscriptions an [expiration policy](https://cloud.google.com/pubsub/docs/subscription-properties#expiration_period).

#### Ephemeral reply topics and subscriptions

With `ephemeralReplies: true`, instances can share one configuration. Each connection creates a reply topic and subscription of its own, named after `replyTopic` and `replySubscription` with the same random suffix (`cats_topic_reply-<uuid>`), and `close()` deletes them, so a restarted instance never reuses them:

```typescript
new GCPubSubClient({
  topic: 'cats_topic',
  replyTopic: 'cats_topic_reply',
  replySubscription: 'cats_subscription_reply',
  ephemeralReplies: true,
});
```

- They are created even when `init` is `false`, and `checkExistence` doesn't apply to them. The client needs permission to create and delete topics and subscriptions, for example with the `roles/pubsub.editor` role.
- The subscription is created with a message retention of 1 hour and an [expiration policy](https://cloud.google.com/pubsub/docs/subscription-properties#expiration_period) of 1 day, the shortest Pub/Sub allows, so that one left behind by an instance that stopped without `close()` is removed after a day without a subscriber. `replySubscriptionOptions` overrides them. Pub/Sub requires the expiration to be at least the message retention.
- Topics don't expire, so a topic left behind by such an instance stays. Delete the reply topics with no subscription now and then, or call `client.close()` on shutdown (see [Shutdown](#shutdown)).
- A reply published after `close()` fails on the server with a `NOT_FOUND` error, which it logs.

## Topics and subscriptions

### Creating topics and subscriptions

By default (`init: true`) the server and the client create the topics and subscriptions they use, and use the ones that already exist. With `init: false` they only check that the resources exist and throw an error if one doesn't. With `checkExistence: false` as well, they use the resources without checking them. `topicInit` and `topicCheckExistence` change this for the topic named in `topic` only (see [Topics owned by another project](#topics-owned-by-another-project)).

### Scoped names

`scopedEnvKey` is prepended to every topic and subscription name, on both the server and the client, so that people working on the same code base against one Pub/Sub project don't lose messages to each other (read more [here](https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/pull/29)). Full resource names (`projects/<project>/topics/<name>`) are used as they are, since they name one exact resource.

### Subscription options

`subscriptionOptions` (server) and `replySubscriptionOptions` (client) take the settings a subscription is created with ([`CreateSubscriptionOptions`](https://googleapis.dev/nodejs/pubsub/latest/global.html#CreateSubscriptionOptions) without `name`, `topic` and `flowControl`, which come from the other options), for example a [dead-letter policy](https://cloud.google.com/pubsub/docs/handling-failures) or a retry policy:

```typescript
const server = new GCPubSubServer({
  topic: 'orders',
  subscription: 'orders-service',
  subscriptionOptions: {
    ackDeadlineSeconds: 30,
    retryPolicy: {
      minimumBackoff: { seconds: 10 },
      maximumBackoff: { seconds: 600 },
    },
    deadLetterPolicy: {
      deadLetterTopic: 'projects/my-project/topics/orders-dead-letter',
      maxDeliveryAttempts: 5,
    },
  },
});
```

They are applied only when the transport creates the subscription (`init: true`, the default). `subscriptionFilter`, `replySubscriptionFilter` and `enableMessageOrdering` take precedence over the same fields in these options. `scopedEnvKey` is not added to the topic names inside them, such as `deadLetterTopic`, which must be full resource names. The dead-letter topic is not created, and the Pub/Sub service account needs permission to publish to it and to subscribe to the subscription.

### Topics owned by another project

To subscribe to a topic in a project you don't manage, where you may only attach subscriptions to it (`pubsub.topics.attachSubscription`), the server must not create the topic or check that it exists, since both need more permissions, but it can still create its own subscription. Set `topicInit` and `topicCheckExistence` to `false` and give the topic's full resource name:

```typescript
const server = new GCPubSubServer({
  client: { projectId: 'my-project' },
  topic: 'projects/other-project/topics/orders',
  subscription: 'orders-service',
  topicInit: false,
  topicCheckExistence: false,
});
```

The subscription is created in the client's project (`my-project`). On the client, the same options let it publish to a topic it may only publish to, while its reply topic and reply subscription are still created. `scopedEnvKey` is not added to a full resource name, since it names one exact resource.
