import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // github/autoMerge.cts は含めない。Vite が .cts の型を取り除かず、coverage-v8 が解析に失敗するため。
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "html", "json-summary", "lcovonly"],
    },
  },
});
