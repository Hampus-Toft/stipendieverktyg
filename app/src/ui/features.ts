/**
 * # Feature toggles - User interface helper
 *
 * **What it does:** remembers which unfinished features the user has switched
 * on under "Experimental features". Every toggle is off until the user turns it on.
 *
 * **Why it exists:** a feature that takes several pull requests is merged a
 * piece at a time behind a toggle, so the app keeps working as before for
 * everyone who has not turned it on (CONTRIBUTING.md, section 4). When the
 * feature is finished, its toggle is turned on by default and later removed.
 *
 * **What you will find here:** {@link FEATURES}, {@link Feature},
 * {@link isFeatureOn} and {@link setFeature}.
 *
 * @packageDocumentation
 */
import { loadSetting, saveSetting } from "./settings";

/**
 * Every feature toggle there is.
 * - `formDesigner`: edit the forms in the app instead of in Excel (ADR 0015, #135).
 */
export const FEATURES = ["formDesigner"] as const;

/** The name of one feature toggle. */
export type Feature = (typeof FEATURES)[number];

/** The remembered setting for a toggle. */
const settingKey = (feature: Feature) => `feature.${feature}`;

/**
 * Whether the user has switched a feature on.
 * @param feature - The toggle.
 * @returns `true` only if it was switched on; off when nothing is remembered.
 */
export function isFeatureOn(feature: Feature): boolean {
  return loadSetting(settingKey(feature)) === "on";
}

/**
 * Switches a feature on or off and remembers it between runs.
 * @param feature - The toggle.
 * @param on - `true` to switch it on.
 */
export function setFeature(feature: Feature, on: boolean): void {
  saveSetting(settingKey(feature), on ? "on" : "off");
}
