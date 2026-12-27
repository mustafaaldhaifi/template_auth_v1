export interface CodeSender {
  send(identifier: string, code: string, purpose?: "signup" | "recovery"): Promise<void>;
}
