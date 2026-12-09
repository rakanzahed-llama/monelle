/**
 * Discreet mode: a neutral name ("Notes") and icon in the browser tab, on the home
 * screen and inside the app, so Monelle doesn't stand out on a shared or checked phone.
 *
 * It's saved on her profile, and in a cookie on this device so the very first paint
 * (even the sign-in page) is already neutral.
 */
import appIconSvg from '../../public/icons/monelle.svg?raw'

export const DISCREET_COOKIE = 'mona_discreet'
export const APP_NAME = 'Monelle'
export const NEUTRAL_NAME = 'Notes'

const svg = (body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`)}`
/** The Monelle monogram (docs/design/logo), inline so the tab icon never needs its own request. */
export const APP_ICON = `data:image/svg+xml,${encodeURIComponent(appIconSvg.trim())}`
export const NEUTRAL_ICON = svg('<rect width="64" height="64" rx="14" fill="#f2f2f2"/><rect x="16" y="14" width="32" height="38" rx="4" fill="#fff" stroke="#9a9a9a" stroke-width="2.5"/><path d="M22 25h20M22 32h20M22 39h13" stroke="#9a9a9a" stroke-width="2.5" stroke-linecap="round"/>')

export const appName = (discreet: boolean) => (discreet ? NEUTRAL_NAME : APP_NAME)

export function isDiscreetCookie(cookie: string): boolean {
  return cookie.split(';').some((c) => c.trim() === `${DISCREET_COOKIE}=1`)
}

/** Remembers discreet mode on this device. Kept on sign-out, so the sign-in page stays neutral too. */
export function setDiscreetCookie(on: boolean): void {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = on ? `${DISCREET_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax${secure}` : `${DISCREET_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
  applyDiscreet(on)
}

/** Swaps the tab title and icon now, and keeps the title neutral as pages change. */
export function applyDiscreet(on: boolean): void {
  document.documentElement.toggleAttribute('data-discreet', on)
  for (const link of document.querySelectorAll('link[rel~="icon"]')) link.setAttribute('href', on ? NEUTRAL_ICON : APP_ICON)
  for (const link of document.querySelectorAll('link[rel="apple-touch-icon"]')) link.setAttribute('href', on ? '/icons/notes-180.png' : '/icons/monelle-180.png')
  for (const meta of document.querySelectorAll('meta[name="apple-mobile-web-app-title"]')) meta.setAttribute('content', on ? NEUTRAL_NAME : APP_NAME)
  // A different address makes the browser fetch the manifest again (it follows the cookie).
  for (const link of document.querySelectorAll('link[rel="manifest"]')) link.setAttribute('href', on ? '/manifest.webmanifest?d=1' : '/manifest.webmanifest')
  if (on) document.title = NEUTRAL_NAME
}

/**
 * Plain script, inlined in <head>, so the first paint is already neutral. While
 * discreet (html[data-discreet], also set when she turns it on), any page title is
 * replaced with the neutral name.
 */
export const discreetScript = `(function(){
  try{
    var name=${JSON.stringify(NEUTRAL_NAME)},icon=${JSON.stringify(NEUTRAL_ICON)};
    var html=document.documentElement;
    if(/(?:^|;\\s*)${DISCREET_COOKIE}=1(?:;|$)/.test(document.cookie))html.setAttribute('data-discreet','');
    function fix(){
      if(!html.hasAttribute('data-discreet'))return;
      if(document.title!==name)document.title=name;
      var ls=document.querySelectorAll('link[rel~="icon"]');for(var i=0;i<ls.length;i++)if(ls[i].getAttribute('href')!==icon)ls[i].setAttribute('href',icon);
      var t=document.querySelectorAll('link[rel="apple-touch-icon"]');for(var j=0;j<t.length;j++)if(t[j].getAttribute('href')!=='/icons/notes-180.png')t[j].setAttribute('href','/icons/notes-180.png');
      var m=document.querySelectorAll('meta[name="apple-mobile-web-app-title"]');for(var k=0;k<m.length;k++)if(m[k].getAttribute('content')!==name)m[k].setAttribute('content',name);
      var f=document.querySelectorAll('link[rel="manifest"]');for(var n=0;n<f.length;n++)if(f[n].getAttribute('href')!=='/manifest.webmanifest?d=1')f[n].setAttribute('href','/manifest.webmanifest?d=1');
    }
    fix();
    new MutationObserver(fix).observe(html,{subtree:true,childList:true,characterData:true});
  }catch(e){}
})();`
