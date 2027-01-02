import assert from "node:assert/strict";
import test from "node:test";
import { Op } from "sequelize";
import { Request, Response } from "express";
import ReviewModel from "../../models/Review";
import ReviewRepository from "../../repositories/reviewRepository";
import ReviewReactionRepository from "../../repositories/reviewReactionRepository";
import ReviewCommentRepository from "../../repositories/reviewCommentRepository";
import ReviewService from "../../services/reviewService";
import { getLatestReviewsPage } from "../../controllers/reviewController";

const updatedAt = "2026-12-29T00:00:00.000Z";
const makeReview = (id: number) => ReviewModel.build({
  id, user_id: 7, course_id: 2, gain: 4, sweetness: 4, coolness: 4,
  updated_at: new Date(updatedAt),
});

test("動態使用時間與編號接續，保留擁有者、反應與留言數並隱藏 user_id", async (t) => {
  const find = t.mock.method(ReviewModel, "findAll", async () => [makeReview(5)]);
  t.mock.method(ReviewReactionRepository, "getReactionSummaryByReviewIds", async () => new Map([
    [5, { counts: { wow: 2 }, myReactions: ["wow"] }],
  ]));
  t.mock.method(ReviewCommentRepository, "getCommentCountByReviewIds", async () => new Map([[5, 3]]));
  const result = await ReviewRepository.getLatestReviews(7, { updatedAt, id: 6 }, 11);
  const options = find.mock.calls[0].arguments[0]!;
  assert.equal(options.limit, 11);
  assert.deepEqual(options.order, [["updated_at", "DESC"], ["id", "DESC"]]);
  assert.deepEqual(options.where, { [Op.or]: [
    { updated_at: { [Op.lt]: new Date(updatedAt) } },
    { updated_at: new Date(updatedAt), id: { [Op.lt]: 6 } },
  ] });
  assert.equal(result[0].is_owner, true);
  assert.equal(result[0].comment_count, 3);
  assert.deepEqual(result[0].reactions, { counts: { wow: 2 }, myReactions: ["wow"] });
  assert.equal("user_id" in result[0], false);
});

test("超過十則回傳十則與最後一筆游標；十則、少於十則與空清單均結束", async (t) => {
  let count = 11;
  t.mock.method(ReviewRepository, "getLatestReviews", async () =>
    Array.from({ length: count }, (_, i) => makeReview(20 - i).toJSON()) as never);
  const first = await ReviewService.getLatestReviewsPage(undefined);
  assert.equal(first.items.length, 10);
  assert.deepEqual(JSON.parse(first.nextCursor!), { updatedAt, id: 11 });
  for (count of [10, 3, 0]) {
    const last = await ReviewService.getLatestReviewsPage(undefined);
    assert.equal(last.items.length, count);
    assert.equal(last.nextCursor, null);
  }
});

test("游標不依賴邊界評價仍存在，同時間評價可繼續讀取", async (t) => {
  const repository = t.mock.method(ReviewRepository, "getLatestReviews", async () => []);
  const cursor = { updatedAt, id: 11 };
  await ReviewService.getLatestReviewsPage(7, cursor);
  assert.deepEqual(repository.mock.calls[0].arguments, [7, cursor, 11]);
});

test("控制器拒絕無效游標，接受有效游標與首頁", async (t) => {
  const service = t.mock.method(ReviewService, "getLatestReviewsPage", async () => ({ items: [], nextCursor: null }));
  for (const cursor of ["", "{}", "null", "[]", "bad", ["bad"], JSON.stringify({ updatedAt: "bad", id: 1 }), JSON.stringify({ updatedAt, id: -1 })]) {
    let status = 0;
    const res = { status(code: number) { status = code; return this; }, json() {} } as unknown as Response;
    await getLatestReviewsPage({ query: { cursor } } as unknown as Request, res, () => {});
    assert.equal(status, 400);
  }
  assert.equal(service.mock.callCount(), 0);
  for (const cursor of [undefined, JSON.stringify({ updatedAt, id: 11 })]) {
    let status = 0;
    const res = { status(code: number) { status = code; return this; }, json() {} } as unknown as Response;
    await getLatestReviewsPage({ query: { cursor }, user: { id: 7 } } as unknown as Request, res, () => {});
    assert.equal(status, 200);
  }
  assert.deepEqual(service.mock.calls[1].arguments, [7, { updatedAt, id: 11 }]);
});
