<script setup>
import { useCheckout } from "~/composables/api/useCheckout.js";
import { useTenants } from "~/composables/api/useTenants.js";
import AdditionalBookablesSelector from "~/components/checkout/AdditionalBookablesSelector.vue";
import InputTimePeriodSlots from "~/components/checkout/InputTimePeriodSlots.vue";
import InputFreeTimeSelection from "~/components/checkout/InputFreeTimeSelection.vue";
import InputRecurringTimeSelection from "~/components/checkout/InputRecurringTimeSelection.vue";
import InputWeekSelection from "~/components/checkout/InputWeekSelection.vue";
import InputMonthSelection from "../../components/checkout/InputMonthSelection.vue";
import InputBlockPeriodSelection from "~/components/checkout/InputBlockPeriodSelection.vue";
import PriceSummaryBar from "~/components/checkout/PriceSummaryBar.vue";
import { sortedRefundTiers } from "~/utils/cancellationRefundTiers.js";
import CheckoutContactStep from "~/components/checkout/CheckoutContactStep.vue";
import { isBusinessContact } from "~/utils/businessBooking.js";
import { rightOfWithdrawalUrlOf } from "~/utils/bookingWithdrawal.js";
import CheckoutCustomFields from "~/components/checkout/CheckoutCustomFields.vue";
import CheckoutCustomerUploads from "~/components/checkout/CheckoutCustomerUploads.vue";
import CheckoutGroupCustomerUploads from "~/components/checkout/CheckoutGroupCustomerUploads.vue";
import {
  checkoutUploadFieldsOfBookables,
  checkoutUploadRefusalOf,
  customerUploadErrorKey,
  formatsLabel,
  missingCheckoutUploads,
  missingGroupCheckoutUploads,
} from "~/utils/customerUploads.js";
import CheckoutPaymentStep from "~/components/checkout/CheckoutPaymentStep.vue";
import CheckoutReviewStep from "~/components/checkout/CheckoutReviewStep.vue";
import CheckoutAddressBlacklistedAlert from "~/components/checkout/CheckoutAddressBlacklistedAlert.vue";
import CheckoutCompletionAlert from "~/components/checkout/CheckoutCompletionAlert.vue";
import { useAuthStore } from "~~/stores/auth.js";
import { useNotification } from "~/composables/useNotification.js";
import { useCheckoutErrorMessage } from "~/composables/checkout/useCheckoutErrorMessage.js";
import { useScheduledValidation } from "~/composables/checkout/useScheduledValidation.js";
import { isFreeCheckout } from "~/utils/checkoutSubmit.js";
import {
  backendErrorBodyOf,
  ADDRESS_BLACKLISTED,
  addressBlacklistedContact,
  durationLimitsOf,
  labelled,
  providerContactOf,
  resolveCheckoutErrorKey,
  resolveCheckoutFailureKey,
  seriesRefusalOf,
} from "~/utils/checkoutErrors.js";
import { isNotAvailableError } from "~/utils/catalogDetail.js";
import { loadCheckoutAddons } from "~/utils/checkoutAddons.js";
import {
  LOGIN_REQUIRED,
  checkoutAuthAction,
  checkoutRequiresLogin,
  isLoginRefusal,
  isLoginRequiredPermissionError,
} from "~/utils/checkoutLogin.js";
import {
  resolveMaxAmount,
  resolvePerBookingLimit,
} from "~/utils/amountLimits";
import {
  BOOKING_STATUS,
  resolveBookingStatus,
} from "~/utils/bookingStatus.js";
import {
  toDiscountPercent,
  useBookingDiscountWaiver,
} from "~/composables/checkout/useBookingDiscountWaiver";
import { Splitpanes, Pane } from "splitpanes";
import "splitpanes/dist/splitpanes.css";

definePageMeta({
  layout: "checkout",
});

// Declared before anything that reads it: `t` was used further up the file
// than it was bound, which throws during setup and takes the whole page down.
const { t, locale } = useI18n();
const checkoutError = useCheckoutErrorMessage();

const CONTACT_FIELD_KEYS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "company",
  "address",
  "zipCode",
  "city",
];
const ALWAYS_REQUIRED_CONTACT_FIELDS = ["firstName", "lastName", "email"];

function toCanonicalContactFieldKey(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const norm = s.toLowerCase().replace(/[-_]/g, "");
  const aliases = {
    firstname: "firstName",
    lastname: "lastName",
    email: "email",
    mail: "email",
    id: "email",
    phone: "phone",
    telefon: "phone",
    mobil: "phone",
    company: "company",
    firma: "company",
    organisation: "company",
    organization: "company",
    address: "address",
    street: "address",
    strasse: "address",
    zipcode: "zipCode",
    zip: "zipCode",
    plz: "zipCode",
    postalcode: "zipCode",
    city: "city",
    stadt: "city",
    ort: "city",
  };
  if (aliases[norm]) return aliases[norm];
  if (CONTACT_FIELD_KEYS.includes(s)) return s;
  const camel =
    s.charAt(0).toLowerCase() +
    s.slice(1).replace(/[-_](.)/g, (_, c) => (c ? c.toUpperCase() : ""));
  if (CONTACT_FIELD_KEYS.includes(camel)) return camel;
  return null;
}

function parseRequiredFieldsFromBookable(bookable) {
  const rf = bookable?.requiredFields;
  if (!rf) return [];
  if (Array.isArray(rf)) {
    return rf.map((x) => toCanonicalContactFieldKey(x)).filter(Boolean);
  }
  if (typeof rf === "object") {
    return Object.entries(rf)
      .filter(([, v]) => v === true || v === "true" || v === 1 || v === "1")
      .map(([k]) => toCanonicalContactFieldKey(k))
      .filter(Boolean);
  }
  return [];
}

function hasRequiredCommentField(bookable) {
  const rf = bookable?.requiredFields;
  if (!rf) return false;

  if (Array.isArray(rf)) {
    return rf.some((entry) => {
      const normalized = String(entry || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]/g, "");
      return normalized === "comment" || normalized === "kommentar";
    });
  }

  if (typeof rf === "object") {
    return Object.entries(rf).some(([key, value]) => {
      const normalized = String(key || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]/g, "");
      const isRequired =
        value === true || value === "true" || value === 1 || value === "1";
      return (
        isRequired && (normalized === "comment" || normalized === "kommentar")
      );
    });
  }

  return false;
}

function visibleCheckoutAttachmentsFromBookable(bookable) {
  const list = bookable?.attachments;
  if (!Array.isArray(list)) return [];
  return list.filter((a) => a && a.show === true);
}

function checkoutCustomFieldsFromBookable(bookable) {
  const list = bookable?.customFields;
  if (!Array.isArray(list)) return [];
  return list.filter((f) => f?.usageOptions?.context === "checkout");
}

function clampBookableAmount(amount, { min = 1, max = null } = {}) {
  let next = Number(amount);
  if (!Number.isFinite(next)) next = min;
  next = Math.max(Math.trunc(next), min);
  if (max != null) next = Math.min(next, max);
  return next;
}

const route = useRoute();
const router = useRouter();
const bookableID = route.params.bookableID;
const tenantID = route.query.tenantId;

const authStore = useAuthStore();
if (!authStore.authChecked) {
  await authStore.validateAuth();
}

const { fetchBookable, fetchCheckoutPermissions } = useCheckout();
const { fetchTenant, fetchTenantPaymentProviders, fetchTenantUserRoles } =
  useTenants();

const isLoading = ref(true);

const {
  data,
  error,
  refresh: refreshCheckoutData,
} = await useAsyncData(
  `checkout-${bookableID}-${tenantID}`,
  async () => {
    isLoading.value = true;
    try {
      if (!bookableID || !tenantID) return null;
      const [leadBookable, tenant, paymentProviders, permissions] =
        await Promise.all([
          fetchBookable(bookableID, tenantID),
          fetchTenant(tenantID),
          fetchTenantPaymentProviders(tenantID),
          fetchCheckoutPermissions(tenantID, bookableID),
        ]);

      const additionalBookables = await loadCheckoutAddons(
        leadBookable?.checkoutBookableIds,
        (id) => fetchBookable(id, tenantID),
      );

      return {
        leadBookable,
        tenant,
        additionalBookables,
        paymentProviders: Array.isArray(paymentProviders)
          ? paymentProviders
          : [],
        permissionCheck: permissions ?? null,
      };
    } finally {
      isLoading.value = false;
    }
  },
  { server: false, lazy: true },
);

// A failing backend is not a missing offer: only a 404 (or an answer without
// the bookable) is "not available".
const checkoutLoadFailed = computed(
  () => Boolean(error.value) && !isNotAvailableError(error.value),
);

const leadBookable = computed(() => data.value?.leadBookable || null);
const tenant = computed(() => data.value?.tenant || null);
const paymentProviders = computed(() => {
  const list = data.value?.paymentProviders;
  return Array.isArray(list) ? list : [];
});
const permissionCheck = computed(() => data.value?.permissionCheck || null);

// The backend refused the completion for want of a sign-in (tickets#123).
const loginRefusedAtCompletion = ref(false);

// An offer behind a login needs a sign-in whatever the pre-check answered:
// for a signed-in person it passes, and the guest booking must not be
// offered then (tickets#107).
const requiresLoginForCheckout = computed(() =>
  checkoutRequiresLogin({
    permissionCheck: permissionCheck.value,
    bookables: bookablesInCheckout.value,
    refusedAtCompletion: loginRefusedAtCompletion.value,
  }),
);

function hasCheckoutPermissionError(result) {
  return (
    result?.success === false && result?.error?.checkType === "permissions"
  );
}

const hasBlockingPermissionError = computed(() => {
  const result = permissionCheck.value;
  if (!hasCheckoutPermissionError(result)) {
    return false;
  }
  if (isLoginRequiredPermissionError(result)) {
    return true;
  }
  return true;
});
const isResolvingPermissionGuard = computed(
  () =>
    !isLoading.value &&
    hasBlockingPermissionError.value &&
    !authStore.authChecked,
);
const showPermissionGuard = computed(
  () => hasBlockingPermissionError.value && authStore.authChecked,
);
const permissionGuardMessage = computed(() => {
  if (!showPermissionGuard.value) return "";
  const { params, text } = checkoutError(permissionCheck.value?.error);
  return labelled(params.title, text);
});
const permissionGuardTitle = computed(() =>
  isLoggedIn.value
    ? t("checkout.permissionGuard.loggedInTitle")
    : t("checkout.permissionGuard.loggedOutTitle"),
);
const permissionGuardDescription = computed(() =>
  isLoggedIn.value
    ? t("checkout.permissionGuard.loggedInDescription")
    : t("checkout.permissionGuard.loggedOutDescription"),
);
const couponsEnabled = computed(() => {
  const b = leadBookable.value;
  return (
    b?.enableCoupons === true ||
    b?.enableCoupons === "true" ||
    b?.enableCoupons === 1
  );
});

const requiresManualApproval = computed(() => {
  const v = leadBookable.value?.autoCommitBooking;
  return v === false || v === "false" || v === 0 || v === "0";
});

const checkoutNavTab = useState("checkoutNavTab", () => {});

watch(
  [leadBookable, () => locale.value],
  () => {
    const bookableID = route.params.bookableID;
    const tenantID = route.query.tenantId;
    const label = t("booking.booking");

    if (!bookableID || !tenantID) {
      checkoutNavTab.value = { label, url: "" };
      return;
    }

    checkoutNavTab.value = {
      label,
      url: `/checkout/${encodeURIComponent(String(bookableID))}?tenantId=${encodeURIComponent(String(tenantID))}`,
    };
  },
  { immediate: true },
);

onUnmounted(() => {
  checkoutNavTab.value = "";
});
const additionalBookables = computed(
  () => data.value?.additionalBookables || [],
);

/** The offer of the checkout with this id: the lead one or an add-on. */
function bookableOf(id) {
  return id === bookableID
    ? leadBookable.value
    : additionalBookables.value.find((entry) => entry.item.id === id)?.item;
}

/**
 * The offers a series or group is checked with: the lead one and the
 * add-ons chosen.
 */
const selectedBookables = computed(() => [
  leadBookable.value,
  ...selectedAdditionalBookables.value.map(bookableOf),
]);

/**
 * The `params` of a refusal, with the limits of the duration the offers it
 * was checked with allow: the backend names none for its own check, a limit
 * it does name wins.
 */
function refusalParams(apiError, bookables) {
  return { ...durationLimitsOf(...bookables), ...(apiError.params || {}) };
}

const mandatoryBookableIds = computed(() =>
  additionalBookables.value
    .filter((entry) => entry.mandatory)
    .map((entry) => entry.item.id),
);

const checkoutID = ref(null);
const checkoutSubmitting = ref(false);
const summary = ref({ items: [], taxAmount: 0, total: 0, errors: [] });
const isValidating = ref(false);
const validationErrors = ref({});
let validationToken = 0;
const {
  scheduled: isValidationScheduled,
  schedule: scheduleValidation,
  cancel: cancelScheduledValidation,
} = useScheduledValidation(() => validateAll(), 200);
// A scheduled check counts as open like a running one: until it is done, the
// summary holds the last result (ECCdigital/tickets#1617).
const isPriceCheckOpen = computed(
  () => isValidating.value || isValidationScheduled.value,
);

const selectedTimePeriod = ref({ start: null, end: null });
const selectedAdditionalBookables = ref([]);

const amounts = ref({});

usePageTitle(() =>
  leadBookable.value?.title
    ? t("meta.pages.checkoutDetail", { title: leadBookable.value.title })
    : t("meta.pages.checkout"),
);
const { error: notifyError } = useNotification();
const isLoggedIn = computed(() => authStore.isLoggedIn);
const authAction = computed(() =>
  checkoutAuthAction({
    isLoggedIn: isLoggedIn.value,
    requiresLogin: requiresLoginForCheckout.value,
  }),
);
const isLoggingOut = ref(false);
const isSwitchingToGuest = ref(false);

function resetAuthSensitiveCheckoutState() {
  // Invalidate in-flight validate/pricing so authenticated responses cannot
  // repopulate summary/checkoutID after switching to guest.
  validationToken += 1;
  cancelScheduledValidation();
  isValidating.value = false;

  checkoutID.value = null;
  summary.value = { items: [], taxAmount: 0, total: 0, errors: [] };
  validationErrors.value = {};
  resetBookingDiscountWaiver();
  groupBookingAttemptStatuses.value = {};
  selectedPaymentProviderId.value = null;
  appliedCouponCode.value = null;
  appliedCouponDetails.value = null;
}

function prunePersistedCheckoutStateForGuest() {
  if (!import.meta.client) return;

  try {
    const raw = sessionStorage.getItem(checkoutStateStorageKey.value);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;

    // Keep neutral user input/selection state, drop auth-sensitive pricing context.
    delete parsed.selectedPaymentProviderId;
    delete parsed.appliedCouponCode;
    delete parsed.appliedCouponDetails;
    delete parsed.bookWithoutDiscountPreference;
    delete parsed.bookWithPricePreference;
    delete parsed.checkoutID;
    delete parsed.checkoutId;
    delete parsed.summary;
    delete parsed.validationErrors;
    delete parsed.bookingDiscountEligibility;

    sessionStorage.setItem(
      checkoutStateStorageKey.value,
      JSON.stringify(parsed),
    );
  } catch {
    // The stored state stays as it was.
  }
}

watch(isLoggedIn, (loggedIn, wasLoggedIn) => {
  if (loggedIn && wasLoggedIn === false) {
    void refreshCheckoutData();
    return;
  }
  if (!loggedIn && wasLoggedIn === true) {
    if (isSwitchingToGuest.value) return;
    resetAuthSensitiveCheckoutState();
    prunePersistedCheckoutStateForGuest();
    void refreshCheckoutData().finally(() => {
      scheduleValidation();
    });
  }
});
const lastAutofilledUserKey = ref(null);
const loginUrl = computed(
  () => `/login?redirect=${encodeURIComponent(route.fullPath)}`,
);
const checkoutStateStorageKey = computed(
  () => `checkout-state:${String(tenantID ?? "")}:${String(bookableID ?? "")}`,
);

const bookablesInCheckout = computed(() => {
  const out = [];
  if (leadBookable.value) out.push(leadBookable.value);
  for (const bid of selectedAdditionalBookables.value) {
    const entry = additionalBookables.value.find((e) => e.item.id === bid);
    if (entry?.item) out.push(entry.item);
  }
  return out;
});

const maxAmounts = computed(() => {
  const map = {};
  for (const b of bookablesInCheckout.value) {
    if (!b?.id) continue;
    const mandatory = mandatoryBookableIds.value.includes(b.id);
    const max = resolveMaxAmount(b, { mandatory });
    if (max != null) map[b.id] = max;
  }
  return map;
});

/** Per-booking limits, so the summary can tell them from capacity. */
const maxAmountsPerBooking = computed(() => {
  const map = {};
  for (const b of bookablesInCheckout.value) {
    if (!b?.id) continue;
    const mandatory = mandatoryBookableIds.value.includes(b.id);
    const limit = resolvePerBookingLimit(b, { mandatory });
    if (limit != null) map[b.id] = limit;
  }
  return map;
});

function minAmountForId(id) {
  if (id === bookableID) return 1;
  if (mandatoryBookableIds.value.includes(id)) return 1;
  return 0;
}

function clampAmountForId(id, amount) {
  return clampBookableAmount(amount, {
    min: minAmountForId(id),
    max: maxAmounts.value[id] ?? null,
  });
}

function applyClampedAmounts(source) {
  if (!source || typeof source !== "object") return;
  const next = { ...amounts.value };
  let changed = false;
  for (const [id, value] of Object.entries(source)) {
    const clamped = clampAmountForId(id, value);
    if (next[id] !== clamped) {
      next[id] = clamped;
      changed = true;
    }
  }
  if (changed) amounts.value = next;
}

function initialLeadAmount() {
  const fromQuery = Number(route.query.amount);
  const seed = Number.isFinite(fromQuery) && fromQuery > 0 ? fromQuery : 1;
  return clampAmountForId(bookableID, seed);
}

watch(
  leadBookable,
  (b) => {
    if (!b?.id) return;
    if (!amounts.value[b.id]) {
      amounts.value = {
        ...amounts.value,
        [b.id]: initialLeadAmount(),
      };
    } else {
      amounts.value = {
        ...amounts.value,
        [b.id]: clampAmountForId(b.id, amounts.value[b.id]),
      };
    }
  },
  { immediate: true },
);

watch(
  selectedAdditionalBookables,
  (ids) => {
    const next = { ...amounts.value };
    let changed = false;
    for (const id of ids) {
      if (!next[id]) {
        next[id] = clampAmountForId(id, 1);
        changed = true;
      } else {
        const clamped = clampAmountForId(id, next[id]);
        if (clamped !== next[id]) {
          next[id] = clamped;
          changed = true;
        }
      }
    }
    if (changed) amounts.value = next;
  },
  { deep: true },
);

watch(maxAmounts, () => {
  if (!Object.keys(amounts.value).length) return;
  applyClampedAmounts(amounts.value);
});

const mergedRequiredContactFields = computed(() => {
  const set = new Set(ALWAYS_REQUIRED_CONTACT_FIELDS);
  for (const b of bookablesInCheckout.value) {
    for (const f of parseRequiredFieldsFromBookable(b)) {
      set.add(f);
    }
  }
  return [...set];
});

const isCommentRequired = computed(() =>
  bookablesInCheckout.value.some((b) => hasRequiredCommentField(b)),
);

const checkoutVisibleAttachments = computed(() => {
  const byId = new Map();
  for (const b of bookablesInCheckout.value) {
    for (const a of visibleCheckoutAttachmentsFromBookable(b)) {
      if (a?.id != null && !byId.has(a.id)) byId.set(a.id, a);
    }
  }
  return [...byId.values()];
});

const checkoutVisibleCustomFields = computed(() => {
  const byId = new Map();
  for (const b of bookablesInCheckout.value) {
    for (const f of checkoutCustomFieldsFromBookable(b)) {
      if (f?.id != null && !byId.has(f.id)) byId.set(f.id, f);
    }
  }
  return [...byId.values()];
});

const reviewCustomFieldRows = computed(() => {
  const rows = [];
  for (const field of checkoutVisibleCustomFields.value) {
    const id = field.id;
    const raw = customFieldValues.value?.[id];
    let display = "–";
    if (field.inputType === "boolean") {
      display =
        raw === true
          ? t("checkout.review.boolYes")
          : t("checkout.review.boolNo");
    } else if (field.inputType === "numeric") {
      if (raw != null && raw !== "" && !Number.isNaN(Number(raw))) {
        display = String(raw);
      }
    } else if (field.inputType === "select") {
      const opts = field.options || [];
      const match = opts.find((o) => o.value === raw);
      display =
        match?.caption ??
        (raw != null && String(raw).trim() !== "" ? String(raw).trim() : "–");
    } else if (raw != null && String(raw).trim() !== "") {
      display = String(raw).trim();
    }
    rows.push({
      label: field.caption || String(id),
      value: display,
    });
  }
  for (const field of checkoutUploadFields.value) {
    const names = isGroupBookingActive.value
      ? groupCheckoutUploads.value
          .filter((upload) => upload.fieldId === field.id)
          .map((upload) => upload.file.name)
      : (checkoutUploadFiles.value[field.id] || []).map((file) => file.name);
    rows.push({ label: field.label, value: names.join(", ") || "–" });
  }
  return rows;
});

// The upload fields "in the checkout": the files
// go with the checkout of a single booking - in a series each file with the
// dates it counts for. Files live in memory only,
// never in the stored checkout state.
// The fields of the offer and of the add-ons booked with it.
const checkoutUploadFields = computed(() =>
  checkoutUploadFieldsOfBookables(bookablesInCheckout.value),
);
const checkoutUploadFiles = ref({});
// The files of a series, each `{ key, fieldId, file, attempts }`.
const groupCheckoutUploads = ref([]);
// The backend's refusal of a file, shown under its field.
const checkoutUploadRefusal = ref(null);

watch([checkoutUploadFiles, groupCheckoutUploads], () => {
  checkoutUploadRefusal.value = null;
});

/** The message of a refused customer upload of the checkout. */
function checkoutUploadMessage({ code, params = {} }) {
  if (code === "customer_upload_required_missing") {
    const { text } = checkoutError(
      { reason: "checkout.customer_upload_required", params },
      { stage: "complete" },
    );
    return labelled((params.labels || []).join(", "), text);
  }
  const field = checkoutUploadFields.value.find(
    (candidate) => candidate.id === params.fieldId,
  );
  const message = t(customerUploadErrorKey(code), {
    formats: formatsLabel(params.formats ?? field?.formats ?? []),
    size: params.maxFileSizeMb ?? field?.maxFileSizeMb,
    count: params.maxFiles ?? field?.maxFiles,
    tenant: "",
  });
  return field ? `${field.label}: ${message}` : message;
}

const contactForm = reactive({
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  company: "",
  address: "",
  zipCode: "",
  city: "",
  // Private or business booking: `null` until the booker sets the
  // checkbox, then their choice (isBusinessContact).
  isBusiness: null,
});

// The refusal of an address on the blacklist: the
// instance's mail address to write to, empty without one, null while there
// is none. It stays on the review step instead of a toast, so the address
// can be clicked or copied, until the address changes or the booking is
// sent again.
const blacklistRefusal = ref(null);
const blacklistRefusalAlert = ref(null);

watch(
  () => contactForm.email,
  () => {
    blacklistRefusal.value = null;
  },
);

async function showBlacklistRefusal(apiError) {
  blacklistRefusal.value = addressBlacklistedContact(apiError.params);
  await nextTick();
  blacklistRefusalAlert.value?.$el?.scrollIntoView?.({
    behavior: "smooth",
    block: "center",
  });
}

// A completion that failed in a way the booker cannot fix:
// the booking that stands while its payment is open, or a technical
// failure. Its message, with the provider's contact, stays on the review
// step instead of a toast, until the booking is sent again.
const completionRefusal = ref(null);
const completionRefusalAlert = ref(null);

// The booking stands while its payment is open: sending it again would book
// it twice, so the submit stays locked and the form is no longer kept for a
// reload.
/** The provider's general contact the message hands out, null without one. */
const providerContact = computed(() =>
  providerContactOf(data.value?.tenant),
);

const bookedWithPaymentOpen = computed(
  () => completionRefusal.value?.bookingIds?.length > 0,
);

const customerComment = ref("");
const attachmentAccepted = ref({});
const restoredAttachmentAccepted = ref({});
const customFieldValues = ref({});
const restoredCustomFieldValues = ref({});
const selectedPaymentProviderId = ref(null);
const appliedCouponCode = ref(null);
const appliedCouponDetails = ref(null);
const {
  eligibility: bookingDiscountEligibility,
  preference: bookWithoutDiscountPreference,
  hasOption: hasBookingDiscountOption,
  maxPercent: maxBookingDiscountPercent,
  isWithoutDiscount: isBookingWithoutDiscount,
  selected: selectedBookWithoutDiscount,
  reset: resetBookingDiscountWaiver,
} = useBookingDiscountWaiver();

const hasResolvedFreeCheckout = computed(
  () =>
    Object.keys(validationErrors.value).length === 0 &&
    isFreeCheckout(summary.value, { validating: isPriceCheckOpen.value }),
);

// Refunds only matter where the booking costs something.
const cancellationRefundTiers = computed(() =>
  Number(summary.value?.total ?? 0) > 0.005
    ? sortedRefundTiers(leadBookable.value?.cancellationRefundTiers)
    : [],
);

// The withdrawal terms show for every booking; the tenant's right of
// withdrawal is linked where it has filed one.
const rightOfWithdrawalUrl = computed(() =>
  rightOfWithdrawalUrlOf(tenant.value),
);

const needsPaymentSelectionStep = computed(
  () => paymentProviders.value.length > 1 && !hasResolvedFreeCheckout.value,
);

// The summary names the payment method also where the tenant offers only
// one and the checkout skips the choice.
const showPaymentSummary = computed(
  () => paymentProviders.value.length > 0 && !hasResolvedFreeCheckout.value,
);

function applyUserToContactForm(user, force = false) {
  if (!user) return;

  const userKey = String(user.id || user.email || "");
  const shouldForce =
    force || (userKey && userKey !== lastAutofilledUserKey.value);

  if ((shouldForce || !contactForm.firstName) && user.firstName)
    contactForm.firstName = user.firstName;
  if ((shouldForce || !contactForm.lastName) && user.lastName)
    contactForm.lastName = user.lastName;
  if ((shouldForce || !contactForm.email) && user.id)
    contactForm.email = user.id;
  if ((shouldForce || !contactForm.phone) && user.phone)
    contactForm.phone = user.phone;
  if ((shouldForce || !contactForm.company) && user.company)
    contactForm.company = user.company;
  if ((shouldForce || !contactForm.address) && user.address)
    contactForm.address = user.address;
  if ((shouldForce || !contactForm.zipCode) && user.zipCode)
    contactForm.zipCode = user.zipCode;
  if ((shouldForce || !contactForm.city) && user.city)
    contactForm.city = user.city;

  if (userKey) {
    lastAutofilledUserKey.value = userKey;
  }
}

watch(
  checkoutVisibleAttachments,
  (list) => {
    const prev = attachmentAccepted.value;
    const restored = restoredAttachmentAccepted.value || {};
    const requiredIds = new Set(
      list.filter((a) => a.required === true).map((a) => a.id),
    );
    const next = {};
    for (const id of requiredIds) {
      if (id in prev) {
        next[id] = prev[id];
      } else if (id in restored) {
        next[id] = restored[id];
      } else {
        next[id] = false;
      }
    }
    attachmentAccepted.value = next;
  },
  { deep: true, immediate: true },
);

watch(
  leadBookable,
  (b) => {
    if (!b) return;
    const enabled =
      b.enableCoupons === true ||
      b.enableCoupons === "true" ||
      b.enableCoupons === 1;
    if (!enabled && appliedCouponCode.value) {
      appliedCouponCode.value = null;
      appliedCouponDetails.value = null;
    }
  },
  { immediate: true },
);

watch(
  paymentProviders,
  (list) => {
    if (!Array.isArray(list) || list.length === 0) {
      selectedPaymentProviderId.value = null;
      return;
    }
    if (list.length === 1) {
      selectedPaymentProviderId.value = list[0].id;
      return;
    }
    const current = selectedPaymentProviderId.value;
    if (current && list.some((p) => p.id === current)) return;
    selectedPaymentProviderId.value = null;
  },
  { immediate: true },
);

watch(
  checkoutVisibleCustomFields,
  (list) => {
    const prev = customFieldValues.value || {};
    const restored = restoredCustomFieldValues.value || {};
    const next = {};
    for (const field of list) {
      const id = field?.id;
      if (id == null) continue;
      if (id in prev) {
        next[id] = prev[id];
      } else if (id in restored) {
        next[id] = restored[id];
      } else {
        next[id] = field.inputType === "boolean" ? false : null;
      }
    }
    customFieldValues.value = next;
  },
  { deep: true, immediate: true },
);

function isNonEmptyContactValue(v) {
  return v != null && String(v).trim().length > 0;
}

function isValidContactEmail(v) {
  if (!isNonEmptyContactValue(v)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());
}

const isDataStepComplete = computed(() => {
  if (requiresLoginForCheckout.value && !isLoggedIn.value) {
    return false;
  }
  for (const key of mergedRequiredContactFields.value) {
    const v = contactForm[key];
    if (key === "email") {
      if (!isValidContactEmail(v)) return false;
    } else if (!isNonEmptyContactValue(v)) {
      return false;
    }
  }
  for (const a of checkoutVisibleAttachments.value) {
    if (a.required === true && !attachmentAccepted.value[a.id]) {
      return false;
    }
  }
  if (
    isCommentRequired.value &&
    !isNonEmptyContactValue(customerComment.value)
  ) {
    return false;
  }
  for (const field of checkoutVisibleCustomFields.value) {
    if (field?.usageOptions?.requiredInCheckout !== true) continue;
    const value = customFieldValues.value?.[field.id];
    if (field.inputType === "boolean") {
      if (value !== true) return false;
    } else if (field.inputType === "numeric") {
      if (value === null || value === undefined || Number.isNaN(value))
        return false;
    } else {
      if (!isNonEmptyContactValue(value)) return false;
    }
  }
  const missingUploads = isGroupBookingActive.value
    ? missingGroupCheckoutUploads(
        checkoutUploadFields.value,
        groupCheckoutUploads.value,
        groupBookingAttempts.value.length,
      )
    : missingCheckoutUploads(
        checkoutUploadFields.value,
        checkoutUploadFiles.value,
      );
  if (missingUploads.length > 0) {
    return false;
  }
  return true;
});

onMounted(() => {
  restoreCheckoutState();
  const queryStep = normalizeStep(route.query.step);
  if (queryStep != null) {
    currentStep.value = queryStep;
  }
  const queryStart = normalizePeriodTimestamp(route.query.start);
  const queryEnd = normalizePeriodTimestamp(route.query.end);
  if (queryStart != null && queryEnd != null && queryEnd > queryStart) {
    selectedTimePeriod.value = {
      start: queryStart,
      end: queryEnd,
    };
  }
  applyUserToContactForm(authStore.user, true);
  hasRestoredCheckoutState.value = true;
  if (!authStore.authChecked) {
    void authStore.validateAuth();
  }
  scheduleValidation();
});

watch(
  () => authStore.user,
  (u) => {
    if (!u) {
      lastAutofilledUserKey.value = null;
      return;
    }
    applyUserToContactForm(u);
  },
  { immediate: true },
);

async function continueAsGuest() {
  if (authAction.value !== "guest" || isLoggingOut.value) return;
  isLoggingOut.value = true;
  isSwitchingToGuest.value = true;
  try {
    await authStore.logout();
    resetAuthSensitiveCheckoutState();
    prunePersistedCheckoutStateForGuest();
    await refreshCheckoutData();
    scheduleValidation();
  } finally {
    isSwitchingToGuest.value = false;
    isLoggingOut.value = false;
  }
}

async function signOutAndLogin() {
  if (isLoggingOut.value) return;
  isLoggingOut.value = true;
  try {
    if (isLoggedIn.value) {
      await authStore.logout();
    }
  } finally {
    isLoggingOut.value = false;
  }
  await navigateTo(loginUrl.value);
}

function handleAmountUpdate({ id, amount }) {
  const isMandatory = mandatoryBookableIds.value.includes(id);
  const minAllowed = minAmountForId(id);

  if (amount <= 0 && id !== bookableID && !isMandatory) {
    selectedAdditionalBookables.value =
      selectedAdditionalBookables.value.filter((bid) => bid !== id);
    amounts.value = Object.fromEntries(
      Object.entries(amounts.value).filter(([k]) => k !== id),
    );
  } else {
    amounts.value[id] = clampBookableAmount(amount, {
      min: minAllowed,
      max: maxAmounts.value[id] ?? null,
    });
  }
}

const {
  validateBookable,
  validateGroupBookable,
  completeCheckout,
  completeGroupCheckout,
} = useCheckout();

const groupBookingEnabled = computed(() => {
  const b = leadBookable.value;
  return b?.groupBooking?.enabled === true;
});

function normalizeRoleIdentifier(value) {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "number") {
    const s = String(value).trim();
    return s || null;
  }
  if (typeof value === "object") {
    const candidates = [
      value.id,
      value.roleId,
      value.name,
      value.code,
      value.slug,
    ];
    for (const c of candidates) {
      if (c != null) {
        const s = String(c).trim();
        if (s) return s;
      }
    }
  }
  return null;
}

const groupBookingPermittedRoles = computed(() => {
  const raw = leadBookable.value?.groupBooking?.permittedRoles;
  if (!Array.isArray(raw)) return [];
  const ids = raw.map(normalizeRoleIdentifier).filter(Boolean);
  return [...new Set(ids)];
});

const groupBookingHasRoleRestriction = computed(
  () => groupBookingPermittedRoles.value.length > 0,
);

const userTenantRoles = ref([]);
const isLoadingUserTenantRoles = ref(false);
const hasResolvedUserTenantRoles = ref(false);

const userTenantRoleIds = computed(() => {
  const ids = userTenantRoles.value
    .map(normalizeRoleIdentifier)
    .filter(Boolean);
  return [...new Set(ids)];
});

async function loadUserTenantRoles() {
  if (!tenantID || !isLoggedIn.value) {
    userTenantRoles.value = [];
    hasResolvedUserTenantRoles.value = true;
    return;
  }
  isLoadingUserTenantRoles.value = true;
  try {
    const roles = await fetchTenantUserRoles(tenantID, { publicRoles: true });
    userTenantRoles.value = Array.isArray(roles) ? roles : [];
  } catch {
    userTenantRoles.value = [];
  } finally {
    isLoadingUserTenantRoles.value = false;
    hasResolvedUserTenantRoles.value = true;
  }
}

const canCreateGroupBooking = computed(() => {
  if (!groupBookingEnabled.value) return false;
  if (!groupBookingHasRoleRestriction.value) return true;
  if (!isLoggedIn.value) return false;
  const permitted = new Set(groupBookingPermittedRoles.value);
  return userTenantRoleIds.value.some((id) => permitted.has(id));
});

const isCheckingGroupBookingPermission = computed(() => {
  if (!groupBookingHasRoleRestriction.value) return false;
  if (!isLoggedIn.value) return false;
  return isLoadingUserTenantRoles.value || !hasResolvedUserTenantRoles.value;
});

const groupBookingPermissionReason = computed(() => {
  if (!groupBookingHasRoleRestriction.value) return null;
  if (!isLoggedIn.value) return "loginRequired";
  if (isCheckingGroupBookingPermission.value) return "loading";
  if (!canCreateGroupBooking.value) return "missingRole";
  return null;
});

// The series section shows only to whoever may create a series here, or may
// after signing in. A signed-in person without a permitted role never sees it,
// and nobody sees it while the roles still load.
const showGroupBookingSection = computed(
  () =>
    groupBookingEnabled.value &&
    isScheduleRelated.value &&
    (canCreateGroupBooking.value ||
      groupBookingPermissionReason.value === "loginRequired"),
);

watch(
  [groupBookingHasRoleRestriction, isLoggedIn, () => tenantID],
  ([hasRestriction, loggedIn]) => {
    if (!hasRestriction) {
      userTenantRoles.value = [];
      hasResolvedUserTenantRoles.value = true;
      return;
    }
    if (loggedIn) {
      loadUserTenantRoles();
    } else {
      userTenantRoles.value = [];
      hasResolvedUserTenantRoles.value = true;
    }
  },
  { immediate: true },
);

const useGroupBooking = ref(false);
const groupBookingRule = ref({
  seedStart: null,
  seedEnd: null,
  until: null,
  interval: 1,
  frequency: "weekly",
  byWeekday: null,
  monthlyMode: "day-of-month",
  monthlyDayOfMonth: null,
  monthlyWeekday: null,
  monthlyWeekdayOrdinal: 1,
});
const groupBookingAttempts = ref([]);
const groupBookingAttemptStatuses = ref({});

const isGroupBookingActive = computed(
  () => groupBookingEnabled.value && useGroupBooking.value,
);

// Another series, or none: the files chosen for the dates of the old one
// name them by position, so they go.
watch(
  () =>
    isGroupBookingActive.value
      ? groupBookingAttempts.value.map((a) => `${a.start}-${a.end}`).join(",")
      : "",
  () => {
    groupCheckoutUploads.value = [];
  },
);

watch(groupBookingEnabled, (enabled) => {
  if (!enabled) {
    useGroupBooking.value = false;
  }
});

watch(canCreateGroupBooking, (allowed) => {
  if (!allowed && useGroupBooking.value) {
    useGroupBooking.value = false;
  }
});

watch(useGroupBooking, (enabled) => {
  groupBookingAttemptStatuses.value = {};
  if (!enabled) return;

  const start = normalizePeriodTimestamp(selectedTimePeriod.value?.start);
  const end = normalizePeriodTimestamp(selectedTimePeriod.value?.end);
  if (start == null || end == null || end <= start) return;

  groupBookingRule.value = {
    ...groupBookingRule.value,
    seedStart: start,
    seedEnd: end,
  };
});

watch(
  groupBookingAttempts,
  () => {
    if (!isGroupBookingActive.value) return;
    const currentStarts = new Set(
      groupBookingAttempts.value.map((a) => a.start),
    );
    const next = {};
    for (const [key, value] of Object.entries(
      groupBookingAttemptStatuses.value,
    )) {
      if (currentStarts.has(Number(key))) next[key] = value;
    }
    groupBookingAttemptStatuses.value = next;
    scheduleValidation();
  },
  { deep: true },
);

const couponForValidation = computed(() => {
  if (!couponsEnabled.value) return null;
  const c = appliedCouponCode.value;
  if (c == null) return null;
  const s = String(c).trim();
  return s || null;
});

const COUPON_SUMMARY_ROW_ID = "__coupon__";

function isFixedAmountCoupon(details) {
  if (!details || typeof details !== "object") return false;
  return String(details.type || "").toLowerCase() === "fixed";
}

function couponValidationParams() {
  const code = couponForValidation.value;
  const details = appliedCouponDetails.value;
  if (!code) {
    return { couponCode: null, couponId: null };
  }
  if (isFixedAmountCoupon(details)) {
    return { couponCode: null, couponId: null };
  }
  return {
    couponCode: code,
    couponId: details?.id ?? null,
  };
}

function appendFixedCouponSummaryRow({
  items,
  total,
  taxAmount,
  errors,
  canApply,
  attemptGrossTotals = null,
}) {
  const code = couponForValidation.value;
  const details = appliedCouponDetails.value;
  if (
    !canApply ||
    !code ||
    !isFixedAmountCoupon(details) ||
    errors.length > 0 ||
    total <= 0.005
  ) {
    return { total, taxAmount };
  }

  const rawDiscount = toFiniteAmount(details.discount);
  let discountGross = 0;
  if (Array.isArray(attemptGrossTotals) && attemptGrossTotals.length > 0) {
    discountGross = attemptGrossTotals.reduce(
      (sum, attemptGross) =>
        sum + Math.min(rawDiscount, toFiniteAmount(attemptGross)),
      0,
    );
  } else {
    discountGross = rawDiscount;
  }
  discountGross = Math.min(discountGross, total);
  if (discountGross <= 0.005) {
    return { total, taxAmount };
  }

  const remainingFactor = (total - discountGross) / total;
  items.push({
    id: COUPON_SUMMARY_ROW_ID,
    label: t("checkout.coupon.summaryLine", {
      code: String(code).trim(),
    }),
    amountEur: 0,
    priceDisplayEur: -discountGross,
    skipQuantity: true,
  });

  return {
    total: total - discountGross,
    taxAmount: Math.max(0, taxAmount * remainingFactor),
  };
}

async function validateFixedCouponApplicabilityForAttempts({
  bookableItems,
  bookingAttempts,
}) {
  if (
    !couponForValidation.value ||
    !isFixedAmountCoupon(appliedCouponDetails.value) ||
    !Array.isArray(bookingAttempts) ||
    bookingAttempts.length === 0
  ) {
    return { valid: true };
  }

  try {
    const res = await validateGroupBookable({
      tenantID,
      bookableItems,
      bookingAttempts,
      checkoutId: checkoutID.value || undefined,
      couponCode: couponForValidation.value,
      bookWithoutDiscount: isBookingWithoutDiscount.value,
    });

    if (!res?.success) {
      const apiError = res?.error || {};
      return {
        valid: false,
        reason: resolveCheckoutErrorKey(apiError),
        params: refusalParams(apiError, selectedBookables.value),
      };
    }

    const attempts = Array.isArray(res?.data?.attempts)
      ? res.data.attempts
      : [];
    const failed = attempts.find((attempt) => !attempt?.success);
    if (failed) {
      const apiError = failed.error || {};
      return {
        valid: false,
        reason: resolveCheckoutErrorKey(apiError),
        params: refusalParams(apiError, selectedBookables.value),
      };
    }

    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      reason: resolveCheckoutFailureKey(error) ?? "checkout.unknown_error",
      error,
    };
  }
}

async function validateFixedCouponApplicability({
  bookableId,
  amount,
  start,
  end,
}) {
  if (
    !couponForValidation.value ||
    !isFixedAmountCoupon(appliedCouponDetails.value)
  ) {
    return { valid: true };
  }

  try {
    const res = await validateBookable({
      bookableID: bookableId,
      tenantID,
      amount,
      start,
      end,
      couponCode: couponForValidation.value,
      couponId: appliedCouponDetails.value?.id ?? null,
      bookWithoutDiscount: isBookingWithoutDiscount.value,
    });
    if (!res?.success) {
      const apiError = res?.error || {};
      return {
        valid: false,
        reason: resolveCheckoutErrorKey(apiError),
        params: refusalParams(apiError, [bookableOf(bookableId)]),
      };
    }
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      reason: resolveCheckoutFailureKey(error) ?? "checkout.unknown_error",
      error,
    };
  }
}

function toFiniteAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function toNullableAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

async function validateAll() {
  if (!leadBookable.value || !tenantID || !bookableID) {
    summary.value = { items: [], taxAmount: 0, total: 0, errors: [] };
    validationErrors.value = {};
    checkoutID.value = null;
    bookingDiscountEligibility.value = {};
    return;
  }

  if (isGroupBookingActive.value) {
    return validateGroupBookingAttempts();
  }

  const start = normalizePeriodTimestamp(selectedTimePeriod.value?.start);
  const end = normalizePeriodTimestamp(selectedTimePeriod.value?.end);

  if (
    requiresTimeSelection.value &&
    (start == null || end == null || end <= start)
  ) {
    summary.value = { items: [], taxAmount: 0, total: 0, errors: [] };
    validationErrors.value = {};
    checkoutID.value = null;
    bookingDiscountEligibility.value = {};
    return;
  }

  const myToken = ++validationToken;
  isValidating.value = true;

  try {
    const targets = [
      { id: bookableID, isLead: true },
      ...selectedAdditionalBookables.value.map((id) => ({
        id,
        isLead: false,
      })),
    ];

    const couponParams = couponValidationParams();

    const [results, couponApplicability] = await Promise.all([
      Promise.all(
        targets.map(({ id, isLead }) =>
          validateBookable({
            bookableID: id,
            tenantID,
            amount: amounts.value[id] || 1,
            start: requiresTimeSelection.value ? start : undefined,
            end: requiresTimeSelection.value ? end : undefined,
            ...couponParams,
            bookWithoutDiscount: isBookingWithoutDiscount.value,
          })
            .then((res) => ({ id, isLead, res }))
            .catch((err) => ({ id, isLead, error: err })),
        ),
      ),
      validateFixedCouponApplicability({
        bookableId: bookableID,
        amount: amounts.value[bookableID] || 1,
        start: requiresTimeSelection.value ? start : undefined,
        end: requiresTimeSelection.value ? end : undefined,
      }),
    ]);

    if (myToken !== validationToken) return;

    const items = [];
    let taxAmount = 0;
    let total = 0;
    let newCheckoutId = null;
    const errors = [];
    const errorMap = {};
    const eligibilityMap = {};

    for (let i = 0; i < targets.length; i++) {
      const { id, isLead } = targets[i];
      const label = isLead
        ? leadBookable.value?.title
        : additionalBookables.value.find((b) => b.item.id === id)?.item.title ||
          t("booking.typeAdditional");

      const row = results[i];

      if (row.error) {
        const reason =
          resolveCheckoutFailureKey(row.error) ?? "checkout.unknown_error";
        errorMap[id] = { reason, error: row.error, isLead };
        errors.push({ id, isLead, label, reason, error: row.error });
        continue;
      }

      if (!row.res?.success) {
        const apiError = row.res?.error || {};
        const errorReason = resolveCheckoutErrorKey(apiError);
        const errorDetails = refusalParams(apiError, [bookableOf(id)]);
        errorMap[id] = { reason: errorReason, params: errorDetails, isLead };
        errors.push({
          id,
          isLead,
          label,
          reason: errorReason,
          params: errorDetails,
        });
        continue;
      }

      const validationData =
        row.res?.data && typeof row.res.data === "object" ? row.res.data : {};
      let bookingDiscountPercent = toDiscountPercent(
        validationData.bookingDiscountPercent,
      );
      if (
        bookingDiscountPercent === 0 &&
        validationData.freeBookingAllowed === true
      ) {
        bookingDiscountPercent = 100;
      }
      const userPriceEur = toFiniteAmount(validationData.userPriceEur);
      const userGrossPriceEur = toFiniteAmount(
        validationData.userGrossPriceEur,
      );
      const regularPriceEur =
        toNullableAmount(validationData.regularPriceEur) ??
        toNullableAmount(validationData.userPriceEur);

      eligibilityMap[id] = bookingDiscountPercent;

      if (isLead || newCheckoutId == null) {
        newCheckoutId = row.res.checkoutId;
      }

      const lineNetAmount = userPriceEur;
      const lineGrossAmount = userGrossPriceEur;

      let originalAmountEur = null;
      if (regularPriceEur != null && lineNetAmount < regularPriceEur - 0.005) {
        originalAmountEur = regularPriceEur;
      }

      items.push({
        id,
        label,
        amountEur: lineNetAmount,
        priceDisplayEur: null,
        originalAmountEur,
        bookingDiscountPercent,
      });
      taxAmount += lineGrossAmount - lineNetAmount;
      total += lineGrossAmount;
    }

    if (!couponApplicability.valid) {
      const leadLabel =
        leadBookable.value?.title || t("checkout.review.bookingLabel");
      errorMap[bookableID] = {
        reason: couponApplicability.reason,
        params: couponApplicability.params,
        isLead: true,
        error: couponApplicability.error,
      };
      errors.push({
        id: bookableID,
        isLead: true,
        label: leadLabel,
        reason: couponApplicability.reason,
        params: couponApplicability.params,
        error: couponApplicability.error,
      });
    }

    bookingDiscountEligibility.value = eligibilityMap;

    const fixedCouponTotals = appendFixedCouponSummaryRow({
      items,
      total,
      taxAmount,
      errors,
      canApply: couponApplicability.valid && items.length === targets.length,
    });
    total = fixedCouponTotals.total;
    taxAmount = fixedCouponTotals.taxAmount;

    validationErrors.value = errorMap;
    summary.value = { items, taxAmount, total, errors };
    checkoutID.value = newCheckoutId;
  } finally {
    if (myToken === validationToken) isValidating.value = false;
  }
}

async function validateGroupBookingAttempts() {
  const attempts = Array.isArray(groupBookingAttempts.value)
    ? groupBookingAttempts.value
    : [];

  const myToken = ++validationToken;
  isValidating.value = true;
  validationErrors.value = {};

  if (attempts.length === 0) {
    summary.value = { items: [], taxAmount: 0, total: 0, errors: [] };
    checkoutID.value = null;
    groupBookingAttemptStatuses.value = {};
    bookingDiscountEligibility.value = {};
    if (myToken === validationToken) isValidating.value = false;
    return;
  }

  try {
    const targets = [
      {
        id: bookableID,
        isLead: true,
        amount: amounts.value[bookableID] || 1,
        title: leadBookable.value?.title || t("checkout.review.bookingLabel"),
      },
      ...selectedAdditionalBookables.value.map((id) => ({
        id,
        isLead: false,
        amount: amounts.value[id] || 1,
        title:
          additionalBookables.value.find((entry) => entry.item.id === id)?.item
            .title || t("checkout.additionalObjects"),
      })),
    ];

    const bookableItems = targets.map((target) => ({
      bookableId: target.id,
      amount: target.amount,
    }));
    const bookingAttempts = attempts.map((attempt) => ({
      timeBegin: attempt.start,
      timeEnd: attempt.end,
    }));

    const couponParams = couponValidationParams();
    const leadTarget = targets.find((target) => target.isLead) ?? targets[0];

    const [batchResult, couponApplicability] = await Promise.all([
      validateGroupBookable({
        tenantID,
        bookableItems,
        bookingAttempts,
        checkoutId: checkoutID.value || undefined,
        couponCode: couponParams.couponCode,
        bookWithoutDiscount: isBookingWithoutDiscount.value,
      })
        .then((res) => ({ res }))
        .catch((error) => ({ error })),
      validateFixedCouponApplicabilityForAttempts({
        bookableItems,
        bookingAttempts,
      }),
    ]);

    if (myToken !== validationToken) return;

    if (batchResult.error) {
      const reason =
        resolveCheckoutFailureKey(batchResult.error) ??
        "checkout.unknown_error";
      validationErrors.value = {
        [bookableID]: { reason, error: batchResult.error, isLead: true },
      };
      groupBookingAttemptStatuses.value = {};
      bookingDiscountEligibility.value = {};
      summary.value = {
        items: [],
        taxAmount: 0,
        total: 0,
        errors: [
          {
            id: bookableID,
            isLead: true,
            label: leadTarget?.title || t("checkout.review.bookingLabel"),
            reason,
            error: batchResult.error,
          },
        ],
      };
      checkoutID.value = null;
      return;
    }

    const res = batchResult.res;

    if (!res?.success) {
      const apiError = res?.error || {};
      const reason = resolveCheckoutErrorKey(apiError);
      const params = refusalParams(apiError, selectedBookables.value);
      if (res?.checkoutId) {
        checkoutID.value = res.checkoutId;
      }
      validationErrors.value = {
        [bookableID]: { reason, params, isLead: true },
      };
      groupBookingAttemptStatuses.value = {};
      bookingDiscountEligibility.value = {};
      summary.value = {
        items: [],
        taxAmount: 0,
        total: 0,
        errors: [
          {
            id: bookableID,
            isLead: true,
            label: leadTarget?.title || t("checkout.review.bookingLabel"),
            reason,
            params,
          },
        ],
      };
      return;
    }

    if (res.checkoutId) {
      checkoutID.value = res.checkoutId;
    }

    const responseAttempts = Array.isArray(res?.data?.attempts)
      ? res.data.attempts
      : [];
    const statuses = {};
    const errors = [];
    let total = 0;
    let taxAmount = 0;
    let maxBookingDiscountPercentSeen = 0;
    const attemptGrossTotals = [];

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      const startKey = attempt.start;
      const row = responseAttempts[i];

      if (!row) {
        const reason = "checkout.unknown_error";
        statuses[startKey] = { valid: false, reason };
        errors.push({
          id: `${bookableID}@${startKey}`,
          isLead: true,
          label: leadTarget?.title || t("checkout.review.bookingLabel"),
          reason,
          attemptStart: attempt.start,
        });
        continue;
      }

      if (!row.success) {
        const apiError = row.error || {};
        const reason = resolveCheckoutErrorKey(apiError);
        const params = refusalParams(apiError, selectedBookables.value);
        statuses[startKey] = { valid: false, reason, params };
        errors.push({
          id: `${bookableID}@${startKey}`,
          isLead: true,
          label: leadTarget?.title || t("checkout.review.bookingLabel"),
          reason,
          params,
          attemptStart: attempt.start,
        });
        continue;
      }

      const validationData =
        row.data && typeof row.data === "object" ? row.data : {};
      let bookingDiscountPercent = toDiscountPercent(
        validationData.bookingDiscountPercent,
      );
      if (
        bookingDiscountPercent === 0 &&
        validationData.freeBookingAllowed === true
      ) {
        bookingDiscountPercent = 100;
      }
      maxBookingDiscountPercentSeen = Math.max(
        maxBookingDiscountPercentSeen,
        bookingDiscountPercent,
      );

      const userPriceEur = toFiniteAmount(validationData.userPriceEur);
      const userGrossPriceEur = toFiniteAmount(
        validationData.userGrossPriceEur,
      );

      statuses[startKey] = {
        valid: true,
        userPriceEur,
        userGrossPriceEur,
      };
      total += userGrossPriceEur;
      taxAmount += Math.max(0, userGrossPriceEur - userPriceEur);
      attemptGrossTotals.push(userGrossPriceEur);
    }

    groupBookingAttemptStatuses.value = statuses;

    const eligibilityMap = {};
    for (const target of targets) {
      eligibilityMap[target.id] = maxBookingDiscountPercentSeen;
    }
    bookingDiscountEligibility.value = eligibilityMap;

    const attemptCount = attempts.length;
    const items = [];
    const totalNet = total - taxAmount;

    if (errors.length === 0) {
      const addonTitles = targets
        .filter((target) => !target.isLead)
        .map((target) => target.title);
      const seriesTitle =
        addonTitles.length > 0
          ? `${leadTarget.title} + ${addonTitles.join(", ")}`
          : leadTarget.title;
      items.push({
        id: bookableID,
        label: t("groupBooking.summary.line", {
          title: seriesTitle,
          count: attemptCount,
        }),
        amountEur: totalNet,
        priceDisplayEur: null,
        skipQuantity: true,
      });
    }

    if (!couponApplicability.valid) {
      const leadLabel =
        leadTarget?.title ||
        leadBookable.value?.title ||
        t("checkout.review.bookingLabel");
      errors.push({
        id: bookableID,
        isLead: true,
        label: leadLabel,
        reason: couponApplicability.reason,
        params: couponApplicability.params,
        error: couponApplicability.error,
      });
      items.length = 0;
    }

    const fixedCouponTotals = appendFixedCouponSummaryRow({
      items,
      total,
      taxAmount,
      errors,
      canApply: couponApplicability.valid && errors.length === 0,
      attemptGrossTotals,
    });
    total = fixedCouponTotals.total;
    taxAmount = fixedCouponTotals.taxAmount;

    const errorMap = {};
    if (errors.length > 0) {
      if (
        !couponApplicability.valid &&
        errors.length === 1 &&
        errors[0]?.id === bookableID
      ) {
        errorMap[bookableID] = {
          reason: couponApplicability.reason,
          params: couponApplicability.params,
          isLead: true,
          error: couponApplicability.error,
        };
      } else {
        errorMap[bookableID] = {
          ...seriesRefusalOf(errors, attempts.length),
          isLead: true,
        };
      }
    }
    validationErrors.value = errorMap;
    summary.value = {
      items,
      taxAmount,
      total,
      errors,
    };
  } finally {
    if (myToken === validationToken) isValidating.value = false;
  }
}

watch(
  [
    selectedTimePeriod,
    selectedAdditionalBookables,
    amounts,
    appliedCouponCode,
    appliedCouponDetails,
    isBookingWithoutDiscount,
    useGroupBooking,
  ],
  scheduleValidation,
  {
    deep: true,
  },
);

const isScheduleRelated = computed(
  () => leadBookable.value?.isScheduleRelated === true,
);

const isTimePeriodRelated = computed(
  () => leadBookable.value?.isTimePeriodRelated === true,
);

const isLongRangeWeek = computed(() => {
  const b = leadBookable.value;
  return b?.isLongRange === true && b?.longRangeOptions?.type === "week";
});

const isLongRangeMonth = computed(() => {
  const b = leadBookable.value;
  return b?.isLongRange === true && b?.longRangeOptions?.type === "month";
});

const isBlockPeriodRelated = computed(
  () => leadBookable.value?.isBlockPeriodRelated === true,
);

const longRangeMonthPrice = computed(() => {
  const categories = leadBookable.value?.priceCategories || [];
  if (categories.length === 0) return null;

  const internal = categories.filter(
    (c) => !c.external || (c.external && c.unit !== "service-fee"),
  );
  const withoutHolidays = internal.filter(
    (c) => !c.holidays || c.holidays.length === 0,
  );
  const prices = withoutHolidays
    .map((c) => c.priceEur)
    .filter((p) => p !== null && p !== undefined);

  if (prices.length === 0) return null;
  return Math.min(...prices);
});

const longRangeWeekPrice = computed(() => {
  const categories = leadBookable.value?.priceCategories || [];
  if (categories.length === 0) return null;

  const internal = categories.filter(
    (c) => !c.external || (c.external && c.unit !== "service-fee"),
  );
  const withoutHolidays = internal.filter(
    (c) => !c.holidays || c.holidays.length === 0,
  );
  const prices = withoutHolidays
    .map((c) => c.priceEur)
    .filter((p) => p !== null && p !== undefined);

  if (prices.length === 0) return null;
  return Math.min(...prices);
});

const bookableTimePeriods = computed(
  () => leadBookable.value?.timePeriods || [],
);

const hasValidTimePeriod = computed(
  () =>
    !!selectedTimePeriod.value?.start &&
    !!selectedTimePeriod.value?.end &&
    selectedTimePeriod.value.end > selectedTimePeriod.value.start,
);

const hasValidGroupBookingSelection = computed(() => {
  if (!isGroupBookingActive.value) return false;
  if (
    !Array.isArray(groupBookingAttempts.value) ||
    groupBookingAttempts.value.length === 0
  ) {
    return false;
  }
  for (const attempt of groupBookingAttempts.value) {
    const status = groupBookingAttemptStatuses.value[attempt.start];
    if (!status || status.valid !== true) return false;
  }
  return true;
});

const requiresTimeSelection = computed(
  () =>
    isScheduleRelated.value ||
    isTimePeriodRelated.value ||
    isLongRangeWeek.value ||
    isLongRangeMonth.value ||
    isBlockPeriodRelated.value,
);

const hasAdditionalBookables = computed(
  () => additionalBookables.value.length > 0,
);

const needsStandaloneObjectsStep = computed(
  () => !requiresTimeSelection.value && hasAdditionalBookables.value,
);

const showAdditionalBookablesInPeriodStep = computed(
  () => requiresTimeSelection.value && hasAdditionalBookables.value,
);

const needsTimePeriodSelection = computed(() => {
  if (isGroupBookingActive.value) {
    return groupBookingAttempts.value.length === 0;
  }
  const noPeriodSelected =
    !selectedTimePeriod.value?.start || !selectedTimePeriod.value?.end;
  return requiresTimeSelection.value && noPeriodSelected;
});

const MIN_STEP = 1;
function normalizePeriodTimestamp(value) {
  if (value == null) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const str = String(value).trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) {
    const asNumber = Number(str);
    return Number.isFinite(asNumber) ? asNumber : null;
  }
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? null : parsed;
}

const hasRestoredCheckoutState = ref(false);

function withSyncedStepAndPeriod(querySource, stepValue) {
  const nextQuery = { ...querySource, step: String(stepValue) };
  const start = normalizePeriodTimestamp(selectedTimePeriod.value?.start);
  const end = normalizePeriodTimestamp(selectedTimePeriod.value?.end);
  if (start != null && end != null && end > start) {
    nextQuery.start = String(start);
    nextQuery.end = String(end);
  } else {
    delete nextQuery.start;
    delete nextQuery.end;
  }
  return nextQuery;
}

function persistCheckoutState() {
  if (!import.meta.client || bookedWithPaymentOpen.value) return;
  const payload = {
    currentStep: currentStep.value,
    selectedTimePeriod: selectedTimePeriod.value,
    selectedAdditionalBookables: selectedAdditionalBookables.value,
    amounts: amounts.value,
    contactForm: { ...contactForm },
    customerComment: customerComment.value,
    attachmentAccepted: attachmentAccepted.value,
    customFieldValues: customFieldValues.value,
    selectedPaymentProviderId: selectedPaymentProviderId.value,
    appliedCouponCode: appliedCouponCode.value,
    appliedCouponDetails: appliedCouponDetails.value,
    bookWithoutDiscountPreference: bookWithoutDiscountPreference.value,
    useGroupBooking: useGroupBooking.value,
    groupBookingRule: groupBookingRule.value,
  };
  sessionStorage.setItem(
    checkoutStateStorageKey.value,
    JSON.stringify(payload),
  );
}

function restoreCheckoutState() {
  if (!import.meta.client) return;
  const raw = sessionStorage.getItem(checkoutStateStorageKey.value);
  if (!raw) return;

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (
        parsed.selectedTimePeriod &&
        typeof parsed.selectedTimePeriod === "object"
      ) {
        const restoredStart = normalizePeriodTimestamp(
          parsed.selectedTimePeriod.start,
        );
        const restoredEnd = normalizePeriodTimestamp(
          parsed.selectedTimePeriod.end,
        );
        selectedTimePeriod.value = {
          start: restoredStart,
          end: restoredEnd,
        };
      }
      if (Array.isArray(parsed.selectedAdditionalBookables)) {
        selectedAdditionalBookables.value = parsed.selectedAdditionalBookables;
      }
      if (parsed.amounts && typeof parsed.amounts === "object") {
        applyClampedAmounts(parsed.amounts);
      }
      if (parsed.contactForm && typeof parsed.contactForm === "object") {
        for (const key of CONTACT_FIELD_KEYS) {
          if (key in parsed.contactForm) {
            contactForm[key] = parsed.contactForm[key] || "";
          }
        }
        if (typeof parsed.contactForm.isBusiness === "boolean") {
          contactForm.isBusiness = parsed.contactForm.isBusiness;
        }
      }
      if (typeof parsed.customerComment === "string") {
        customerComment.value = parsed.customerComment;
      }
      if (
        parsed.attachmentAccepted &&
        typeof parsed.attachmentAccepted === "object"
      ) {
        restoredAttachmentAccepted.value = parsed.attachmentAccepted;
        attachmentAccepted.value = parsed.attachmentAccepted;
      }
      if (
        parsed.customFieldValues &&
        typeof parsed.customFieldValues === "object"
      ) {
        restoredCustomFieldValues.value = parsed.customFieldValues;
        customFieldValues.value = parsed.customFieldValues;
      }
      const restoredStep = normalizeStep(parsed.currentStep);
      if (restoredStep != null) {
        currentStep.value = restoredStep;
      }
      if (typeof parsed.selectedPaymentProviderId === "string") {
        selectedPaymentProviderId.value = parsed.selectedPaymentProviderId;
      }
      if (
        typeof parsed.appliedCouponCode === "string" &&
        parsed.appliedCouponCode.trim()
      ) {
        appliedCouponCode.value = parsed.appliedCouponCode.trim();
      }
      if (
        parsed.appliedCouponDetails &&
        typeof parsed.appliedCouponDetails === "object"
      ) {
        appliedCouponDetails.value = parsed.appliedCouponDetails;
      }
      if (typeof parsed.bookWithoutDiscountPreference === "boolean") {
        bookWithoutDiscountPreference.value =
          parsed.bookWithoutDiscountPreference;
      } else if (typeof parsed.bookWithPricePreference === "boolean") {
        bookWithoutDiscountPreference.value = parsed.bookWithPricePreference;
      }
      if (typeof parsed.useGroupBooking === "boolean") {
        useGroupBooking.value = parsed.useGroupBooking;
      }
      if (
        parsed.groupBookingRule &&
        typeof parsed.groupBookingRule === "object"
      ) {
        groupBookingRule.value = {
          ...groupBookingRule.value,
          ...parsed.groupBookingRule,
        };
      }
    }
  } catch {
    // The checkout starts empty.
  }
}

const steps = computed(() => {
  const withPayment = needsPaymentSelectionStep.value;
  const out = [];

  if (requiresTimeSelection.value) {
    out.push({
      key: "period",
      title: t("checkout.steps.periodTitle"),
      nextLabel: t("checkout.steps.nextToData"),
    });
  } else if (needsStandaloneObjectsStep.value) {
    out.push({
      key: "objects",
      title: t("checkout.additionalObjects"),
      nextLabel: t("checkout.steps.nextToData"),
    });
  }

  out.push({
    key: "data",
    title: t("checkout.steps.dataTitle"),
    nextLabel: withPayment
      ? t("checkout.steps.nextToPayment")
      : t("checkout.steps.nextToConfirm"),
  });

  if (withPayment) {
    out.push({
      key: "payment",
      title: t("checkout.steps.paymentTitle"),
      nextLabel: t("checkout.steps.nextToConfirm"),
    });
  }

  out.push({
    key: "confirm",
    title: t("checkout.steps.confirmTitle"),
    nextLabel: t("checkout.steps.finishBooking"),
  });

  return out;
});

const maxStep = computed(() => steps.value.length);

function normalizeStep(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(maxStep.value, Math.max(MIN_STEP, parsed));
}

const currentStep = ref(1);

watch(currentStep, (step) => {
  if (step === maxStep.value) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

watch(maxStep, (max) => {
  if (currentStep.value > max) {
    currentStep.value = max;
  }
});

const hasValidationErrors = computed(
  () => Object.keys(validationErrors.value).length > 0,
);

const hasConfirmableSummary = computed(() => {
  if (isGroupBookingActive.value) {
    return (
      hasValidGroupBookingSelection.value &&
      !hasValidationErrors.value &&
      !isPriceCheckOpen.value
    );
  }
  return (
    summary.value?.items?.length > 0 &&
    !hasValidationErrors.value &&
    !isPriceCheckOpen.value
  );
});

const leadBookableError = computed(
  () => validationErrors.value[bookableID] || null,
);

const currentStepKey = computed(() => {
  const idx = (Number(currentStep.value) || 1) - 1;
  return steps.value[idx]?.key ?? null;
});

const canGoNext = computed(() => {
  const key = currentStepKey.value;
  if (key === "period") {
    if (isGroupBookingActive.value) {
      if (!hasValidGroupBookingSelection.value) return false;
      if (isValidating.value) return false;
      return true;
    }
    if (!hasValidTimePeriod.value) return false;
    if (hasValidationErrors.value) return false;
    if (isValidating.value) return false;
    return true;
  }
  if (key === "objects") {
    if (hasValidationErrors.value) return false;
    if (isValidating.value) return false;
    return true;
  }
  if (key === "data") {
    return isDataStepComplete.value;
  }
  if (key === "payment") {
    const id = selectedPaymentProviderId.value;
    return !!id && paymentProviders.value.some((p) => p.id === id);
  }
  if (key === "confirm") {
    return hasConfirmableSummary.value && !bookedWithPaymentOpen.value;
  }
  return true;
});

watch([() => route.query.step, maxStep], ([step]) => {
  const nextStep = normalizeStep(step);
  if (nextStep != null && nextStep !== currentStep.value) {
    currentStep.value = nextStep;
  }
});

watch(
  currentStep,
  async (step) => {
    if (!hasRestoredCheckoutState.value) return;
    persistCheckoutState();
    const normalized = normalizeStep(step);
    if (normalized == null) return;
    const nextQuery = withSyncedStepAndPeriod(route.query, normalized);
    if (JSON.stringify(route.query) === JSON.stringify(nextQuery)) return;
    await router.replace({
      query: nextQuery,
    });
  },
  { immediate: true },
);

watch(
  [
    selectedTimePeriod,
    selectedAdditionalBookables,
    amounts,
    customerComment,
    attachmentAccepted,
    customFieldValues,
    selectedPaymentProviderId,
    appliedCouponCode,
    appliedCouponDetails,
    bookWithoutDiscountPreference,
    useGroupBooking,
    groupBookingRule,
    () => ({ ...contactForm }),
  ],
  () => {
    if (!hasRestoredCheckoutState.value) return;
    persistCheckoutState();
  },
  { deep: true, immediate: true },
);

watch(
  selectedTimePeriod,
  async () => {
    if (!hasRestoredCheckoutState.value) return;
    const normalizedStep = normalizeStep(currentStep.value) ?? MIN_STEP;
    const nextQuery = withSyncedStepAndPeriod(route.query, normalizedStep);
    if (JSON.stringify(route.query) === JSON.stringify(nextQuery)) return;
    await router.replace({ query: nextQuery });
  },
  { deep: true },
);

function buildCustomFieldValuesPayload() {
  const fields = checkoutVisibleCustomFields.value;
  if (!fields.length) return null;

  const raw = customFieldValues.value || {};
  return fields
    .filter((field) => field?.id != null)
    .map((field) => ({
      fieldId: field.id,
      value:
        field.inputType === "boolean"
          ? raw[field.id] === true
          : (raw[field.id] ?? null),
    }));
}

function buildCheckoutPayload() {
  const bookableItems = [
    { bookableId: bookableID, amount: amounts.value[bookableID] || 1 },
    ...selectedAdditionalBookables.value.map((id) => ({
      bookableId: id,
      amount: amounts.value[id] || 1,
    })),
  ];

  const payload = {
    tenantID,
    checkoutId: checkoutID.value || undefined,
    bookableItems,
    bookWithoutDiscount: isBookingWithoutDiscount.value,
    name: `${contactForm.firstName} ${contactForm.lastName}`.trim(),
    mail: String(contactForm.email || "").trim(),
  };

  if (contactForm.phone?.trim()) payload.phone = contactForm.phone.trim();
  if (contactForm.company?.trim()) payload.company = contactForm.company.trim();
  payload.isBusiness = isBusinessContact(contactForm);
  if (contactForm.address?.trim()) payload.street = contactForm.address.trim();
  if (contactForm.zipCode?.trim()) payload.zipCode = contactForm.zipCode.trim();
  if (contactForm.city?.trim()) payload.location = contactForm.city.trim();
  if (customerComment.value?.trim())
    payload.comment = customerComment.value.trim();

  const start = normalizePeriodTimestamp(selectedTimePeriod.value?.start);
  const end = normalizePeriodTimestamp(selectedTimePeriod.value?.end);
  if (start != null && end != null && end > start) {
    payload.timeBegin = start;
    payload.timeEnd = end;
  }

  const code = couponForValidation.value;
  if (code) payload.couponCode = code;

  const total = summary.value?.total ?? 0;
  if (total > 0.005 && selectedPaymentProviderId.value) {
    payload.paymentProvider = String(selectedPaymentProviderId.value);
  }

  const customFields = buildCustomFieldValuesPayload();
  if (customFields?.length) {
    payload.customFieldValues = customFields;
  }

  return payload;
}

function buildGroupCheckoutPayload() {
  const attempts = Array.isArray(groupBookingAttempts.value)
    ? groupBookingAttempts.value
    : [];

  const bookableItems = [
    { bookableId: bookableID, amount: amounts.value[bookableID] || 1 },
    ...selectedAdditionalBookables.value.map((id) => ({
      bookableId: id,
      amount: amounts.value[id] || 1,
    })),
  ];

  const payload = {
    tenantID,
    simulate: false,
    bookableItems,
    bookingAttempts: attempts.map((a) => ({
      timeBegin: a.start,
      timeEnd: a.end,
    })),
    bookWithoutDiscount: isBookingWithoutDiscount.value,
    name: `${contactForm.firstName} ${contactForm.lastName}`.trim(),
    mail: String(contactForm.email || "").trim(),
  };

  if (contactForm.phone?.trim()) payload.phone = contactForm.phone.trim();
  if (contactForm.company?.trim()) payload.company = contactForm.company.trim();
  payload.isBusiness = isBusinessContact(contactForm);
  if (contactForm.address?.trim()) payload.street = contactForm.address.trim();
  if (contactForm.zipCode?.trim()) payload.zipCode = contactForm.zipCode.trim();
  if (contactForm.city?.trim()) payload.location = contactForm.city.trim();
  if (customerComment.value?.trim())
    payload.comment = customerComment.value.trim();

  const code = couponForValidation.value;
  if (code) payload.couponCode = code;

  const total = summary.value?.total ?? 0;
  if (total > 0.005 && selectedPaymentProviderId.value) {
    payload.paymentProvider = String(selectedPaymentProviderId.value);
  }

  const customFields = buildCustomFieldValuesPayload();
  if (customFields?.length) {
    payload.customFieldValues = customFields;
  }

  return payload;
}

function isExternalPaymentLinkProvider(provider) {
  if (provider == null) return false;
  const s = String(provider).trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  if (lower === "pmpayment") return true;
  if (lower === "girocockpit") return true;
  if (lower === "epaybl" || lower.includes("epaybl")) return true;
  return false;
}

function firstPaymentContinueUrl(payment) {
  if (!payment?.data) return null;
  const d = payment.data;
  if (!Array.isArray(d)) return null;
  const row = d.find((x) => {
    if (!x || typeof x !== "object") return false;
    const u = x.url ?? x.paymentUrl ?? x.payment_link;
    return typeof u === "string" && u.trim().length > 0;
  });
  if (!row) return null;
  const u = row.url ?? row.paymentUrl ?? row.payment_link;
  const trimmed = String(u).trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:")
      return trimmed;
  } catch {
    return null;
  }
  return null;
}

/**
 * The message of a refused or failed completion for the toast: the offer,
 * cause and action, and the remaining capacity where the refusal names it.
 */
function completionErrorText(failure) {
  const message = checkoutError(failure, {
    stage: "complete",
    contact: providerContact.value,
  });
  const { params } = message;
  const text = labelled(params.title, message.text);
  if (params.remaining === undefined || params.totalCapacity === undefined) {
    return text;
  }
  const capacity = t("checkout.errors.capacityInfo", {
    remaining: params.remaining,
    total: params.totalCapacity,
  });
  return `${text}\n${capacity}`;
}

/**
 * The message of a refused or failed completion: on the review step, with
 * the provider's contact, where the booker cannot fix it, otherwise as a
 * toast.
 */
async function notifyCompletionFailure(failure) {
  const message = checkoutError(failure, {
    stage: "complete",
    contact: providerContact.value,
  });
  if (!message.contactProvider) {
    notifyError(completionErrorText(failure));
    return;
  }
  completionRefusal.value = message;
  if (bookedWithPaymentOpen.value && import.meta.client) {
    sessionStorage.removeItem(checkoutStateStorageKey.value);
  }
  await nextTick();
  completionRefusalAlert.value?.$el?.scrollIntoView?.({
    behavior: "smooth",
    block: "center",
  });
}

async function handleFinish() {
  if (!canGoNext.value || checkoutSubmitting.value) return;

  checkoutSubmitting.value = true;
  blacklistRefusal.value = null;
  completionRefusal.value = null;
  try {
    const payload = isGroupBookingActive.value
      ? buildGroupCheckoutPayload()
      : buildCheckoutPayload();

    checkoutUploadRefusal.value = null;
    const { data, error } = isGroupBookingActive.value
      ? await completeGroupCheckout(payload, groupCheckoutUploads.value)
      : await completeCheckout(payload, checkoutUploadFiles.value);

    // useApiClient has checked the session after a 401: a refused or failed
    // token renewal has signed the person out by now (tickets#108).
    const auth = { isLoggedIn: authStore.isLoggedIn };
    if (isLoginRefusal(error, auth) || isLoginRefusal(data, auth)) {
      offerLoginAfterRefusal();
      return;
    }

    // A file refused, or a required one missing:
    // nothing was booked; back to the data step, the reason at its field.
    const uploadRefusal = checkoutUploadRefusalOf(
      data?.success === false ? data.error : backendErrorBodyOf(error),
    );
    if (uploadRefusal) {
      checkoutUploadRefusal.value = {
        fieldId: uploadRefusal.params.fieldId ?? null,
        ...uploadRefusal,
      };
      notifyError(checkoutUploadMessage(uploadRefusal));
      currentStep.value = stepNumberByKey("data") ?? currentStep.value;
      return;
    }

    if (error) {
      // An offer withdrawn or whose tenant stopped being public (pending
      // approval or declined) since the form was opened answers 404, which
      // names it as no longer available.
      await notifyCompletionFailure(error);
      return;
    }

    if (data?.success === false && data?.error) {
      if (resolveCheckoutErrorKey(data.error) === ADDRESS_BLACKLISTED) {
        await showBlacklistRefusal(data.error);
        return;
      }
      await notifyCompletionFailure(data);
      return;
    }

    if (!data?.success) {
      await notifyCompletionFailure(data);
      return;
    }

    const bookings = Array.isArray(data?.data?.groupBooking?.bookings)
      ? data.data.groupBooking.bookings
      : [];
    const booking = data?.data?.booking || bookings[0] || null;
    const payment = data?.data?.payment || null;
    const bookingIds =
      data?.data?.groupBooking?.bookingIds ||
      (booking ? [booking.id] : []) ||
      [];

    if (!booking) {
      await notifyCompletionFailure(null);
      return;
    }

    const bookingStatus = resolveBookingStatus(booking);
    const goPayment =
      bookingStatus === BOOKING_STATUS.PAYMENT_DUE &&
      payment &&
      typeof payment === "object" &&
      isExternalPaymentLinkProvider(payment.provider);

    const paymentUrl = goPayment ? firstPaymentContinueUrl(payment) : null;

    if (paymentUrl && typeof window !== "undefined") {
      sessionStorage.removeItem(checkoutStateStorageKey.value);
      window.location.href = paymentUrl;
      return;
    }

    if (typeof window !== "undefined") {
      sessionStorage.removeItem(checkoutStateStorageKey.value);
    }

    const statusQuery = {
      tenantId: String(tenantID ?? ""),
      bookableId: String(bookableID ?? ""),
      bookingId: bookingIds,
    };
    if (bookingStatus === BOOKING_STATUS.REQUESTED) {
      statusQuery.pending = "1";
    }
    await router.push({ path: "/checkout/status", query: statusQuery });
  } catch {
    await notifyCompletionFailure(null);
  } finally {
    checkoutSubmitting.value = false;
  }
}

/**
 * The backend refused the completion for want of a sign-in (tickets#123):
 * back to the data step, which now offers the sign-in. The form survives
 * the way through the login page in the session storage.
 */
function offerLoginAfterRefusal() {
  loginRefusedAtCompletion.value = true;
  notifyError(completionErrorText({ reason: LOGIN_REQUIRED }));
  currentStep.value = stepNumberByKey("data") ?? currentStep.value;
}

function onReviewBack() {
  currentStep.value = Math.max(MIN_STEP, steps.value.length - 1);
}

function stepNumberByKey(key) {
  const idx = steps.value.findIndex((step) => step.key === key);
  return idx === -1 ? null : idx + 1;
}

function onReviewEdit(section) {
  if (section === "period") {
    currentStep.value =
      stepNumberByKey("period") ??
      stepNumberByKey("objects") ??
      stepNumberByKey("data") ??
      MIN_STEP;
  } else if (section === "data") {
    currentStep.value = stepNumberByKey("data") ?? MIN_STEP;
  } else if (section === "payment") {
    currentStep.value = stepNumberByKey("payment") ?? MIN_STEP;
  }
}
</script>

<template>
  <div class="bg-neutral-50 dark:bg-gray-950 w-full min-h-screen">
    <!-- Loading / Empty State -->
    <div
      v-if="isLoading || isResolvingPermissionGuard"
      class="flex items-center justify-center min-h-screen"
    >
      <div class="text-center">
        <UIcon
          size="48"
          name="i-lucide-loader-2"
          class="text-gray-400 mb-4 animate-spin"
        />
        <p class="text-gray-500">{{ $t("common.loading") }}</p>
      </div>
    </div>

    <!-- No Bookable -->
    <div
      v-else-if="!leadBookable"
      class="flex items-center justify-center min-h-screen"
    >
      <div class="text-center">
        <UIcon
          size="48"
          name="i-lucide-shopping-cart"
          class="text-gray-400 mb-4"
        />
        <template v-if="checkoutLoadFailed">
          <p class="text-gray-700 dark:text-gray-200 font-medium">
            {{ $t("errors.loadFailed.title") }}
          </p>
          <p class="text-gray-500">{{ $t("errors.loadFailed.message") }}</p>
        </template>
        <p v-else class="text-gray-500">
          {{ $t("errors.offerNotAvailable") }}
        </p>
      </div>
    </div>

    <!-- Permissions -->
    <div
      v-else-if="showPermissionGuard"
      class="flex items-center justify-center min-h-screen p-6"
    >
      <div class="w-full max-w-2xl">
        <UCard class="rounded-2xl border border-red-200 dark:border-red-800">
          <div class="flex flex-col gap-5">
            <div class="flex items-start gap-3">
              <UIcon
                size="24"
                name="i-lucide-shield-alert"
                class="text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0"
              />
              <div>
                <p class="text-lg font-semibold text-gray-900 dark:text-white">
                  {{ permissionGuardTitle }}
                </p>
                <p
                  v-if="leadBookable?.title"
                  class="text-sm text-gray-500 dark:text-gray-400 mt-1"
                >
                  {{ leadBookable.title }}
                </p>
              </div>
            </div>

            <p class="text-sm text-red-700 dark:text-red-300">
              {{ permissionGuardMessage }}
            </p>

            <p class="text-sm text-gray-600 dark:text-gray-300">
              {{ permissionGuardDescription }}
            </p>

            <div class="flex flex-col sm:flex-row gap-3">
              <UButton
                v-if="isLoggedIn"
                color="primary"
                icon="i-lucide-user-round-cog"
                :loading="isLoggingOut"
                @click="signOutAndLogin"
              >
                {{ $t("checkout.permissionGuard.switchAccountAction") }}
              </UButton>
              <UButton
                v-else
                color="primary"
                icon="i-lucide-log-in"
                :to="loginUrl"
              >
                {{ $t("checkout.permissionGuard.loginAction") }}
              </UButton>
            </div>
          </div>
        </UCard>
      </div>
    </div>

    <!-- Main Layout -->
    <div v-else class="flex flex-col lg:flex-row min-h-screen">
      <!-- LEFT: Bookable Overview + Prices -->
      <div
        class="flex-1 container-edge-left py-4 md:py-6 lg:py-10 pr-5 lg:pr-10 lg:shrink-0 flex flex-col"
      >
        <CheckoutBookableSidebar
          :lead-bookable="leadBookable"
          :tenant="tenant"
        />

        <!-- Spacer: keeps the card at the column's foot where it is sticky -->
        <div class="hidden lg:block flex-1" />

        <!-- Price Summary: under the bookable in one column, sticky in two -->
        <div class="mt-6 lg:sticky lg:bottom-6 lg:z-10">
          <PriceSummaryBar
            v-if="currentStepKey !== 'confirm'"
            :summary="summary"
            :selected-time-period="selectedTimePeriod"
            :needs-time-period-selection="needsTimePeriodSelection"
            :is-active-group-booking="isGroupBookingActive"
            :is-validating="isValidating"
            :amounts="amounts"
            :max-amounts="maxAmounts"
            :max-amounts-per-booking="maxAmountsPerBooking"
            :lead-bookable-id="bookableID"
            :mandatory-ids="mandatoryBookableIds"
            :cancellation-refund-tiers="cancellationRefundTiers"
            @update:amount="handleAmountUpdate"
          />
        </div>
      </div>
      <!-- RIGHT: Checkout Flow -->
      <main
        class="flex-3 min-w-0 bg-white dark:bg-gray-900 container-edge-right py-6 md:py-8 lg:py-10 pl-5 lg:pl-10"
      >
        <CheckoutBookingNotes :bookables="bookablesInCheckout" class="mb-6" />

        <UAlert
          v-if="requiresManualApproval"
          class="mb-6"
          icon="i-lucide-clock"
          color="info"
          variant="soft"
          :title="$t('checkout.manualApproval.bannerTitle')"
          :description="$t('checkout.manualApproval.bannerDescription')"
        />

        <AppStepper
          v-model="currentStep"
          :steps="steps"
          :can-go-next="canGoNext"
          :hide-footer="currentStepKey === 'confirm'"
          @finish="handleFinish"
        >
          <template #step-objects>
            <div class="max-w-3xl">
              <AdditionalBookablesSelector
                v-model="selectedAdditionalBookables"
                :items="additionalBookables"
                :validation-errors="validationErrors"
              />
            </div>
          </template>

          <template #step-period>
            <div class="space-y-8">
              <!-- Lead bookable error -->
              <div
                v-if="leadBookableError"
                role="alert"
                class="flex items-start gap-3 p-4 rounded-xl border-2 border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950"
              >
                <UIcon
                  name="i-lucide-alert-triangle"
                  class="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5"
                  size="20"
                />
                <div class="flex-1">
                  <p class="font-semibold text-red-800 dark:text-red-200">
                    {{ leadBookable?.title }}
                  </p>
                  <p class="text-sm text-red-700 dark:text-red-300 mt-1">
                    {{ checkoutError(leadBookableError).text }}
                  </p>
                  <p
                    v-if="leadBookableError.params?.remaining !== undefined"
                    class="text-xs text-red-600 dark:text-red-400 mt-1"
                  >
                    {{
                      $t("checkout.errors.capacityInfo", {
                        remaining: leadBookableError.params.remaining,
                        total: leadBookableError.params.totalCapacity,
                      })
                    }}
                  </p>
                </div>
              </div>

              <div
                v-if="showGroupBookingSection"
                class="flex flex-col gap-3 p-4 rounded-xl border sm:flex-row sm:items-center sm:justify-between"
                :class="
                  canCreateGroupBooking
                    ? 'border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-950/30'
                    : 'border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30'
                "
              >
                <div class="flex items-start gap-3">
                  <UIcon
                    :name="
                      canCreateGroupBooking
                        ? 'i-lucide-repeat'
                        : 'i-lucide-lock'
                    "
                    class="mt-0.5"
                    :class="
                      canCreateGroupBooking
                        ? 'text-primary-600 dark:text-primary-400'
                        : 'text-amber-600 dark:text-amber-400'
                    "
                    size="20"
                  />
                  <div>
                    <p class="font-semibold text-gray-900 dark:text-white">
                      {{ $t("groupBooking.toggleTitle") }}
                    </p>
                    <p class="text-sm text-gray-600 dark:text-gray-300">
                      {{ $t("groupBooking.toggleDescription") }}
                    </p>
                    <p
                      v-if="groupBookingPermissionReason === 'loginRequired'"
                      id="group-booking-login-hint"
                      class="text-xs mt-1.5 text-amber-700 dark:text-amber-300"
                    >
                      {{ $t("groupBooking.permission.loginRequired") }}
                      <NuxtLink
                        :to="loginUrl"
                        class="underline font-medium hover:no-underline"
                      >
                        {{ $t("groupBooking.permission.loginCta") }}
                      </NuxtLink>
                    </p>
                  </div>
                </div>
                <USwitch
                  v-model="useGroupBooking"
                  :label="$t('groupBooking.toggleLabel')"
                  :disabled="!canCreateGroupBooking"
                  :aria-describedby="
                    canCreateGroupBooking
                      ? undefined
                      : 'group-booking-login-hint'
                  "
                />
              </div>

              <Splitpanes class="checkout-splitpanes">
                <Pane :size="65" :min-size="35">
                  <div class="pr-0 lg:pr-4">
                    <InputRecurringTimeSelection
                      v-if="isGroupBookingActive"
                      v-model="groupBookingRule"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                      :attempt-statuses="groupBookingAttemptStatuses"
                      :is-validating="isValidating"
                      @update:attempts="groupBookingAttempts = $event"
                    />

                    <InputFreeTimeSelection
                      v-else-if="isScheduleRelated"
                      v-model="selectedTimePeriod"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                    />

                    <InputTimePeriodSlots
                      v-else-if="isTimePeriodRelated"
                      v-model="selectedTimePeriod"
                      :time-periods="bookableTimePeriods"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                    />

                    <InputWeekSelection
                      v-else-if="isLongRangeWeek"
                      v-model="selectedTimePeriod"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                      :price-eur="longRangeWeekPrice"
                    />

                    <InputMonthSelection
                      v-else-if="isLongRangeMonth"
                      v-model="selectedTimePeriod"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                      :price-eur="longRangeMonthPrice"
                    />

                    <InputBlockPeriodSelection
                      v-else-if="isBlockPeriodRelated"
                      v-model="selectedTimePeriod"
                      :tenant-id="tenantID"
                      :bookable-id="bookableID"
                      :amount="amounts[bookableID] || 1"
                    />

                    <p v-else class="text-gray-500 dark:text-gray-400">
                      Hier kommen Datum, Uhrzeit &amp; Zusatzobjekte rein.
                    </p>
                  </div>
                </Pane>

                <Pane
                  v-if="showAdditionalBookablesInPeriodStep"
                  :size="35"
                  :min-size="20"
                  class="overflow-hidden mt-5 sm:mt-0"
                >
                  <div class="pl-0 lg:pl-4">
                    <AdditionalBookablesSelector
                      v-model="selectedAdditionalBookables"
                      :items="additionalBookables"
                      :validation-errors="validationErrors"
                    />
                  </div>
                </Pane>
              </Splitpanes>
            </div>
          </template>

          <template #step-data>
            <UCard
              variant="subtle"
              class="rounded-xl mb-6 border"
              :class="
                requiresLoginForCheckout && !isLoggedIn
                  ? 'border-amber-300 dark:border-amber-700'
                  : 'border-primary-200 dark:border-primary-800'
              "
            >
              <div
                class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p class="font-medium text-gray-900 dark:text-white">
                    {{
                      requiresLoginForCheckout
                        ? isLoggedIn
                          ? $t("checkout.data.loggedInTitle")
                          : $t("checkout.data.loginRequiredTitle")
                        : isLoggedIn
                          ? $t("checkout.data.loggedInTitle")
                          : $t("checkout.data.guestTitle")
                    }}
                  </p>
                  <i18n-t
                    v-if="requiresLoginForCheckout && isLoggedIn"
                    keypath="checkout.data.loggedInRequiredDescription"
                    tag="p"
                    scope="global"
                    class="text-sm text-gray-600 dark:text-gray-300"
                  >
                    <template #name>
                      <span class="italic font-semibold">{{
                        authStore.displayName
                      }}</span>
                    </template>
                  </i18n-t>
                  <p v-else class="text-sm text-gray-600 dark:text-gray-300">
                    {{
                      requiresLoginForCheckout
                        ? $t("checkout.data.loginRequiredDescription")
                        : isLoggedIn
                          ? $t("checkout.data.loggedInDescription")
                          : $t("checkout.data.guestDescription")
                    }}
                  </p>
                </div>
                <UButton
                  v-if="authAction === 'login'"
                  color="primary"
                  :variant="requiresLoginForCheckout ? 'solid' : 'soft'"
                  icon="i-lucide-log-in"
                  :to="loginUrl"
                >
                  {{ $t("checkout.data.loginAction") }}
                </UButton>
                <UButton
                  v-else-if="authAction === 'guest'"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-log-out"
                  :loading="isLoggingOut"
                  @click="continueAsGuest"
                >
                  {{ $t("checkout.data.logoutGuestAction") }}
                </UButton>
              </div>
            </UCard>
            <Splitpanes
              v-if="checkoutVisibleCustomFields.length > 0"
              class="checkout-splitpanes"
            >
              <Pane :size="65" :min-size="35">
                <div class="pr-0 lg:pr-4">
                  <CheckoutContactStep
                    v-model:contact="contactForm"
                    v-model:comment="customerComment"
                    v-model:attachment-accepted="attachmentAccepted"
                    :required-field-keys="mergedRequiredContactFields"
                    :comment-required="isCommentRequired"
                    :attachments="checkoutVisibleAttachments"
                  >
                    <template #after-documents>
                      <CheckoutGroupCustomerUploads
                        v-if="
                          isGroupBookingActive &&
                            checkoutUploadFields.length > 0
                        "
                        v-model:uploads="groupCheckoutUploads"
                        :fields="checkoutUploadFields"
                        :members="groupBookingAttempts"
                        :refusal="checkoutUploadRefusal"
                      />
                      <CheckoutCustomerUploads
                        v-else-if="checkoutUploadFields.length > 0"
                        v-model:files="checkoutUploadFiles"
                        :fields="checkoutUploadFields"
                        :refusal="checkoutUploadRefusal"
                      />
                    </template>
                  </CheckoutContactStep>
                </div>
              </Pane>

              <Pane :size="35" :min-size="20" class="overflow-hidden">
                <div class="pl-0 lg:pl-4">
                  <CheckoutCustomFields
                    v-model:values="customFieldValues"
                    :fields="checkoutVisibleCustomFields"
                  />
                </div>
              </Pane>
            </Splitpanes>

            <CheckoutContactStep
              v-else
              v-model:contact="contactForm"
              v-model:comment="customerComment"
              v-model:attachment-accepted="attachmentAccepted"
              :required-field-keys="mergedRequiredContactFields"
              :comment-required="isCommentRequired"
              :attachments="checkoutVisibleAttachments"
            >
              <template #after-documents>
                <CheckoutGroupCustomerUploads
                  v-if="isGroupBookingActive && checkoutUploadFields.length > 0"
                  v-model:uploads="groupCheckoutUploads"
                  :fields="checkoutUploadFields"
                  :members="groupBookingAttempts"
                  :refusal="checkoutUploadRefusal"
                />
                <CheckoutCustomerUploads
                  v-else-if="checkoutUploadFields.length > 0"
                  v-model:files="checkoutUploadFiles"
                  :fields="checkoutUploadFields"
                  :refusal="checkoutUploadRefusal"
                />
              </template>
            </CheckoutContactStep>
          </template>

          <template #step-payment>
            <CheckoutPaymentStep
              v-model="selectedPaymentProviderId"
              :providers="paymentProviders"
            />
          </template>

          <template #step-confirm>
            <CheckoutAddressBlacklistedAlert
              v-if="blacklistRefusal !== null"
              ref="blacklistRefusalAlert"
              class="mb-6"
              :mail-address="blacklistRefusal"
            />
            <CheckoutCompletionAlert
              v-if="completionRefusal"
              ref="completionRefusalAlert"
              class="mb-6"
              :message="completionRefusal"
              :title="completionRefusal.params.title"
            />
            <CheckoutReviewStep
              v-model:applied-coupon="appliedCouponCode"
              v-model:applied-coupon-details="appliedCouponDetails"
              v-model:book-without-discount="selectedBookWithoutDiscount"
              :summary="summary"
              :selected-time-period="selectedTimePeriod"
              :contact="contactForm"
              :contact-field-keys="CONTACT_FIELD_KEYS"
              :customer-comment="customerComment"
              :show-comment="!!String(customerComment || '').trim()"
              :payment-providers="paymentProviders"
              :selected-payment-provider-id="selectedPaymentProviderId"
              :show-payment-summary="showPaymentSummary"
              :can-edit-payment="needsPaymentSelectionStep"
              :cancellation-refund-tiers="cancellationRefundTiers"
              :right-of-withdrawal-url="rightOfWithdrawalUrl"
              :amounts="amounts"
              :lead-bookable-id="bookableID"
              :enable-coupons="couponsEnabled"
              :has-booking-discount-option="hasBookingDiscountOption"
              :booking-discount-percent="maxBookingDiscountPercent"
              :tenant-id="tenantID"
              :custom-field-rows="reviewCustomFieldRows"
              :is-validating="isPriceCheckOpen"
              :show-period-summary="requiresTimeSelection"
              :selection-section-title="
                requiresTimeSelection
                  ? $t('checkout.review.sectionPeriod')
                  : $t('checkout.review.bookingLabel')
              "
              :show-selection-edit="
                steps.some(
                  (step) => step.key === 'period' || step.key === 'objects',
                )
              "
              :step-current="currentStep"
              :step-total="steps.length"
              :can-submit="canGoNext && !checkoutSubmitting"
              :submit-locked-hint="
                bookedWithPaymentOpen
                  ? t('checkout.completion_alert.submit_locked')
                  : ''
              "
              :is-submitting="checkoutSubmitting"
              :has-payment-step="needsPaymentSelectionStep"
              :requires-manual-approval="requiresManualApproval"
              :group-booking-attempts="
                isGroupBookingActive ? groupBookingAttempts : []
              "
              @finish="handleFinish"
              @back="onReviewBack"
              @edit="onReviewEdit"
            />
          </template>
        </AppStepper>
      </main>
    </div>
  </div>
</template>

<style scoped>
/* ── Splitpanes: Splitter Styling ── */
.checkout-splitpanes :deep(.splitpanes__splitter) {
  width: 9px;
  border: none;
  background-color: transparent;
  position: relative;
  cursor: col-resize;
  transition: background-color 0.2s ease;
}

/* Visible drag indicator line */
.checkout-splitpanes :deep(.splitpanes__splitter::before) {
  content: "";
  position: absolute;
  top: 0%;
  bottom: 0%;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  background-color: #d1d5db;
  border-radius: 9999px;
  transition:
    background-color 0.2s ease,
    width 0.2s ease;
}

.checkout-splitpanes :deep(.splitpanes__splitter:hover::before) {
  background-color: var(--color-primary, #6366f1);
  width: 3px;
}

/* Dark mode splitter */
:root.dark .checkout-splitpanes :deep(.splitpanes__splitter::before) {
  background-color: #4b5563;
}

:root.dark .checkout-splitpanes :deep(.splitpanes__splitter:hover::before) {
  background-color: var(--color-primary, #818cf8);
}

/* ── Responsive: stack vertically on small screens ── */
@media (max-width: 1023px) {
  .checkout-splitpanes {
    flex-direction: column !important;
  }

  .checkout-splitpanes :deep(.splitpanes__splitter) {
    display: none !important;
  }

  .checkout-splitpanes :deep(.splitpanes__pane) {
    width: 100% !important;
    max-width: 100% !important;
    flex: none !important;
    padding-top: 1rem;
  }

  .checkout-splitpanes :deep(.splitpanes__pane:first-child) {
    padding-top: 0;
  }
}
</style>
