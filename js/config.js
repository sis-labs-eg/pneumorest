// Cloudflare Worker configuration for Pneumorest request storage.
//
// The Worker URL (https://pneumorest-requests.sis-support-eg.workers.dev)
// is PUBLIC by design: visitors may only POST a new request to its
// insert-only /api/orders endpoint. Reading or updating orders requires
// team auth enforced server-side. NEVER put a team token, API token or
// any server secret in this file, in this repo, or in the front-end.
//
// Backend: Cloudflare D1 database "pneumorest-requests" +
// Worker "pneumorest-requests" (see cloudflare/ in this repo).
window.PNEUMOREST_WORKER = {
  url: 'https://pneumorest-requests.sis-support-eg.workers.dev'
};
