export default {
  test: {
    hookTimeout: 180000,
    testTimeout: 60000,
    fileParallelism: false,
    setupFiles: ["tests/env.js"],
  },
};
