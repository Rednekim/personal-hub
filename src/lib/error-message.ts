/** Drops the bound parameters that Drizzle appends to query error messages. */
export function cleanErrorMessage(message: string): string {
  return message.split("\nparams:")[0] ?? "";
}
