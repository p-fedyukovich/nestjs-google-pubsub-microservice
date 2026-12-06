import {
  ClientConfig,
  Message,
  PublishOptions,
  PubSub,
  SubscriberOptions,
  Subscription,
  Topic,
} from '@google-cloud/pubsub';
import { Observable } from 'rxjs';
import {
  CustomTransportStrategy,
  IncomingRequest,
  MsPattern,
  OutgoingResponse,
  Server,
} from '@nestjs/microservices';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

import {
  GCPubSubOptions,
  GCPubSubServerOptions,
  GCPubSubSubscriptionOptions,
} from './gc-pubsub.interface';
import {
  GC_PUBSUB_DEFAULT_CLIENT_CONFIG,
  GC_PUBSUB_DEFAULT_INIT,
  GC_PUBSUB_DEFAULT_NO_ACK,
  GC_PUBSUB_DEFAULT_PUBLISHER_CONFIG,
  GC_PUBSUB_DEFAULT_SUBSCRIBER_CONFIG,
  GC_PUBSUB_DEFAULT_SUBSCRIPTION,
  GC_PUBSUB_DEFAULT_TOPIC,
  GC_PUBSUB_DEFAULT_CHECK_EXISTENCE,
  GC_PUBSUB_REPLY_SEQUENCE_ATTRIBUTE,
  GC_PUBSUB_REPLY_STREAM_ATTRIBUTE,
  GC_PUBSUB_TIMEOUT_ATTRIBUTE,
} from './gc-pubsub.constants';
import { GCPubSubContext } from './gc-pubsub.context';
import {
  closePubSub,
  closeSubscription,
  createIfNotExists,
  createSubscription,
  ensureResource,
  flushTopic,
  scopeName,
} from './gc-pubsub.utils';
import { GCPubSubEvents } from './gc-pubsub.events';
import { GCPubSubStatus } from './gc-pubsub.status';

// The error Nest's own transports answer a request without a handler with.
// It is not exported from the package root, and its other paths are internal
const NO_MESSAGE_HANDLER =
  'There is no matching message handler defined in the remote service.';

export class GCPubSubServer
  extends Server<GCPubSubEvents, GCPubSubStatus>
  implements CustomTransportStrategy
{
  protected logger = new Logger(GCPubSubServer.name);

  protected readonly clientConfig: ClientConfig;
  protected readonly topicName: string;
  protected readonly publisherConfig: PublishOptions;
  protected readonly subscriptionName: string;
  protected readonly subscriberConfig: SubscriberOptions;
  protected readonly noAck: boolean;
  /**
   * The reply topics with replies being published, by name, so that close()
   * flushes the instances that batch them. A topic is dropped once none is
   * left: a client with ephemeralReplies names a new one on each connection.
   */
  protected readonly replyTopics: Map<string, Topic>;
  /** How many replies are being published to each topic in replyTopics */
  protected readonly replyTopicPublishes = new Map<string, number>();
  protected readonly init: boolean;
  protected readonly checkExistence: boolean;
  protected readonly topicInit: boolean;
  protected readonly topicCheckExistence: boolean;
  protected readonly scopedEnvKey: string | null;
  protected readonly subscriptionFilter: string | undefined;
  protected readonly enableMessageOrdering: boolean;
  protected readonly subscriptionOptions: GCPubSubSubscriptionOptions;
  protected readonly resolvePattern: GCPubSubServerOptions['getPattern'];
  /**
   * Every listener added with on(). Each subscription the server listens to
   * gets all of them, so they outlive close() and a later listen().
   */
  protected readonly eventListeners: Array<{
    event: keyof GCPubSubEvents;
    callback: GCPubSubEvents[keyof GCPubSubEvents];
  }> = [];

  protected client: PubSub | null = null;
  protected subscription: Subscription | null = null;
  // Set by close(): messages received from then on are not dispatched
  protected isClosing = false;
  // Dispatched messages that are not acked or nacked yet
  protected readonly messagesInFlight = new Set<Promise<void>>();

  /**
   * @param options - the common and the server options
   * (`GCPubSubServerOptions`). The type allows the client ones too, so that
   * one object can configure both, but they have no effect here.
   */
  constructor(protected readonly options: GCPubSubOptions) {
    super();

    this.clientConfig = this.options.client || GC_PUBSUB_DEFAULT_CLIENT_CONFIG;
    this.scopedEnvKey = this.options.scopedEnvKey ?? '';

    this.topicName = scopeName(
      this.scopedEnvKey,
      this.options.topic || GC_PUBSUB_DEFAULT_TOPIC,
    );
    this.subscriptionName = scopeName(
      this.scopedEnvKey,
      this.options.subscription || GC_PUBSUB_DEFAULT_SUBSCRIPTION,
    );

    this.subscriberConfig =
      this.options.subscriber || GC_PUBSUB_DEFAULT_SUBSCRIBER_CONFIG;

    this.publisherConfig =
      this.options.publisher || GC_PUBSUB_DEFAULT_PUBLISHER_CONFIG;

    this.noAck = this.options.noAck ?? GC_PUBSUB_DEFAULT_NO_ACK;
    this.init = this.options.init ?? GC_PUBSUB_DEFAULT_INIT;
    this.checkExistence =
      this.options.checkExistence ?? GC_PUBSUB_DEFAULT_CHECK_EXISTENCE;
    this.topicInit = this.options.topicInit ?? this.init;
    this.topicCheckExistence =
      this.options.topicCheckExistence ?? this.checkExistence;

    this.subscriptionFilter = this.options.subscriptionFilter;
    this.enableMessageOrdering = this.options.enableMessageOrdering ?? false;
    this.subscriptionOptions = this.options.subscriptionOptions ?? {};
    this.resolvePattern = this.options.getPattern;

    this.replyTopics = new Map();

    this.initializeSerializer(options);
    this.initializeDeserializer(options);
  }

  public async listen(callback: () => void) {
    if (this.client) {
      // Listening already: the previous client and subscription are
      // released first, as close() does, instead of being left open
      await this.close();
    }
    this.isClosing = false;
    const client = this.createClient();
    this.client = client;

    let subscription: Subscription;
    try {
      subscription = await this.provision(client);
    } catch (error) {
      // A listen() that fails leaves no open client behind, and a later one
      // starts afresh
      await closePubSub(client, this.logger);
      this.client = null;
      this.subscription = null;
      this._status$.next(GCPubSubStatus.DISCONNECTED);
      throw error;
    }

    // Set only now, so that on() called while provisioning doesn't attach
    // its listener here as well as below
    this.subscription = subscription;
    this.eventListeners.forEach(({ event, callback }) => {
      subscription.on(event, callback as any);
    });

    subscription
      .on('message', (message: Message) => {
        if (this.isClosing) {
          // Neither acked nor nacked: closing the subscription nacks it, so
          // Pub/Sub redelivers it, possibly to another instance
          return;
        }
        const settled = this.processMessage(message).finally(() =>
          this.messagesInFlight.delete(settled),
        );
        this.messagesInFlight.add(settled);
        return settled;
      })
      .on('error', (err: any) => this.logger.error(err))
      .on('close', () => {
        // Closed by @google-cloud/pubsub itself, after an error it doesn't
        // retry, rather than by close() or a later listen()
        if (this.isClosing || this.subscription !== subscription) {
          return;
        }
        this._status$.next(GCPubSubStatus.DISCONNECTED);
        this.logger.error(
          `Subscription ${this.subscriptionName} was closed after an error that is not retried, so the server no longer receives messages`,
        );
      });

    this._status$.next(GCPubSubStatus.CONNECTED);
    callback();
  }

  /**
   * Creates or checks the topic and the subscription, as the options ask,
   * and gives the subscription to listen to
   */
  protected async provision(client: PubSub): Promise<Subscription> {
    const topic = client.topic(this.topicName);

    await this.ensureResource(
      'topic',
      this.topicName,
      topic,
      () => topic.create(),
      { init: this.topicInit, checkExistence: this.topicCheckExistence },
    );

    const subscription = topic.subscription(
      this.subscriptionName,
      this.subscriberConfig,
    );
    const subscriptionOptions: GCPubSubSubscriptionOptions = {
      ...this.subscriptionOptions,
      ...(this.subscriptionFilter && { filter: this.subscriptionFilter }),
      ...(this.enableMessageOrdering && { enableMessageOrdering: true }),
    };

    await this.ensureResource(
      'subscription',
      this.subscriptionName,
      subscription,
      () =>
        createSubscription(
          client,
          subscription,
          this.topicName,
          this.subscriptionName,
          subscriptionOptions,
        ),
      { init: this.init, checkExistence: this.checkExistence },
    );

    return subscription;
  }

  /**
   * Handles a message and, under noAck, acks or nacks it.
   */
  protected async processMessage(message: Message) {
    try {
      await this.handleMessage(message);
      if (this.noAck) {
        message.ack();
      }
    } catch (err: any) {
      if (this.noAck) {
        message.nack();
      }

      this.logger.error(err);
    }
  }

  /**
   * Resolves once every dispatched message has been acked or nacked, or
   * after `timeout` milliseconds, whichever comes first.
   */
  protected async waitForMessagesInFlight(timeout: number) {
    if (this.messagesInFlight.size === 0) {
      return;
    }
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled(this.messagesInFlight),
      new Promise((resolve) => {
        timer = setTimeout(resolve, Math.max(timeout, 0));
      }),
    ]);
    clearTimeout(timer);
  }

  public async close() {
    // Stop dispatching messages, then let the handlers in flight finish and
    // publish their replies while the subscription is still open. Closing it
    // first would nack the messages being handled (the default close
    // behavior of @google-cloud/pubsub), so they would be redelivered and
    // handled twice even though their handlers completed.
    this.isClosing = true;
    const deadline =
      Date.now() + this.normalizeGracePeriod(this.options.gracePeriod);
    await this.waitForHandlersInFlight(this.options.gracePeriod);
    // A message is acked only after handleMessage resolves, which can be
    // later than its handler counts as finished. Wait for those acks within
    // the same grace period, so a handler that never settles can't block.
    await this.waitForMessagesInFlight(deadline - Date.now());

    // Flushes the acks of the handled messages and nacks the rest
    await closeSubscription(this.subscription, this.logger);

    await Promise.all(
      Array.from(this.replyTopics.values()).map((replyTopic) =>
        flushTopic(replyTopic, this.logger),
      ),
    );

    this.replyTopics.clear();
    this.replyTopicPublishes.clear();

    await closePubSub(this.client, this.logger);
    // Released, so that unwrap() and on() don't hand out or listen to
    // closed instances; listen() creates new ones
    this.client = null;
    this.subscription = null;
    this._status$.next(GCPubSubStatus.DISCONNECTED);
  }

  public async handleMessage(message: Message) {
    const { data, attributes } = message;

    const timeout = this.getExpiredTimeout(message);
    if (timeout) {
      // Its sender has stopped waiting for it, or no longer wants it handled.
      // Acked even without noAck: no handler runs to ack it, and a
      // redelivery would be dropped again
      this.logger.warn(
        `Dropped message '${message.id}': its timeout of ${timeout} ms ran out before it was received`,
      );
      if (!this.noAck) {
        message.ack();
      }
      return;
    }
    let rawMessage;
    let isJson = true;
    try {
      rawMessage = JSON.parse(data.toString());
    } catch {
      isJson = false;
    }

    let packet: IncomingRequest | undefined;
    if (isJson) {
      packet = this.deserializer.deserialize(
        attributes.pattern
          ? { data: rawMessage, id: attributes.id, pattern: attributes.pattern }
          : rawMessage,
      ) as IncomingRequest;
    }

    if (
      !attributes.pattern &&
      packet?.pattern === undefined &&
      this.resolvePattern
    ) {
      // Not sent by a Nest client: the message is routed by the pattern the
      // resolver gives it and handled as an event, with its whole body as
      // the data. The deserializer is skipped, since it would read a body
      // that happens to have data or id fields (a CloudEvent) as a packet
      let externalPattern: MsPattern | undefined;
      try {
        externalPattern = this.resolvePattern(message);
      } catch (err) {
        this.logger.error(
          `getPattern failed for message '${message.id}', so it is dropped`,
        );
        this.logger.error(err);
        return;
      }

      if (externalPattern !== undefined) {
        const pattern = this.getPatternAsString(externalPattern);
        return this.handleEvent(
          pattern,
          { pattern, data: isJson ? rawMessage : data },
          new GCPubSubContext([message, pattern]),
        );
      }
    }

    // Only a JSON body has been deserialized into a packet
    if (packet === undefined) {
      this.logger.error(
        `Unsupported JSON message data format for message '${message.id}'`,
      );
      return;
    }

    const pattern = this.getPatternAsString(packet.pattern);
    const correlationId = packet.id;

    const context = new GCPubSubContext([message, pattern]);

    if (correlationId === undefined) {
      return this.handleEvent(pattern, packet, context);
    }

    try {
      this.assertValidPacketId(correlationId);
    } catch (err) {
      this.logger.error(err);
      return;
    }

    if (!attributes.replyTo) {
      this.logger.error(
        `Request '${message.id}' has no replyTo attribute, so it can't be answered`,
      );
      return;
    }

    const handler = this.getHandlerByPattern(pattern);

    // A stream is answered with one reply per value. Pub/Sub does not keep
    // them in order, so each one carries its position for the client to
    // reorder them, under an id of its own: other servers may answer the same
    // request. Nest publishes the replies one after the other, and a reply
    // that fails to publish leaves its position to the next one: a gap would
    // make the client wait for a reply that never comes.
    const stream = randomUUID();
    let seq = 0;
    const publish = async <T>(data: T) => {
      await this.sendMessage(data, attributes.replyTo, correlationId, {
        stream,
        seq,
      });
      seq++;
    };

    if (!handler) {
      const status = 'error';
      const noHandlerPacket = {
        id: correlationId,
        status,
        err: NO_MESSAGE_HANDLER,
      };
      return publish(noHandlerPacket);
    }

    // handleRequest runs the processing hooks and answers a rejected handler
    // with an error. It returns a promise (typed as void) that then rejects
    // with the handler's error.
    try {
      await this.handleRequest(
        context,
        async () =>
          this.transformToObservable(
            await handler(packet.data, context),
          ) as Observable<any>,
        publish,
      );
    } catch (err) {
      // The requester has already been answered with an error, so the
      // request is settled and is acked under noAck. A redelivery would run
      // the handler again and publish another reply for an id the requester
      // no longer waits for.
      this.logger.error(err);
    }
  }

  /**
   * Gives the timeout of a message that has expired: more than its `timeout`
   * attribute of milliseconds have passed since Pub/Sub received it. A
   * message without a valid one never expires.
   */
  protected getExpiredTimeout(message: Message): number | undefined {
    const timeout = Number(message.attributes?.[GC_PUBSUB_TIMEOUT_ATTRIBUTE]);
    if (!(timeout > 0) || !message.publishTime) {
      return undefined;
    }
    return Date.now() - message.publishTime.getTime() >= timeout
      ? timeout
      : undefined;
  }

  /**
   * @param position - the stream of replies this one belongs to, and its
   * position in it, sent in the `stream` and `seq` attributes
   */
  public async sendMessage<T = any>(
    message: T,
    replyTo: string,
    id: string,
    position?: { stream: string; seq: number },
  ): Promise<void> {
    Object.assign(message as object, { id });

    const outgoingResponse = this.serializer.serialize(
      message as unknown as OutgoingResponse,
    );

    let topic = this.replyTopics.get(replyTo);
    if (!topic) {
      if (!this.client) {
        // A handler that outlived close()'s grace period
        throw new Error(`Reply to '${replyTo}' not sent: the server is closed`);
      }
      topic = this.client.topic(replyTo, this.publisherConfig);
      // Kept so that close() flushes the same instance that batched the reply
      this.replyTopics.set(replyTo, topic);
    }

    this.replyTopicPublishes.set(
      replyTo,
      (this.replyTopicPublishes.get(replyTo) ?? 0) + 1,
    );
    try {
      await topic.publishMessage({
        json: outgoingResponse,
        attributes: {
          id,
          ...(position && {
            [GC_PUBSUB_REPLY_STREAM_ATTRIBUTE]: position.stream,
            [GC_PUBSUB_REPLY_SEQUENCE_ATTRIBUTE]: String(position.seq),
          }),
        },
      });
    } finally {
      this.releaseReplyTopic(replyTo, topic);
    }
  }

  /**
   * Counts a reply to the topic as published, and drops the topic once it
   * has none left, unless close() or another listen() has replaced it
   */
  protected releaseReplyTopic(replyTo: string, topic: Topic): void {
    if (this.replyTopics.get(replyTo) !== topic) {
      return;
    }
    const left = (this.replyTopicPublishes.get(replyTo) ?? 1) - 1;
    if (left > 0) {
      this.replyTopicPublishes.set(replyTo, left);
    } else {
      this.replyTopicPublishes.delete(replyTo);
      this.replyTopics.delete(replyTo);
    }
  }

  public async createIfNotExists(create: () => Promise<any>) {
    return createIfNotExists(create);
  }

  /**
   * Creates the topic or subscription, or checks that it exists, as the
   * `init` and `checkExistence` options given ask
   */
  protected async ensureResource(
    kind: 'topic' | 'subscription',
    name: string,
    resource: Pick<Topic | Subscription, 'exists'>,
    create: () => Promise<unknown>,
    mode: { init: boolean; checkExistence: boolean },
  ): Promise<void> {
    const exists = await ensureResource(
      resource,
      () => this.createIfNotExists(create),
      mode,
    );
    if (!exists) {
      const message = `PubSub server is not started: ${kind} ${name} does not exist`;
      this.logger.error(message);
      throw new Error(message);
    }
  }

  public createClient() {
    return new PubSub(this.clientConfig);
  }

  public on<
    EventKey extends keyof GCPubSubEvents = keyof GCPubSubEvents,
    EventCallback extends GCPubSubEvents[EventKey] = GCPubSubEvents[EventKey],
  >(event: EventKey, callback: EventCallback) {
    this.eventListeners.push({ event, callback });
    this.subscription?.on(event, callback as any);
  }

  public unwrap<T>(): T {
    if (!this.client) {
      throw new Error('Client is not initialized.');
    }
    return this.client as T;
  }
}
