# NestJS Google Cloud Pub/Sub Microservice Transport

<p align="center">
  <a href="https://nestjs.com/" target="_blank"><img src=".github/assets/nestjs.svg" height="100" alt="NestJS logo" /></a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://cloud.google.com/pubsub" target="_blank"><img src=".github/assets/pubsub.svg" height="100" alt="Google Cloud Pub/Sub logo" /></a>
</p>

### Google Cloud Pub/Sub

[Pub/Sub](https://cloud.google.com/pubsub) is an asynchronous messaging service that decouples services that produce events from services that process events.

You can use Pub/Sub as messaging-oriented middleware or event ingestion and delivery for streaming analytics pipelines.

Pub/Sub offers durable message storage and real-time message delivery with high availability and consistent performance at scale

#### Installation

To start building Pub/Sub-based microservices, first install the required packages:

```bash
$ npm i --save @google-cloud/pubsub nestjs-google-pubsub-microservice
```

#### Compatibility

| `nestjs-google-pubsub-microservice` | NestJS | `@google-cloud/pubsub` |
| ----------------------------------- | ------ | ---------------------- |
| 12.x                                | 12     | 4, 5, 6                |
| 11.x                                | 11     | 4                      |
| 10.x                                | 10     | 4                      |

Version 12.x requires Node.js 22.12+.

#### Overview

To use the Pub/Sub transporter, pass the following options object to the `createMicroservice()` method:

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

#### Options

The `options` property is specific to the chosen transporter. The <strong>GCloud Pub/Sub</strong> transporter exposes the properties described below.

<table>
  <tr>
    <td><code>topic</code></td>
    <td>Topic name which your server subscription will belong to</td>
  </tr>
  <tr>
    <td><code>subscription</code></td>
    <td>Subscription name which your server will listen to</td>
  </tr>
  <tr>
    <td><code>replyTopic</code></td>
    <td>Topic name which your client subscription will belong to</td>
  </tr>
  <tr>
    <td><code>replySubscription</code></td>
    <td>Subscription name which your client will listen to. Every client instance needs its own (see <a href="#multiple-client-instances">Multiple client instances</a>)</td>
  </tr>
  <tr>
    <td><code>noAck</code></td>
    <td>If <code>false</code>, manual acknowledgment mode enabled</td>
  </tr>
  <tr>
    <td><code>init</code></td>
    <td>If <code>false</code>, topics and subscriptions will not be created, only validated</td>
  </tr>
  <tr>
    <td><code>checkExistence</code></td>
    <td>If <code>false</code>, topics and subscriptions will not be checked, only used. This only applies when <code>init</code> is <code>false</code></td>
  </tr>
  <tr>
    <td><code>topicInit</code></td>
    <td>Overrides <code>init</code> for the topic named in <code>topic</code> only. The reply topic and the subscriptions still follow <code>init</code> (see <a href="#topics-owned-by-another-project">Topics owned by another project</a>). Default: the value of <code>init</code></td>
  </tr>
  <tr>
    <td><code>topicCheckExistence</code></td>
    <td>Overrides <code>checkExistence</code> for the topic named in <code>topic</code> only. This only applies when <code>topicInit</code> is <code>false</code>. Default: the value of <code>checkExistence</code></td>
  </tr>
  <tr>
    <td><code>useAttributes</code></td>
    <td>Only applicable for client. If <code>true</code>, <code>pattern</code> and <code>correlationId</code> will be sent via message attributes. This is useful if message consumer is not NestJs microservice or you have message filtering on subscription</td>
  </tr>
  <tr>
    <td><code>enableMessageOrdering</code></td>
    <td>Only applicable for server. If <code>true</code>, the subscription is created with <a href="https://cloud.google.com/pubsub/docs/ordering" rel="nofollow" target="_blank">message ordering</a> enabled. It has no effect on a subscription that already exists (see <a href="#attributes-and-ordering-keys">Attributes and ordering keys</a>)</td>
  </tr>
  <tr>
    <td><code>subscriptionFilter</code></td>
    <td>Only applicable for server. The subscription is created with this <a href="https://cloud.google.com/pubsub/docs/subscription-message-filter" rel="nofollow" target="_blank">filter</a>. It has no effect on a subscription that already exists</td>
  </tr>
  <tr>
    <td><code>replySubscriptionFilter</code></td>
    <td>Only applicable for client. The same as <code>subscriptionFilter</code>, for the reply subscription</td>
  </tr>
  <tr>
    <td><code>subscriptionOptions</code></td>
    <td>Only applicable for server. Settings the subscription is created with, such as a dead-letter policy, a retry policy or the ack deadline (see <a href="#subscription-options">Subscription options</a>). It has no effect on a subscription that already exists</td>
  </tr>
  <tr>
    <td><code>replySubscriptionOptions</code></td>
    <td>Only applicable for client. The same as <code>subscriptionOptions</code>, for the reply subscription</td>
  </tr>
  <tr>
    <td><code>client</code></td>
    <td>Additional client options (read more <a href="https://googleapis.dev/nodejs/pubsub/latest/global.html#ClientConfig" rel="nofollow" target="_blank">here</a>)</td>
  </tr>
  <tr>
    <td><code>publisher</code></td>
    <td>Additional topic publisher options (read more <a href="https://googleapis.dev/nodejs/pubsub/latest/global.html#PublishOptions" rel="nofollow" target="_blank">here</a>)</td>
  </tr>
  <tr>
    <td><code>subscriber</code></td>
    <td>Additional subscriber options (read more <a href="https://googleapis.dev/nodejs/pubsub/latest/global.html#SubscriberOptions" rel="nofollow" target="_blank">here</a>)</td>
  </tr>
  <tr>
    <td><code>scopedEnvKey</code></td>
    <td>Scope topics and subscriptions to avoid losing messages when several people are working on the same code base. Prefixes topic and subscription names with this key. Full resource names (<code>projects/&lt;project&gt;/topics/&lt;name&gt;</code>) are used as they are (read more <a href="https://github.com/p-fedyukovich/nestjs-google-pubsub-microservice/pull/29" rel="nofollow" target="_blank">here</a>)</td>
  </tr>
  <tr>
    <td><code>gracePeriod</code></td>
    <td>Only applicable for server. On <code>close()</code>, the server stops dispatching messages and waits up to this many milliseconds for the requests and events being handled to finish, publish their replies and be acknowledged, before it closes the subscription. Messages received meanwhile are redelivered, possibly to another instance (default: <code>10000</code>)</td>
  </tr>
  <tr>
    <td><code>getPattern</code></td>
    <td>Only applicable for server. A function that gives the pattern of a message that carries none, such as one published by Cloud Storage or Eventarc (see <a href="#messages-from-other-publishers">Messages from other publishers</a>)</td>
  </tr>
  <tr>
    <td><code>requestTimeout</code></td>
    <td>Only applicable for client. Milliseconds a request sent with <code>send()</code> stays valid for: the client fails it with a <code>TimeoutError</code> once it has waited that long for the reply, and a server that receives it later drops it without running its handler (see <a href="#timeouts">Timeouts</a>)</td>
  </tr>
</table>

#### Client

```typescript
const client = new GCPubSubClient({
  client: {
    apiEndpoint: 'localhost:8681',
    projectId: 'microservice',
  },
});
client
  .send('pattern', 'Hello world!')
  .subscribe((response) => console.log(response));
```

#### Attributes and ordering keys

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

#### Timeouts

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

The client sends the timeout in milliseconds in the `timeout` attribute of the message. `send()` fails with an RxJS `TimeoutError` once it has waited that long for the reply, and drops a reply that comes later. A server that receives the message after its timeout has run out, counted from when Pub/Sub received it (the message's `publishTime`), drops it without running its handler, logs a warning and acknowledges it, also when `noAck` is `false`. This keeps a server that falls behind, or that comes back after an outage, from handling requests nobody waits for anymore. The timeout is checked only when a message is received: a handler that has started is not stopped. `requestTimeout` does not apply to `emit()`.

The server compares Pub/Sub's clock with its own, so keep its clock in sync. A message from another publisher that has a `timeout` attribute holding a positive number is dropped the same way.

#### Subscription options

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

They are applied only when the transport creates the subscription (`init: true`, the default). A subscription that already exists keeps its settings. `subscriptionFilter`, `replySubscriptionFilter` and `enableMessageOrdering` take precedence over the same fields in these options. `scopedEnvKey` is not added to the topic names inside them, such as `deadLetterTopic`, which must be full resource names. The dead-letter topic is not created, and the Pub/Sub service account needs permission to publish to it and to subscribe to the subscription.

#### Topics owned by another project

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

#### Messages from other publishers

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

#### Context

In more sophisticated scenarios, you may want to access more information about the incoming request. When using the Pub/Sub transporter, you can access the `GCPubSubContext` object.

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  console.log(`Pattern: ${context.getPattern()}`);
}
```

To access the original Pub/Sub message (with the `attributes`, `data`, `ack` and `nack`), use the `getMessage()` method of the `GCPubSubContext` object, as follows:

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  console.log(context.getMessage());
}
```

#### Streamed replies

A `@MessagePattern` handler that returns an Observable answers with one reply per value, and `send()` emits them in the same order. Pub/Sub does not keep messages in order, so the server numbers the replies to a request in a `seq` attribute (`0`, `1`, `2`, …), next to the `id` attribute and a `stream` attribute that tells apart the servers answering the same request (one per subscription of the topic). The client holds a reply until every earlier one from the same server has been emitted. It completes once the last reply and every one before it have arrived, and drops a reply that Pub/Sub delivers again. The reply subscription doesn't need message ordering for this.

A client that receives replies without a `seq` attribute, from a server on an older version of this library or one that isn't NestJS, emits them as they arrive. Their order is then not guaranteed: the last reply can complete the stream before earlier values arrive, which are then dropped.

#### Multiple client instances

Every client instance that sends requests with `send()` must have its own `replyTopic` and `replySubscription`, for example with the pod or host name as a suffix. The server publishes each reply to the `replyTo` topic of the request, so it reaches the instance that sent the request. A client acknowledges and drops a reply whose id none of its pending requests has, like NestJS's built-in transports do: it was answered already, or it stopped waiting. Instances that share a reply subscription would therefore drop each other's replies.

```typescript
const instance = process.env.HOSTNAME; // e.g. the pod name

new GCPubSubClient({
  topic: 'cats_topic',
  replyTopic: `cats_topic_reply_${instance}`,
  replySubscription: `cats_subscription_reply_${instance}`,
});
```

Reply topics and subscriptions created for instances that no longer run are not removed by the library. Clean them up, or give the reply subscriptions an [expiration policy](https://cloud.google.com/pubsub/docs/subscription-properties#expiration_period).

#### Message acknowledgement

To make sure a message is never lost, Pub/Sub supports [message acknowledgements](https://cloud.google.com/pubsub/docs/subscriber#at-least-once-delivery). An acknowledgement is sent back by the consumer to tell Pub/Sub that a particular message has been received, processed and that Pub/Sub is free to delete it. If a consumer dies (its subscription is closed, connection is closed, or TCP connection is lost) without sending an ack, Pub/Sub will understand that a message wasn't processed fully and will re-deliver it.

To enable manual acknowledgment mode, set the `noAck` property to `false`:

```typescript
{
  replyTopic: 'cats_topic_reply',
  replySubscription: 'cats_subscription_reply',
  noAck: false,
  client: {
    projectId: 'microservice',
  },
},
```

When manual consumer acknowledgements are turned on, we must send a proper acknowledgement from the worker to signal that we are done with a task.

```typescript
@MessagePattern('notifications')
getNotifications(@Payload() data: number[], @Ctx() context: GCPubSubContext) {
  const originalMsg = context.getMessage();

  originalMsg.ack();
}
```

#### Shutdown

Pub/Sub requires a graceful shutdown properly configured in order to work correctly, otherwise some messages acknowledges can be lost. Therefore, don't forget to call client close:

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
