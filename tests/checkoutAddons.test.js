import { describe, expect, it } from "vitest";

import { loadCheckoutAddons } from "~/utils/checkoutAddons.js";

function notFound() {
  return Object.assign(new Error("Not found"), { statusCode: 404 });
}

function stubFetch(answers) {
  const calls = [];
  const fetchAddon = async (id) => {
    calls.push(id);
    const answer = answers[id];
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { fetchAddon, calls };
}

const B = { id: "B", name: "Flutlicht" };
const C = { id: "C", name: "Umkleide" };

const leadWith = (checkoutBookableIds) => ({ id: "A", checkoutBookableIds });

describe("loading the add-ons of a checkout", () => {
  it("leaves out an optional add-on the backend no longer has", async () => {
    const { fetchAddon } = stubFetch({ B: notFound(), C });

    const { offered } = await loadCheckoutAddons(
      leadWith([
        { bookableId: "B", mandatory: false },
        { bookableId: "C", mandatory: false },
      ]),
      fetchAddon,
    );

    expect(offered).toEqual([{ item: C, mandatory: false }]);
  });

  it("keeps every add-on in the order of checkoutBookableIds", async () => {
    const { fetchAddon, calls } = stubFetch({ B, C });

    const { offered } = await loadCheckoutAddons(
      leadWith([
        { bookableId: "B", mandatory: false },
        { bookableId: "C", mandatory: true },
      ]),
      fetchAddon,
    );

    expect(offered).toEqual([
      { item: B, mandatory: false },
      { item: C, mandatory: true },
    ]);
    expect(calls).toEqual(["B", "C"]);
  });

  it("returns an empty list without add-ons", async () => {
    const { fetchAddon, calls } = stubFetch({});

    for (const lead of [undefined, null, leadWith(null), leadWith([])]) {
      expect(await loadCheckoutAddons(lead, fetchAddon)).toEqual({
        offered: [],
        required: [],
      });
    }
    expect(calls).toEqual([]);
  });

  it("fails with the 404 when a mandatory add-on is missing", async () => {
    const missing = notFound();
    const { fetchAddon } = stubFetch({ B: missing });

    await expect(
      loadCheckoutAddons(
        leadWith([{ bookableId: "B", mandatory: true }]),
        fetchAddon,
      ),
    ).rejects.toBe(missing);
  });

  it("fails with any other error, also for an optional add-on", async () => {
    const serverError = Object.assign(new Error("Server error"), {
      statusCode: 500,
    });
    const networkError = new TypeError("fetch failed");

    await expect(
      loadCheckoutAddons(
        leadWith([{ bookableId: "B", mandatory: false }]),
        stubFetch({ B: serverError }).fetchAddon,
      ),
    ).rejects.toBe(serverError);
    await expect(
      loadCheckoutAddons(
        leadWith([{ bookableId: "B", mandatory: false }]),
        stubFetch({ B: networkError }).fetchAddon,
      ),
    ).rejects.toBe(networkError);
  });

  describe("with mandatory add-ons of their own", () => {
    const drinks = {
      id: "drinks",
      checkoutBookableIds: [
        { bookableId: "A", mandatory: true },
        { bookableId: "glasses", mandatory: true },
        { bookableId: "ice", mandatory: false },
      ],
    };
    const glasses = {
      id: "glasses",
      checkoutBookableIds: [{ bookableId: "drinks", mandatory: true }],
    };
    const lead = (mandatory) =>
      leadWith([
        { bookableId: "drinks", mandatory },
        { bookableId: "B", mandatory: false },
      ]);

    it("loads the required ones the lead does not offer, each once", async () => {
      const { fetchAddon, calls } = stubFetch({ drinks, glasses, B });

      expect(await loadCheckoutAddons(lead(false), fetchAddon)).toEqual({
        offered: [
          { item: drinks, mandatory: false },
          { item: B, mandatory: false },
        ],
        required: [glasses],
      });
      expect(calls.sort()).toEqual(["B", "drinks", "glasses"]);
    });

    it("leaves out an optional one whose mandatory add-on is missing", async () => {
      const { fetchAddon } = stubFetch({ drinks, glasses: notFound(), B });

      expect(await loadCheckoutAddons(lead(false), fetchAddon)).toEqual({
        offered: [{ item: B, mandatory: false }],
        required: [],
      });
    });

    it("fails where a mandatory one misses its mandatory add-on", async () => {
      const missing = notFound();
      const { fetchAddon } = stubFetch({ drinks, glasses: missing, B });

      await expect(loadCheckoutAddons(lead(true), fetchAddon)).rejects.toBe(
        missing,
      );
    });
  });
});
