/**
 * # Feature toggles - User interface helper
 *
 * **What it does:** lists the unfinished features the user can switch on or
 * off under "Experimental features", and remembers each choice. A toggle
 * starts as its default until the user changes it. When the list is empty,
 * the window hides the card.
 *
 * **Why it exists:** a feature that takes several pull requests is merged a
 * piece at a time behind a toggle, so the app keeps working as before for
 * everyone who has not turned it on (CONTRIBUTING.md, section 4). When the
 * feature is finished, its toggle is turned on by default and later removed
 * from {@link FEATURES}; the mechanism stays for the next one.
 *
 * **What you will find here:** {@link FEATURES}, {@link FeatureToggle},
 * {@link isFeatureOn} and {@link setFeature}.
 *
 * @packageDocumentation
 */
import { loadSetting, saveSetting } from "./settings";

/** One feature toggle under "Experimental features". */
export interface FeatureToggle {
  /** The feature's name: ASCII letters and digits, also used for the remembered setting (`feature.<name>`). */
  readonly name: string;
  /** Key of the checkbox's label, `settings-main-label-<name>`, written out in full so the locale test finds it. */
  readonly label: string;
  /** Whether the feature is on before the user changes it. A new feature starts off. */
  readonly defaultOn: boolean;
}

/**
 * Every feature toggle there is, in the order the card lists them. None is
 * open now; the last one, `formDesigner` (#135), was removed once it was finished.
 *
 * @example
 * ```ts
 * export const FEATURES: readonly FeatureToggle[] = [
 *   { name: "reviewWorkspace", label: "settings-main-label-reviewWorkspace", defaultOn: false },
 * ];
 * ```
 */
export const FEATURES: readonly FeatureToggle[] = [];

/** The remembered setting for a toggle. */
const settingKey = (feature: FeatureToggle) => `feature.${feature.name}`;

/**
 * Whether a feature is on.
 * @param feature - The toggle, an entry of {@link FEATURES}.
 * @returns What the user chose, or the feature's default when they never changed it.
 */
export function isFeatureOn(feature: FeatureToggle): boolean {
  const chosen = loadSetting(settingKey(feature));
  return chosen === "on" || (chosen !== "off" && feature.defaultOn);
}

/**
 * Switches a feature on or off and remembers it between runs.
 * @param feature - The toggle, an entry of {@link FEATURES}.
 * @param on - `true` to switch it on.
 */
export function setFeature(feature: FeatureToggle, on: boolean): void {
  saveSetting(settingKey(feature), on ? "on" : "off");
}
