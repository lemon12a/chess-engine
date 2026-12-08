import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import * as authSchema from "../auth-schema";

// Hot-reload nạp lại module nhiều lần: giữ một kết nối duy nhất trên globalThis.
const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
};
const queryClient = globalForDb.pgClient ?? postgres(process.env.DATABASE_URL!);
if (process.env.NODE_ENV !== "production") globalForDb.pgClient = queryClient;

export const db = drizzle(queryClient, {
  schema: { ...schema, ...authSchema },
});

export * from "./schema";
export * from "../auth-schema";
