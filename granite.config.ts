import { defineConfig } from "@apps-in-toss/web-framework/config";

export default defineConfig({
  appName: "agriboard",
  brand: {
    displayName: "밭값",
    primaryColor: "#1C5B3E",
    icon: "", // 화면에 노출될 앱의 아이콘 이미지 주소로 바꿔주세요.
  },
  web: {
    host: "localhost",
    port: 5175,
    commands: {
      dev: "vite dev",
      build: "vite build",
    },
  },
  permissions: [],
  outdir: "dist",
});
