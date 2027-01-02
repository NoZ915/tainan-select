import assert from 'node:assert/strict'
import test from 'node:test'
import type { TimetableItem } from '../../src/types/timetableType'
import { EWANT_DEPARTMENT, hasSundayCourses } from '../../src/utils/timetable'

const createItem = (dayOfWeek: number | null, department = '資訊工程學系'): TimetableItem => ({
  course: {
    id: dayOfWeek ?? 0,
    name: '測試課程',
    semester: '115-2',
    department,
    instructor: '測試教師',
  },
  timeslots: dayOfWeek === null
    ? []
    : [{ dayOfWeek, startPeriod: '1', endPeriod: '2', startMin: 430, endMin: 530 }],
})

test('課表沒有週日時段的課程時不顯示週日', () => {
  assert.equal(hasSundayCourses([createItem(1), createItem(6), createItem(null)]), false)
})

test('課表有週日時段的課程時顯示週日', () => {
  assert.equal(hasSundayCourses([createItem(3), createItem(7)]), true)
})

test('EWANT 遠距課程不排入時間格，不影響是否顯示週日', () => {
  assert.equal(hasSundayCourses([createItem(7, EWANT_DEPARTMENT)]), false)
})
