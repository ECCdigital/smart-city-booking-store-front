// A checkout through the built server (ECCdigital/tickets#1456): the checkout
// page renders on the server, then the BFF completes one checkout and passes
// on the API's refusal of another. The server writes none of the contact data
// either carries, not the checkout's body, not the booking the API answers,
// not the refusal's body.
import { BOOKABLE, TENANT } from "./backend-stub.js";

const CONTACT = {
  name: "Erika Mustermann",
  mail: "erika.mustermann@example.org",
  phone: "+49 170 1234567",
  street: "Musterweg 1",
  zipCode: "24392",
  location: "Süderbrarup",
};

const UNAVAILABLE = "00000000-0000-4000-8000-0000000000b9";

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/** The API's checkout: a booking with the contact data, or a refusal echoing them. */
function checkout(body) {
  const bookableId = body?.bookableItems?.[0]?.bookableId;
  if (bookableId === BOOKABLE) {
    return {
      status: 200,
      body: { id: "booking-smoke", tenantId: TENANT, bookableItems: body.bookableItems, ...body },
    };
  }
  return {
    status: 409,
    body: {
      success: false,
      code: "checkout.bookable_unavailable",
      message: `Not available for ${body?.mail}`,
      booking: body,
    },
  };
}

/**
 * What is wrong with the log of a checkout, one line per problem.
 *
 * @param {string} base - The storefront's address.
 * @param {{ routes: Record<string, unknown> }} backend - The backend stand-in.
 * @param {() => string} output - Everything the server wrote so far, stdout and stderr.
 * @returns {Promise<string[]>}
 */
export async function checkoutProblems(base, backend, output) {
  const problems = [];
  const report = (name, problem) => {
    console.log(`${problem ? "FAIL" : "ok  "} checkout: ${name}`);
    if (problem) problems.push(`checkout, ${name}: ${problem}`);
  };
  backend.routes[`POST /api/v2/${TENANT}/checkout`] = checkout;
  const complete = (bookableId) =>
    fetch(`${base}/api/checkout/complete`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({
        tenantID: TENANT,
        bookableItems: [{ bookableId, amount: 1 }],
        ...CONTACT,
      }),
    });

  const page = await fetch(`${base}/checkout/${BOOKABLE}?tenantID=${TENANT}`, {
    headers: { accept: "text/html" },
  });
  await page.text();
  report("the page renders on the server", page.status !== 200 && `answered ${page.status}`);

  const done = await complete(BOOKABLE);
  const booking = await done.json().catch(() => null);
  report(
    "the BFF completes a checkout",
    (done.status !== 200 || booking?.id !== "booking-smoke") && `answered ${done.status}`,
  );

  const refused = await complete(UNAVAILABLE);
  await refused.text();
  report("the BFF passes on a refusal", refused.status !== 409 && `answered ${refused.status}`);

  await settle();
  const text = output();
  const leaked = Object.entries(CONTACT)
    .filter(([, value]) => text.includes(value))
    .map(([field]) => field);
  report("no contact data in the server's output", leaked.length > 0 && leaked.join(", "));

  return problems;
}
