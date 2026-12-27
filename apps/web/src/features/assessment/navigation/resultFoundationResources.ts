import type { ResultDetail } from '../api/attempt-client';

type ResultSkill = NonNullable<ResultDetail['skillAnalysis']>['items'][number];
type Topic = NonNullable<ResultSkill['foundationTopics']>[number];

/** The server omits false resource flags. A mapped topic is not proof of content. */
export function resultFoundationResources(skill?: ResultSkill) {
  const topics = skill?.pathId && skill.subjectId ? skill.foundationTopics ?? [] : [];
  const available = (matches: (topic: Topic) => boolean) =>
    topics.find(topic => !topic.isLocked && matches(topic)) ?? topics.find(matches);
  return {
    lesson: available(topic => topic.hasLesson === true),
    practice: available(topic => topic.hasPractice === true),
    support: available(topic => topic.hasSupport === true),
    // The direct video action cannot establish entitlement to a locked topic.
    // Its navigational lesson CTA is still available with a lock indicator.
    video: topics.find(topic => !topic.isLocked && topic.hasLesson === true && topic.videoLessonId),
  };
}
