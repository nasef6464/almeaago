// Keep the application shell and CourseView on the same route contract.
export function isCoursePlayerRoute(pathname: string, search: string | URLSearchParams): boolean {
  const params = new URLSearchParams(search);
  const publicCourse = /^\/course\/[^/]+\/?$/i.test(pathname);
  const learningCourse = /^\/learning\/courses\/[^/]+\/?$/i.test(pathname);
  return (publicCourse || learningCourse) &&
    (params.get('learn') === '1' || (learningCourse && params.get('overview') !== '1'));
}
