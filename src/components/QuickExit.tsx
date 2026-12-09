/** A neutral page to land on. `location.replace` keeps Monelle out of the Back history. */
export const QUICK_EXIT_URL = 'https://www.google.com/search?q=weather+today'

/**
 * Plain script, inlined in <head>, so quick exit works the moment the page
 * appears, before React has loaded. Handles the button and Escape pressed twice.
 *
 * It blanks the screen, then signs her out on this device by removing the sign-in
 * cookies (no network wait), so nobody can open Monelle again without her password.
 * From the home-screen app the phone shows the weather page on top of Monelle, with an
 * X that would come straight back: if the app is ever shown again after a quick
 * exit, it goes to the sign-in page instead.
 */
export const quickExitScript = `(function(){
  var url=${JSON.stringify(QUICK_EXIT_URL)};
  var gone=false;
  function signOutHere(){
    try{
      var secure=location.protocol==='https:'?'; Secure':'';
      var cs=document.cookie.split(';');
      for(var i=0;i<cs.length;i++){var n=cs[i].split('=')[0].trim();if(n.indexOf('sb-')===0)document.cookie=n+'=; Path=/; Max-Age=0; SameSite=Lax'+secure}
    }catch(e){}
    try{for(var k=localStorage.length-1;k>=0;k--){var key=localStorage.key(k);if(key&&key.indexOf('sb-')===0)localStorage.removeItem(key)}}catch(e){}
    try{sessionStorage.clear()}catch(e){}
  }
  function toSignIn(){if(gone&&document.visibilityState!=='hidden')location.replace('/login')}
  function go(){
    if(gone)return;gone=true;
    var h=document.documentElement;h.setAttribute('data-exited','');h.style.display='none';document.title='';
    try{document.body&&(document.body.innerHTML='')}catch(e){}
    signOutHere();
    try{window.dispatchEvent(new Event('mona-quick-exit'))}catch(e){}
    // Home-screen app: when she (or anyone) closes the weather page, never show Monelle again.
    setTimeout(function(){
      document.addEventListener('visibilitychange',toSignIn);
      window.addEventListener('focus',toSignIn);
      window.addEventListener('pageshow',toSignIn);
    },600);
    location.replace(url)
  }
  document.addEventListener('click',function(e){
    var t=e.target&&e.target.closest&&e.target.closest('[data-quick-exit]');
    if(t){e.preventDefault();go()}
  },true);
  var last=0;
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;var now=Date.now();if(now-last<800)go();last=now;
  },true);
})();`

/**
 * Leaves the app instantly. Shown at the top right of every page as a small "Exit"
 * chip. It does not wait for sign-out or anything else on the network. Without
 * scripts it is still an ordinary link. The tap area is larger than the chip.
 */
export function QuickExit() {
  return (
    <a
      href={QUICK_EXIT_URL}
      data-quick-exit=""
      rel="noreferrer"
      aria-label="Quick exit"
      className="fixed top-[calc(18px+env(safe-area-inset-top))] right-4 z-[60] flex min-h-[34px] items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--card)_90%,transparent)] px-3 text-[13px] font-semibold text-soft no-underline shadow-card after:absolute after:-inset-[5px] after:content-['']"
      title="Leave this site now (or press Esc twice)"
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
      Exit
    </a>
  )
}
