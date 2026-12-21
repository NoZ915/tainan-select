import { Badge, Button, Group, Select, Text } from '@mantine/core'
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
    <>
      <div className={styles.toolbar}>
        <Text fw={800} size='lg'>學期課表</Text>
        <Select
          className={styles.semesterSelect}
          placeholder='選擇學期'
          data={semesterOptions}
          value={selectedSemester}
          onChange={onSemesterChange}
          allowDeselect={false}
          disabled={isDisabled}
          aria-label='選擇學期'
        />
      </div>

      <div className={styles.toolbarActions}>
        <Button
          leftSection={<FaSearch size={13} />}
          disabled={!selectedSemester || isDisabled}
          onClick={onOpenCourseSearch}
          className={`${styles.toolbarButton} ${styles.toolbarSearchButton}`}
        >
          搜尋加入課程
        </Button>
        {isGuest && (
          <Button
            variant='white'
            color='red'
            leftSection={<FaTrashAlt size={13} />}
            disabled={!selectedSemester || itemsCount === 0}
            onClick={onClearGuestSemester}
            className={styles.toolbarButton}
          >
            清空課表
          </Button>
        )}
      </div>

      <Group mt='sm' gap='xs'>
        <Badge variant='light' color='red'>
          已排課程 {itemsCount}
        </Badge>
        <Badge variant='light' color={missingTimeslotCount > 0 ? 'orange' : 'gray'}>
          缺時段課程 {missingTimeslotCount}
        </Badge>
        <Badge variant='light' color={ewantCount > 0 ? 'blue' : 'gray'}>
          遠距課程 {ewantCount}
        </Badge>
      </Group>
    </>
  )
}

export default TimetableHeader
