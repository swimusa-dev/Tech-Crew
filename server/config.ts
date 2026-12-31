/** All settings come from the environment. Secrets come from the app's secret scope. */
function list(name: string): string[] {
  return (process.env[name] ?? "").split(",").map((v) => v.trim()).filter((v) => v !== "");
}

export function loadConfig() {
  const env = process.env;
  return {
    environment: env.TECH_CREW_ENV ?? "local",
    operators: list("PHASE0_OPERATORS").map((v) => v.toLowerCase()),
    emailAllowList: list("EMAIL_ALLOW_LIST"),
    graph: {
      tenantId: env.GRAPH_TENANT_ID ?? "",
      clientId: env.GRAPH_CLIENT_ID ?? "",
      clientSecret: env.GRAPH_CLIENT_SECRET ?? "",
      mailboxA: env.TEST_MAILBOX_A ?? "",
      mailboxB: env.TEST_MAILBOX_B ?? "",
      deniedMailbox: env.DENIED_MAILBOX ?? "",
    },
    teams: {
      tenantId: env.GRAPH_TENANT_ID ?? "",
      botAppId: env.TEAMS_BOT_APP_ID ?? "",
      botSecret: env.TEAMS_BOT_SECRET ?? "",
      relaySecret: env.RELAY_HMAC_SECRET ?? "",
    },
    ninjaone: {
      baseUrl: (env.NINJAONE_BASE_URL ?? "").replace(/\/$/, ""),
      clientId: env.NINJAONE_CLIENT_ID ?? "",
      clientSecret: env.NINJAONE_CLIENT_SECRET ?? "",
      articlePath: env.NINJAONE_ARTICLE_PATH ?? "",
      attachmentPath: env.NINJAONE_ATTACHMENT_PATH ?? "",
    },
    model: {
      host: (env.DATABRICKS_HOST ?? "").replace(/\/$/, "").replace(/^(?!https?:\/\/)/, "https://"),
      clientId: env.DATABRICKS_CLIENT_ID ?? "",
      clientSecret: env.DATABRICKS_CLIENT_SECRET ?? "",
      endpoint: env.MODEL_ENDPOINT_NAME ?? "",
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;

/** Names of settings a check still needs. Values are never returned. */
export function missing(values: Record<string, string>): string[] {
  return Object.entries(values).filter(([, v]) => v === "").map(([k]) => k);
}
