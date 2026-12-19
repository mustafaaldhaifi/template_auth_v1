export interface CodeSender {
  send(identifier: string, code: string): Promise<void>;
}
