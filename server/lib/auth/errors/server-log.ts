import { SERVER_CONFIG } from "../../config/constants";

/**
 * Record server error details without serializing request or database objects.
 * 1. Collect configured secrets and request values that must be redacted.
 * 2. Sanitize the message, stack and nested cause before writing to stderr.
 */
export function logServerError(label: string, error: unknown, stage: string, privateValues: string[] = []) {
  // STEP 1: Provider errors can include connection URLs or query arguments.
  const secrets = [...privateValues, ...Object.values(process.env).filter(
    (value): value is string => typeof value === "string" && value.length >= SERVER_CONFIG.logging.minEnvValueLengthToRedact,
  )].filter(Boolean).sort((a, b) => b.length - a.length);
  const sanitize = (text: string) => {
    for (const secret of secrets) text = text.split(secret).join("[REDACTED]");
    return text
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, "[URL REDACTED]")
      .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
      .replace(/\b[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[TOKEN REDACTED]")
      .replace(/(["'])(?:(?!\1)[^\r\n])*?\1/g, "[QUOTED VALUE REDACTED]")
      .slice(0, SERVER_CONFIG.logging.maxFieldLength);
  };

  // STEP 2: Read selected Error properties only, excluding query parameters and raw objects.
  const details = (cause: unknown, depth: number): unknown => {
    if (!(cause instanceof Error)) return { name: "UnknownError" };
    return {
      name: sanitize(cause.name),
      message: sanitize(cause.message),
      stack: cause.stack ? sanitize(cause.stack) : undefined,
      cause: depth > 0 && cause.cause ? details(cause.cause, depth - 1) : undefined,
    };
  };
  console.error(label, { stage, error: details(error, SERVER_CONFIG.logging.maxCauseDepth) });
}
