/* Plausible (self-hosted, cookieless): queue calls until the script has loaded. Pages are real paths (History API), which the script tracks by itself.
   Opt-out lives in Settings (localStorage plausible_ignore, honoured by the Plausible script). */
window.plausible = window.plausible || function () { (plausible.q = plausible.q || []).push(arguments); };
plausible.init = plausible.init || function (i) { plausible.o = i || {}; };
plausible.init({ hashBasedRouting: false });
