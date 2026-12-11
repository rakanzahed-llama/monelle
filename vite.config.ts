import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

export default defineConfig({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // nitro builds the server for the host it runs on (Vercel is detected automatically).
  plugins: [
    tailwindcss(),
    tanstackStart(),
    nitro({
      vercel: {
        // Run the server next to the Supabase database (Tokyo). Change both together.
        functions: { regions: ['hnd1'] },
        // Daily reminders at 14:00 UTC, and the alert email to whoever runs Monelle at 06:00 UTC.
        // Vercel sends CRON_SECRET with each run.
        config: {
          version: 3,
          crons: [
            { path: '/api/cron/reminders', schedule: '0 14 * * *' },
            { path: '/api/cron/alerts', schedule: '0 6 * * *' },
          ],
        },
      },
    }),
    viteReact(),
  ],
})
