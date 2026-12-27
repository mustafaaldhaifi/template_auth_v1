import { ERRORS, type ErrorDefinition } from "../auth/errors/codes";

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
  login: {
    error: ERRORS.LOGIN_RATE_LIMITED,
    rules: [
      { field: "ip", countOn: "all", points: 30, duration: 60 },
      { field: "device", countOn: "all", points: 10, duration: 60 },
      {
        field: "value", countOn: "failure", duration: 24 * 60 * 60,
        levels: [
          { attempts: 5, block: 5 * 60 },
          { attempts: 9, block: 4 * 60 },
          { attempts: 11, block: 60 * 60 },
          { attempts: 12, block: 2 * 60 * 60 },
          { attempts: 20, block: 24 * 60 * 60 },
        ],
        error: ERRORS.LOGIN_VALUE_LIMITED,
      },
    ],
  },
} as const satisfies Record<string, { error: ErrorDefinition; rules: readonly RateLimitRule[] }>;
