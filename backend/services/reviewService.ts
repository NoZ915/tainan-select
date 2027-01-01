import db from "../models";
import CourseRepository from "../repositories/courseRepository";
import ReviewRepository from "../repositories/reviewRepository";
import StatsService from "./statsService";
import { CreateReviewInput, LatestReviewsPage, ReviewCursor, ReviewsListResponse, ReviewsResponse } from "../types/review";

class CourseService {
  async getAllReviewsByCourseId(
    course_id: number,
    user_id: number | undefined
  ): Promise<{ reviews: ReviewsResponse[]; hasUserReviewedCourse: boolean }> {
    let hasUserReviewedCourse = false;
    if (user_id !== undefined) {
      hasUserReviewedCourse = await ReviewRepository.hasUserReviewedCourse(
        course_id,
        user_id
      );
    }
    const reviews = await ReviewRepository.getAllReviewsByCourseId(
      course_id,
      user_id
    );
    return { reviews, hasUserReviewedCourse };
  }

  async getAllReviewsByUserId(user_id: number, limit: number, offset: number): Promise<ReviewsListResponse> {
    const [items, count] = await Promise.all([
      ReviewRepository.getAllReviewsByUserId(user_id, limit, offset),
      ReviewRepository.getAllReviewsCountByUserId(user_id)
    ])
    return { items, count }
  }

  async upsertReview(input: CreateReviewInput): Promise<void> {
    await ReviewRepository.upsertReview(input);
    StatsService.clearCache();
  }

  // 一次動兩DB，所以加個transaction
  async deleteReview(review_id: number, user_id: number): Promise<void> {
    const transaction = await db.sequelize.transaction();

    try {
      const review = await ReviewRepository.getReviewById(
        review_id,
        user_id,
        transaction
      );
      await ReviewRepository.deleteReview(review_id, user_id, transaction);
      await CourseRepository.decrementCount(
        review.course_id,
        "review_count",
        transaction
      );

      await transaction.commit();
      StatsService.clearCache();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  }

  async getLatestReviewsPage(user_id: number | undefined, cursor?: ReviewCursor): Promise<LatestReviewsPage> {
    const pageSize = 10;
    const reviews = await ReviewRepository.getLatestReviews(user_id, cursor, pageSize + 1);
    const items = reviews.slice(0, pageSize);
    const lastReview = items[items.length - 1];
    const nextCursor = reviews.length > pageSize && lastReview
      ? JSON.stringify({ updatedAt: lastReview.updated_at.toISOString(), id: lastReview.id })
      : null;
    return { items, nextCursor };
  }

  async getLatestReviews(
    user_id: number | undefined
  ): Promise<ReviewsResponse[]> {
    return await ReviewRepository.getLatestReviews(user_id);
  }
}

export default new CourseService();
