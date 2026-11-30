/* Plausible (self-hosted, cookieless): queue calls until the script has loaded. Hash routing = one pageview per page.
   Opt-out lives in Settings (localStorage plausible_ignore, honoured by the Plausible script). */
window.plausible = window.plausible || function () { (plausible.q = plausible.q || []).push(arguments); };
plausible.init = plausible.init || function (i) { plausible.o = i || {}; };
plausible.init({ hashBasedRouting: true });
