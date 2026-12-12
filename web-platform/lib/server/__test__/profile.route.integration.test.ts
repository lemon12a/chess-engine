import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { transferGuestData } from "../guest";

vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-1234");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

vi.mock("@/db/client", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const schema = await import("@/db/schema");
  const authSchema = await import("@/auth-schema");
  const db = drizzle(new PGlite(), { schema: { ...schema, ...authSchema } });
  await migrate(db, { migrationsFolder: "db/migrations" });
  return { db, ...schema, ...authSchema };
});

import { auth } from "@/lib/auth";
import { db, user } from "@/db/client";
import { PATCH as profilePatch } from "@/app/api/profile/route";
import { GET as meGet } from "@/app/api/me/route";

const ORIGIN = "http://localhost:3000";

async function signInAsGuest(): Promise<string> {
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-in/anonymous`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: "{}",
    }),
  );
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

const call = (cookie: string, method: string, path: string, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
const patch = (cookie: string, body: unknown) =>
  profilePatch(call(cookie, "PATCH", "/api/profile", body));
const me = async (cookie: string) =>
  (await meGet(call(cookie, "GET", "/api/me"))).json();

describe("PATCH /api/profile", () => {
  it("requires a session", async () => {
    expect((await patch("", { name: "Cool Rook" })).status).toBe(401);
  });

  it("lets a guest rename and pick a preset avatar", async () => {
    const cookie = await signInAsGuest();
    const response = await patch(cookie, {
      name: "  Cool   Rook ",
      image: "piece:bN:2",
    });
    expect(response.status).toBe(200);
    expect((await response.json()).user).toMatchObject({
      name: "Cool Rook",
      image: "piece:bN:2",
    });

    const info = await me(cookie);
    expect(info.user.name).toBe("Cool Rook");
    const [row] = await db.select().from(user).where(eq(user.id, info.user.id));
    expect(row.image).toBe("piece:bN:2");
  });

  it("rejects invalid input and changes nothing", async () => {
    const cookie = await signInAsGuest();
    const before = await me(cookie);
    for (const body of [
      { name: "Guest 1234" },
      { name: 5 },
      { image: "https://evil.example/x.png" },
      { image: "piece:wK:99" },
      {},
    ]) {
      const response = await patch(cookie, body);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("bad_request");
    }
    expect((await me(cookie)).user.name).toBe(before.user.name);
  });

  it("resets to the default avatar with image: null", async () => {
    const cookie = await signInAsGuest();
    await patch(cookie, { image: "piece:wK:1" });
    const response = await patch(cookie, { image: null });
    expect(response.status).toBe(200);
    expect((await response.json()).user.image).toBeNull();
  });
});

describe("guest sign-up", () => {
  const insertUser = async (
    id: string,
    image: string | null,
    isAnonymous = false,
  ) => {
    await db
      .insert(user)
      .values({ id, name: id, email: `${id}@test.local`, image, isAnonymous });
  };

  it("copies the guest avatar to a fresh account", async () => {
    await insertUser("guest-a", "piece:bN:2", true);
    await insertUser("member-a", null);
    await transferGuestData("guest-a", "member-a");
    const [row] = await db.select().from(user).where(eq(user.id, "member-a"));
    expect(row.image).toBe("piece:bN:2");
  });

  it("keeps an avatar the account already has", async () => {
    await insertUser("guest-b", "piece:bN:2", true);
    await insertUser("member-b", "piece:wK:0");
    await transferGuestData("guest-b", "member-b");
    const [row] = await db.select().from(user).where(eq(user.id, "member-b"));
    expect(row.image).toBe("piece:wK:0");
  });
});

describe("built-in better-auth update endpoint", () => {
  const update = (cookie: string, body: unknown) =>
    auth.handler(
      new Request(`${ORIGIN}/api/auth/update-user`, {
        method: "POST",
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it("rejects invalid values and accepts valid ones", async () => {
    const cookie = await signInAsGuest();
    const before = await me(cookie);
    expect((await update(cookie, { name: "Guest 1234" })).ok).toBe(false);
    expect(
      (await update(cookie, { image: "https://evil.example/x.png" })).ok,
    ).toBe(false);
    expect((await me(cookie)).user.name).toBe(before.user.name);

    expect(
      (await update(cookie, { name: "Cool Rook", image: "piece:wK:1" })).status,
    ).toBe(200);
    expect((await me(cookie)).user.name).toBe("Cool Rook");
  });
});
