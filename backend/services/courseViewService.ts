import CourseViewRepository from "../repositories/courseViewRepository";
import { normalizeAnalyticsClientId } from "../utils/analyticsClientId";
import CourseViewSourceService, { CourseViewSource } from "./courseViewSourceService";

export type CourseViewTrackingInput = {
  courseId: number;
  userId?: number;
  clientId?: unknown;
  userAgent?: string;
  remoteAddress?: string;
};

class CourseViewService {
  async trackCourseView({ courseId, userId, clientId, userAgent, remoteAddress }: CourseViewTrackingInput): Promise<boolean> {
    const normalizedClientId = normalizeAnalyticsClientId(clientId);
    if (userId === undefined && !normalizedClientId) return false;

    const identity = userId !== undefined
      ? { courseId, userId, clientId: normalizedClientId }
      : { courseId, userId: null, clientId: normalizedClientId as string };
    if (await CourseViewRepository.hasRecentView(identity)) return false;

    let source: CourseViewSource;
    try {
      source = await CourseViewSourceService.classify({ userAgent, remoteAddress });
    } catch {
      source = {
        source_category: "unknown",
        source_crawler: null,
        source_reason: "verifier_error",
        source_version: "fcrdns-v1",
        source_checked_at: new Date(),
      };
    }
    await CourseViewRepository.insertCourseView(identity, source);
    return true;
  }
}

export default new CourseViewService();
