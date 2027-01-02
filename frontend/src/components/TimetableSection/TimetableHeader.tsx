import { ActionIcon, Badge, Button, Group, Select, Text, Title, Tooltip } from '@mantine/core'
import { FaSearch, FaTrashAlt } from 'react-icons/fa'
import styles from '../../styles/components/Timetable.module.css'

type SemesterOption = {
  value: string
  label: string
}

type TimetableHeaderProps = {
  semesterOptions: SemesterOption[]
  selectedSemester: string | null
  onSemesterChange: (value: string | null) => void
  isDisabled: boolean
  isGuest: boolean
  itemsCount: number
  missingTimeslotCount: number
  ewantCount: number
  onClearGuestSemester: () => void
  onOpenCourseSearch: () => void
}

const TimetableHeader: React.FC<TimetableHeaderProps> = ({
  semesterOptions,
  selectedSemester,
  onSemesterChange,
  isDisabled,
  isGuest,
  itemsCount,
  missingTimeslotCount,
  ewantCount,
  onClearGuestSemester,
  onOpenCourseSearch,
}) => {
  return (
    <div className={styles.pageHeader}>
      <div className={styles.pageHeaderMain}>
        <Title order={2} className={styles.pageHeading}>學期課表</Title>

        <Group gap='xs'>
          <Badge radius='sm'>
            已排課程 {itemsCount}
          </Badge>
          <Badge radius='sm' color={missingTimeslotCount > 0 ? 'orange' : 'gray'}>
            缺時段課程 {missingTimeslotCount}
          </Badge>
          <Badge radius='sm' color={ewantCount > 0 ? 'blue' : 'gray'}>
            遠距課程 {ewantCount}
          </Badge>
        </Group>
      </div>

      <div className={styles.toolbarControls}>
        <div className={styles.semesterField}>
          <Text component='span' size='sm' fw={700} className={styles.semesterLabel}>排課學期</Text>
          <Select
            className={styles.semesterSelect}
            placeholder='選擇學期'
            data={semesterOptions}
            value={selectedSemester}
            onChange={onSemesterChange}
            allowDeselect={false}
            disabled={isDisabled}
            aria-label='排課學期'
          />
        </div>

        <div className={styles.toolbarActions}>
          <Button
            size='sm'
            leftSection={<FaSearch size={13} />}
            disabled={!selectedSemester || isDisabled}
            onClick={onOpenCourseSearch}
            className={styles.toolbarButton}
          >
            搜尋加入課程
          </Button>
          {isGuest && (
            <Tooltip label='清空課表'>
              <ActionIcon
                size={36}
                variant='white'
                color='red'
                disabled={!selectedSemester || itemsCount === 0}
                onClick={onClearGuestSemester}
                className={`${styles.toolbarButton} ${styles.toolbarIconButton}`}
                aria-label='清空課表'
              >
                <FaTrashAlt size={14} />
              </ActionIcon>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  )
}

export default TimetableHeader
