import { createFileRoute } from '@tanstack/react-router'
import { getCookie } from '@tanstack/react-start/server'
import { APP_NAME, DISCREET_COOKIE, NEUTRAL_NAME } from '~/lib/discreet'

/**
 * The web app manifest, so Monelle can be added to the home screen. In discreet mode
 * the installed app is called "Notes" with a plain icon.
 */
export const Route = createFileRoute('/manifest.webmanifest')({
  server: {
    handlers: {
      GET: () => {
        const discreet = getCookie(DISCREET_COOKIE) === '1'
        const name = discreet ? NEUTRAL_NAME : APP_NAME
        const icon = discreet ? 'notes' : 'monelle'
        const manifest = {
          name: discreet ? NEUTRAL_NAME : 'Monelle: money, one step at a time',
          short_name: name,
          id: '/',
          start_url: '/home',
          scope: '/',
          display: 'standalone',
          background_color: '#fbf5ef',
          theme_color: discreet ? '#f2f2f2' : '#fbf5ef',
          icons: [
            { src: `/icons/${icon}-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `/icons/${icon}-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            // The monogram's maskable version keeps the M and sun inside the safe circle Android crops to.
            { src: discreet ? '/icons/notes-512.png' : '/icons/monelle-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        }
        return new Response(JSON.stringify(manifest), {
          headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-cache', Vary: 'Cookie' },
        })
      },
    },
  },
})
