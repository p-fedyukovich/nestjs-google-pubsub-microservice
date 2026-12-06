export interface GCPubSubRecordOptions {
  /**
   * Pub/Sub message attributes, sent along with the transport's own ones.
   * Values must be strings.
   */
  attributes?: Record<string, string>;
  /**
   * Pub/Sub ordering key. Messages with the same key are delivered in the
   * order they were published when the subscription has message ordering
   * enabled.
   */
  orderingKey?: string;
  /**
   * Milliseconds the message stays valid for, counted from when Pub/Sub
   * received it. A server that receives it later drops it without running
   * its handler, and `send()` fails with a `TimeoutError` if the whole
   * response, every value of a stream included, has not arrived by then.
   * Overrides the client's `requestTimeout`.
   */
  timeout?: number;
}

/**
 * Wraps the data passed to `ClientProxy.send()` or `emit()` to publish it
 * with Pub/Sub message attributes or an ordering key. The handler receives
 * `data` only.
 */
export class GCPubSubRecord<TData = any> {
  constructor(
    public readonly data: TData,
    public options?: GCPubSubRecordOptions,
  ) {}
}

export class GCPubSubRecordBuilder<TData> {
  private options?: GCPubSubRecordOptions;

  constructor(private data?: TData) {}

  public setOptions(options: GCPubSubRecordOptions): this {
    this.options = { ...this.options, ...options };
    return this;
  }

  public setData(data: TData): this {
    this.data = data;
    return this;
  }

  public build(): GCPubSubRecord<TData> {
    // A builder given no data builds a record without any, as before
    return new GCPubSubRecord(this.data as TData, this.options);
  }
}
