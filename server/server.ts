// Entry point on Databricks. This is the only file that imports AppKit.
import { createApp, lakebase, server } from "@databricks/appkit";
import { createApi } from "./app.ts";
import { loadConfig } from "./config.ts";
import { startRuntime } from "./runtime.ts";

await createApp({
  plugins: [server(), lakebase({ pool: { max: 10 } })],
  async onPluginsReady(appkit) {
    const pool = appkit.lakebase.pool;
    await startRuntime(pool);
    appkit.server.extend((app) => {
      app.use("/api", createApi(pool, loadConfig()));
    });
  },
});
