import { Link } from 'react-router-dom'
import { ActionIcon, Badge, Group, Loader, Stack, Text, Tooltip } from '@mantine/core'
import { FaTrashAlt } from 'react-icons/fa'
import styles from '../../styles/components/Timetable.module.css'
import { isEwantCourse } from '../../utils/timetable'
import { TimetableListItem } from './types'

/** 帳號課程清單的查詢狀態；訪客清單讀本機資料，一律是 ready。 */
export type TimetableCourseListStatus = 'loading' | 'error' | 'ready'

type TimetableCourseListsProps = {
  addedItemsInSelectedSemester: TimetableListItem[]
  listStatus?: TimetableCourseListStatus
  offGridItemsInSelectedSemester: TimetableListItem[]
  isRemoving: boolean
  onRemoveCourse: (item: TimetableListItem) => void
}

type TimetableCourseRowProps = {
  item: TimetableListItem
  isRemoving: boolean
  isDisabled?: boolean
  openCourseInNewTab?: boolean
  onRemoveCourse: (item: TimetableListItem) => void
}

type TimetableOffGridCardProps = {
  items: TimetableListItem[]
  isRemoving: boolean
  isDisabled?: boolean
  /** 在排課視窗內開啟課程頁時另開分頁，避免關掉正在操作的視窗。 */
  openCourseInNewTab?: boolean
  onRemoveCourse: (item: TimetableListItem) => void
}

const TimetableCourseRow: React.FC<TimetableCourseRowProps> = ({
  item,
  isRemoving,
  isDisabled = false,
  openCourseInNewTab = false,
  onRemoveCourse,
}) => {
  const isEwant = isEwantCourse(item.course)
  const isMissingTimeslot = !isEwant && !item.hasTimeslots
  const courseTimeText = item.course.courseTime
    || (isEwant ? '非同步／無固定時段' : isMissingTimeslot ? '未提供上課時段' : '')

  return (
    <div className={styles.listRow}>
      <Link
        to={`/course/${item.course.id}`}
        className={styles.courseInfoLink}
        {...(openCourseInNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        <div className={styles.courseInfoBlock}>
          <Group gap='xs'>
            <Text size='sm' fw={600} ta='left'>
              {item.course.name}
            </Text>
            {isEwant && (
              <Badge size='xs' color='blue' variant='light'>
                遠距
              </Badge>
            )}
            {isMissingTimeslot && (
              <Badge size='xs' color='orange' variant='light'>
                缺時段
              </Badge>
            )}
          </Group>
          <Text size='xs' c='dimmed' ta='left'>
            {[item.course.instructor, item.course.room].filter(Boolean).join('・')}
          </Text>
          {courseTimeText && (
            <Text size='xs' c='dimmed' ta='left'>{courseTimeText}</Text>
          )}
        </div>
      </Link>
      <Tooltip label='從課表移除'>
        <ActionIcon
          color='red'
          variant='light'
          loading={isRemoving}
          disabled={isDisabled}
          onClick={() => onRemoveCourse(item)}
          aria-label={`從課表移除「${item.course.name}」`}
        >
          <FaTrashAlt size={14} />
        </ActionIcon>
      </Tooltip>
    </div>
  )
}

export const TimetableOffGridCard: React.FC<TimetableOffGridCardProps> = ({
  items,
  isRemoving,
  isDisabled = false,
  openCourseInNewTab = false,
  onRemoveCourse,
}) => {
  if (items.length === 0) return null

  return (
    <div className={styles.card}>
      <Group justify='space-between' className={styles.listHeader}>
        <Text fw={800}>未排入時間格</Text>
        <Text fw={800} size='sm'>{items.length} 門</Text>
      </Group>
      <Text size='xs' c='dimmed' mt={6} mb={2} ta='left'>遠距或缺少時段的課程不會出現在時間格，也不參與衝堂判斷。</Text>
      <Stack gap={0}>
        {items.map((item) => (
          <TimetableCourseRow
            key={`${item.timetableId ?? 'guest'}-${item.course.id}`}
            item={item}
            isRemoving={isRemoving}
            isDisabled={isDisabled}
            openCourseInNewTab={openCourseInNewTab}
            onRemoveCourse={onRemoveCourse}
          />
        ))}
      </Stack>
    </div>
  )
}

const TimetableCourseLists: React.FC<TimetableCourseListsProps> = ({
  addedItemsInSelectedSemester,
  listStatus = 'ready',
  offGridItemsInSelectedSemester,
  isRemoving,
  onRemoveCourse,
}) => {
  return (
    <Stack gap='md'>
      <TimetableOffGridCard
        items={offGridItemsInSelectedSemester}
        isRemoving={isRemoving}
        onRemoveCourse={onRemoveCourse}
      />

      <div className={styles.card}>
        <Group justify='space-between' className={styles.listHeader}>
          <Text fw={800}>已排課程</Text>
          {listStatus === 'ready' && (
            <Text fw={800} size='sm'>{addedItemsInSelectedSemester.length} 門</Text>
          )}
        </Group>
        {listStatus === 'loading' ? (
          <Group gap='xs' py='sm'>
            <Loader size='xs' />
            <Text size='sm' c='dimmed'>正在載入課程清單...</Text>
          </Group>
        ) : listStatus === 'error' ? (
          <Text size='sm' c='dimmed' py='sm' ta='left'>課程清單載入失敗，請按上方的「重新載入」再試一次。</Text>
        ) : addedItemsInSelectedSemester.length === 0 ? (
          <Stack gap={2}>
            <Text size='sm' fw={600}>此學期課表目前沒有課程。</Text>
            <Text size='sm' c='dimmed'>可使用上方「搜尋加入課程」，或從課程詳情頁直接加入。</Text>
          </Stack>
        ) : (
          <Stack gap={0}>
            {addedItemsInSelectedSemester.map((item) => (
              <TimetableCourseRow
                key={`${item.timetableId ?? 'guest'}-${item.course.id}`}
                item={item}
                isRemoving={isRemoving}
                onRemoveCourse={onRemoveCourse}
              />
            ))}
          </Stack>
        )}
      </div>
    </Stack>
  )
}

export default TimetableCourseLists
