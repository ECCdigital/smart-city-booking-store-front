<template>
  <div
    ref="wrapperRef"
    class="@container space-y-5"
    style="--selection-text-color: var(--ui-secondary-contrast)"
  >
    <!-- One grid for both rows, so the inputs of start and end begin on
         one line whatever their labels; side by side where both fit. -->
    <div
      class="grid grid-cols-1 gap-4 md:grid-cols-[auto_1fr] md:items-center md:gap-x-2 @3xl:grid-cols-[auto_auto_auto_1fr]"
    >
      <div class="md:contents">
        <label
          class="block text-[11px] font-bold tracking-wider text-gray-500 dark:text-gray-400"
        >
          {{ $t("scheduleSelection.startTimePoint") }}:
        </label>
        <InputTime
          v-model:date="startDate"
          v-model:time="startTime"
          :min-date="today"
          @update:date="onStartTimeChange"
          @update:time="onStartTimeChange"
        />
      </div>
      <div class="md:contents">
        <label
          class="block text-[11px] font-bold tracking-wider text-gray-500 dark:text-gray-400 @3xl:ps-4"
        >
          {{ $t("scheduleSelection.endTimePoint") }}:
        </label>
        <InputTime
          v-model:date="endDate"
          v-model:time="endTime"
          :min-date="today"
          :disabled="!startTime"
          @update:time="onManualInputChange"
          @update:date="onManualInputChange"
        />
      </div>
    </div>

    <CheckoutEndBeforeStartAlert v-if="isEndBeforeStart" />

    <div v-if="hasTimeSelection" class="flex justify-end -mt-2">
      <button
        type="button"
        class="inline-flex items-center gap-1 px-1 py-0.5 text-xs text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
        @click="resetTimeSelection"
      >
        <UIcon name="i-lucide-rotate-ccw" class="size-3.5 shrink-0" />
        {{ $t("scheduleSelection.resetTime") }}
      </button>
    </div>

    <button
      type="button"
      class="sm:hidden inline-flex items-center justify-center gap-2 w-full px-3 py-2.5 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      :aria-expanded="calendarVisibleOnMobile"
      @click="toggleCalendarOnMobile"
    >
      <UIcon
        :name="
          calendarVisibleOnMobile
            ? 'i-lucide-calendar-x'
            : 'i-lucide-calendar-days'
        "
        class="flex-shrink-0"
        size="18"
      />
      {{
        calendarVisibleOnMobile
          ? $t("scheduleSelection.hideOccupancy")
          : $t("scheduleSelection.showOccupancy")
      }}
    </button>

    <div v-if="showCalendarPanel">
      <div
        class="flex items-center justify-between px-1 sm:px-3 py-1.5 rounded-t-md border border-b-0 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/30"
      >
        <button
          type="button"
          :disabled="!canGoPrev"
          class="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          @click="navigatePrev"
        >
          <UIcon name="i-lucide-chevron-left" size="14" />
          <span class="hidden sm:block">{{
            $t("scheduleSelection.previousWeek")
          }}</span>
        </button>

        <div class="flex items-center gap-2">
          <span class="font-semibold text-sm text-gray-800 dark:text-gray-200">
            {{ dateRangeLabel }}
          </span>
          <DateJumper @select="onJumpDate" />
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          @click="navigateNext"
        >
          <UIcon
            name="i-lucide-chevron-right"
            size="14"
            class="order-1 sm:order-2"
          />
          <span class="hidden sm:block sm:order-1"
            >{{ $t("scheduleSelection.nextWeek") }}
          </span>
        </button>
      </div>

      <div
        class="rounded-b-md border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900"
      >
        <!-- FullCalendar -->
        <ClientOnly>
          <div class="fc-wrapper">
            <FullCalendar ref="calendarRef" :options="calendarOptions" />
          </div>
          <template #fallback>
            <div class="flex items-center justify-center py-20">
              <UIcon
                name="i-lucide-loader-2"
                class="animate-spin text-gray-400"
                size="24"
              />
            </div>
          </template>
        </ClientOnly>

        <!-- Legend -->
        <div
          class="flex items-center gap-4 px-3 py-1.5 border-t border-gray-200 dark:border-gray-700 text-[11px] text-gray-600 dark:text-gray-400"
        >
          <span class="flex items-center gap-1.5">
            <span
              class="inline-block w-4 h-3 rounded-sm border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-950/50"
            />
            {{ $t("scheduleSelection.free") }}
          </span>
          <span class="flex items-center gap-1.5">
            <span class="inline-block w-4 h-3 rounded-sm occupied-legend" />
            {{ $t("scheduleSelection.occupied") }}
          </span>
          <span class="flex items-center gap-1.5">
            <span
              class="inline-block w-4 h-3 rounded-sm bg-secondary/90 dark:bg-secondary/10"
            />
            {{ $t("scheduleSelection.yourSelection") }}
          </span>
        </div>
      </div>
    </div>

    <!-- Overlap warning -->
    <div
      v-if="overlapWarning"
      class="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50"
    >
      <UIcon
        name="i-lucide-alert-triangle"
        class="text-amber-500 flex-shrink-0 mt-0.5"
        size="18"
      />
      <p class="text-sm text-amber-700 dark:text-amber-300">
        {{ $t("scheduleSelection.overlapWarning") }}
      </p>
    </div>

    <!-- Hint -->
    <p
      v-if="showCalendarPanel && !compact"
      class="text-xs text-gray-400 dark:text-gray-500 italic"
    >
      {{ $t("scheduleSelection.dragHint") }}
    </p>
  </div>
</template>

<script setup>
import FullCalendar from "@fullcalendar/vue3";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import deLocale from "@fullcalendar/core/locales/de";
import enLocale from "@fullcalendar/core/locales/en-gb";
import { useMediaQuery } from "@vueuse/core";
import { useBookables } from "~/composables/api/useBookables.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import DateJumper from "~/components/inputs/DateJumper.vue";
import InputTime from "~/components/inputs/InputTime.vue";
import CheckoutEndBeforeStartAlert from "~/components/checkout/CheckoutEndBeforeStartAlert.vue";
import {
  formatLocalDateIso,
  jsDateWithTime,
  parseLocalDateIso,
} from "~/utils/localDate.js";

const props = defineProps({
  tenantId: { type: String, default: null },
  bookableId: { type: String, default: null },
  amount: { type: Number, default: 1 },
  modelValue: {
    type: Object,
    default: () => ({ start: null, end: null }),
  },
  compact: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  "update:modelValue",
  "change",
  "removeTimeSelection",
]);
const { getBookableAvailability } = useBookables();

/* ── helpers ─────────────────────────────────────────────── */
const wrapperRef = ref(null);
onMounted(() => {
  const observer = new ResizeObserver(() => {
    getApi()?.updateSize();
  });

  observer.observe(wrapperRef.value);

  onUnmounted(() => observer.disconnect());
});
onMounted(() => {
  if (props.modelValue?.start) {
    nextTick(() => {
      getApi()?.gotoDate(new Date(props.modelValue.start));
    });
  }
});

function pad2(n) {
  return n.toString().padStart(2, "0");
}

const localISODate = formatLocalDateIso;
const parseLocalDate = parseLocalDateIso;

function getMonday(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay();
  d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow));
  return d;
}

/* ── state ───────────────────────────────────────────────── */
const today = (() => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
})();
const todayISO = localISODate(today);

const calendarRef = ref(null);
const calendarVisibleOnMobile = ref(false);
const isSmUp = useMediaQuery("(min-width: 640px)");
const showCalendarPanel = computed(
  () => isSmUp.value || calendarVisibleOnMobile.value,
);
const currentViewStart = ref(null);
const currentViewEnd = ref(null);

const startDateInput = ref("");
const startTimeInput = ref("");
const endDateInput = ref("");
const endTimeInput = ref("");

const availability = ref([]);
const isLoadingAvailability = ref(false);

/* ── FullCalendar API access ─────────────────────────────── */
function getApi() {
  return calendarRef.value?.getApi?.() ?? null;
}

function toggleCalendarOnMobile() {
  calendarVisibleOnMobile.value = !calendarVisibleOnMobile.value;
}

watch(showCalendarPanel, (visible) => {
  if (!visible) return;
  nextTick(() => {
    getApi()?.updateSize();
  });
});

function ensureAvailabilityForInputs() {
  if (showCalendarPanel.value) return;
  if (!props.tenantId || !props.bookableId || !startDateInput.value) return;

  const sd = parseLocalDate(startDateInput.value);
  if (!sd) return;

  const start = getMonday(sd);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  fetchAvailability(start, end);
}

/* ── navigation ──────────────────────────────────────────── */
function navigatePrev() {
  const api = getApi();
  if (api) api.prev();
}

function navigateNext() {
  const api = getApi();
  if (api) api.next();
}

const canGoPrev = computed(() => {
  if (!currentViewStart.value) return true;
  const thisMonday = getMonday(today);
  return currentViewStart.value.getTime() > thisMonday.getTime();
});

function onJumpDate(date) {
  if (!date) return;
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (d < getMonday(today)) return;
  const api = getApi();
  if (api) api.gotoDate(d);
}

/* ── language ────────────────────────────────────────────── */
const { t, locale } = useI18n();
const { localeTag } = useFormatting();

const CALENDAR_LOCALES = { de: deLocale, en: enLocale };
const calendarLocale = computed(
  () => CALENDAR_LOCALES[locale.value] ?? deLocale,
);

/* ── date range label ───────────────────────────────────── */
const dateRangeLabel = computed(() => {
  if (!currentViewStart.value || !currentViewEnd.value) return "";
  const start = currentViewStart.value;
  // FullCalendar end is exclusive – subtract a day for display
  const end = new Date(currentViewEnd.value);
  end.setDate(end.getDate() - 1);

  // `Intl` orders the day and the month the way the language does -- "21. Sep."
  // in German, "21 Sep" in English -- rather than the German shape built by hand.
  const format = new Intl.DateTimeFormat(localeTag(locale.value), {
    day: "2-digit",
    month: "short",
  });

  return `${format.format(start)} – ${format.format(end)} ${end.getFullYear()}`;
});

/* ── availability cache + fetch ──────────────────────────── */
const availabilityCache = new Map();

async function fetchAvailability(start, end) {
  if (!props.tenantId || !props.bookableId) {
    availability.value = [];
    return;
  }

  const sMs = start.getTime();
  const eMs = end.getTime();
  const key = `${props.tenantId}|${props.bookableId}|${sMs}|${eMs}|${props.amount}`;

  if (availabilityCache.has(key)) {
    availability.value = availabilityCache.get(key);
    return;
  }

  isLoadingAvailability.value = true;
  try {
    const data = await getBookableAvailability({
      tenantID: props.tenantId,
      bookableId: props.bookableId,
      start: start.toISOString(),
      end: end.toISOString(),
      amount: props.amount,
    });

    // API may return array directly or { availability: [...] }
    const raw = Array.isArray(data)
      ? data
      : Array.isArray(data?.availability)
        ? data.availability
        : [];

    availabilityCache.set(key, raw);
    availability.value = raw;
  } catch {
    availability.value = [];
  } finally {
    isLoadingAvailability.value = false;
  }
}

watch(
  () => [props.tenantId, props.bookableId, props.amount],
  () => {
    availabilityCache.clear();
    if (currentViewStart.value && currentViewEnd.value) {
      fetchAvailability(currentViewStart.value, currentViewEnd.value);
    }
  },
);

/* ── calendar events (occupied + selection) ──────────────── */
const calendarEvents = computed(() => {
  const events = [];

  // Occupied (background events)
  for (const iv of availability.value) {
    if (!iv.available) {
      events.push({
        start: new Date(iv.timeBegin),
        end: new Date(iv.timeEnd),
        display: "background",
        classNames: ["fc-occupied"],
      });
    }
  }

  // User selection (regular event)
  if (
    startDateInput.value &&
    startTimeInput.value &&
    endDateInput.value &&
    endTimeInput.value
  ) {
    const sd = parseLocalDate(startDateInput.value);
    const ed = parseLocalDate(endDateInput.value);
    if (sd && ed) {
      const [sh, sm] = startTimeInput.value.split(":").map(Number);
      const [eh, em] = endTimeInput.value.split(":").map(Number);
      const start = jsDateWithTime(sd, sh, sm || 0);
      const end = jsDateWithTime(ed, eh, em || 0);
      if (end > start) {
        const label =
          `${pad2(start.getHours())}:${pad2(start.getMinutes())}` +
          ` - ` +
          `${pad2(end.getHours())}:${pad2(end.getMinutes())}`;

        events.push({
          id: "user-selection",
          title: label,
          start,
          end,
          display: "auto",
          classNames: ["fc-user-selection"],
          editable: false,
        });
      }
    }
  }

  //handle past times (if selection includes past, mark past part as occupied)
  const now = new Date();

  for (
    let d = new Date(currentViewStart.value || now);
    d < (currentViewEnd.value || now);
    d.setDate(d.getDate() + 1)
  ) {
    const dayStart = new Date(d);
    dayStart.setHours(0, 0, 0, 0);

    const dayEnd = new Date(d);
    dayEnd.setHours(23, 59, 59, 999);

    // past day: whole day as occupied
    if (dayEnd < now) {
      events.push({
        start: new Date(dayStart),
        end: new Date(dayEnd),
        display: "background",
        classNames: ["fc-past-time"],
      });
    }

    // current day: only past part as occupied
    else if (localISODate(dayStart) === localISODate(now)) {
      events.push({
        start: new Date(dayStart),
        end: now,
        display: "background",
        classNames: ["fc-past-time"],
      });
    }
  }

  return events;
});

function renderEventContent(arg) {
  if (arg.event.id !== "user-selection") {
    return true;
  }

  //for short events, only show the time range
  const durationMs = arg.event.end - arg.event.start;
  const durationMinutes = durationMs / (1000 * 60);

  if (durationMinutes < 60) {
    return {
      html: `
        <div>
          ${arg.event.title}
        </div>
      `,
    };
  }

  return {
    html: `
      <div>
        <div class="font-bold">${t("scheduleSelection.yourSelection")}</div>${arg.event.title}
      </div>
    `,
  };
}

/* ── day header renderer ─────────────────────────────────── */
function renderDayHeader(arg) {
  const d = arg.date;
  const weekday = d
    .toLocaleDateString(localeTag(locale.value), { weekday: "short" })
    .replace(/\.$/, "");
  const day = d.getDate();
  const isToday = localISODate(d) === todayISO;
  const cls = isToday ? "fc-day-header--today" : "";

  return {
    html:
      '<div class="fc-day-header-inner ' +
      cls +
      '">' +
      '<div class="fc-day-header-weekday">' +
      weekday +
      "</div>" +
      '<div class="fc-day-header-number">' +
      day +
      "</div>" +
      "</div>",
  };
}

/* ── calendar callbacks ──────────────────────────────────── */
function handleCalendarSelect(info) {
  startDateInput.value = localISODate(info.start);
  startTimeInput.value = `${pad2(info.start.getHours())}:${pad2(
    info.start.getMinutes(),
  )}`;
  endDateInput.value = localISODate(info.end);
  endTimeInput.value = `${pad2(info.end.getHours())}:${pad2(
    info.end.getMinutes(),
  )}`;
  emitValue();

  // Clear FullCalendar's built-in highlight – our event takes over
  nextTick(() => {
    const api = getApi();
    if (api) api.unselect();
  });
}

function handleDatesSet(info) {
  currentViewStart.value = info.start;
  currentViewEnd.value = info.end;
  fetchAvailability(info.start, info.end);
}

/* ── calendar options ────────────────────────────────────── */
const calendarOptions = reactive({
  plugins: [timeGridPlugin, interactionPlugin],
  initialView: "timeGridWeek",
  locale: calendarLocale.value,
  firstDay: 1,
  headerToolbar: false,
  allDaySlot: false,
  nowIndicator: true,
  slotMinTime: "00:00:00",
  slotMaxTime: "24:00:00",
  slotDuration: "01:00:00",
  slotLabelInterval: "02:00:00",
  slotLabelFormat: {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  },
  dayHeaderContent: renderDayHeader,
  height: "auto",
  selectable: true,
  selectAllow: allowSelection,
  selectMirror: true,
  unselectAuto: true,
  selectOverlap: true,
  snapDuration: "00:15:00",
  eventContent: renderEventContent,
  events: calendarEvents.value,
  select: handleCalendarSelect,
  datesSet: handleDatesSet,
  validRange: { start: localISODate(getMonday(today)) },
});

// Changing the option re-renders the calendar, which also re-runs the day
// header renderer above.
watch(calendarLocale, (value) => {
  calendarOptions.locale = value;
});

watch(calendarEvents, (events) => {
  const api = getApi();
  if (!api) return;

  api.removeAllEvents();
  api.addEventSource(events);
});

function timeFromString(str) {
  if (!str) return null;
  const [h, m] = str.split(":").map(Number);
  return { hours: h, minutes: m || 0 };
}

function timeToString({ hours, minutes }) {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/* ── InputTime bindings ──────────────────────────────────── */
const startDate = computed({
  get() {
    if (!startDateInput.value) return null;
    return new Date(startDateInput.value);
  },
  set(val) {
    startDateInput.value = val.toISOString().split("T")[0];
  },
});
const endDate = computed({
  get() {
    if (!endDateInput.value) return null;
    return new Date(endDateInput.value);
  },
  set(val) {
    endDateInput.value = val.toISOString().split("T")[0];
  },
});

const startTime = computed({
  get() {
    return timeFromString(startTimeInput.value);
  },
  set(val) {
    startTimeInput.value = val ? timeToString(val) : "";
  },
});
const endTime = computed({
  get() {
    return timeFromString(endTimeInput.value);
  },
  set(val) {
    endTimeInput.value = val ? timeToString(val) : "";
  },
});

const hasTimeSelection = computed(
  () =>
    !!(
      startDateInput.value ||
      startTimeInput.value ||
      endDateInput.value ||
      endTimeInput.value
    ),
);

function resetTimeSelection() {
  startDateInput.value = "";
  startTimeInput.value = "";
  endDateInput.value = "";
  endTimeInput.value = "";
  lastEmittedKey = "";
  const cleared = { start: null, end: null };
  emit("update:modelValue", cleared);
  emit("change", cleared);
  emit("removeTimeSelection");
  nextTick(() => getApi()?.unselect());
}

function applyDefaultEndTimeFromStart() {
  if (!startTimeInput.value) return;
  if (!endTimeInput.value) {
    const [sh, sm] = startTimeInput.value.split(":").map(Number);
    endTimeInput.value = `${pad2((sh + 1) % 24)}:${pad2(sm || 0)}`;
  }
}

function applyDefaultEndDateFromStart() {
  if (!startDateInput.value) return;
  if (!endDateInput.value) {
    endDateInput.value = startDateInput.value;
  }
}

function onStartTimeChange() {
  applyDefaultEndDateFromStart();
  applyDefaultEndTimeFromStart();
  onManualInputChange();
}

function allowSelection(selectInfo) {
  return selectInfo.start >= new Date();
}

/* ── manual input change ─────────────────────────────────── */
async function onManualInputChange() {
  await nextTick();
  ensureAvailabilityForInputs();
  if (startDateInput.value) {
    const api = getApi();
    if (api) {
      const sd = new Date(startDateInput.value);
      if (
        sd &&
        currentViewStart.value &&
        currentViewEnd.value &&
        (sd < currentViewStart.value || sd >= currentViewEnd.value)
      ) {
        api.gotoDate(sd);
      }
    }
  }
  emitValue();
}

watch(showCalendarPanel, (visible) => {
  if (!visible) return;
  nextTick(() => {
    const api = getApi();
    if (!api) return;

    const selectedDate = startDateInput.value
      ? parseLocalDate(startDateInput.value)
      : null;

    if (selectedDate) {
      api.gotoDate(selectedDate);
    }

    api.updateSize();
  });
});

/* ── period typed in ─────────────────────────────────────── */
/** The start and end typed in, in ms; null until all four are given. */
const typedPeriod = computed(() => {
  if (
    !startDateInput.value ||
    !startTimeInput.value ||
    !endDateInput.value ||
    !endTimeInput.value
  ) {
    return null;
  }

  const sd = parseLocalDate(startDateInput.value);
  const ed = parseLocalDate(endDateInput.value);
  if (!sd || !ed) return null;

  const [sh, sm] = startTimeInput.value.split(":").map(Number);
  const [eh, em] = endTimeInput.value.split(":").map(Number);

  return {
    startMs: jsDateWithTime(sd, sh, sm || 0).getTime(),
    endMs: jsDateWithTime(ed, eh, em || 0).getTime(),
  };
});

/** The end typed in is not after the start: no period to check. */
const isEndBeforeStart = computed(
  () => !!typedPeriod.value && typedPeriod.value.endMs <= typedPeriod.value.startMs,
);

/* ── overlap warning ─────────────────────────────────────── */
const overlapWarning = computed(() => {
  if (!typedPeriod.value || isEndBeforeStart.value) return false;
  const { startMs, endMs } = typedPeriod.value;

  for (const iv of availability.value) {
    if (iv.timeBegin < endMs && iv.timeEnd > startMs && !iv.available) {
      return true;
    }
  }
  return false;
});

/* ── emit value ──────────────────────────────────────────── */
let lastEmittedKey = "";

function emitValue() {
  if (
    !startDateInput.value ||
    !startTimeInput.value ||
    !endDateInput.value ||
    !endTimeInput.value
  ) {
    return;
  }
  let payload = { start: null, end: null };

  const sd = new Date(startDateInput.value);
  const ed = new Date(endDateInput.value);

  const [startHour, startMinute] = startTimeInput.value.split(":").map(Number);
  const [endHour, endMinute] = endTimeInput.value.split(":").map(Number);

  sd.setHours(startHour, startMinute, 0, 0);
  ed.setHours(endHour, endMinute, 0, 0);

  payload = {
    start: sd.getTime(),
    end: ed.getTime(),
  };

  const key = `${payload.start ?? ""}|${payload.end ?? ""}`;
  if (key === lastEmittedKey) return;
  lastEmittedKey = key;

  emit("update:modelValue", payload);
  emit("change", payload);
}

/* ── watch external modelValue ───────────────────────────── */
watch(
  () => props.modelValue,
  async (v) => {
    if (!v || (!v.start && !v.end)) return;

    if (v.start) {
      const d = new Date(v.start);
      startDateInput.value = localISODate(d);
      startTimeInput.value = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
    if (v.end) {
      const d = new Date(v.end);
      endDateInput.value = localISODate(d);
      endTimeInput.value = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }

    lastEmittedKey = `${v.start ?? ""}|${v.end ?? ""}`;

    await nextTick();

    if (v.start) {
      getApi()?.gotoDate(new Date(v.start));
    }
  },
  { immediate: true, deep: true },
);
</script>

<style scoped>
/* ════════════════════════════════════════════════════════════
   FullCalendar theme overrides
   ════════════════════════════════════════════════════════════ */

/* ── General ─────────────────────────────────────────────── */
:deep(.fc) {
  --fc-border-color: #e5e7eb;
  --fc-today-bg-color: rgba(99, 102, 241, 0.03);
  --fc-neutral-bg-color: transparent;
  --fc-page-bg-color: transparent;
  --fc-event-bg-color: transparent;
  --fc-event-border-color: transparent;
  font-family: inherit;
  font-size: 12px;
}

/* ── Compact slot rows ──────────────────────────────────── */
:deep(.fc-timegrid-slot) {
  height: 1.6em;
}

:is(.dark) :deep(.fc) {
  --fc-border-color: #374151;
  --fc-today-bg-color: rgba(99, 102, 241, 0.05);
  color: #e5e7eb;
}

/* Remove outer scrollgrid border (we have our own card border) */
:deep(.fc .fc-scrollgrid) {
  border: none;
}

:deep(.fc .fc-scrollgrid-section > td),
:deep(.fc .fc-scrollgrid-section > th) {
  border: none;
}

/* ── Column headers ──────────────────────────────────────── */
:deep(.fc-col-header-cell) {
  vertical-align: middle;
  padding: 0;
}

:deep(.fc-col-header-cell-cushion) {
  padding: 0;
  text-decoration: none !important;
}

:deep(.fc-day-header-inner) {
  text-align: center;
  padding: 5px 0;
}

:deep(.fc-day-header-weekday) {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #6b7280;
}

:deep(.fc-day-header-number) {
  margin-top: 1px;
  font-size: 0.95rem;
  font-weight: 800;
  line-height: 1;
  color: #1f2937;
}

:is(.dark) :deep(.fc-day-header-weekday) {
  color: #9ca3af;
}

:is(.dark) :deep(.fc-day-header-number) {
  color: #e5e7eb;
}

/* Today column header */
:deep(.fc-day-header--today .fc-day-header-weekday),
:deep(.fc-day-header--today .fc-day-header-number) {
  color: var(--color-primary, #6366f1);
}

/* ── Slot labels (time axis) ─────────────────────────────── */
:deep(.fc-timegrid-slot-label-cushion) {
  font-size: 10px;
  font-weight: 500;
  color: #9ca3af;
  padding: 0 4px;
}

:is(.dark) :deep(.fc-timegrid-slot-label-cushion) {
  color: #6b7280;
}

/* Minor (non-labelled) slot separator */
:deep(.fc-timegrid-slot-minor) {
  border-top-style: dashed;
  border-color: #f3f4f6;
}

:is(.dark) :deep(.fc-timegrid-slot-minor) {
  border-color: #1f2937;
}

/*  ── Past time background ───────────── */
:deep(.fc-bg-event.fc-past-time) {
  background: rgba(156, 163, 175, 0.15) !important;
  opacity: 1 !important;
}

/* ── Occupied background events ───────────── */
:deep(.fc-bg-event.fc-occupied) {
  background: repeating-linear-gradient(
    -45deg,
    #e5e7eb,
    #e5e7eb 3px,
    #f3f4f6 3px,
    #f3f4f6 7px
  ) !important;
  opacity: 0.8 !important;
}

@media (prefers-color-scheme: dark) {
  :deep(.fc-bg-event.fc-occupied) {
    background: repeating-linear-gradient(
      -45deg,
      #4b5563,
      #4b5563 3px,
      #374151 3px,
      #374151 7px
    ) !important;
    opacity: 0.8 !important;
  }
}

/* ── User selection event ────────────────────────────────── */
/* The block is filled with the secondary colour, so its text takes that
   colour's contrast instead of FullCalendar's fixed white. Overriding
   `--fc-event-text-color` rather than `color` alone: FullCalendar sets the
   colour again on `.fc-event-main` from that variable, which would otherwise
   win over anything inherited from the event. */
:deep(.fc-event.fc-user-selection) {
  --fc-event-text-color: var(--selection-text-color, #fff);
  background-color: var(--color-secondary, #6366f1) !important;
  color: var(--selection-text-color, #fff) !important;
  opacity: 0.9;
  border-radius: 3px !important;
  box-shadow: none !important;
}

:is(.dark) :deep(.fc-event.fc-user-selection) {
  background-color: var(--color-secondary, #6366f1) !important;
}

:deep(.fc-user-selection .fc-event-main) {
  padding: 0 !important;
}

/* ── Selection highlight (while dragging) ────────────────── */
:deep(.fc-highlight) {
  background-color: color-mix(
    in oklab,
    var(--color-secondary, #6366f1) 15%,
    transparent
  ) !important;
}

:is(.dark) :deep(.fc-highlight) {
  background-color: color-mix(
    in oklab,
    var(--color-secondary, #6366f1) 20%,
    transparent
  ) !important;
}

/* ── Now-indicator line ──────────────────────────────────── */
:deep(.fc-timegrid-now-indicator-line) {
  border-color: #ef4444;
}

:deep(.fc-timegrid-now-indicator-arrow) {
  border-color: #ef4444;
}

/* ════════════════════════════════════════════════════════════
   Legend stripe (matches occupied pattern)
   ════════════════════════════════════════════════════════════ */
.occupied-legend {
  background: repeating-linear-gradient(
    -45deg,
    #e5e7eb,
    #e5e7eb 3px,
    #f3f4f6 3px,
    #f3f4f6 7px
  );
}

@media (prefers-color-scheme: dark) {
  .occupied-legend {
    background: repeating-linear-gradient(
      -45deg,
      #4b5563,
      #4b5563 3px,
      #374151 3px,
      #374151 7px
    );
  }
}
</style>
