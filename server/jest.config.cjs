/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  // Use the ESM preset so ts-jest honours the project's NodeNext module setting.
  // This prevents the duplicate-__filename error that occurs when app.ts's
  // `import.meta.url` usage is compiled to CommonJS.
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  // Exclude the globalSetup helper from being treated as a test suite.
  testPathIgnorePatterns: ['/node_modules/', '/src/tests/globalSetup\\.ts$'],
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      useESM: true,
      tsconfig: {
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        esModuleInterop: true,
        strict: false,
        skipLibCheck: true,
      },
    }],
  },
  // Map .js imports → source .ts files (NodeNext emits .js extensions)
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  // Probe DB availability once before any suite runs; sets DB_AVAILABLE env var.
  globalSetup: './src/tests/globalSetup.ts',
  testTimeout: 30000,
  verbose: true,
  forceExit: true,
  detectOpenHandles: true,
};
