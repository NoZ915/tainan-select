import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query'
import { toggleReviewReaction } from '../../apis/reviewAPI'
import { QUERY_KEYS } from '../queryKeys'
import { useAuthStore } from '../../stores/authStore'
import type { LatestReviewsPage } from '../../types/reviewType'
import { getUserCacheScope } from '../../utils/userCacheScope'
import { applyReactionToggle } from '../../utils/reviewReactions'

interface ToggleReviewReactionInput {
  review_id: number;
  key: string;
}

export const useToggleReviewReaction = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ review_id, key }: ToggleReviewReactionInput) => toggleReviewReaction(review_id, key),
    onMutate: () => getUserCacheScope(useAuthStore.getState().user),
    onSuccess: (result, _input, userCacheScope) => {
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.REVIEWS] })
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.INFINITY_REVIEWS] })
      // 反應不影響排序，只更新發出請求時的使用者快取。
      queryClient.setQueryData<InfiniteData<LatestReviewsPage>>(
        [QUERY_KEYS.LATEST_REVIEWS, userCacheScope],
        (data) => data && ({
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((review) => review.id === result.reviewId
              ? { ...review, reactions: applyReactionToggle(review.reactions, result) }
              : review),
          })),
        })
      )
    },
    onError: (err) => console.log(err)
  })
}
