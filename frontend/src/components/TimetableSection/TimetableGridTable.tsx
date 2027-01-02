import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, Stack, Table, Text } from '@mantine/core'
import { FaExternalLinkAlt, FaTrashAlt } from 'react-icons/fa'
import periodTimeMap from '../../utils/periodTimeMap'
import { useIsMobile } from '../../hooks/useIsMobile'
import styles from '../../styles/components/Timetable.module.css'
import { TimetableGrid, TimetableGridCell } from '../../types/timetableType'
import type { TimetablePeriod } from '../../utils/timetable'
import { TimetableSlotSelection, WeekdayOption } from './types'

type TimetableGridTableProps = {
  periodOrder: readonly TimetablePeriod[]
  weekdaysToRender: WeekdayOption[]
  /** 手機版星期分頁要顯示的星期；未提供時沿用 weekdaysToRender。 */
  mobileWeekdays?: WeekdayOption[]
  grid: TimetableGrid
  onCourseClick?: (course: TimetableGridCell) => void
  onEmptySlotClick?: (slot: TimetableSlotSelection) => void
  selectedSearchSlot?: TimetableSlotSelection | null
  isCourseActionDisabled?: boolean
}

type TimeRange = {
  startMin: number
  endMin: number
}

type TimetableCourseMenuProps = {
  course: TimetableGridCell
  onRemove: (course: TimetableGridCell) => void
  disabled: boolean
  className: string
  children: React.ReactNode
}

const TimetableCourseMenu: React.FC<TimetableCourseMenuProps> = ({
  course,
  onRemove,
  disabled,
  className,
  children,
}) => (
  <Menu shadow='md' width={190} position='bottom-start' withinPortal zIndex={1500}>
    <Menu.Target>
      <button
        type='button'
        className={className}
        disabled={disabled}
        aria-label={`開啟「${course.courseName}」課程操作`}
        title='查看課程操作'
      >
        {children}
      </button>
    </Menu.Target>
    <Menu.Dropdown>
      <Menu.Item
        component={Link}
        to={`/course/${course.courseId}`}
        target='_blank'
        rel='noopener noreferrer'
        leftSection={<FaExternalLinkAlt size={13} />}
      >
        查看課程評價
      </Menu.Item>
      <Menu.Item
        color='red'
        leftSection={<FaTrashAlt size={13} />}
        onClick={() => onRemove(course)}
      >
        從課表移除
      </Menu.Item>
    </Menu.Dropdown>
  </Menu>
)

const parseTimeTokenToMinute = (value: string): number | null => {
  const match = value.match(/(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null
  return hour * 60 + minute
}

const getPeriodTimeLines = (period: string): { start: string; end: string } => {
  const raw = periodTimeMap[period as keyof typeof periodTimeMap] ?? ''
  const [start = '', end = ''] = raw.split('～').map((token) => token.trim())
  return { start, end }
}

const periodTimeRangeMap: Record<string, TimeRange> = Object.entries(periodTimeMap).reduce<Record<string, TimeRange>>((acc, [period, value]) => {
  const [startToken, endToken] = value.split('～').map((token) => token.trim())
  const startMin = parseTimeTokenToMinute(startToken)
  const endMin = parseTimeTokenToMinute(endToken)
  if (startMin === null || endMin === null) return acc
  acc[period] = { startMin, endMin }
  return acc
}, {})

const getCurrentDayAndPeriod = (now: Date): { day: number; period: string | null } => {
  const jsDay = now.getDay()
  const day = jsDay === 0 ? 7 : jsDay
  const minuteOfDay = now.getHours() * 60 + now.getMinutes()
  const period = Object.entries(periodTimeRangeMap).find(([, range]) => minuteOfDay >= range.startMin && minuteOfDay < range.endMin)?.[0] ?? null
  return { day, period }
}

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const

const TimetableGridTable: React.FC<TimetableGridTableProps> = ({
  periodOrder,
  weekdaysToRender,
  mobileWeekdays = weekdaysToRender,
  grid,
  onCourseClick,
  onEmptySlotClick,
  selectedSearchSlot = null,
  isCourseActionDisabled = false,
}) => {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 30_000)

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  const currentSlot = useMemo(() => getCurrentDayAndPeriod(now), [now])

  const isMobile = useIsMobile()
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(
    () => getCurrentDayAndPeriod(new Date()).day,
  )
  const selectedSearchDay = selectedSearchSlot?.dayOfWeek ?? null

  useEffect(() => {
    if (selectedSearchDay !== null) setSelectedMobileDay(selectedSearchDay)
  }, [selectedSearchDay])

  const activeMobileDay = mobileWeekdays.find((day) => day.value === selectedMobileDay)
    ?? mobileWeekdays[0]

  const scheduledPeriodCountByDay = useMemo(
    () => new Map(mobileWeekdays.map((day) => [
      day.value,
      periodOrder.filter((period) => (grid[period]?.[day.value] ?? []).length > 0).length,
    ])),
    [grid, mobileWeekdays, periodOrder],
  )

  const getSlotClassName = (period: TimetablePeriod, day: WeekdayOption, slotCourses: TimetableGridCell[]): string => {
    const hasConflict = slotCourses.length > 1
    const isCurrentSlot = currentSlot.day === day.value && currentSlot.period === period
    const isSelectedSearchSlot = selectedSearchSlot?.dayOfWeek === day.value
      && selectedSearchSlot.period === period
    const isInteractiveEmptyCell = slotCourses.length === 0 && Boolean(onEmptySlotClick)
    return [
      hasConflict ? styles.conflictCell : styles.normalCell,
      isCurrentSlot ? styles.currentTimeCell : '',
      isSelectedSearchSlot ? styles.selectedSearchCell : '',
      isInteractiveEmptyCell ? styles.interactiveEmptyCell : '',
    ].filter(Boolean).join(' ')
  }

  const renderSlotCourses = (slotCourses: TimetableGridCell[], buttonClassName: string, linkClassName: string): React.ReactNode => (
    <Stack gap={4}>
      {slotCourses.map((course) => {
        const courseContent = (
          <>
            <Text component='span' size='sm' fw={500} className={styles.courseNameText}>
              {course.courseName}
            </Text>
            <Text component='span' size='xs' c='dimmed' className={styles.courseMetaText}>
              {[course.instructor, course.room].filter(Boolean).join('・')}
            </Text>
          </>
        )

        return onCourseClick ? (
          <TimetableCourseMenu
            key={`${course.courseId}-${course.courseName}`}
            course={course}
            onRemove={onCourseClick}
            disabled={isCourseActionDisabled}
            className={buttonClassName}
          >
            {courseContent}
          </TimetableCourseMenu>
        ) : (
          <Link
            key={`${course.courseId}-${course.courseName}`}
            to={`/course/${course.courseId}`}
            className={linkClassName}
          >
            {courseContent}
          </Link>
        )
      })}
    </Stack>
  )

  const nowCourses = useMemo(() => {
    if (!currentSlot.period) return []
    return grid[currentSlot.period]?.[currentSlot.day] ?? []
  }, [currentSlot, grid])

  const todayLabel = `星期${WEEKDAY_LABELS[currentSlot.day - 1]}`
  const nowTimeLabel = currentSlot.period
    ? `第 ${currentSlot.period} 節 ${getPeriodTimeLines(currentSlot.period).start} ～ ${getPeriodTimeLines(currentSlot.period).end}`
    : null

  return (
    <div className={styles.tableCard}>
      <div className={styles.nowBanner}>
        <span className={styles.nowDot} />
        <span className={styles.nowLabel}>現在</span>
        <span className={styles.nowTime}>{todayLabel}</span>
        {nowTimeLabel ? (
          <>
            <span className={styles.nowTime}>{nowTimeLabel}</span>
            {nowCourses.length > 0 ? (
              <span className={styles.nowCourses}>
                {nowCourses.map((c, i) => (
                  <span key={c.courseId}>
                    {i > 0 && <span className={styles.nowSep}>/</span>}
                    {onCourseClick ? (
                      <TimetableCourseMenu
                        course={c}
                        onRemove={onCourseClick}
                        disabled={isCourseActionDisabled}
                        className={styles.nowCourseButton}
                      >
                        {c.courseName}
                      </TimetableCourseMenu>
                    ) : (
                      <Link to={`/course/${c.courseId}`} className={styles.nowCourseLink}>
                        {c.courseName}
                      </Link>
                    )}
                  </span>
                ))}
              </span>
            ) : (
              <span className={styles.nowEmpty}>本時段無排課</span>
            )}
          </>
        ) : (
          <span className={styles.nowEmpty}>非上課時段</span>
        )}
      </div>
      {isMobile && activeMobileDay ? (
        <div className={styles.mobileDayView}>
          <div className={styles.mobileDayTabs} role='tablist' aria-label='選擇星期'>
            {mobileWeekdays.map((day) => {
              const isActiveDay = day.value === activeMobileDay.value
              const isToday = day.value === currentSlot.day
              const scheduledPeriodCount = scheduledPeriodCountByDay.get(day.value) ?? 0
              // aria-label 會取代按鈕文字，所以節數也要寫進名稱。
              const mobileDayTabLabel = `星期${day.label}${isToday ? '（今天）' : ''}，${scheduledPeriodCount > 0 ? `${scheduledPeriodCount} 節課` : '沒有排課'}`
              return (
                <button
                  key={day.value}
                  type='button'
                  role='tab'
                  aria-selected={isActiveDay}
                  aria-label={mobileDayTabLabel}
                  className={`${styles.mobileDayTab} ${isActiveDay ? styles.mobileDayTabActive : ''}`}
                  onClick={() => setSelectedMobileDay(day.value)}
                >
                  <span className={styles.mobileDayTabLabel}>{day.label}</span>
                  <span className={styles.mobileDayTabCount}>
                    {scheduledPeriodCount > 0 ? `${scheduledPeriodCount} 節` : '—'}
                  </span>
                </button>
              )
            })}
          </div>
          <div role='tabpanel' aria-label={`星期${activeMobileDay.label}課表`}>
            {periodOrder.map((period) => {
              const slotCourses = grid[period]?.[activeMobileDay.value] ?? []
              return (
                <div key={period} className={styles.mobilePeriodRow}>
                  <div className={styles.mobilePeriodLabel}>
                    <Text size='sm' fw={700} className={styles.periodNumber}>
                      {period}
                    </Text>
                    <Stack gap={0}>
                      <Text size='xs' c='dimmed' className={styles.periodTimeLine}>
                        {getPeriodTimeLines(period).start}
                      </Text>
                      <Text size='xs' c='dimmed' className={styles.periodTimeLine}>
                        {getPeriodTimeLines(period).end}
                      </Text>
                    </Stack>
                  </div>
                  <div className={`${styles.mobilePeriodSlot} ${getSlotClassName(period, activeMobileDay, slotCourses)}`}>
                    {slotCourses.length === 0 ? (
                      onEmptySlotClick ? (
                        <button
                          type='button'
                          className={styles.emptySlotButton}
                          onClick={() => onEmptySlotClick({
                            dayOfWeek: activeMobileDay.value,
                            period,
                          })}
                          disabled={isCourseActionDisabled}
                          aria-label={`搜尋星期${activeMobileDay.label}第 ${period} 節的課程`}
                          title={`搜尋星期${activeMobileDay.label}第 ${period} 節的課程`}
                        >
                          <span aria-hidden='true' className={styles.emptySlotIcon}>＋</span>
                        </button>
                      ) : (
                        <Text c='dimmed' size='xs' className={styles.mobileEmptySlotText}>-</Text>
                      )
                    ) : (
                      renderSlotCourses(slotCourses, styles.mobileCourseButton, styles.mobileCourseLink)
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div className={styles.tableScroll}>
          <Table striped highlightOnHover className={styles.timetableTable}>
            <colgroup>
              <col className={styles.timeColSpec} />
              {weekdaysToRender.map((day) => (
                <col key={`col-${day.value}`} className={styles.dayColSpec} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope='col' aria-label='節次' />
                {weekdaysToRender.map((day) => (
                  <th
                    key={day.value}
                    scope='col'
                    aria-label={day.value === currentSlot.day ? `星期${day.label}（今天）` : undefined}
                  >
                    星期{day.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periodOrder.map((period) => (
                <tr key={period}>
                  <th scope='row' className={styles.timeColumn}>
                    <Text size='sm' fw={700} className={styles.periodNumber}>
                      {period}
                    </Text>
                    <Stack gap={0}>
                      <Text size='xs' c='dimmed' className={styles.periodTimeLine}>
                        {getPeriodTimeLines(period).start}
                      </Text>
                      <Text size='xs' c='dimmed' className={styles.periodTimeLine}>
                        {getPeriodTimeLines(period).end}
                      </Text>
                    </Stack>
                  </th>
                  {weekdaysToRender.map((day) => {
                    const slotCourses = grid[period]?.[day.value] ?? []
                    return (
                      <td key={`${period}-${day.value}`} className={getSlotClassName(period, day, slotCourses)}>
                        {slotCourses.length === 0 ? (
                          onEmptySlotClick ? (
                            <button
                              type='button'
                              className={styles.emptySlotButton}
                              onClick={() => onEmptySlotClick({
                                dayOfWeek: day.value,
                                period,
                              })}
                              disabled={isCourseActionDisabled}
                              aria-label={`搜尋星期${day.label}第 ${period} 節的課程`}
                              title={`搜尋星期${day.label}第 ${period} 節的課程`}
                            >
                              <span aria-hidden='true' className={styles.emptySlotIcon}>＋</span>
                            </button>
                          ) : (
                            <Text c='dimmed' size='xs'>-</Text>
                          )
                        ) : (
                          renderSlotCourses(slotCourses, styles.tableCourseButton, styles.tableCourseLink)
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  )
}

export default TimetableGridTable
