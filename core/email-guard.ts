/**
 * The test environment must refuse to send email outside a short allow list.
 * Entries are full addresses, or "@domain" to allow a whole domain.
 */
export function blockedRecipients(recipients: readonly string[], allowList: readonly string[]): string[] {
  const allowed = allowList.map((a) => a.trim().toLowerCase()).filter((a) => a !== "");
  return recipients.filter((raw) => {
    const address = raw.trim().toLowerCase();
    return !allowed.some((a) => (a.startsWith("@") ? address.endsWith(a) : address === a));
  });
}

export function assertAllowedRecipients(recipients: readonly string[], allowList: readonly string[]): void {
  const blocked = blockedRecipients(recipients, allowList);
  if (blocked.length > 0) {
    throw new Error(`Refused to send: ${blocked.length} recipient(s) are not on the allow list`);
  }
}
