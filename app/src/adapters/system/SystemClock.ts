/**
 * # SystemClock, FixedClock — Adapters for the `Clock` port
 *
 * **Library:** none.
 *
 * **What it does:** {@link SystemClock} gives the real time; {@link FixedClock}
 * always gives the same time, so tests produce the same result every run.
 *
 * @packageDocumentation
 */
import type { Clock } from "../../kernel/ports";

/** The computer's clock. */
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** A clock that is stopped at one moment, for tests and reproducible builds. */
export class FixedClock implements Clock {
  /** @param at - The moment this clock always shows. */
  constructor(private readonly at: Date) {}
  now(): Date {
    return new Date(this.at.getTime());
  }
}
