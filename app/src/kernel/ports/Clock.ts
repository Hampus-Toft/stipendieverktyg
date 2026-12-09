/**
 * # Clock — Port (interface)
 *
 * **What it does:** tells the current date and time. The builder stores when
 * each form version was built.
 *
 * **Why it is a port:** code that reads the system clock directly gives
 * different results every time it runs, which makes it impossible to test.
 * Tests pass a fixed clock instead.
 *
 * **What you will find here:** the {@link Clock} interface.
 *
 * **Implemented by:** `adapters/system/SystemClock.ts` (`SystemClock` for real
 * use, `FixedClock` for tests).
 *
 * @packageDocumentation
 */

/** Tells the time. */
export interface Clock {
  /** The current date and time. */
  now(): Date;
}
