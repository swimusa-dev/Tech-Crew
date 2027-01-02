import type { PoolClient, QueryResult, QueryResultRow } from "pg";

/**
 * The part of a Postgres pool the desk uses. Both a plain pg Pool and
 * AppKit's Lakebase pool fit it, so nothing else depends on AppKit.
 */
export interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query<T extends QueryResultRow = any>(text: string, values?: unknown[]): Promise<QueryResult<T>>;
  connect(): Promise<PoolClient>;
}
export type Queryable = Pick<Db, "query">;
