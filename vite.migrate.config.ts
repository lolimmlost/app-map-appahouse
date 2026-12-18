/**
 * Bundles scripts/migrate.ts with its dependencies into
 * .output/migrate/migrate.mjs, so the Docker image can run migrations without
 * node_modules. Run by `npm run build`.
 */
import { defineConfig } from "vite"
import viteTsConfigPaths from "vite-tsconfig-paths"

export default defineConfig({
    plugins: [viteTsConfigPaths({ projects: ["./tsconfig.json"] })],
    publicDir: false,
    ssr: { noExternal: true, target: "node" },
    build: {
        ssr: "scripts/migrate.ts",
        outDir: ".output/migrate",
        emptyOutDir: true,
        target: "node22",
        rolldownOptions: {
            external: ["pg-native"],
            output: { entryFileNames: "migrate.mjs", format: "esm" }
        }
    }
})
