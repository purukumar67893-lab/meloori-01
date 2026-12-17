import { useSyncExternalStore } from 'react';

interface PlaybackClockState {
  currentTime: number;
  duration: number;
}

let state: PlaybackClockState = { currentTime: 0, duration: 0 };
const listeners = new Set<() => void>();

export const playbackClock = {
  get: (): PlaybackClockState => state,
  set: (currentTime: number, duration: number) => {
    const nextDuration = duration > 0 ? duration : state.duration;
    if (state.currentTime === currentTime && state.duration === nextDuration) {
      return;
    }
    state = { currentTime, duration: nextDuration };
    listeners.forEach((listener) => listener());
  },
  reset: (duration = 0) => {
    state = { currentTime: 0, duration };
    listeners.forEach((listener) => listener());
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function usePlaybackClock(): PlaybackClockState {
  return useSyncExternalStore(playbackClock.subscribe, playbackClock.get, playbackClock.get);
}
