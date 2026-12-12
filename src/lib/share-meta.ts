/**
 * What search results and link previews (texts, WhatsApp, email) show for Monelle.
 * Only on public pages: welcome, sign-up and sign-in. Signed-in pages add nothing,
 * so a shared or saved link to her own data never describes it.
 * The image needs a full address, so it uses the live domain.
 */
export const SITE_ORIGIN = 'https://monelle.app'

export const SHARE_DESCRIPTION =
  'Monelle helps women look after the household money on their own after a separation, a divorce or the loss of a partner. See what you can spend each week, keep track of bills and support payments, and put a little aside. Free and private.'

export function shareMeta(title: string, path: string) {
  return [
    { title },
    { name: 'description', content: SHARE_DESCRIPTION },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'Monelle' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: SHARE_DESCRIPTION },
    { property: 'og:url', content: `${SITE_ORIGIN}${path}` },
    { property: 'og:image', content: `${SITE_ORIGIN}/icons/monelle-512.png` },
    { name: 'twitter:card', content: 'summary' },
  ]
}
