/**
 * Course Feature — public API
 */

export {
  searchCourses,
  findNearbyCourses,
  fetchCoursePackage,
  listCourses,
  type CourseSearchResult,
  type CoursePackageResponse,
} from './course-api';

export { useCourseData, useCoursePolygons } from './use-course-data';
