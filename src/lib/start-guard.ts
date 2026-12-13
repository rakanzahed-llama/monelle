import { RESTARTED } from './ops-alert'
import { report } from './report-client'

const KEY = 'mona_restarted'
/** After an error in our own code. Short, because the crash can empty the page, Exit button included. */
const AFTER_ERROR_MS = 1_000
/** Everything has downloaded, yet the page still hasn't started. */
const AFTER_LOAD_MS = 15_000
/** A file that never finishes downloading. */
const AT_MOST_MS = 45_000

/**
 * Plain script, inlined in <head>. Very rarely the app crashes while a page is opening, and the page
 * is left blank or frozen: nothing she taps works. This reloads it, once. If that doesn't help it stays as it is,
 * so it can never reload over and over. Never after quick exit: the page is leaving for good.
 */
export const startGuardScript = `(function(){
  function check(){
    var h=document.documentElement;
    if(h.hasAttribute('data-ready')||h.hasAttribute('data-exited'))return;
    try{if(sessionStorage.getItem('${KEY}'))return;sessionStorage.setItem('${KEY}','1');if(!sessionStorage.getItem('${KEY}'))return}catch(e){return}
    location.reload()
  }
  function ours(u){return typeof u==='string'&&u.indexOf(location.origin+'/assets/')===0}
  window.addEventListener('error',function(e){
    var t=e.target;
    if(ours(e.filename)||(t&&t.tagName==='SCRIPT'&&ours(t.src)))setTimeout(check,${AFTER_ERROR_MS})
  },true);
  window.addEventListener('load',function(){setTimeout(check,${AFTER_LOAD_MS})});
  setTimeout(check,${AT_MOST_MS});
})();`

/** The page is up. If it took a reload to get here, note that in the private error log. */
export function pageStarted(): void {
  document.documentElement.dataset.ready = 'true'
  try {
    if (!sessionStorage.getItem(KEY)) return
    sessionStorage.removeItem(KEY)
  } catch {
    return
  }
  report(new Error(RESTARTED))
}
