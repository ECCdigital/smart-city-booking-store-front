import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in routes and the backend's limits per IP
// (ECCdigital/tickets#1511): the backend counts them against the visitor, so
// each route names the visitor's address. The routes run on real h3; Nitro's
// auto-imports are stubbed with it, and $fetch stands in for the backend.
const ORIGIN = "https://booking.example.com";
const VISITOR = "203.0.113.7";

const backend = vi.fn();

vi.stubGlobal("useRuntimeConfig", () => ({
  apiBaseUrl: "http://backend/api",
  userBaseUrl: ORIGIN,
  public: { adminBaseUrl: "" },
}));
vi.stubGlobal("$fetch", backend);
for (const name of [
  "defineEventHandler",
  "readBody",
  "getRequestHeader",
  "setResponseHeader",
  "createError",
  "setCookie",
] as const) {
  vi.stubGlobal(name, h3[name]);
}

const { default: login } = await import("~~/server/api/auth/login.post");
const { default: cardSignin } = await import(
  "~~/server/api/auth/card/signin.post"
);
const { default: cardSignup } = await import(
  "~~/server/api/auth/card/signup.post"
);
const { default: forgotPassword } = await import(
  "~~/server/api/auth/forgot-password.post"
);

const app = h3
  .createApp()
  .use("/api/auth/login", login)
  .use("/api/auth/card/signin", cardSignin)
  .use("/api/auth/card/signup", cardSignup)
  .use("/api/auth/forgot-password", forgotPassword);
const handle = h3.toWebHandler(app);

function post(path: string, body: unknown) {
  return handle(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": VISITOR,
      },
      body: JSON.stringify(body),
    }),
  );
}

const CREDENTIALS = { id: "erika@example.test", password: "secret-1" };
const CARD = { appId: "library-card", publicId: "4711", secret: "1234" };
const CARD_SIGNUP = { ...CARD, email: "erika@example.test" };

beforeEach(() => {
  backend.mockReset();
  backend.mockResolvedValue({ accessToken: "access", refreshToken: "refresh" });
});

describe("the visitor's address", () => {
  it.each([
    ["/api/auth/login", "/auth/signin", CREDENTIALS],
    ["/api/auth/card/signin", "/auth/card/signin", CARD],
    ["/api/auth/card/signup", "/auth/card/signup", CARD_SIGNUP],
    [
      "/api/auth/forgot-password",
      "/auth/forgot-password",
      { email: "erika@example.test" },
    ],
  ])(
    "%s names it to the backend in X-Forwarded-For",
    async (path, backendPath, body) => {
      const response = await post(path, body);

      expect(response.status).toBe(200);
      expect(backend).toHaveBeenCalledTimes(1);
      const [url, options] = backend.mock.calls[0]!;
      expect(url).toBe(`http://backend/api${backendPath}`);
      expect(options.headers["X-Forwarded-For"]).toBe(VISITOR);
    },
  );
});

/** A `$fetch` the backend refused, as ofetch rejects it. */
function rejected(
  status: number,
  data: unknown,
  headers: Record<string, string> = {},
) {
  return Object.assign(new Error(`[POST] ${status}`), {
    status,
    statusCode: status,
    data,
    response: { status, headers: new Headers(headers), _data: data },
  });
}

describe("a refused card", () => {
  it.each([
    ["/api/auth/card/signin", CARD],
    ["/api/auth/card/signup", CARD_SIGNUP],
  ])("%s hands the backend's 429 on with Retry-After", async (path, body) => {
    backend.mockRejectedValue(
      rejected(429, { code: "too_many_requests" }, { "Retry-After": "120" }),
    );

    const response = await post(path, body);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("120");
    expect((await response.json()).data).toEqual({ retryAfterSeconds: 120 });
  });

  it("stays a 401 without a wait for a wrong card at the sign-in", async () => {
    backend.mockRejectedValue(
      rejected(401, { message: "Invalid card", reason: "secret_mismatch" }),
    );

    const response = await post("/api/auth/card/signin", CARD);

    expect(response.status).toBe(401);
    expect(response.headers.get("retry-after")).toBeNull();
  });
});
