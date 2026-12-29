export type LoginStage =
  | "login_ip_limit"
  | "request_validation"
  | "login_device_limit"
  | "login_challenge"
  | "credentials_verification"
  | "session_creation"
  | "response_creation";

// NOTE: Keep raw exceptions and request data out of login logs.
export function logLoginError(stage: LoginStage, errorCode: number) {
  console.error({ stage, errorCode, timestamp: new Date().toISOString() });
}
