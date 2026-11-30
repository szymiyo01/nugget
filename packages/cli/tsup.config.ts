import { defineConfig } from "tsup";
export default defineConfig({ entry: ["src/cli.ts"], format: ["esm"], clean: true, noExternal: ["@nuggetai/core"], target: "node18" });
