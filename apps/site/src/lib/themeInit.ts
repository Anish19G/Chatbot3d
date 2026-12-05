/**
 * Runs in <head> before first paint, so the page never flashes the wrong
 * theme: the visitor's saved choice, else their device setting, else light.
 * Kept free of React so the server layout can import it.
 */
export const THEME_KEY = "aura-theme";

export const THEME_INIT = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}
if(t!=="light"&&t!=="dark"){t=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}
document.documentElement.dataset.theme=t})()`;
