import type {
  SpeedDrillDay,
  SpeedDrillGradeResult,
} from '../components/dailySpeedDrillData';
import { request } from './learning-request';

export const speedDrillClient = {
  /** Today's questions without any answer key or speed trick. */
  today(signal?: AbortSignal) {
    return request<SpeedDrillDay>('/api/v1/review/speed-drill', { signal });
  },

  /** Server grades the whole drill; key/trick arrive only in this result. */
  grade(dateKey: string, answers: number[], csrfToken: string) {
    return request<{ result: SpeedDrillGradeResult }>('/api/v1/review/speed-drill/grade', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ dateKey, answers }),
    });
  },
};
