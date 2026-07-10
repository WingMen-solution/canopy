// Business-rule configuration (spec §2.3, §2.4, §7).
// Point-decay constants live in core/points.ts next to the math they govern.

/** Auto-approve the release step if the current parent doesn't respond (spec §2.4, toggleable). */
export const SWITCH_AUTO_RELEASE_ENABLED = true;

/** Days before a pending_release request auto-releases (or expires when the toggle is off). */
export const SWITCH_RELEASE_TIMEOUT_DAYS = 14;
