import assert from "node:assert/strict";
import test from "node:test";
import CourseModel from "../../models/Course";
import CourseRepository from "../../repositories/courseRepository";
import type { PaginationParams } from "../../types/course";

test("課程搜尋的 JSON_CONTAINS 與文字條件以字串跳脫產生 SQL", async (t) => {
  const findAllMock = t.mock.method(CourseModel, "findAll", async () => []);
  t.mock.method(CourseModel, "count", async () => 0);

  await CourseRepository.getAllCourses({
    limit: 10, offset: 0,
    search: { search: "a'b", grades: [1, "1') OR 1=1 -- "], graduateLevels: ["碩士"], semesters: ["114-1"] },
  } as PaginationParams);

  const where = findAllMock.mock.calls[0].arguments[0]?.where;
  const queryGenerator = (CourseModel as unknown as {
    queryGenerator: { whereQuery: (where: unknown, options: object) => string };
  }).queryGenerator;
  assert.equal(
    queryGenerator.whereQuery(where, { model: CourseModel }),
    "WHERE (`course_name` LIKE '%a\\'b%' OR `instructor` LIKE '%a\\'b%')"
      + " AND ((JSON_CONTAINS(`grades`, '1') = 1 OR JSON_CONTAINS(`grades`, '\\\"1\\') OR 1=1 -- \\\"') = 1)"
      + " AND (JSON_CONTAINS(`graduate_levels`, '\\\"碩士\\\"') = 1)) AND `semester` IN ('114-1')",
  );
});
