/**
 * # Feature toggles - User interface helper
 *
 * **What it does:** remembers which unfinished features the user has switched
 * on or off under "Experimental features". A toggle starts as its
 * {@link FEATURE_DEFAULTS | default} until the user changes it.
 *
 * **Why it exists:** a feature that takes several pull requests is merged a
 * piece at a time behind a toggle, so the app keeps working as before for
 * everyone who has not turned it on (CONTRIBUTING.md, section 4). When the
 * feature is finished, its toggle is turned on by default and later removed.
 *
 * **What you will find here:** {@link FEATURES}, {@link Feature},
 * {@link FEATURE_DEFAULTS}, {@link isFeatureOn} and {@link setFeature}.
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

/**
 * Whether each feature is on before the user changes it. A new feature
 * starts off; a finished one is turned on here before its toggle is removed.
 */
export const FEATURE_DEFAULTS: Readonly<Record<Feature, boolean>> = {
  formDesigner: true,
};

/** The remembered setting for a toggle. */
const settingKey = (feature: Feature) => `feature.${feature}`;

/**
 * Whether a feature is on.
 * @param feature - The toggle.
 * @returns What the user chose, or the feature's default when they never changed it.
 */
export function isFeatureOn(feature: Feature): boolean {
  const chosen = loadSetting(settingKey(feature));
  return chosen === "on" || (chosen !== "off" && FEATURE_DEFAULTS[feature]);
}

/**
 * Switches a feature on or off and remembers it between runs.
 * @param feature - The toggle.
 * @param on - `true` to switch it on.
 */
export function setFeature(feature: Feature, on: boolean): void {
  saveSetting(settingKey(feature), on ? "on" : "off");
}
