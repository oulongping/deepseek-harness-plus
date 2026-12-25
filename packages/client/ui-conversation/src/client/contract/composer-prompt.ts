/**
 * Plugin-owned additions appended to outbound plain-message prompts. A
 * contribution reads its Session-scoped state once per send, in registration
 * order, so composer selections reach the model without changing the draft.
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** One plugin-owned addition appended to outbound plain-message prompts. */
export interface ComposerPromptContribution {
  /** Unique contribution id. */
  readonly id: string
  /**
   * Text appended after the serialized draft of each outbound plain message.
   * @param sessionId - Target Session.
   * @returns Suffix text, or undefined/empty when nothing applies.
   */
  readonly suffix: (sessionId: SessionId) => string | undefined
}
