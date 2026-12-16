import { describe, expect, it } from "vitest";

import {
  amountsAfterRemoval,
  cartLine,
  resolveCheckoutCart,
} from "~/utils/checkoutCart";

// The worked examples of ECCdigital/tickets#250; the backend books a cart by
// the same rule (`resolveCheckoutItems`).

type Addon = {
  bookableId: string;
  mandatory: boolean;
  freeAmount?: boolean;
};
type Offer = {
  id: string;
  title: string;
  amount?: number;
  maxAmountPerBooking?: number;
  checkoutBookableIds?: Addon[];
};

const synchronous = (bookableId: string): Addon => ({
  bookableId,
  mandatory: true,
});
const free = (bookableId: string): Addon => ({
  bookableId,
  mandatory: true,
  freeAmount: true,
});
const optional = (bookableId: string): Addon => ({
  bookableId,
  mandatory: false,
});

function cartOf(
  offers: Record<string, Omit<Offer, "id" | "title">>,
  chosen: [string, number?][],
  amounts: Record<string, number | undefined> = Object.fromEntries(chosen),
) {
  return resolveCheckoutCart(
    chosen.map(([id]) => id),
    amounts,
    (id) => (offers[id] ? { id, title: id, ...offers[id] } : undefined),
  );
}

const amountsOf = (cart: ReturnType<typeof cartOf>) =>
  Object.fromEntries(cart.map(({ id, amount }) => [id, amount]));
const positionOf = (cart: ReturnType<typeof cartOf>, id: string) =>
  cart.find((position) => position.id === id);

describe("a freely set mandatory add-on", () => {
  const offers = {
    room: { amount: 1, checkoutBookableIds: [optional("drinks")] },
    drinks: { amount: 100, checkoutBookableIds: [free("room")] },
    video: { checkoutBookableIds: [free("room")] },
  };

  it("keeps the amount chosen", () => {
    for (const chosen of [
      [
        ["room", 1],
        ["drinks", 10],
        ["video", 1],
      ],
      [
        ["room", 1],
        ["video", 1],
        ["drinks", 10],
      ],
    ] as [string, number][][]) {
      expect(amountsOf(cartOf(offers, chosen))).toEqual({
        room: 1,
        drinks: 10,
        video: 1,
      });
    }
  });

  it("is added once and stays choosable", () => {
    const cart = cartOf(offers, [["drinks", 10]]);

    expect(amountsOf(cart)).toEqual({ drinks: 10, room: 1 });
    expect(positionOf(cart, "room")).toMatchObject({
      isRequired: true,
      follows: [],
    });
  });

  it("keeps the amount chosen for one that only came along", () => {
    const cart = cartOf(offers, [["drinks", 10]], { drinks: 10, room: 3 });

    expect(amountsOf(cart)).toEqual({ drinks: 10, room: 3 });
  });

  it("stops at its own maximum per booking", () => {
    const cart = cartOf(
      {
        room: { checkoutBookableIds: [free("chair")] },
        chair: { maxAmountPerBooking: 2 },
      },
      [["room", 3]],
    );

    expect(positionOf(cart, "chair")).toMatchObject({
      max: 2,
      maxPerBooking: 2,
    });
    expect(positionOf(cart, "room")).toMatchObject({
      max: null,
      maxPerBooking: null,
    });
  });
});

describe("a synchronous mandatory add-on", () => {
  it("has the amount of the position that requires it and is locked", () => {
    const offers = { room: { checkoutBookableIds: [synchronous("cleaning")] } };
    const cart = cartOf({ ...offers, cleaning: {} }, [
      ["room", 3],
      ["cleaning", 1],
    ]);

    expect(amountsOf(cart)).toEqual({ room: 3, cleaning: 3 });
    expect(positionOf(cart, "cleaning")?.follows).toEqual(["room"]);
    expect(positionOf(cart, "room")?.follows).toEqual([]);
  });

  it("locks the lead position an add-on requires", () => {
    const cart = cartOf(
      {
        room: { amount: 20, checkoutBookableIds: [optional("drinks")] },
        drinks: { checkoutBookableIds: [synchronous("room")] },
      },
      [
        ["room", 1],
        ["drinks", 10],
      ],
    );

    expect(amountsOf(cart)).toEqual({ room: 10, drinks: 10 });
    expect(positionOf(cart, "room")?.follows).toEqual(["drinks"]);
  });

  it("takes the largest amount and wins over a free one", () => {
    const offers = {
      room: {},
      drinks: { checkoutBookableIds: [synchronous("room")] },
      video: { checkoutBookableIds: [synchronous("room")] },
      screen: { checkoutBookableIds: [free("room")] },
    };

    expect(
      amountsOf(
        cartOf(offers, [
          ["room", 1],
          ["drinks", 10],
          ["video", 1],
          ["screen", 12],
        ]),
      ).room,
    ).toBe(10);
    expect(
      positionOf(
        cartOf(offers, [
          ["drinks", 10],
          ["video", 1],
        ]),
        "room",
      )?.follows,
    ).toEqual(["drinks", "video"]);
  });

  it("limits the position that requires it, over several steps too", () => {
    const cart = cartOf(
      {
        room: { amount: 10, checkoutBookableIds: [synchronous("cleaning")] },
        cleaning: { checkoutBookableIds: [synchronous("cart")] },
        cart: { maxAmountPerBooking: 2 },
      },
      [["room", 1]],
    );

    expect(amountsOf(cart)).toEqual({ room: 1, cleaning: 1, cart: 1 });
    expect(positionOf(cart, "room")).toMatchObject({
      max: 2,
      maxPerBooking: 2,
    });
  });

  it("limits it by its capacity, which is no maximum per booking", () => {
    const cart = cartOf(
      {
        room: { amount: 1 },
        drinks: { amount: 100, checkoutBookableIds: [synchronous("room")] },
      },
      [
        ["room", 1],
        ["drinks", 1],
      ],
    );

    expect(positionOf(cart, "drinks")).toMatchObject({
      max: 1,
      maxPerBooking: null,
    });
  });

  it("leaves the first of two that require each other choosable", () => {
    const offers = {
      room: { checkoutBookableIds: [synchronous("drinks")] },
      drinks: { checkoutBookableIds: [synchronous("room")] },
    };
    const cart = cartOf(offers, [
      ["room", 2],
      ["drinks", 7],
    ]);

    expect(amountsOf(cart)).toEqual({ room: 2, drinks: 2 });
    expect(positionOf(cart, "room")?.follows).toEqual([]);
    expect(positionOf(cart, "drinks")?.follows).toEqual(["room"]);
  });

  it("keeps it choosable where another position requires it too", () => {
    const offers = {
      room: { checkoutBookableIds: [synchronous("drinks")] },
      drinks: { checkoutBookableIds: [synchronous("room")] },
      video: { checkoutBookableIds: [synchronous("room")] },
    };
    const cart = cartOf(offers, [["room", 10], ["drinks"], ["video", 1]]);

    expect(amountsOf(cart)).toEqual({ room: 10, drinks: 10, video: 1 });
    expect(positionOf(cart, "room")?.follows).toEqual([]);
    expect(
      amountsOf(cartOf(offers, [["room", 2], ["drinks"], ["video", 5]])),
    ).toEqual({ room: 5, drinks: 5, video: 5 });
  });

  it("holds up the amount of the one it keeps choosable", () => {
    const cart = cartOf(
      {
        room: { checkoutBookableIds: [synchronous("drinks")] },
        drinks: { checkoutBookableIds: [synchronous("room")] },
        video: { checkoutBookableIds: [synchronous("room")] },
      },
      [["room", 2], ["drinks"], ["video", 5]],
    );

    expect(positionOf(cart, "room")?.minAmount).toBe(5);
    expect(positionOf(cart, "video")?.minAmount).toBe(1);
  });
});

describe("the positions of a cart", () => {
  it("are the chosen ones in their order, then the ones they require", () => {
    const cart = cartOf(
      {
        room: {
          checkoutBookableIds: [
            synchronous("cleaning"),
            optional("drinks"),
            optional("video"),
          ],
        },
        drinks: { checkoutBookableIds: [synchronous("glasses")] },
        cleaning: {},
        glasses: {},
        video: {},
      },
      [["room"], ["drinks", 4]],
    );

    expect(cart.map(({ id, isRequired }) => [id, isRequired])).toEqual([
      ["room", false],
      ["drinks", false],
      ["cleaning", true],
      ["glasses", true],
    ]);
    expect(amountsOf(cart)).toEqual({
      room: 1,
      drinks: 4,
      cleaning: 1,
      glasses: 4,
    });
  });

  it("can lose a chosen add-on that only its own add-ons require", () => {
    const offers = {
      room: { checkoutBookableIds: [optional("drinks"), optional("video")] },
      drinks: { checkoutBookableIds: [free("glasses")] },
      glasses: { checkoutBookableIds: [free("drinks")] },
      video: { checkoutBookableIds: [free("drinks")] },
    };
    const requiredIn = (chosen: [string, number?][]) =>
      cartOf(offers, chosen)
        .filter(({ isRequired }) => isRequired)
        .map(({ id }) => id);

    expect(requiredIn([["room"], ["drinks"]])).toEqual(["glasses"]);
    expect(requiredIn([["room"], ["drinks"], ["video"]])).toEqual([
      "drinks",
      "glasses",
    ]);
  });

  it("leave out an offer that is not loaded", () => {
    expect(
      cartOf({ room: { checkoutBookableIds: [synchronous("gone")] } }, [
        ["room", 1],
        ["old", 1],
      ]).map(({ id }) => id),
    ).toEqual(["room"]);
  });
});

describe("the amounts chosen", () => {
  it("start anew for an add-on taken out and what only came along", () => {
    const offers = {
      room: { checkoutBookableIds: [optional("drinks"), optional("video")] },
      drinks: { checkoutBookableIds: [free("glasses")] },
      glasses: {},
      video: {},
    };
    const amounts = { room: 2, drinks: 3, glasses: 4, video: 5 };
    const cart = cartOf(offers, [["room"], ["video"]], amounts);

    expect(amountsAfterRemoval(amounts, ["drinks"], cart)).toEqual({
      room: 2,
      video: 5,
    });
  });

  it("start anew for an add-on that another brings along", () => {
    const offers = {
      room: { checkoutBookableIds: [free("chair")] },
      chair: {},
    };
    const amounts = { room: 2, chair: 4 };

    expect(
      amountsAfterRemoval(amounts, ["chair"], cartOf(offers, [["room", 2]])),
    ).toEqual({ room: 2 });
  });
});

describe("the one line of a series", () => {
  it("names the amount of every position booked more than once", () => {
    expect(
      cartLine([
        { title: "Raum", amount: 10 },
        { title: "Getränke", amount: 10 },
        { title: "Video", amount: 1 },
      ]),
    ).toBe("10 × Raum + 10 × Getränke, Video");
  });

  it("is the title alone for one position booked once", () => {
    expect(cartLine([{ title: "Raum", amount: 1 }])).toBe("Raum");
  });
});
