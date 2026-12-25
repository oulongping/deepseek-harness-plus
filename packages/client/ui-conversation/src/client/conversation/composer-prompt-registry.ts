/**
 * Registry of plugin-owned prompt suffixes appended to outbound plain messages.
 * The input facade reads the joined suffix at send time.
 * @see [Use this package](../../README.md#use-this-package)
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ConversationDefinitionRegistry } from './definition-registry.ts'
import type { ComposerPromptContribution } from '../contract/composer-prompt.ts'

/** Registry of prompt contributions appended to outbound plain messages. */
export class ComposerPromptRegistry extends ConversationDefinitionRegistry<ComposerPromptContribution> {
  /**
   * Register one uniquely named contribution for the caller's lifetime.
   * @param contribution - Contribution with a nonempty unique id.
   * @returns Idempotent disposer; removal stops future sends from reading the contribution.
   */
  register(contribution: ComposerPromptContribution): () => void {
    if (contribution.id.length === 0) {
      throw /* plain-error: duplicate or empty registration is a caller programming error */ new Error('composer prompt contribution ID must not be empty')
    }
    return this.registerDefinition(
      contribution.id,
      contribution,
      `composer prompt contribution "${contribution.id}" is already registered`,
      `uiConversation.composerPrompt.register(${JSON.stringify(contribution.id)})`,
    )
  }

  /**
   * Join every contribution's suffix for one Session.
   * @param sessionId - Target Session.
   * @returns Newline-joined suffix text; empty when nothing applies.
   */
  suffixFor(sessionId: SessionId): string {
    const parts: string[] = []
    for (const contribution of this.entries()) {
      const suffix = contribution.suffix(sessionId)?.trim()
      if (suffix !== undefined && suffix !== '') parts.push(suffix)
    }
    return parts.join('\n')
  }
}
