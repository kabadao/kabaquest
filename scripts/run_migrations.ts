import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { db, pool } from "../server/db";

async function runMigrations() {
  const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), "../migrations");
  await migrate(db, { migrationsFolder });
  console.log("マイグレーションが完了しました。");
}

runMigrations()
  .catch((error) => {
    console.error("マイグレーション実行中にエラーが発生しました", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
