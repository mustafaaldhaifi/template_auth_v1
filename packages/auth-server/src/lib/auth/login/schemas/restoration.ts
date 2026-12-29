import { z } from "zod";

export const restorationFields = {
  action: z.literal("restore_account").optional(),
  restore_before: z.iso.datetime().optional(),
};

type RestorationInput = {
  action?: string;
  restore_before?: string;
  provider?: string;
  source?: string;
  link_password?: string;
};

/** A restore requires a deadline and cannot register or link a Google account. */
export function validateRestoration(input: RestorationInput): boolean {
  if (Boolean(input.action) !== Boolean(input.restore_before)) return false;
  if (!input.action || input.provider !== "google") return true;
  return input.source === "login" && !input.link_password;
}
