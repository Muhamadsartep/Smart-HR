/**
 * Identifiers for the rows the test run owns.
 *
 * Everything the suite creates carries one of these names so a crashed run
 * leaves an obvious trail, and so teardown can clean up by name without
 * guessing. Nothing here may collide with real HR data.
 */
export const FIXTURE = {
  roleName:      '__jest_admin__',
  employeeCode:  '__JEST_FIXTURE__',
  email:         'jest.fixture@invalid.test',
  siteName:      '__jest_site__',
  /** Roster template whose window is derived per-test from the current time. */
  shiftTemplate: '__JEST_SHIFT__',
  /** Roster template standing in for a day off: start equals end. */
  offTemplate:   '__JEST_OFF__',
} as const;

/** Env keys globalSetup uses to hand the fixture to the test workers. */
export const FIXTURE_ENV = {
  available:  'DB_AVAILABLE',
  email:      'JEST_FIXTURE_EMAIL',
  password:   'JEST_FIXTURE_PASSWORD',
  employeeId: 'JEST_FIXTURE_EMPLOYEE_ID',
} as const;
