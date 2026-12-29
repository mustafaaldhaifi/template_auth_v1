import { verifyTurnstile as verifyChallenge, type ChallengeAction } from "@mustafaaldhaifi/auth-core";
import { SERVER_CONFIG } from "../../config/constants";
import { z } from "zod";
import { getWebOrigin } from "./browser-origin";

export const turnstileToken = z
  .string()
  .trim()
  .min(1)
  .max(SERVER_CONFIG.turnstile.tokenMaxLength)
  .optional();

export function verifyTurnstile(token: string | undefined, action: ChallengeAction) {
  return verifyChallenge(token, action, {
    secret: process.env.TURNSTILE_SECRET_KEY?.trim(),
    origin: getWebOrigin(),
    ...SERVER_CONFIG.turnstile,
  });
}
