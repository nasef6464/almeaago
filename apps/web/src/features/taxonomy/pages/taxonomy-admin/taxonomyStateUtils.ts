import type { SetStateAction } from 'react';

export function resolveSetStateAction<T>(prev: T, action: SetStateAction<T>): T {
  return typeof action === 'function' ? (action as (previous: T) => T)(prev) : action;
}
