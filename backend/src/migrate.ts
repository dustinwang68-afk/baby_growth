// Running `npm run migrate` applies any pending migrations against
// DATABASE_URL without starting the HTTP server. Useful to run explicitly
// before first boot, in CI, or right after provisioning a new database.
import { runMigrations, pool } from "./db.js";

runMigrations()
  .then(() => {
    // eslint-disable-next-line no-console
    console.log("[migrate] database is up to date");
    return pool.end();
  })
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[migrate] failed:", err);
    process.exit(1);
  });
