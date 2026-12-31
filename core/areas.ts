/**
 * Request areas and priorities, from the business requirements (Routing owners).
 * Phase 2 moves these into the areas table. Phase 0 needs only the allowed values.
 */
export const AREAS = [
  "BlueCherry ERP",
  "BlueCherry integrations: NuOrder and Shopify",
  "Other IT Supported Apps",
  "EDI",
  "Qlik",
  "FileCloud",
  "YPLM",
  "ClickUp",
  "Enterprise Apps & Integrations",
  "NuOrder",
  "IT Service Desk",
  "DNS Updates",
  "Databricks",
  "SPS Reports",
  "New Hardware Request",
  "New Software Request",
  "IT Data/Voice Connections",
  "IT Security",
  "Accumark",
  "Browzwear",
  "Shopify",
  "AI",
  "Claude",
  "ChatGPT",
] as const;

/** Normal is stored and shown as Medium, so it matches the SLA table. */
export const PRIORITIES = ["Urgent", "High", "Medium", "Low"] as const;

export type Area = (typeof AREAS)[number];
export type Priority = (typeof PRIORITIES)[number];
