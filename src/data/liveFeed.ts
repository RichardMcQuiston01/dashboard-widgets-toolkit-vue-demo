import {
  defineWidget,
  formatValue,
  toBarList,
  toKpi,
  toTable,
  type WidgetDefinition,
  type WidgetPayload,
  type WidgetStream,
  type WidgetStreams,
} from '@richardmcquiston01/dashboard-widgets-toolkit';

import type { ShopContext } from './widgets';

/**
 * The streams example. A pretend order feed (what a WebSocket or an
 * EventSource would be in a real app) pushes ten orders a second; three
 * widgets subscribe to it through `WidgetStream`s instead of providers. The
 * toolkit never opens the connection: the stream function does, and tells the
 * toolkit what arrives (`emit`), what goes wrong (`fail`) and what state the
 * connection is in (`status`). `minIntervalMs` on `useWidgets` then keeps a
 * feed this fast from repainting ten times a second.
 */

interface FeedOrder {
  readonly id: number;
  readonly customer: string;
  readonly totalCents: number;
}

interface FeedListener {
  readonly onOrder: () => void;
  readonly onDrop: (cause: Error) => void;
}

/** Messages the feed pushes per second. */
export const FEED_MESSAGES_PER_SECOND = 10;

/** How often a dropped stream tries to connect again. */
const RECONNECT_MS = 2000;
/** How long connecting takes, so the cards show loading first. */
const CONNECT_MS = 500;
const KEPT_ORDERS = 50;
const SHOWN_ORDERS = 8;

const CUSTOMERS: readonly string[] = [
  'Ada L.',
  'Grace H.',
  'Alan T.',
  'Linus T.',
  'Margaret H.',
  'Dennis R.',
];

const listeners = new Set<FeedListener>();
let recent: FeedOrder[] = [];
let totalCents = 0;
let messageCount = 0;
let nextOrderId = 6000;
let feedTimer: ReturnType<typeof setInterval> | undefined;
let feedDown = false;

function pushOrder(): void {
  nextOrderId += 1;
  messageCount += 1;
  const order: FeedOrder = {
    id: nextOrderId,
    customer: CUSTOMERS[nextOrderId % CUSTOMERS.length] ?? 'Guest',
    totalCents: 1500 + ((nextOrderId * 7919) % 14000),
  };
  totalCents += order.totalCents;
  recent = [order, ...recent].slice(0, KEPT_ORDERS);
  for (const listener of [...listeners]) listener.onOrder();
}

function startFeed(): void {
  if (feedTimer !== undefined) return;
  feedTimer = setInterval(pushOrder, 1000 / FEED_MESSAGES_PER_SECOND);
}

function stopFeed(): void {
  if (feedTimer === undefined) return;
  clearInterval(feedTimer);
  feedTimer = undefined;
}

/**
 * Pretends the connection to the feed is lost (or comes back). Everyone
 * connected is told, and nobody can connect until it is switched off again.
 */
export function setFeedDown(active: boolean): void {
  feedDown = active;
  if (!active) return;
  const dropped: FeedListener[] = [...listeners];
  listeners.clear();
  stopFeed();
  for (const listener of dropped) {
    listener.onDrop(new Error('The order feed dropped the connection.'));
  }
}

/** Subscribes to the feed. Throws when it is down; returns how to disconnect. */
function connectToFeed(listener: FeedListener): () => void {
  if (feedDown) throw new Error('The order feed refused the connection.');
  listeners.add(listener);
  startFeed();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopFeed();
  };
}

function money(cents: number, context: ShopContext): string {
  return formatValue(cents / 100, 'currency', {
    locale: context.locale,
    currency: context.currency,
  });
}

function latestOrders(context: ShopContext): WidgetPayload {
  return toTable(
    recent.slice(0, SHOWN_ORDERS),
    [
      { label: 'Order', cell: (order) => ({ text: `#${order.id}` }) },
      { label: 'Customer', cell: (order) => ({ text: order.customer }) },
      {
        label: 'Total',
        numeric: true,
        cell: (order) => ({
          text: money(order.totalCents, context),
          value: order.totalCents,
        }),
      },
    ],
    {
      footer: `${messageCount} orders received so far`,
      emptyText: 'No orders yet.',
    }
  );
}

function revenueSoFar(context: ShopContext): WidgetPayload {
  return toKpi({
    label: 'Revenue since the feed started',
    value: totalCents / 100,
    format: 'currency',
    currency: context.currency,
    hint: `${messageCount} orders received`,
  });
}

function ordersByCustomer(): WidgetPayload {
  const counts = new Map<string, number>();
  for (const order of recent) {
    counts.set(order.customer, (counts.get(order.customer) ?? 0) + 1);
  }
  return toBarList(
    [...counts.entries()].sort((first, second) => second[1] - first[1]),
    { label: ([customer]) => customer, value: ([, count]) => count },
    { emptyText: 'No orders yet.' }
  );
}

/**
 * A stream that connects, shows what `build` makes of the feed on every
 * message, and, when the connection drops, reports the failure (the card keeps
 * its last data and says the feed failed) and tries again until it is back.
 */
function liveStream(
  build: (context: ShopContext) => WidgetPayload
): WidgetStream<ShopContext> {
  return (context, _definition, { emit, fail, status, signal }) => {
    let disconnect: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function connect(): void {
      timer = undefined;
      if (signal.aborted) return;
      try {
        disconnect = connectToFeed({
          onOrder: () => emit(build(context)),
          onDrop: (cause) => {
            disconnect = undefined;
            fail(cause);
            retryLater();
          },
        });
      } catch (cause: unknown) {
        fail(cause);
        retryLater();
        return;
      }
      status('connected');
      // Show what the feed already knows; later orders replace it.
      emit(build(context));
    }

    function retryLater(): void {
      status('reconnecting');
      timer = setTimeout(connect, RECONNECT_MS);
    }

    status('reconnecting');
    timer = setTimeout(connect, CONNECT_MS);
    // The toolkit runs this when the stream must stop (refresh, the viewer
    // leaving the page, the widget going away).
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      disconnect?.();
    };
  };
}

export const liveWidgetDefinitions: readonly WidgetDefinition[] = [
  defineWidget({
    key: 'live-orders',
    filters: [],
    title: 'Live orders',
    description: 'A table kept up to date by a stream.',
    kind: 'TABLE',
    fill: 'both',
    sortOrder: 300,
    width: 8,
  }),
  defineWidget({
    key: 'live-revenue',
    filters: [],
    title: 'Live revenue',
    description: 'The same feed as a KPI.',
    kind: 'KPI',
    fill: 'both',
    sortOrder: 310,
    width: 4,
  }),
  defineWidget({
    key: 'live-customers',
    filters: [],
    title: 'Recent orders by customer',
    description: 'The last fifty orders, counted per customer.',
    kind: 'BAR_LIST',
    fill: 'both',
    sortOrder: 320,
    width: 12,
  }),
];

/** Streams win over providers for their keys, so these widgets need none. */
export const liveStreams: WidgetStreams<ShopContext> = {
  'live-orders': liveStream(latestOrders),
  'live-revenue': liveStream(revenueSoFar),
  'live-customers': liveStream(ordersByCustomer),
};

/** How often the dashboard repaints a live card, however fast the feed is. */
export const LIVE_MIN_INTERVAL_MS = 1000;
