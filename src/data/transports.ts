import {
  defineAdapter,
  defineWidget,
  formatValue,
  toKpi,
  toTable,
  type Adapter,
  type WidgetDefinition,
  type WidgetPayload,
  type WidgetProviders,
  type WidgetStreams,
} from '@richardmcquiston01/dashboard-widgets-toolkit';
import {
  err,
  httpJsonSource,
  ok,
  pollingStream,
  serverSentEventsStream,
  webSocketStream,
  type EventListenerLike,
  type EventSourceConstructor,
  type EventSourceLike,
  type FetchLike,
  type ResponseLike,
  type Result,
  type WebSocketConstructor,
  type WebSocketLike,
} from '@richardmcquiston01/dashboard-widgets-sources';

import type { ShopContext } from './widgets';

/**
 * The transports example. `@richardmcquiston01/dashboard-widgets-sources`
 * ships the real WebSocket, Server-Sent Events and HTTP polling code. This
 * page has no server, so each transport is handed a small stand-in for the
 * browser's `WebSocket`, `EventSource` or `fetch` (the package takes them as
 * options) that talks to a pretend order server in this file. Everything
 * between the toolkit and that stand-in, the parsing, the reconnect with
 * backoff and the status reports, is the package's own code. In your app you
 * leave those options out and the browser's own are used.
 */

interface OrderMessage {
  readonly orders: number;
  readonly revenueCents: number;
}

interface ApiOrder {
  readonly id: number;
  readonly customer: string;
  readonly totalCents: number;
}

/** How often the pretend server takes an order. */
const ORDER_EVERY_MS = 1000;
/** How long opening a connection takes. */
const OPEN_MS = 400;
/** Keeps the demo's reconnects quick enough to watch. */
export const DEMO_RECONNECT = {
  initialMs: 1000,
  maxMs: 4000,
  factor: 2,
  jitter: 0.2,
} as const;

const CUSTOMERS: readonly string[] = [
  'Ada L.',
  'Grace H.',
  'Alan T.',
  'Linus T.',
  'Margaret H.',
  'Dennis R.',
];

/** Pushes what the pretend server knows to everyone connected. */
interface Subscriber {
  readonly push: (message: OrderMessage) => void;
  readonly drop: () => void;
}

const subscribers = new Set<Subscriber>();
let serverDown = false;
let orderCount = 0;
let revenueCents = 0;
let recentOrders: ApiOrder[] = [];
let serverTimer: ReturnType<typeof setInterval> | undefined;

function takeOrder(): void {
  orderCount += 1;
  const order: ApiOrder = {
    id: 7000 + orderCount,
    customer: CUSTOMERS[orderCount % CUSTOMERS.length] ?? 'Guest',
    totalCents: 1500 + ((orderCount * 7919) % 14000),
  };
  revenueCents += order.totalCents;
  recentOrders = [order, ...recentOrders].slice(0, 6);
  for (const subscriber of [...subscribers]) {
    subscriber.push({ orders: orderCount, revenueCents });
  }
}

// The server already has a few orders when the page opens, so the HTTP card
// has rows on its first load.
for (let seeded = 0; seeded < 4; seeded += 1) takeOrder();

function ensureServerRunning(): void {
  if (serverTimer !== undefined) return;
  serverTimer = setInterval(takeOrder, ORDER_EVERY_MS);
}

function stopServerWhenUnused(): void {
  if (subscribers.size > 0 || serverTimer === undefined) return;
  clearInterval(serverTimer);
  serverTimer = undefined;
}

/**
 * Takes the pretend server down (every open connection drops, new ones are
 * refused, HTTP answers 503) or brings it back.
 */
export function setTransportServerDown(down: boolean): void {
  serverDown = down;
  if (!down) return;
  for (const subscriber of [...subscribers]) subscriber.drop();
}

function later(task: () => void, delayMs: number): () => void {
  const timer: ReturnType<typeof setTimeout> = setTimeout(task, delayMs);
  return () => clearTimeout(timer);
}

type Listeners = Map<string, EventListenerLike[]>;

function addListener(
  listeners: Listeners,
  type: string,
  listener: EventListenerLike
): void {
  listeners.set(type, [...(listeners.get(type) ?? []), listener]);
}

function fire(listeners: Listeners, type: string, event: unknown): void {
  for (const listener of listeners.get(type) ?? []) listener(event);
}

/** A WebSocket that connects to the pretend server. */
class SimulatedWebSocket implements WebSocketLike {
  private readonly listeners: Listeners = new Map();
  private subscribed = false;
  private closed = false;
  private readonly cancelOpen: () => void;
  private readonly subscriber: Subscriber;

  constructor(_url: string, _protocols?: string | string[]) {
    this.subscriber = {
      push: (message) => {
        if (this.subscribed) {
          fire(this.listeners, 'message', { data: JSON.stringify(message) });
        }
      },
      drop: () => this.finish(1006, 'server went away'),
    };
    this.cancelOpen = later(() => {
      if (serverDown) {
        this.finish(1006, 'connection refused');
        return;
      }
      subscribers.add(this.subscriber);
      ensureServerRunning();
      fire(this.listeners, 'open', {});
    }, OPEN_MS);
  }

  addEventListener(type: string, listener: EventListenerLike): void {
    addListener(this.listeners, type, listener);
  }

  /** The client's first message asks for the orders channel. */
  send(data: string): void {
    if (data.includes('"orders"')) this.subscribed = true;
  }

  close(): void {
    this.closed = true;
    this.cancelOpen();
    subscribers.delete(this.subscriber);
    stopServerWhenUnused();
  }

  private finish(code: number, reason: string): void {
    if (this.closed) return;
    this.closed = true;
    subscribers.delete(this.subscriber);
    stopServerWhenUnused();
    fire(this.listeners, 'error', {});
    fire(this.listeners, 'close', { code, reason });
  }
}

/** An EventSource that connects to the pretend server. */
class SimulatedEventSource implements EventSourceLike {
  private readonly listeners: Listeners = new Map();
  private closed = false;
  private readonly cancelOpen: () => void;
  private readonly subscriber: Subscriber;

  constructor(_url: string) {
    this.subscriber = {
      push: (message) =>
        fire(this.listeners, 'message', { data: JSON.stringify(message) }),
      drop: () => this.fail(),
    };
    this.cancelOpen = later(() => {
      if (serverDown) {
        this.fail();
        return;
      }
      subscribers.add(this.subscriber);
      ensureServerRunning();
      fire(this.listeners, 'open', {});
    }, OPEN_MS);
  }

  addEventListener(type: string, listener: EventListenerLike): void {
    addListener(this.listeners, type, listener);
  }

  close(): void {
    this.closed = true;
    this.cancelOpen();
    subscribers.delete(this.subscriber);
    stopServerWhenUnused();
  }

  private fail(): void {
    if (this.closed) return;
    subscribers.delete(this.subscriber);
    stopServerWhenUnused();
    fire(this.listeners, 'error', {});
  }
}

function jsonResponse(body: unknown, status: number): ResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 503 ? 'Service Unavailable' : 'OK',
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

/** A `fetch` that answers from the pretend server. */
const simulatedFetch: FetchLike = (url, { signal }) =>
  new Promise<ResponseLike>((resolve, reject) => {
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      if (serverDown) {
        resolve(jsonResponse({ error: 'unavailable' }, 503));
        return;
      }
      resolve(
        jsonResponse(
          url.includes('/api/orders')
            ? { orders: recentOrders }
            : { orders: orderCount, revenueCents },
          200
        )
      );
    }, 250);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('The request was cancelled.'));
      },
      { once: true }
    );
  });

function revenueKpi(
  label: string,
  hint: string,
  message: OrderMessage,
  context: ShopContext
): WidgetPayload {
  return toKpi({
    label,
    value: message.revenueCents / 100,
    format: 'currency',
    currency: context.currency,
    hint: `${message.orders} orders · ${hint}`,
  });
}

/** What a message from the server must look like (untrusted until checked). */
function parseOrderMessage(data: unknown): Result<OrderMessage> {
  if (typeof data !== 'string') return err('expected a text message');
  let body: unknown;
  try {
    body = JSON.parse(data);
  } catch {
    return err('the message is not valid JSON');
  }
  const candidate = body as Partial<OrderMessage> | null;
  return typeof candidate?.orders === 'number' &&
    typeof candidate.revenueCents === 'number'
    ? ok({ orders: candidate.orders, revenueCents: candidate.revenueCents })
    : err('the message has no numeric "orders" and "revenueCents"');
}

function parseOrdersBody(body: unknown): Result<readonly ApiOrder[]> {
  const orders = (body as { orders?: unknown } | null)?.orders;
  return Array.isArray(orders)
    ? ok(orders as readonly ApiOrder[])
    : err('expected an object with an "orders" array');
}

export const transportWidgetDefinitions: readonly WidgetDefinition[] = [
  defineWidget({
    key: 'transport-websocket',
    filters: [],
    title: 'WebSocket',
    description: 'webSocketStream: pushed by the server.',
    kind: 'KPI',
    fill: 'both',
    sortOrder: 10,
    width: 4,
  }),
  defineWidget({
    key: 'transport-sse',
    filters: [],
    title: 'Server-Sent Events',
    description: 'serverSentEventsStream: pushed by the server.',
    kind: 'KPI',
    fill: 'both',
    sortOrder: 20,
    width: 4,
  }),
  defineWidget({
    key: 'transport-polling',
    filters: [],
    title: 'HTTP polling',
    description: 'pollingStream: asks every three seconds.',
    kind: 'KPI',
    fill: 'both',
    sortOrder: 30,
    width: 4,
  }),
  defineWidget({
    key: 'transport-http',
    filters: [],
    title: 'Recent orders (HTTP JSON)',
    description:
      'httpJsonSource with defineAdapter: loaded once, then on Refresh.',
    kind: 'TABLE',
    fill: 'both',
    sortOrder: 40,
    width: 12,
  }),
];

/** The three streams, keyed by widget. */
export const transportStreams: WidgetStreams<ShopContext> = {
  'transport-websocket': webSocketStream<ShopContext, OrderMessage>({
    url: 'wss://orders.example.test/live?token=demo-token',
    subscribe: JSON.stringify({ subscribe: 'orders' }),
    webSocket: SimulatedWebSocket as WebSocketConstructor,
    parse: parseOrderMessage,
    toPayload: (message, context) =>
      revenueKpi('Revenue', 'WebSocket', message, context),
    reconnect: DEMO_RECONNECT,
  }),
  'transport-sse': serverSentEventsStream<ShopContext, OrderMessage>({
    url: 'https://orders.example.test/events',
    eventSource: SimulatedEventSource as EventSourceConstructor,
    parse: parseOrderMessage,
    toPayload: (message, context) =>
      revenueKpi('Revenue', 'Server-Sent Events', message, context),
    reconnect: DEMO_RECONNECT,
  }),
  'transport-polling': pollingStream<ShopContext, OrderMessage>({
    url: 'https://orders.example.test/api/totals',
    intervalMs: 3000,
    fetch: simulatedFetch,
    parse: parseOrderMessage,
    toPayload: (message, context) =>
      revenueKpi('Revenue', 'polled', message, context),
    reconnect: DEMO_RECONNECT,
  }),
};

/** `defineAdapter` over the package's HTTP source: loaded, not pushed. */
const recentOrdersAdapter: Adapter<ShopContext, 'TABLE'> = defineAdapter(
  'TABLE',
  httpJsonSource<ShopContext, readonly ApiOrder[]>({
    id: 'transport-orders',
    url: 'https://orders.example.test/api/orders?limit=6',
    fetch: simulatedFetch,
    parseBody: parseOrdersBody,
  }),
  (orders, context) =>
    toTable(
      [...orders],
      [
        { label: 'Order', cell: (order) => ({ text: `#${order.id}` }) },
        { label: 'Customer', cell: (order) => ({ text: order.customer }) },
        {
          label: 'Total',
          numeric: true,
          cell: (order) => ({
            text: formatValue(order.totalCents / 100, 'currency', {
              locale: context.locale,
              currency: context.currency,
            }),
            value: order.totalCents,
          }),
        },
      ],
      { emptyText: 'No orders yet.' }
    )
);

/** The streams need no provider; the HTTP card has one. */
export const transportProviders: WidgetProviders<ShopContext> = {
  'transport-http': recentOrdersAdapter,
};
