import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Keep local builds at the root; Pages supplies its repository subdirectory at build time.
const base = process.env.PAGES_BASE_PATH || "/";

// Cache the static workspace so it can be reopened without a connection.
export default defineConfig({
    base,
    plugins: [
        vue(),
        VitePWA({
            registerType: "autoUpdate",
            base,
            scope: base,
            manifest: {
                name: "知枝 · 知识图谱",
                short_name: "知枝",
                lang: "zh-CN",
                start_url: base,
                scope: base,
                display: "standalone",
                theme_color: "#f8f7fc",
                background_color: "#f8f7fc",
                icons: [
                    { src: `${base}icon.svg`, sizes: "any", type: "image/svg+xml", purpose: "any" },
                    { src: `${base}icon-192.png`, sizes: "192x192", type: "image/png" },
                    { src: `${base}icon-512.png`, sizes: "512x512", type: "image/png" },
                ],
            },
            workbox: {
                globPatterns: ["**/*.{js,css,html,webmanifest,svg,png}"],
            },
        }),
    ],
});
