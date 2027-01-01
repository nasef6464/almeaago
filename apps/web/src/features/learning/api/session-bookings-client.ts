import { request } from './learning-request';

export type SessionBookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export interface SessionBooking {
  id: string;
  userId: string;
  requestKey: string;
  title: string;
  targetLabel: string;
  scheduledDate: string;
  scheduledTime: string;
  notes: string;
  pathId?: string;
  stageId?: string;
  subjectId?: string;
  sectionId?: string;
  skillIds: string[];
  bookingStatus: SessionBookingStatus;
  teacherId?: string;
  assignedTeacherName?: string;
  sessionId?: string;
  adminNotes?: string;
  studentName?: string;
  studentEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionBookingCreateInput {
  title: string;
  targetLabel: string;
  scheduledDate: string;
  scheduledTime: string;
  notes?: string;
  requestKey: string;
  pathId?: string;
  stageId?: string;
  subjectId?: string;
  sectionId?: string;
  skillIds?: string[];
}

export const sessionBookingsClient = {
  create(input: SessionBookingCreateInput, csrfToken: string) {
    return request<{ booking: SessionBooking }>('/api/v1/session-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(input),
    });
  },
  mine(limit = 50, signal?: AbortSignal, page = 1) {
    return request<{ bookings: SessionBooking[]; page: number; limit: number; hasMore: boolean }>(
      `/api/v1/session-bookings/mine?page=${page}&limit=${limit}`,
      { signal },
    );
  },
  cancel(bookingId: string, csrfToken: string) {
    return request<{ booking: SessionBooking }>(`/api/v1/session-bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'PATCH',
      headers: { 'X-CSRF-Token': csrfToken },
    });
  },
};
