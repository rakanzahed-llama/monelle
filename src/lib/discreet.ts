/**
 * Discreet mode: a neutral name ("Notes") and icon in the browser tab, on the home
 * screen and inside the app, so Monelle doesn't stand out on a shared or checked phone.
 * Inside the app every "Monelle" on screen is swapped too (RENAMES), and the page stays
 * hidden, all but Exit, until that's done.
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

/**
 * In discreet mode every "Monelle" on screen is swapped, in this order, so a sentence still reads well:
 * "Ask Monelle about it" becomes "Ask the assistant about it", the Ask Monelle page is "Assistant",
 * Monelle Plus is "Plus", and the name itself is "Notes", like the home screen.
 */
export const RENAMES: [pattern: string, flags: string, replacement: string][] = [
  ['Ask Monelle (?=(?:about|to|something|anything)\\b)', 'g', 'Ask the assistant '],
  ['\\bask Monelle\\b', 'g', 'ask the assistant'],
  ['Ask Monelle', 'g', 'Assistant'],
  ['Monelle Plus', 'g', 'Plus'],
  ['Monelle[’\']s\\b', 'g', 'Notes’'],
  ['Monelle', 'g', NEUTRAL_NAME],
]

/** What a piece of text says in discreet mode (the same swaps the page script makes). */
export function neutralText(text: string): string {
  return RENAMES.reduce((s, [p, f, r]) => s.replace(new RegExp(p, f), r), text)
}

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
    // The name in the page itself. Only once React has started (data-ready), so the page it
    // starts from is still the one the server sent; until then the page is hidden (app.css).
    var R=${JSON.stringify(RENAMES)}.map(function(r){return[new RegExp(r[0],r[1]),r[2]]});
    var SKIP={SCRIPT:1,STYLE:1,NOSCRIPT:1,TEXTAREA:1},ATTRS=['aria-label','placeholder','title','alt'];
    function swap(v){for(var i=0;i<R.length;i++)v=v.replace(R[i][0],R[i][1]);return v}
    function text(n){var v=n.nodeValue;if(!v||v.indexOf('Monelle')<0||(n.parentNode&&SKIP[n.parentNode.nodeName]))return;var w=swap(v);if(w!==v)n.nodeValue=w}
    function attrs(e){for(var i=0;i<ATTRS.length;i++){var a=e.getAttribute(ATTRS[i]);if(a&&a.indexOf('Monelle')>=0)e.setAttribute(ATTRS[i],swap(a))}}
    function walk(r){
      if(r.nodeType===3)return text(r);
      if(r.nodeType!==1||SKIP[r.nodeName])return;
      attrs(r);
      var t=document.createTreeWalker(r,5,{acceptNode:function(n){return n.nodeType===1&&SKIP[n.nodeName]?2:1}}),n;
      while((n=t.nextNode()))n.nodeType===3?text(n):attrs(n);
    }
    var started=false;
    function start(){
      if(started||!document.body)return;
      started=true;
      walk(document.body);
      new MutationObserver(function(ms){
        if(!html.hasAttribute('data-discreet'))return;
        for(var i=0;i<ms.length;i++){var m=ms[i];
          if(m.type==='characterData')text(m.target);
          else if(m.type==='attributes')attrs(m.target);
          else for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j]);
        }
      }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
      html.setAttribute('data-renamed','');
    }
    function maybe(){if(html.hasAttribute('data-discreet')&&(html.hasAttribute('data-ready')||html.hasAttribute('data-exited')))start()}
    new MutationObserver(maybe).observe(html,{attributes:true,attributeFilter:['data-ready','data-discreet','data-exited']});
    // If the app never starts, show the page anyway (renamed) rather than leave it blank.
    setTimeout(function(){if(html.hasAttribute('data-discreet'))start()},8000);
  }catch(e){}
})();`
