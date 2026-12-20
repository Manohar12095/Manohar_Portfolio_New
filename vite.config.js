import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import inNetCalendarHandler from "./api/in-net-calendar.js";

function inNetCalendarDevPlugin(env) {
  const applyEnv = () => {
    const keys = [
      "VITE_SUPABASE_URL",
      "VITE_SUPABASE_ANON_KEY",
      "IN_NET_CALENDAR_URL",
      "IN_NET_CALENDAR_SUPABASE_URL",
      "IN_NET_CALENDAR_ANON_KEY",
      "IN_NET_CALENDAR_EMAIL",
      "IN_NET_CALENDAR_PASSWORD",
      "IN_NET_CALENDAR_API_KEY",
      "IN_NET_CALENDAR_TIMEZONE",
    ];
    for (const key of keys) {
      if (env[key] && !process.env[key]) {
        process.env[key] = env[key];
      }
    }
  };

  const attachMiddleware = (middlewares) => {
    middlewares.use("/api/in-net-calendar", async (req, res, next) => {
      try {
        applyEnv();
        await inNetCalendarHandler(req, res);
      } catch (err) {
        if (!res.headersSent) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              ok: false,
              connected: false,
              requiresAuth: true,
              accountEmail: env.IN_NET_CALENDAR_EMAIL || "manoharorignal@gmail.com",
              loginUrl: "https://in-net-calendar.vercel.app/login",
              events: [],
              error: err?.message || "Calendar proxy error",
            })
          );
        } else {
          next(err);
        }
      }
    });
  };

  return {
    name: "in-net-calendar-proxy",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react(), inNetCalendarDevPlugin(env)],
    build: {
      target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
      chunkSizeWarningLimit: 1200,
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          // Split core vendor, Supabase, icons, and heavy 3D WebGL chunks for fast initial paint & caching.
          manualChunks: {
            "react-vendor": ["react", "react-dom", "react-router-dom"],
            supabase: ["@supabase/supabase-js"],
            icons: ["lucide-react"],
            three: ["three", "@react-three/fiber"],
          },
        },
      },
    },
  };
});
