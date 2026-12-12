// Plugin browser code, fetched and hash-verified into public/vendor by scripts/fetch-plugins.mjs (plugins.lock.json).
const vendor = (path) => new URL(`${import.meta.env.BASE_URL}vendor/${path}`, location.origin).href;
export const felucca = () => import(/* @vite-ignore */ vendor('felucca/runtime/browser/felucca-live.js'));
export const vizard = () => import(/* @vite-ignore */ vendor('vizard/src/browser/vizard-source.js'));
export const art = (path) => `${import.meta.env.BASE_URL}art/${path}`;
export const scoreUrl = (file) => `${import.meta.env.BASE_URL}scores/${file}`;
