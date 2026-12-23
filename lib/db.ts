import { createClient, type Client, type InValue } from "@libsql/client";

let client: Client | null = null;
const db = () =>
  (client ??= createClient({
    url: process.env.DATABASE_URL || "file:studio-hours.db",
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  }));

export type Statement = { sql: string; params?: InValue[] };

/** More than one statement runs as a single transaction. Returns rows changed per statement. */
export async function run(statements: Statement[]) {
  const results = await db().batch(statements.map(({ sql, params }) => ({ sql, args: params ?? [] })), "write");
  return results.map((result) => result.rowsAffected);
}

export async function rows<T>(sql: string, params: InValue[] = []) {
  const result = await db().execute({ sql, args: params });
  // Plain objects, so they can be passed to client components and serialised.
  return result.rows.map((row) => Object.fromEntries(result.columns.map((column) => [column, row[column]]))) as T[];
}
