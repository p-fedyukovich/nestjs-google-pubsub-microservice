import {
  ClientConfig,
  Message,
  PubSub,
  Subscription,
  Topic,
  PublishOptions,
  SubscriberOptions,
} from '@google-cloud/pubsub';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { TimeoutError } from 'rxjs';
import {
  ClientProxy,
  IncomingResponse,
  ReadPacket,
  WritePacket,
} from '@nestjs/microservices';

import {
  GC_PUBSUB_DEFAULT_CLIENT_CONFIG,
  GC_PUBSUB_DEFAULT_INIT,
  GC_PUBSUB_DEFAULT_NO_ACK,
  GC_PUBSUB_DEFAULT_PUBLISHER_CONFIG,
  GC_PUBSUB_DEFAULT_SUBSCRIBER_CONFIG,
  GC_PUBSUB_DEFAULT_TOPIC,
  GC_PUBSUB_DEFAULT_USE_ATTRIBUTES,
  GC_PUBSUB_DEFAULT_CHECK_EXISTENCE,
  GC_PUBSUB_DEFAULT_EPHEMERAL_REPLIES,
  GC_PUBSUB_EPHEMERAL_REPLY_SUBSCRIPTION_OPTIONS,
  GC_PUBSUB_REPLY_SEQUENCE_ATTRIBUTE,
  GC_PUBSUB_REPLY_STREAM_ATTRIBUTE,
  GC_PUBSUB_TIMEOUT_ATTRIBUTE,
} from './gc-pubsub.constants';
import {
  GCPubSubOptions,
  GCPubSubSubscriptionOptions,
} from './gc-pubsub.interface';
import {
  closePubSub,
  closeSubscription,
  createIfNotExists,
  createSubscription,
  deleteResource,
  ensureResource,
  flushTopic,
  normalizeTimeout,
  scopeName,
  unwrapRecord,
} from './gc-pubsub.utils';
import { GCPubSubEvents } from './gc-pubsub.events';
import { GCPubSubStatus } from './gc-pubsub.status';

export class GCPubSubClient extends ClientProxy<
  GCPubSubEvents,
  GCPubSubStatus
> {
  protected readonly logger = new Logger(GCPubSubClient.name);

  protected readonly topicName: string;
  protected readonly publisherConfig: PublishOptions;
  /**
   * The reply topic and subscription in use: the configured ones, or with
   * ephemeralReplies, those of the current connection
   */
  protected replyTopicName?: string;
  protected replySubscriptionName?: string;
  /** The reply topic and subscription the options name, scoped */
  protected readonly configuredReplyTopicName?: string;
  protected readonly configuredReplySubscriptionName?: string;
  protected readonly ephemeralReplies: boolean;
  /**
   * The reply topic and subscription the current connection created for
   * itself, with ephemeralReplies, so that close() deletes them and nothing
   * else
   */
  protected ephemeralReplyNames: {
    topic: string;
    subscription: string;
  } | null = null;
  protected readonly clientConfig: ClientConfig;
  protected readonly subscriberConfig: SubscriberOptions;
  /**
   * The noAck option. It has no effect on the client, which acknowledges
   * every reply it receives; kept for subclasses that read it.
   */
  protected readonly noAck: boolean;
  protected readonly useAttributes: boolean;

  protected client: PubSub | null = null;
  protected connectionPromise: Promise<PubSub> | null = null;
  protected replySubscription: Subscription | null = null;
  protected topic: Topic | null = null;
  protected init: boolean;
  protected readonly scopedEnvKey: string | null;
  protected readonly checkExistence: boolean;
  protected readonly topicInit: boolean;
  protected readonly topicCheckExistence: boolean;
  protected readonly replySubscriptionFilter: string | undefined;
  protected readonly replySubscriptionOptions: GCPubSubSubscriptionOptions;
  protected readonly requestTimeout: number | undefined;
  /**
   * For each pending request, and each stream of replies to it (one per
   * server that answers it): the position of the next reply to emit, and the
   * later replies received before it
   */
  /**
   * Every listener added with on(). Each reply subscription the client
   * creates gets all of them.
   */
  protected readonly eventListeners: Array<{
    event: keyof GCPubSubEvents;
    callback: GCPubSubEvents[keyof GCPubSubEvents];
  }> = [];
  protected readonly replySequences = new Map<
    string,
    Map<string, { next: number; received: Map<number, WritePacket> }>
  >();

  /**
   * @param options - the common and the client options
   * (`GCPubSubClientOptions`). The type allows the server ones too, so that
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

    this.subscriberConfig =
      this.options.subscriber || GC_PUBSUB_DEFAULT_SUBSCRIBER_CONFIG;

    this.publisherConfig =
      this.options.publisher || GC_PUBSUB_DEFAULT_PUBLISHER_CONFIG;

    this.configuredReplyTopicName = this.options.replyTopic
      ? scopeName(this.scopedEnvKey, this.options.replyTopic)
      : undefined;
    this.replyTopicName = this.configuredReplyTopicName;

    this.configuredReplySubscriptionName = this.options.replySubscription
      ? scopeName(this.scopedEnvKey, this.options.replySubscription)
      : undefined;
    this.replySubscriptionName = this.configuredReplySubscriptionName;

    this.ephemeralReplies =
      this.options.ephemeralReplies ?? GC_PUBSUB_DEFAULT_EPHEMERAL_REPLIES;

    this.noAck = this.options.noAck ?? GC_PUBSUB_DEFAULT_NO_ACK;
    this.init = this.options.init ?? GC_PUBSUB_DEFAULT_INIT;
    this.useAttributes =
      this.options.useAttributes ?? GC_PUBSUB_DEFAULT_USE_ATTRIBUTES;
    this.checkExistence =
      this.options.checkExistence ?? GC_PUBSUB_DEFAULT_CHECK_EXISTENCE;
    this.topicInit = this.options.topicInit ?? this.init;
    this.topicCheckExistence =
      this.options.topicCheckExistence ?? this.checkExistence;

    this.replySubscriptionFilter = this.options.replySubscriptionFilter;
    this.replySubscriptionOptions = this.options.replySubscriptionOptions ?? {};
    this.requestTimeout = normalizeTimeout(
      this.options.requestTimeout,
      'requestTimeout',
    );

    this.initializeSerializer(options);
    this.initializeDeserializer(options);
  }

  public async close(): Promise<void> {
    // Let a connection in progress finish, so that close() releases what it
    // creates
    const connection = this.connectionPromise;
    this.connectionPromise = null;
    await connection?.catch((): void => undefined);

    await flushTopic(this.topic, this.logger);
    await closeSubscription(this.replySubscription, this.logger);
    await this.deleteEphemeralReplies();
    await closePubSub(this.client, this.logger);
    this.client = null;
    this.topic = null;
    this.replySubscription = null;
    this._status$.next(GCPubSubStatus.DISCONNECTED);
  }

  async connect(): Promise<PubSub> {
    // Every caller waits for the same connection: send() and emit() called
    // while it is being set up must not publish before the topic exists or
    // the reply subscription listens, nor ahead of the first caller
    if (!this.connectionPromise) {
      const connection = this.createConnection().catch(async (error) => {
        // Released so that the next call connects again instead of using a
        // client that is set up halfway. Unless close() has taken it over
        if (this.connectionPromise === connection) {
          this.connectionPromise = null;
          await this.deleteEphemeralReplies();
          await closePubSub(this.client, this.logger);
          this.client = null;
          this.topic = null;
          this.replySubscription = null;
          this._status$.next(GCPubSubStatus.DISCONNECTED);
        }
        throw error;
      });
      this.connectionPromise = connection;
    }

    return this.connectionPromise;
  }

  protected async createConnection(): Promise<PubSub> {
    const client = this.createClient();
    this.client = client;

    const topic = client.topic(this.topicName, this.publisherConfig);
    this.topic = topic;

    await this.ensureResource(
      'topic',
      this.topicName,
      topic,
      () => topic.create(),
      { init: this.topicInit, checkExistence: this.topicCheckExistence },
    );

    const { configuredReplyTopicName, configuredReplySubscriptionName } = this;
    if (configuredReplyTopicName && configuredReplySubscriptionName) {
      let replyTopicName = configuredReplyTopicName;
      let replySubscriptionName = configuredReplySubscriptionName;
      if (this.ephemeralReplies) {
        // Named for this connection only, so that instances sharing one
        // configuration don't share a reply subscription, and set before
        // they are created, so that a failed connection deletes them too
        const suffix = randomUUID();
        replyTopicName = `${configuredReplyTopicName}-${suffix}`;
        replySubscriptionName = `${configuredReplySubscriptionName}-${suffix}`;
        this.ephemeralReplyNames = {
          topic: replyTopicName,
          subscription: replySubscriptionName,
        };
      }
      this.replyTopicName = replyTopicName;
      this.replySubscriptionName = replySubscriptionName;

      // The reply topic and subscription follow init and checkExistence,
      // unless they are ephemeral: those never exist yet
      const mode = this.ephemeralReplies
        ? { init: true, checkExistence: false }
        : { init: this.init, checkExistence: this.checkExistence };
      const replyTopic = client.topic(replyTopicName);

      await this.ensureResource(
        'topic',
        replyTopicName,
        replyTopic,
        () => replyTopic.create(),
        mode,
      );

      const replySubscription = replyTopic.subscription(
        replySubscriptionName,
        this.subscriberConfig,
      );
      const subscriptionOptions: GCPubSubSubscriptionOptions = {
        ...(this.ephemeralReplies &&
          GC_PUBSUB_EPHEMERAL_REPLY_SUBSCRIPTION_OPTIONS),
        ...this.replySubscriptionOptions,
        ...(this.replySubscriptionFilter && {
          filter: this.replySubscriptionFilter,
        }),
      };

      await this.ensureResource(
        'subscription',
        replySubscriptionName,
        replySubscription,
        () =>
          createSubscription(
            client,
            replySubscription,
            replyTopicName,
            replySubscriptionName,
            subscriptionOptions,
          ),
        mode,
      );

      // Set only now, so that on() called while connecting doesn't attach
      // its listener here as well as below
      this.replySubscription = replySubscription;
      this.eventListeners.forEach(({ event, callback }) => {
        replySubscription.on(event, callback as any);
      });

      replySubscription
        .on('message', async (message: Message) => {
          let isHandled: boolean;
          try {
            isHandled = await this.handleResponse(message);
          } catch (error) {
            // A reply that can't be read can't be matched to a request
            // either, so redelivering it would never help
            this.logger.error(error);
            message.ack();
            return;
          }

          if (!isHandled) {
            // No pending request has this id: the request was answered
            // already (a duplicate or redelivered reply) or stopped waiting.
            // Each client instance has its own reply subscription, so the
            // reply belongs to no other instance either. Nest's built-in
            // transports drop such replies too.
            this.logger.debug(
              `Dropped reply '${message.id}': no pending request matches its id`,
            );
          }
          // Acked whatever noAck says. A dropped reply is never wanted, and
          // nothing else can ack a handled one, since handlers never see it.
          // Left unacked, it would hold a place in the subscriber's flow
          // control (1000 messages by default) until its lease ran out, and
          // once those are taken the client would receive no reply at all.
          message.ack();
        })
        .on('error', (err: any) => this.logger.error(err))
        .on('close', () => {
          // Closed by @google-cloud/pubsub itself, after an error it doesn't
          // retry, rather than by close(), which drops the connection first
          if (
            !this.connectionPromise ||
            this.replySubscription !== replySubscription
          ) {
            return;
          }
          this._status$.next(GCPubSubStatus.DISCONNECTED);
          this.logger.error(
            `Reply subscription ${replySubscriptionName} was closed after an error that is not retried, so the client no longer receives replies`,
          );
        });
    }

    this._status$.next(GCPubSubStatus.CONNECTED);
    return client;
  }

  public createClient(): PubSub {
    return new PubSub(this.clientConfig);
  }

  /**
   * Deletes the reply subscription and topic the connection created for
   * itself with ephemeralReplies. Called once the subscription is closed, and
   * while the PubSub client is still open.
   */
  protected async deleteEphemeralReplies(): Promise<void> {
    const names = this.ephemeralReplyNames;
    this.ephemeralReplyNames = null;
    this.replyTopicName = this.configuredReplyTopicName;
    this.replySubscriptionName = this.configuredReplySubscriptionName;
    if (!names || !this.client) {
      return;
    }
    await deleteResource(
      this.client.subscription(names.subscription),
      this.logger,
    );
    await deleteResource(this.client.topic(names.topic), this.logger);
  }

  protected async dispatchEvent(packet: ReadPacket): Promise<any> {
    const pattern = this.normalizePattern(packet.pattern);

    if (!this.topic) {
      return;
    }

    const { data, attributes, orderingKey, timeout } = unwrapRecord(
      packet.data,
    );

    const serializedPacket = this.serializer.serialize({
      ...packet,
      pattern,
      data,
    });

    if (this.useAttributes) {
      await this.topic.publishMessage({
        data: this.encodeData(serializedPacket.data),
        attributes: {
          ...attributes,
          ...this.getTimeoutAttribute(timeout),
          pattern: serializedPacket.pattern,
        },
        ...(orderingKey && { orderingKey }),
      });
    } else {
      await this.topic.publishMessage({
        data: this.encodeData(serializedPacket),
        attributes: { ...attributes, ...this.getTimeoutAttribute(timeout) },
        ...(orderingKey && { orderingKey }),
      });
    }
  }

  protected publish(
    partialPacket: ReadPacket,
    callback: (packet: WritePacket) => void,
  ): () => void {
    if (!this.replyTopicName || !this.replySubscriptionName) {
      // No reply could reach this client: fail now instead of publishing a
      // request that is never answered
      callback({
        err: new Error(
          'GCPubSubClient needs the replyTopic and replySubscription options to send() requests. Use emit() to publish events without them',
        ),
      });
      // Nothing was registered or started, so nothing to tear down
      return () => {};
    }

    try {
      const {
        data,
        attributes,
        orderingKey,
        timeout: recordTimeout,
      } = unwrapRecord(partialPacket.data);
      const timeout = recordTimeout ?? this.requestTimeout;
      const packet = this.assignPacketId({ ...partialPacket, data });

      const serializedPacket = this.serializer.serialize(packet);
      this.routingMap.set(packet.id, callback);

      if (this.topic) {
        if (this.useAttributes) {
          this.topic
            .publishMessage({
              data: this.encodeData(serializedPacket.data),
              attributes: {
                ...attributes,
                ...this.getTimeoutAttribute(timeout),
                replyTo: this.replyTopicName,
                // Attributes must be strings, as in dispatchEvent
                pattern: this.normalizePattern(serializedPacket.pattern),
                id: serializedPacket.id,
              },
              ...(orderingKey && { orderingKey }),
            })
            .catch((err) => callback({ err }));
        } else {
          this.topic
            .publishMessage({
              data: this.encodeData(serializedPacket),
              attributes: {
                ...attributes,
                ...this.getTimeoutAttribute(timeout),
                replyTo: this.replyTopicName,
              },
              ...(orderingKey && { orderingKey }),
            })
            .catch((err) => callback({ err }));
        }
      } else {
        callback({ err: new Error('Topic is not created') });
      }

      // Started once nothing above can throw, as the teardown that clears it
      // is not returned then. It starts before Pub/Sub receives the request,
      // so the client stops waiting no later than servers start dropping it.
      const timer =
        timeout &&
        setTimeout(() => callback({ err: new TimeoutError() }), timeout);

      return () => {
        clearTimeout(timer);
        this.routingMap.delete(packet.id);
        this.replySequences.delete(packet.id);
      };
    } catch (err) {
      callback({ err });
      // Thrown before the request was registered or its timer started
      return () => {};
    }
  }

  protected getTimeoutAttribute(
    timeout: number | undefined,
  ): Record<string, string> {
    return timeout ? { [GC_PUBSUB_TIMEOUT_ATTRIBUTE]: String(timeout) } : {};
  }

  /**
   * Encodes the message body as JSON. `publishMessage({ json })` only does so
   * for objects and publishes a number, a string or a boolean with no body,
   * which the server can't parse.
   */
  protected encodeData(value: unknown): Buffer {
    return Buffer.from(JSON.stringify(value));
  }

  public async handleResponse(message: {
    data: Buffer;
    attributes: Record<string, string>;
  }): Promise<boolean> {
    const rawMessage = JSON.parse(message.data.toString());

    const { err, response, isDisposed, id } = this.deserializer.deserialize(
      rawMessage,
    ) as IncomingResponse;

    const correlationId = message.attributes.id || id;

    const callback = this.routingMap.get(correlationId);
    if (!callback) {
      return false;
    }

    const packet: WritePacket =
      err || isDisposed ? { err, response, isDisposed } : { err, response };

    const seq = Number(message.attributes[GC_PUBSUB_REPLY_SEQUENCE_ATTRIBUTE]);
    if (!Number.isSafeInteger(seq) || seq < 0) {
      // Older servers don't number their replies: emitted as they arrive
      callback(packet);
    } else {
      this.emitInOrder(
        correlationId,
        callback as (packet: WritePacket) => void,
        message.attributes[GC_PUBSUB_REPLY_STREAM_ATTRIBUTE] ?? '',
        seq,
        packet,
      );
    }

    return true;
  }

  /**
   * Pub/Sub does not deliver the replies of a stream in the order they were
   * published, so a reply is held until every earlier one of its stream has
   * been emitted. Otherwise the last reply, which completes the observable,
   * could drop the values still on their way. A reply delivered again is
   * dropped.
   */
  protected emitInOrder(
    correlationId: string,
    callback: (packet: WritePacket) => void,
    stream: string,
    seq: number,
    packet: WritePacket,
  ): void {
    let streams = this.replySequences.get(correlationId);
    if (!streams) {
      streams = new Map();
      this.replySequences.set(correlationId, streams);
    }
    let state = streams.get(stream);
    if (!state) {
      state = { next: 0, received: new Map() };
      streams.set(stream, state);
    }

    if (seq < state.next || state.received.has(seq)) {
      return;
    }
    state.received.set(seq, packet);

    let next: WritePacket | undefined;
    while ((next = state.received.get(state.next)) !== undefined) {
      state.received.delete(state.next);
      state.next++;

      callback(next);

      if (next.err || next.isDisposed) {
        this.replySequences.delete(correlationId);
        return;
      }
      if (this.routingMap.get(correlationId) !== callback) {
        // The observable completed, failed or was unsubscribed from, and its
        // teardown forgot the replies held for it
        return;
      }
    }
  }

  /**
   * After a message with an ordering key fails to publish, Pub/Sub rejects
   * every later message with that key until publishing is resumed for it.
   */
  public resumePublishing(orderingKey: string): void {
    this.topic?.resumePublishing(orderingKey);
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
      const message = `PubSub client is not connected: ${kind} ${name} does not exist`;
      this.logger.error(message);
      throw new Error(message);
    }
  }

  /**
   * Adds a listener for the error and close events of the reply
   * subscription. A client without one never emits them. Listeners are kept
   * across close() and connect().
   */
  public on<
    EventKey extends keyof GCPubSubEvents = keyof GCPubSubEvents,
    EventCallback extends GCPubSubEvents[EventKey] = GCPubSubEvents[EventKey],
  >(event: EventKey, callback: EventCallback) {
    this.eventListeners.push({ event, callback });
    this.replySubscription?.on(event, callback as any);
  }

  public unwrap<T>(): T {
    if (!this.client) {
      throw new Error('Client is not initialized.');
    }
    return this.client as T;
  }
}
