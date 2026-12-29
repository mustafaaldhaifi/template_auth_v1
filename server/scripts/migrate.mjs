import { pathToFileURL } from "node:url";
import { runMigrations } from "@mustafaaldhaifi/auth-server/migrate";

export { migrate } from "@mustafaaldhaifi/auth-server/migrate";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations().catch(error => {
    console.error("Migration failed:", error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"));
    process.exitCode = 1;
  });
}
