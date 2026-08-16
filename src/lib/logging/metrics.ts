export interface Metrics {
  increment(name: string, tags?: Record<string, string>): void;
  observe(name: string, value: number, tags?: Record<string, string>): void;
}

class NoopMetrics implements Metrics {
  increment() {}
  observe() {}
}

let metricsImpl: Metrics = new NoopMetrics();

export function setMetrics(impl: Metrics) {
  metricsImpl = impl;
}

export const metrics: Metrics = {
  increment: (name, tags) => metricsImpl.increment(name, tags),
  observe: (name, value, tags) => metricsImpl.observe(name, value, tags),
};
