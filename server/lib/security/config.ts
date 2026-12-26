import { ERRORS, type ErrorDefinition } from "../auth/errors/codes";

export type RateLimitRule = {
  field: "ip" | "device" | "value";
  countOn: "all" | "failure";
  points: number;
  duration: number;
  error?: ErrorDefinition;
};

export const rateLimits = {
  login: {
    error: ERRORS.LOGIN_RATE_LIMITED,
    rules: [
      { field: "ip", countOn: "all", points: 30, duration: 60 },
      { field: "device", countOn: "all", points: 10, duration: 60 },
      { field: "value", countOn: "failure", points: 5, duration: 15 * 60, error: ERRORS.LOGIN_VALUE_LIMITED },
    ],
  },
} as const satisfies Record<string, { error: ErrorDefinition; rules: readonly RateLimitRule[] }>;
