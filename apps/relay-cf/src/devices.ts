import { Devices } from "@veynode/relay";

export const devicesIn = (db: D1Database): Devices => {
  const prepare = (sql: string, values: (string | number | null)[]) => db.prepare(sql).bind(...values);
  return new Devices({
    all: async <Row>(sql: string, ...values: (string | number | null)[]) =>
      (await prepare(sql, values).all<Row>()).results,
    run: async (sql, ...values) => (await prepare(sql, values).run()).meta.changes,
  });
};
