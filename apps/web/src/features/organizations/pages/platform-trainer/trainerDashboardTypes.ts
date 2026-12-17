export interface QaItem {
  id: string;
  courseId?: string;
  courseTitle?: string;
  pathId?: string;
  pathName?: string;
  subjectId?: string;
  subjectName: string;
  authorId: string;
  authorName: string;
  question: string;
  latestReply?: string;
  latestReplyBy?: string;
  repliesCount: number;
  hasAnswer: boolean;
  isResolved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QaReplyItem {
  id: string;
  questionId: string;
  authorId: string;
  authorName: string;
  body: string;
  isInstructor: boolean;
  createdAt: string;
}
