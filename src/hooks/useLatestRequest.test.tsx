import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLatestRequest } from './useLatestRequest.ts';

describe('useLatestRequest', () => {
  it('keeps only the most recent request current', () => {
    const { result } = renderHook(() => useLatestRequest());
    const first = result.current.begin();
    expect(first()).toBe(true);
    const second = result.current.begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });

  it('cancel supersedes the request in flight', () => {
    const { result } = renderHook(() => useLatestRequest());
    const request = result.current.begin();
    result.current.cancel();
    expect(request()).toBe(false);
  });

  it('no request is current after unmount', () => {
    const { result, unmount } = renderHook(() => useLatestRequest());
    const request = result.current.begin();
    unmount();
    expect(request()).toBe(false);
  });

  it('is stable across renders, so it can sit in dependency lists', () => {
    const { result, rerender } = renderHook(() => useLatestRequest());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
