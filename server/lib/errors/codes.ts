// Public numeric codes are stable across message and HTTP status changes.
export const ERRORS = {
  AUTH_TOKEN_REQUIRED: { code: 1001, status: 401, message: "Bearer JWT required", hideDetails: false },
  AUTH_TOKEN_INVALID: { code: 1002, status: 401, message: "Invalid JWT", hideDetails: false },
  AUTH_TOKEN_EXPIRED: { code: 1003, status: 401, message: "JWT has expired", hideDetails: false },
  AUTH_TOKEN_DEVICE_MISMATCH: { code: 1004, status: 401, message: "JWT installation_id does not match", hideDetails: false },
  AUTH_INVALID_CREDENTIALS: { code: 1005, status: 401, message: "Invalid email or password", hideDetails: false },
  AUTH_REFRESH_TOKEN_INVALID: { code: 1006, status: 401, message: "Invalid refresh token", hideDetails: false },
  AUTH_SESSION_INVALID: { code: 1007, status: 401, message: "Invalid session", hideDetails: false },
  VALIDATION_FAILED: { code: 2001, status: 400, message: "Validation failed", hideDetails: false },
  VALIDATION_INVALID_JSON: { code: 2002, status: 400, message: "Invalid JSON body", hideDetails: false },
  VALIDATION_INVALID_PLATFORM: { code: 2003, status: 400, message: "platform_id must be 1, 2, or 3", hideDetails: false },
  DEVICE_NOT_REGISTERED: { code: 3001, status: 400, message: "Registered device required", hideDetails: false },
  DEVICE_INSTALLATION_REQUIRED: { code: 3002, status: 400, message: "Installation ID is required", hideDetails: false },
  DEVICE_INSTALLATION_INVALID: { code: 3003, status: 400, message: "Invalid installation ID", hideDetails: false },
  USER_EMAIL_REGISTERED: { code: 4001, status: 409, message: "Email already registered", hideDetails: false },
  USER_PHONE_REGISTERED: { code: 4002, status: 409, message: "Phone already registered", hideDetails: false },
  USER_ALREADY_REGISTERED: { code: 4003, status: 409, message: "Account already registered", hideDetails: false },
  VERIFICATION_CODE_INVALID: { code: 5001, status: 400, message: "Invalid or expired verification code", hideDetails: false },
  VERIFICATION_ATTEMPT_INVALID: { code: 5002, status: 400, message: "Invalid registration attempt", hideDetails: false },
  VERIFICATION_DELIVERY_FAILED: { code: 5003, status: 503, message: "Could not send verification code", hideDetails: false },
  VERIFICATION_PHONE_UNAVAILABLE: { code: 5004, status: 501, message: "Phone verification is not available yet", hideDetails: false },
  VERIFICATION_CODE_NOT_FOUND: { code: 5005, status: 400, message: "code_identifier was not found", hideDetails: false },
  SYSTEM_INTERNAL_ERROR: { code: 9001, status: 500, message: "Internal server error", hideDetails: true },
  SYSTEM_LOGIN_UNAVAILABLE: { code: 9002, status: 503, message: "Login service unavailable", hideDetails: true },
  SYSTEM_SESSION_UNAVAILABLE: { code: 9003, status: 503, message: "Session service unavailable", hideDetails: true },
} as const;

export type ErrorDefinition = (typeof ERRORS)[keyof typeof ERRORS];
