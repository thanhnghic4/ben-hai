/**
 * Only the pure logic is unit tested here — the shared attendance and scoring
 * functions touch neither the database nor the clock, which is exactly what
 * makes them worth testing and everything else not worth mocking.
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  moduleNameMapper: {
    '^@benhai/shared$': '<rootDir>/../../packages/shared/src/index.ts',
  },
};
