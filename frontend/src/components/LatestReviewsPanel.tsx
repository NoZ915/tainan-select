import { useEffect, useState } from 'react'
import { useInView } from 'react-intersection-observer'
import { Button, Container, Loader, Stack, Text } from '@mantine/core'
import { useGetLatestReviews } from '../hooks/reviews/useGetLatestReiviews'
import ReviewCard from './ReviewCard'
import styles from '../styles/components/LatestReviewsPanel.module.css'

const LatestReviewsPanel: React.FC = () => {
	const { data, isLoading, isError, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } = useGetLatestReviews()
	const { ref, inView } = useInView({ rootMargin: '300px' })
	const [isSeedOpen, setIsSeedOpen] = useState(false)
	const latestReviews = [...new Map(data?.pages.flatMap((page) => page.items).map((review) => [review.id, review])).values()]

	useEffect(() => {
		if (inView && hasNextPage && !isFetching && !isError) {
			void fetchNextPage()
		}
	}, [inView, hasNextPage, isFetching, isError, fetchNextPage])

	return (
		<Container className={styles.container}>
			<Text size='md' fw={900} className={styles.text}>最新評價</Text>

			{isLoading ? (
				<Loader />
			) : (
				<Stack gap='1rem' className={styles.list}>
					{latestReviews.map((review) => (
						<ReviewCard
							key={review.id}
							review={review}
							course={{ course: review.course }}
						/>
					))}
				</Stack>

			)}

			<Stack align='center' gap='xs' mt='lg' aria-live='polite'>
				{isError && (
					<>
						<Text size='sm' c='dimmed'>動態載入失敗，請再試一次。</Text>
						<Button variant='subtle' loading={isFetching} onClick={() => void (hasNextPage ? fetchNextPage() : refetch())}>重新載入</Button>
					</>
				)}
				{hasNextPage && !isError && (
					<div ref={ref}>
						<Button variant='subtle' loading={isFetchingNextPage} disabled={isFetching && !isFetchingNextPage} onClick={() => void fetchNextPage()}>載入更多動態</Button>
					</div>
				)}
				{!isLoading && !isError && latestReviews.length === 0 && <Text size='sm' c='dimmed'>還沒有評價，等你留下第一個選課心得。</Text>}
				{!isLoading && !isError && !hasNextPage && latestReviews.length > 0 && (
					<Stack align='center' gap={4} className={styles.ending}>
						<Text size='xs' c='dimmed'>已經看到最後一則了</Text>
						<Button variant='subtle' color='gray' size='compact-md' aria-label='看看這顆小種子' aria-expanded={isSeedOpen} onClick={() => setIsSeedOpen(!isSeedOpen)}>
							<span aria-hidden='true'>{isSeedOpen ? '🌱' : '🫘'}</span>
						</Button>
						{isSeedOpen && <Text size='xs' c='dimmed' ta='center'>你找到藏在動態底部的小種子了。<br />謝謝每個留下心得的人，讓後來的選擇多一點方向。</Text>}
					</Stack>
				)}
			</Stack>
		</Container>
	)
}

export default LatestReviewsPanel
