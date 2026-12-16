# Changelog

## Unreleased

- Tab introduction dialogs page their sections as a carousel of at most four
  slides, with previous/next arrows, dots and the Left/Right keys
  (`src/components/IntroCarousel.vue`), matching the React demo.

## 0.5.0

- A **Transports** tab: three cards fed by `webSocketStream`,
  `serverSentEventsStream` and `pollingStream`, and a table loaded through
  `httpJsonSource` and `defineAdapter`, from the new
  `@richardmcquiston01/dashboard-widgets-sources` `^0.1.0`
  (`src/data/transports.ts`, `src/components/Transports.vue`). With no server on
  the page, each transport is given a stand-in `WebSocket`, `EventSource` and
  `fetch` that talks to a pretend order server. A Server down switch drops every
  connection and makes HTTP answer 503, so the cards keep their last data with
  the failed-refresh note and reconnect on their own. The tab is only mounted
  while shown, so leaving it disconnects the feeds.

## 0.4.1

- Toolkit 0.40.1. `bindProviders` is given `{ streams: liveStreams }` instead of
  a list with the stream-fed widgets filtered out.

## 0.4.0

- A **Live feed** page (a fifth page): three cards fed by `WidgetStream`s from a
  pretend order feed (`src/data/liveFeed.ts`) that pushes ten orders a second.
  `useWidgets` gets `streams`, `minIntervalMs` (each card repaints at most once
  a second) and `onStreamStatus` (a status line above the cards). Simulate
  outage drops the feed; the cards keep their last data with the failed-refresh
  note and reconnect on their own. The widgets have no providers, so
  `bindProviders` is given only the widgets without streams.
- Toolkit 0.40. Returning visitors whose layout was saved before this page
  existed see the three new cards on the first page until they use Reset layout.

## 0.3.0

- An **API adapter** page (a fourth page): four cards fed by one pretend orders
  API through `defineAdapter` (`src/data/fixtureApi.ts`,
  `src/data/orderAdapters.ts`), sharing one request through the source's
  `scope`, with `bindProviders` checking the providers when the page loads.
  Simulate outage makes the fixture answer 503.
- Toolkit 0.39. Returning visitors whose layout was saved before this page
  existed see the four new cards on the first page until they use Reset layout.

## 0.2.0

- A Widget Builder tab (administrator and viewer modes), matching the React demo's, on toolkit 0.38.
- Toolkit 0.37.1: bare `draggable` and `freshness`, and `DetailExportRequest` from `./vue`.
- The introduction dialog is formatted in sections.

## 0.1.0

- First release: the Vue 3 interactive dashboard demo for
  `@richardmcquiston01/dashboard-widgets-toolkit`, hosted on GitHub Pages.
