import { ERRORS, type ErrorDefinition } from "../auth/errors/codes";
import { SERVER_CONFIG } from "../config/constants";

type Level = { attempts: number; block: number };

export type RateLimitRule = {
  field: "ip" | "device" | "value";
  duration: number;
  error?: ErrorDefinition;
} & (
  | { countOn: "all" | "failure"; points: number; levels?: never }
  | { countOn: "failure"; levels: readonly [Level, ...Level[]]; points?: never }
);

export const rateLimits = {
  register: {
    error: ERRORS.REGISTRATION_RATE_LIMITED,
    rules: [
      { field: "ip", countOn: "all", points: 10, duration: 60 },
      { field: "device", countOn: "all", points: 5, duration: 60 },
    ],
  },
  login: {
    error: ERRORS.LOGIN_RATE_LIMITED,
    rules: [
      { field: "ip", countOn: "all", ...SERVER_CONFIG.rateLimits.login.ip },
      { field: "device", countOn: "all", ...SERVER_CONFIG.rateLimits.login.device },
      {
        field: "value", countOn: "failure", ...SERVER_CONFIG.rateLimits.login.identifier,
        error: ERRORS.LOGIN_VALUE_LIMITED,
      },
    ],
  },
} as const satisfies Record<string, { error: ErrorDefinition; rules: readonly RateLimitRule[] }>;
