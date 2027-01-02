import type { ReviewReactionSummary, ToggleReviewReactionResponse } from '../types/reactionType'

export const applyReactionToggle = (
  previous: ReviewReactionSummary,
  { action, key, counts }: ToggleReviewReactionResponse,
): ReviewReactionSummary => ({
  counts,
  myReactions: action === 'added'
    ? Array.from(new Set([...previous.myReactions, key]))
    : previous.myReactions.filter((reactionKey) => reactionKey !== key),
})
