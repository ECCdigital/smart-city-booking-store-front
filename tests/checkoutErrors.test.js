import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import {
  addressBlacklistedContact,
  addressBlacklistedRefusalOf,
  backendErrorBodyOf,
  bookingIdsOf,
  checkoutErrorMessage,
  checkoutRefusalOf,
  durationLimitsOf,
  resolveCheckoutErrorKey,
  labelled,
  providerContactOf,
  providerPhraseOf,
  resolveCheckoutFailureKey,
  seriesRefusalOf,
  telHrefOf,
} from "~/utils/checkoutErrors.js";

/**
 * A failed request reaches the page as the BFF's error: the status code and,
 * under `data`, the Nitro error envelope whose own `data` is the backend's
 * error body.
 */
const failure = (statusCode, body) => ({
  statusCode,
  data: { statusCode, statusMessage: "", data: body },
});

const i18nOf = (locale) => {
  const { t, te } = createI18n({
    legacy: false,
    locale,
    messages: { de, en },
  }).global;
  return { t, te };
};
const message = (failure, locale = "de", options) =>
  checkoutErrorMessage(failure, i18nOf(locale), options);

describe("backendErrorBodyOf", () => {
  it("finds the backend's error body inside the BFF's error envelope", () => {
    const body = {
      success: false,
      error: { reason: "checkout.bookable_not_found" },
    };

    expect(backendErrorBodyOf(failure(404, body))).toEqual(body);
  });

  it("is null when the backend sent no body", () => {
    expect(backendErrorBodyOf(failure(502, undefined))).toBeNull();
    expect(backendErrorBodyOf(null)).toBeNull();
  });
});

describe("resolveCheckoutFailureKey", () => {
  it("names the refusal of an offer that is withdrawn or whose tenant is not public", () => {
    expect(
      resolveCheckoutFailureKey(
        failure(404, {
          success: false,
          error: { reason: "checkout.bookable_not_found" },
        }),
      ),
    ).toBe("checkout.bookable_not_found");
  });

  it("treats a 404 of the backend as an offer that is no longer available", () => {
    expect(
      resolveCheckoutFailureKey(
        failure(404, {
          error: "NotFoundError",
          code: "tenant_not_found",
          statusCode: 404,
        }),
      ),
    ).toBe("checkout.bookable_not_found");
  });

  it("keeps another structured reason of the backend", () => {
    expect(
      resolveCheckoutFailureKey(
        failure(409, {
          success: false,
          error: { reason: "checkout.payment_provider_unavailable" },
        }),
      ),
    ).toBe("checkout.payment_provider_unavailable");
  });

  it("names nothing for an infrastructure error", () => {
    expect(resolveCheckoutFailureKey(failure(502, undefined))).toBeNull();
    expect(
      resolveCheckoutFailureKey(failure(500, { code: "internal_error" })),
    ).toBeNull();
  });
});

describe("resolveCheckoutErrorKey", () => {
  it("passes the compartment shortage reason through as the i18n key", () => {
    expect(
      resolveCheckoutErrorKey({
        reason: "checkout.compartments_unavailable",
        checkType: null,
        params: { bookableId: "b1", capacity: 2, occupied: 2 },
      }),
    ).toBe("checkout.compartments_unavailable");
  });

  it("does not read a compartment shortage off `params` behind a generic reason", () => {
    // A backend that does not yet name the shortage sends it as
    // `checkout.unknown` with the capacity counters in `params`; the
    // storefront keeps the generic reason instead of guessing the cause
    // from `params`.
    expect(
      resolveCheckoutErrorKey({
        reason: "checkout.unknown",
        checkType: null,
        params: { capacity: 2, occupied: 3 },
      }),
    ).toBe("checkout.unknown");
  });
});

describe("the wording of a compartment shortage", () => {
  // The same refusal for an Open Locker Anlage whose last free Fach was just
  // taken and for a Pareva Anlage that is full: either way the period is
  // booked out.
  const wording = {
    de: "Zeitraum gerade ausgebucht. Bitte wählen Sie einen anderen Zeitraum.",
    en: "This period was just booked out. Please choose another period.",
  };

  it.each(["de", "en"])("%s names checkout.compartments_unavailable as just booked out", (locale) => {
    expect(
      message({ reason: "checkout.compartments_unavailable" }, locale).text,
    ).toBe(wording[locale]);
  });
});

describe("the wording of an offer that is no longer available", () => {
  const wording = {
    de: "Dieses Angebot ist nicht mehr verfügbar und kann nicht gebucht werden.",
    en: "This offer is no longer available and cannot be booked.",
  };

  const locales = [
    ["de", de],
    ["en", en],
  ];

  it.each(locales)("%s names checkout.bookable_not_found as no longer available", (locale) => {
    expect(message(failure(404, undefined), locale).cause).toBe(
      wording[locale],
    );
  });

  it.each(locales)("%s carries no key for the removed checkout.offer_not_reachable", (_locale, messages) => {
    expect(messages.checkout).not.toHaveProperty("offer_not_reachable");
  });
});

describe("the refusals the v2 checkout no longer answers as checkout.unknown", () => {
  // Lead time, invoice without permission and an event that does not exist
  // have their own reason; the page shows the text of the visitor's locale
  // only where that locale carries the key.
  const reasons = [
    "checkout.insufficient_lead_time",
    "checkout.invoice_payment_not_permitted",
    "checkout.event_not_found",
  ];
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de, en } });

  it.each(reasons)("passes %s on as its own key", (reason) => {
    expect(resolveCheckoutErrorKey({ reason, checkType: null })).toBe(reason);
  });

  it.each(["de", "en"])("%s carries a text for each of them", (locale) => {
    for (const reason of reasons) {
      expect(i18n.global.te(`${reason}.cause`, locale), reason).toBe(true);
      expect(i18n.global.te(`${reason}.action`, locale), reason).toBe(true);
    }
  });
});

describe("the refusal of an address on the blacklist", () => {
  const refusal = (params) => ({
    reason: "checkout.address_blacklisted",
    params,
  });

  it("names the instance's mail address to write to", () => {
    expect(message(refusal({ mailAddress: "betrieb@example.test" })).text).toBe(
      "Mit dieser Adresse ist keine Buchung möglich. Bei Fragen wenden Sie sich per Mail an betrieb@example.test.",
    );
  });

  it("names the operator of the offer where the instance has no mail address", () => {
    const expected =
      "Mit dieser Adresse ist keine Buchung möglich. Bei Fragen wenden Sie sich per Mail an den Betreiber dieses Angebots.";

    expect(message(refusal({ mailAddress: "" })).text).toBe(expected);
    expect(message(refusal({ mailAddress: "  " })).text).toBe(expected);
    expect(message(refusal({})).text).toBe(expected);
    expect(message(refusal(undefined)).text).toBe(expected);
  });

  it("reads the mail address to link and copy, trimmed, empty without one", () => {
    expect(addressBlacklistedContact({ mailAddress: " betrieb@example.test " })).toBe(
      "betrieb@example.test",
    );
    expect(addressBlacklistedContact({ mailAddress: "" })).toBe("");
    expect(addressBlacklistedContact({ mailAddress: 42 })).toBe("");
    expect(addressBlacklistedContact(undefined)).toBe("");
  });

  it("speaks English too", () => {
    expect(
      message(refusal({ mailAddress: "betrieb@example.test" }), "en").text,
    ).toBe(
      "No booking is possible with this address. If you have questions, please write to betrieb@example.test.",
    );
    expect(message(refusal({}), "en").text).toBe(
      "No booking is possible with this address. If you have questions, please write to the operator of this offer.",
    );
  });
});

// The registration answers an address on the blacklist with the checkout's
// refusal; the BFF hands its body on.
describe("addressBlacklistedRefusalOf", () => {
  const refusal = (mailAddress) =>
    failure(409, {
      error: "checkout.address_blacklisted",
      params: { mailAddress },
    });

  it("is the instance's mail address of the refusal, trimmed", () => {
    expect(addressBlacklistedRefusalOf(refusal(" betrieb@example.test "))).toBe(
      "betrieb@example.test",
    );
  });

  it("is empty where the instance has no mail address", () => {
    expect(addressBlacklistedRefusalOf(refusal(""))).toBe("");
    expect(
      addressBlacklistedRefusalOf(
        failure(409, { error: "checkout.address_blacklisted" }),
      ),
    ).toBe("");
  });

  it("is null for any other failure", () => {
    expect(addressBlacklistedRefusalOf(failure(409, {}))).toBeNull();
    expect(
      addressBlacklistedRefusalOf(failure(400, { reason: "secret_mismatch" })),
    ).toBeNull();
    expect(addressBlacklistedRefusalOf(failure(502, undefined))).toBeNull();
    expect(addressBlacklistedRefusalOf(null)).toBeNull();
  });
});

// Each refusal of the checkout says what happened and what the booker can
// do (ECCdigital/tickets#1515): one case for each group of codes.
describe("the message of a refusal: cause and action", () => {
  const cases = [
    // time window
    ["checkout.outside_opening_hours", "Der gewählte Zeitraum liegt außerhalb der Öffnungszeiten.", "Bitte wählen Sie einen Zeitraum innerhalb der Öffnungszeiten."],
    ["checkout.time_in_past", "Der gewählte Beginn liegt in der Vergangenheit.", "Bitte wählen Sie einen Zeitpunkt ab jetzt."],
    ["checkout.duration_too_short", "Die gewählte Dauer ist kürzer als die Mindestdauer.", "Bitte wählen Sie einen längeren Zeitraum."],
    ["checkout.duration_too_long", "Die gewählte Dauer ist länger als die Höchstdauer.", "Bitte wählen Sie einen kürzeren Zeitraum."],
    ["checkout.bookable_unavailable", "Dieses Angebot ist im gewählten Zeitraum nicht verfügbar.", "Bitte wählen Sie einen anderen Zeitraum."],
    // lead time and latest booking date
    ["checkout.insufficient_lead_time", "Die Buchung ist zu kurzfristig: Zwischen Buchung und deren Beginn muss genug Vorbereitungszeit innerhalb der Servicezeiten liegen.", "Bitte wählen Sie einen späteren Termin."],
    ["checkout.max_booking_date_exceeded", "Der gewählte Termin liegt weiter in der Zukunft, als gebucht werden kann.", "Bitte wählen Sie einen früheren Termin."],
    // event
    ["checkout.event_full", "Die Veranstaltung ist ausgebucht.", "Bitte wählen Sie eine andere Veranstaltung oder wenden Sie sich an den Anbieter."],
    ["checkout.event_in_past", "Die Veranstaltung hat schon stattgefunden.", "Bitte wählen Sie eine andere Veranstaltung."],
    ["checkout.event_not_found", "Die Veranstaltung ist nicht mehr vorhanden.", "Bitte wählen Sie eine andere Veranstaltung."],
    // quantity
    ["checkout.max_amount_exceeded", "Die gewünschte Anzahl ist im gewählten Zeitraum nicht mehr verfügbar.", "Bitte wählen Sie eine kleinere Anzahl oder einen anderen Zeitraum."],
    // additional fields
    ["checkout.custom_fields_invalid", "Einige Angaben in den Zusatzfeldern fehlen oder sind ungültig.", "Bitte prüfen und korrigieren Sie Ihre Angaben in den Zusatzfeldern."],
    // file
    ["checkout.customer_upload_required", "Für diese Buchung fehlen verlangte Nachweise.", "Bitte fügen Sie die Nachweise hinzu und senden Sie die Buchung erneut."],
    ["checkout.customer_upload_refused", "Ein Nachweis wurde nicht angenommen. Es wurde nichts gebucht.", "Bitte ersetzen Sie die Datei und senden Sie die Buchung erneut."],
    // sign-in and permission
    ["checkout.login_required", "Für diese Buchung ist eine Anmeldung erforderlich.", "Bitte melden Sie sich an und buchen Sie danach erneut."],
    ["checkout.permission_denied", "Sie haben keine Berechtigung, dieses Angebot zu buchen.", "Wenn Sie eine Freigabe brauchen, wenden Sie sich bitte an den Anbieter."],
    // invoice
    ["checkout.invoice_payment_not_permitted", "Zahlung auf Rechnung ist für Ihr Konto nicht freigeschaltet.", "Bitte wählen Sie eine andere Zahlungsart oder wenden Sie sich an den Anbieter."],
    // group booking
    ["checkout.group_booking_disabled", "Serienbuchungen sind für dieses Angebot nicht erlaubt.", "Bitte buchen Sie die Termine einzeln."],
    ["checkout.group_booking_role_required", "Serienbuchungen sind nur mit einer bestimmten Berechtigung möglich.", "Bitte buchen Sie die Termine einzeln oder wenden Sie sich an den Anbieter."],
    // lockers
    ["checkout.compartments_unavailable", "Zeitraum gerade ausgebucht.", "Bitte wählen Sie einen anderen Zeitraum."],
  ];

  it.each(cases)("%s", (reason, cause, action) => {
    expect(message({ reason, checkType: null, params: {} })).toEqual({
      code: reason,
      params: {},
      cause,
      action,
      actionKey: `${reason}.action`,
      provider: { base: "den Anbieter", details: [], text: "den Anbieter" },
      bookingIds: [],
      contactProvider: false,
      text: `${cause} ${action}`,
    });
  });

  it("names the refusal of an address on the blacklist with the action to write", () => {
    const { cause, action } = message({
      reason: "checkout.address_blacklisted",
      params: { mailAddress: "betrieb@example.test" },
    });

    expect(cause).toBe("Mit dieser Adresse ist keine Buchung möglich.");
    expect(action).toBe("Bei Fragen wenden Sie sich per Mail an betrieb@example.test.");
  });

  it("fills in the params of the refusal", () => {
    expect(
      message({
        reason: "checkout.max_amount_per_booking_exceeded",
        params: { maxAmountPerBooking: 3 },
      }).text,
    ).toBe(
      "Von diesem Angebot können höchstens 3 Stück je Buchung gebucht werden. Bitte verringern Sie die Anzahl.",
    );
  });

  it("gives invalid additional fields a text of their own, not the general one", () => {
    const { text } = message({
      reason: "checkout.custom_fields_invalid",
      params: { errors: [{ field: "f1" }] },
    });

    expect(text).not.toBe(message(null).text);
    expect(text).toContain("Zusatzfeldern");
  });

  it.each(["de", "en"])("speaks %s", (locale) => {
    const { cause, action } = message(
      { reason: "checkout.duration_too_long" },
      locale,
    );

    expect(cause).toBe(
      {
        de: "Die gewählte Dauer ist länger als die Höchstdauer.",
        en: "The selected duration is longer than the maximum duration.",
      }[locale],
    );
    expect(action).toBe(
      {
        de: "Bitte wählen Sie einen kürzeren Zeitraum.",
        en: "Please choose a shorter period.",
      }[locale],
    );
  });
});

describe("the general message", () => {
  const check =
    "Bei der Validierung ist ein unbekannter Fehler aufgetreten. Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter.";
  const complete =
    "Die Buchung konnte wegen eines unerwarteten Fehlers nicht abgeschlossen werden. Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter.";

  it("is the message of an answer without a code", () => {
    expect(message({ success: false })).toEqual({
      code: null,
      params: {},
      cause: "Bei der Validierung ist ein unbekannter Fehler aufgetreten.",
      action:
        "Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter.",
      actionKey: "checkout.unknown_error.action",
      provider: { base: "den Anbieter", details: [], text: "den Anbieter" },
      bookingIds: [],
      contactProvider: true,
      text: check,
    });
    expect(message(null).text).toBe(check);
    expect(message(failure(502, undefined)).text).toBe(check);
  });

  it("is the message of a code without a text, which it keeps", () => {
    expect(message({ reason: "checkout.not_yet_known" })).toMatchObject({
      code: "checkout.not_yet_known",
      text: check,
    });
  });

  it("names the completion where the booking was to be completed", () => {
    expect(message(null, "de", { stage: "complete" }).text).toBe(complete);
    expect(message(failure(500, { code: "internal_error" }), "de", { stage: "complete" }).text).toBe(
      complete,
    );
  });

  it("does not hide the code of a completion behind the general message", () => {
    expect(
      message(
        failure(409, {
          success: false,
          error: { reason: "checkout.invoice_payment_not_permitted" },
        }),
        "de",
        { stage: "complete" },
      ).cause,
    ).toBe("Zahlung auf Rechnung ist für Ihr Konto nicht freigeschaltet.");
  });
});

describe("checkoutRefusalOf", () => {
  it("reads the code from each form the checkout gets it in", () => {
    const code = "checkout.event_full";
    const params = { remaining: 0 };

    expect(checkoutRefusalOf({ reason: code, params })).toEqual({ code, params });
    expect(checkoutRefusalOf({ success: false, error: { reason: code, params } })).toEqual({
      code,
      params,
    });
    expect(
      checkoutRefusalOf(failure(409, { success: false, error: { reason: code, params } })),
    ).toEqual({ code, params });
    expect(checkoutRefusalOf({ code: "event_full" }).code).toBe(code);
    expect(
      checkoutRefusalOf({ error: "checkout.address_blacklisted", params: { mailAddress: "" } })
        .code,
    ).toBe("checkout.address_blacklisted");
  });

  it("maps a lead time behind a generic reason by its check", () => {
    expect(
      checkoutRefusalOf({ reason: "checkout.unknown", checkType: "insufficient-lead-time" })
        .code,
    ).toBe("checkout.insufficient_lead_time");
  });

  it("names an offer the backend no longer delivers", () => {
    expect(checkoutRefusalOf(failure(404, undefined)).code).toBe(
      "checkout.bookable_not_found",
    );
  });

  it("has no code without one", () => {
    expect(checkoutRefusalOf(null)).toEqual({ code: null, params: {} });
    expect(checkoutRefusalOf({ reason: "checkout.unknown_error" }).code).toBeNull();
    expect(checkoutRefusalOf(failure(502, undefined)).code).toBeNull();
  });
});

// The page keeps the refusal of each date of a series as
// `{ valid: false, reason, params }` and shows its message beside the date.
describe("a group booking with two refused dates", () => {
  it("names each date with the message of its own code", () => {
    const statuses = {
      "2026-12-08T10:00": { valid: false, reason: "checkout.outside_opening_hours", params: {} },
      "2026-12-15T10:00": { valid: false, reason: "checkout.bookable_unavailable", params: {} },
    };

    const [first, second] = Object.values(statuses).map(
      (status) => message(status).text,
    );

    expect(first).toBe(
      "Der gewählte Zeitraum liegt außerhalb der Öffnungszeiten. Bitte wählen Sie einen Zeitraum innerhalb der Öffnungszeiten.",
    );
    expect(second).toBe(
      "Dieses Angebot ist im gewählten Zeitraum nicht verfügbar. Bitte wählen Sie einen anderen Zeitraum.",
    );
  });
});

describe("the message above the dates of a series", () => {
  const refused = (reason, params = {}) => ({ reason, params });

  it("names the cause of its refused dates where they share one", () => {
    const refusal = seriesRefusalOf(
      [
        refused("checkout.duration_too_long", { maxMinutes: 60 }),
        refused("checkout.duration_too_long", { maxMinutes: 60 }),
      ],
      4,
    );

    expect(refusal).toEqual({
      reason: "checkout.duration_too_long",
      params: { maxMinutes: 60 },
    });
    expect(message(refusal).cause).not.toBe(message({}).cause);
  });

  it("keeps the cause when the refused dates change to another one", () => {
    const refusal = seriesRefusalOf(
      [refused("checkout.outside_opening_hours")],
      1,
    );

    expect(message(refusal).text).toBe(
      "Der gewählte Zeitraum liegt außerhalb der Öffnungszeiten. Bitte wählen Sie einen Zeitraum innerhalb der Öffnungszeiten.",
    );
  });

  it("counts the refused dates where their causes differ", () => {
    const refusal = seriesRefusalOf(
      [
        refused("checkout.outside_opening_hours"),
        refused("checkout.bookable_unavailable"),
      ],
      5,
    );

    expect(message(refusal).text).toBe(
      "Nicht buchbar sind 2 von 5 Terminen der Serie, aus unterschiedlichen Gründen. Die Gründe stehen bei den einzelnen Terminen. Bitte passen Sie Zeitraum oder Intervall an.",
    );
    expect(message(refusal, "en").text).toBe(
      "2 of 5 dates in the series cannot be booked, for different reasons. The reasons are shown next to each date. Please adjust the time or the recurrence.",
    );
  });

  it("counts the refused dates where one of them names no code", () => {
    expect(
      seriesRefusalOf([refused("checkout.unknown_error")], 3),
    ).toEqual({
      reason: "checkout.group_booking_partial_failure",
      params: { invalidCount: 1, totalCount: 3 },
    });
  });

  it("is null without a refused date", () => {
    expect(seriesRefusalOf([], 3)).toBeNull();
  });
});

describe("the code of a failure without a reason", () => {
  const options = { fallback: "checkout.bookable_unavailable" };
  const unavailable =
    "Dieses Angebot ist im gewählten Zeitraum nicht verfügbar. Bitte wählen Sie einen anderen Zeitraum.";

  it("stands in where the failure names no reason", () => {
    expect(message(undefined, "de", options).text).toBe(unavailable);
    expect(message({ params: {} }, "de", options).text).toBe(unavailable);
  });

  it("gives way to the reason the failure names", () => {
    expect(
      message({ reason: "checkout.outside_opening_hours" }, "de", options).code,
    ).toBe("checkout.outside_opening_hours");
  });

  it("keeps the general message of a reason without a code", () => {
    expect(
      message({ reason: "checkout.unknown_error" }, "de", options).text,
    ).toBe(message({}).text);
  });
});

describe("labelled", () => {
  it("puts the name before the text", () => {
    expect(labelled(" Raum 1 ", "Ausgebucht.")).toBe("Raum 1: Ausgebucht.");
  });

  it("is the text alone without a name", () => {
    expect(labelled(undefined, "Ausgebucht.")).toBe("Ausgebucht.");
    expect(labelled("  ", "Ausgebucht.")).toBe("Ausgebucht.");
  });
});

describe("the provider's contact at a technical failure", () => {
  it.each([
    "checkout.unknown",
    "checkout.payment_failed",
    "checkout.payment_provider_unavailable",
  ])("is asked for at %s", (reason) => {
    expect(
      message({ success: false, checkoutId: "c0ffee-42", error: { reason } })
        .contactProvider,
    ).toBe(true);
  });

  it("is asked for at the general message of a completion", () => {
    expect(
      message(failure(500, { success: false }), "de", { stage: "complete" })
        .contactProvider,
    ).toBe(true);
  });

  it("is not asked for at a refusal of the booker's own choice", () => {
    expect(
      message({ reason: "checkout.duration_too_long" }).contactProvider,
    ).toBe(false);
  });

  it("names no error id in the text, even where the answer has one", () => {
    const { text } = message({
      success: false,
      checkoutId: "c0ffee-42",
      error: { reason: "checkout.unknown" },
    });

    expect(text).not.toContain("c0ffee-42");
    expect(text).not.toContain("Fehler-Kennung");
  });
});

describe("providerContactOf", () => {
  it("is the tenant's general contact, trimmed", () => {
    expect(
      providerContactOf({
        name: " Testmandant ",
        contactName: "Marvin Anders",
        phone: "04641 / 78 58",
        mail: "info@example.test ",
        website: "example.test",
      }),
    ).toEqual({
      name: "Testmandant",
      contactName: "Marvin Anders",
      phone: "04641 / 78 58",
      mail: "info@example.test",
    });
  });

  it("needs a phone or a mail to ask", () => {
    expect(providerContactOf({ name: "Testmandant", phone: "0123" })).toMatchObject({
      phone: "0123",
      mail: "",
    });
    expect(
      providerContactOf({ name: "Testmandant", contactName: "Marvin Anders" }),
    ).toBeNull();
    expect(providerContactOf(null)).toBeNull();
  });
});

describe("the provider's contact in the sentence of the action", () => {
  const contact = providerContactOf({
    name: "Testmandant",
    contactName: "Marvin Anders",
    phone: "04641 / 78 58",
    mail: "info@example.test",
  });
  const withContact = (failure, locale = "de") =>
    message(failure, locale, { stage: "complete", contact });

  it("follows the provider in the general message", () => {
    expect(withContact({ reason: "checkout.unknown" }).text).toBe(
      "Die Buchung konnte nicht geprüft werden. Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58, info@example.test).",
    );
    expect(withContact(null).action).toBe(
      "Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58, info@example.test).",
    );
  });

  it("follows the provider where a payment could not start", () => {
    expect(
      withContact({ reason: "checkout.payment_provider_unavailable" }).action,
    ).toBe(
      "Bitte wählen Sie eine andere Zahlungsart oder versuchen Sie es später erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58, info@example.test).",
    );
  });

  it("follows the provider of a booking whose payment is open", () => {
    expect(
      withContact({
        reason: "checkout.payment_failed",
        params: { bookingId: "B-1001" },
      }).action,
    ).toBe(
      "Bitte buchen Sie nicht erneut, sondern wenden Sie sich an den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58, info@example.test), um die Zahlung zu klären.",
    );
  });

  it("speaks English", () => {
    expect(withContact({ reason: "checkout.unknown" }, "en").action).toBe(
      "Please try again. If the problem persists, contact the provider Testmandant (contact person: Marvin Anders, 04641 / 78 58, info@example.test).",
    );
  });

  it("is the provider alone without a contact", () => {
    expect(message({ reason: "checkout.unknown" }).action).toBe(
      "Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an den Anbieter.",
    );
  });

  it("leaves out what the provider does not name", () => {
    const { t } = i18nOf("de");

    expect(
      providerPhraseOf(
        providerContactOf({ mail: "info@example.test" }),
        t,
      ).text,
    ).toBe("den Anbieter (info@example.test)");
    expect(
      providerPhraseOf(
        providerContactOf({ name: "Testmandant", phone: "0123" }),
        t,
      ).text,
    ).toBe("den Anbieter Testmandant (0123)");
  });

  it("links phone and mail in its parts", () => {
    const { t } = i18nOf("de");

    expect(providerPhraseOf(contact, t).details).toEqual([
      { text: "Ansprechperson: Marvin Anders", href: null },
      { text: "04641 / 78 58", href: "tel:046417858" },
      { text: "info@example.test", href: "mailto:info@example.test" },
    ]);
  });
});

describe("telHrefOf", () => {
  it("dials the digits of a written number", () => {
    expect(telHrefOf("04641 / 78 58")).toBe("tel:046417858");
    expect(telHrefOf("+49 (0) 4641-78 58")).toBe("tel:+4946417858");
  });
});

describe("a payment that could not start after the booking", () => {
  const checkoutId = "c0ffee-42";

  it("names the booking number, the open payment and the provider", () => {
    const result = message(
      {
        success: false,
        checkoutId,
        error: {
          reason: "checkout.payment_provider_unavailable",
          params: { bookingId: "B-1001" },
        },
      },
      "de",
      { stage: "complete" },
    );

    expect(result).toMatchObject({
      code: "checkout.payment_provider_unavailable",
      bookingIds: ["B-1001"],
      contactProvider: true,
      cause:
        "Ihre Buchung B-1001 ist angelegt, die Zahlung ist aber nicht abgeschlossen.",
      action:
        "Bitte buchen Sie nicht erneut, sondern wenden Sie sich an den Anbieter, um die Zahlung zu klären.",
    });
  });

  it("names the booking number of a locker that could not be reserved", () => {
    const { cause, bookingIds } = message({
      reason: "checkout.locker_unavailable",
      params: { bookingId: "B-1002" },
    });

    expect(bookingIds).toEqual(["B-1002"]);
    expect(cause).toContain("B-1002");
  });

  it("names each booking of a series", () => {
    expect(
      message(
        {
          reason: "checkout.payment_failed",
          params: { bookingIds: ["B-1", "B-2"] },
        },
        "en",
      ).cause,
    ).toBe(
      "Your bookings B-1, B-2 have been created, but the payment is not complete.",
    );
  });

  it("keeps the code's own text without a booking", () => {
    expect(
      message({ reason: "checkout.payment_provider_unavailable", params: {} })
        .cause,
    ).toBe("Die gewählte Zahlungsart ist derzeit nicht verfügbar.");
  });

  it("names no booking for another code", () => {
    expect(
      message({
        reason: "checkout.event_full",
        params: { bookingId: "B-1" },
      }).bookingIds,
    ).toEqual([]);
  });
});

describe("bookingIdsOf", () => {
  it("reads one booking or the bookings of a series", () => {
    expect(bookingIdsOf({ bookingId: " B-1 " })).toEqual(["B-1"]);
    expect(bookingIdsOf({ bookingIds: ["B-1", "", null, "B-2"] })).toEqual([
      "B-1",
      "B-2",
    ]);
    expect(bookingIdsOf({})).toEqual([]);
    expect(bookingIdsOf(undefined)).toEqual([]);
  });
});

describe("a refusal of the duration names the limit", () => {
  const short = (params) => ({ reason: "checkout.duration_too_short", params });
  const long = (params) => ({ reason: "checkout.duration_too_long", params });

  it("names the minimum and the maximum duration of the offer", () => {
    expect(message(short({ minBookingDuration: 1 })).text).toBe(
      "Die gewählte Dauer ist kürzer als die Mindestdauer von 1 Stunde. Bitte wählen Sie einen längeren Zeitraum.",
    );
    expect(message(long({ maxBookingDuration: 4 })).text).toBe(
      "Die gewählte Dauer ist länger als die Höchstdauer von 4 Stunden. Bitte wählen Sie einen kürzeren Zeitraum.",
    );
  });

  it("says hours and minutes", () => {
    expect(message(long({ maxBookingDuration: 1.5 })).cause).toBe(
      "Die gewählte Dauer ist länger als die Höchstdauer von 1 Stunde 30 Minuten.",
    );
    expect(message(short({ minBookingDuration: 0.25 })).cause).toBe(
      "Die gewählte Dauer ist kürzer als die Mindestdauer von 15 Minuten.",
    );
    expect(message(long({ maxBookingDuration: 2.5 }), "en").cause).toBe(
      "The selected duration is longer than the maximum duration of 2 hours 30 minutes.",
    );
  });

  it("prefers the limit the backend names, in minutes", () => {
    expect(
      message(short({ minDurationMinutes: 90, minBookingDuration: 1 })).cause,
    ).toBe("Die gewählte Dauer ist kürzer als die Mindestdauer von 1 Stunde 30 Minuten.");
  });

  it("keeps the text without a limit where it knows none", () => {
    expect(message(short({})).cause).toBe(
      "Die gewählte Dauer ist kürzer als die Mindestdauer.",
    );
    expect(message(long({ minBookingDuration: 1 })).cause).toBe(
      "Die gewählte Dauer ist länger als die Höchstdauer.",
    );
  });
});

describe("durationLimitsOf", () => {
  it("is the strictest limit of the offers together", () => {
    expect(
      durationLimitsOf(
        { minBookingDuration: 1, maxBookingDuration: 4 },
        { minBookingDuration: 2, maxBookingDuration: 6 },
        { maxBookingDuration: 3 },
      ),
    ).toEqual({ minBookingDuration: 2, maxBookingDuration: 3 });
  });

  it("leaves out a limit no offer sets", () => {
    expect(
      durationLimitsOf({ minBookingDuration: 0, maxBookingDuration: null }, undefined),
    ).toEqual({});
  });
});

describe("a period whose end is not after its start", () => {
  it("says so and what to do, in German and English", () => {
    const refusal = { reason: "checkout.end_before_start" };

    expect(message(refusal).text).toBe(
      "Die gewählte Endzeit liegt nicht nach der Startzeit. Bitte wählen Sie eine Endzeit nach der Startzeit.",
    );
    expect(message(refusal, "en").text).toBe(
      "The selected end time is not after the start time. Please choose an end time after the start time.",
    );
  });
});
