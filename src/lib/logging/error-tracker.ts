export interface ErrorTracker {
  capture(error: unknown, context?: Record<string, unknown>): void;
}

class NoopErrorTracker implements ErrorTracker {
  capture() {}
}

let tracker: ErrorTracker = new NoopErrorTracker();

export function setErrorTracker(impl: ErrorTracker) {
  tracker = impl;
}

export const errorTracker: ErrorTracker = {
  capture: (error, context) => tracker.capture(error, context),
};
