declare const SYNC_WITH_TODOIST_FIXTURE_MODE: boolean;

// Replaced with a literal at build time, so production builds drop every branch guarded by it
// along with the fixture modules only those branches import.
export const fixtureModeEnabled: boolean = SYNC_WITH_TODOIST_FIXTURE_MODE;
