<script setup lang="ts">
import type { StreamStatus } from '@richardmcquiston01/dashboard-widgets-toolkit';
import {
  WidgetGrid,
  WidgetSettingsProvider,
  useWidgets,
} from '@richardmcquiston01/dashboard-widgets-toolkit/vue';
import { onBeforeUnmount, reactive, ref, watch } from 'vue';

import {
  setTransportServerDown,
  transportProviders,
  transportStreams,
  transportWidgetDefinitions,
} from '../data/transports';
import type { ShopContext } from '../data/widgets';
import ToggleSwitch from './ToggleSwitch.vue';

/**
 * The transports page: three live cards, each fed by a transport from
 * `@richardmcquiston01/dashboard-widgets-sources`, and one loaded through its
 * HTTP source. "Server down" drops every connection and refuses new ones, so
 * the cards keep their last data, say the refresh failed and reconnect on
 * their own with backoff once the server is back.
 */
const props = defineProps<{ context: ShopContext }>();

const TRANSPORT_LABELS: readonly { key: string; label: string }[] = [
  { key: 'transport-websocket', label: 'WebSocket' },
  { key: 'transport-sse', label: 'Server-Sent Events' },
  { key: 'transport-polling', label: 'HTTP polling' },
];

const STATUS_TEXT: Readonly<Record<StreamStatus, string>> = {
  connected: 'connected',
  reconnecting: 'connecting or reconnecting',
  closed: 'closed',
};

const STATUS_CLASSES: Readonly<Record<StreamStatus, string>> = {
  connected:
    'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  reconnecting:
    'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
  closed: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
};

const serverDown = ref<boolean>(false);
const statuses = reactive<Record<string, StreamStatus>>({});

function handleStreamStatus(key: string, status: StreamStatus): void {
  statuses[key] = status;
}

const { widgets, refresh } = useWidgets(
  transportWidgetDefinitions,
  transportProviders,
  props.context,
  () => ({ streams: transportStreams, onStreamStatus: handleStreamStatus })
);

watch(serverDown, (down) => setTransportServerDown(down));
// Leaving the tab ends the feeds; bring the server up again so the next visit
// starts clean.
onBeforeUnmount(() => setTransportServerDown(false));
</script>

<template>
  <div>
    <div class="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
      <ToggleSwitch
        v-model="serverDown"
        label="Server down"
        hint="Drops every connection and answers HTTP with 503."
      />
      <button
        type="button"
        class="rounded-md border border-brand-200 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800"
        @click="refresh()"
      >
        Refresh all
      </button>
    </div>
    <ul class="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Status">
      <li
        v-for="transport in TRANSPORT_LABELS"
        :key="transport.key"
        class="rounded-full px-3 py-1 font-medium"
        :class="STATUS_CLASSES[statuses[transport.key] ?? 'reconnecting']"
      >
        {{ transport.label }}:
        {{ STATUS_TEXT[statuses[transport.key] ?? 'reconnecting'] }}
      </li>
    </ul>
    <WidgetSettingsProvider :locale="context.locale" link-target="_blank">
      <WidgetGrid
        :widgets="widgets"
        freshness
        :on-refresh="refresh"
        :on-retry="refresh"
      />
    </WidgetSettingsProvider>
  </div>
</template>
