# TriMemphis – "dream" redesign (Version 2)

A redesign of **trimemphis.com** built with **Astro + Tailwind CSS** and hosted as a **Cloudflare Worker**.

- **Audience:** people interested in triathlon coaching and services in and around Memphis, from first-timers to full Ironman.
- **Main action:** submit the "Tell us about your next race" form (on every page, anchored at `#start`).
- **Copy:** tightened from the live site. No new facts or stats; coach bios are shortened versions of the originals.

> Preview build: every page sends `noindex, nofollow` (meta tag + `X-Robots-Tag` header) and `robots.txt` disallows crawling. See **Going live**.

## Design

| | |
|---|---|
| Palette | Taken from the Tri Club shield: shield black `#231F20`, Tri cyan `#17B3DA` (deep `#0C7F9C` for text), pale lane water `#E9F7FB`, plus open-water buoy orange `#FF8A1F` for every action |
| Type | Barlow Condensed (headlines) + Barlow (body), self-hosted via Fontsource |
| Signature | "A coach for every leg of the race": the course in order (1 Swim → T1 → 2 Bike → T2 → 3 Run), each leg paired with its specialist coach, plus Kirsten Sass on technique across all three |
| Divider | A lane-rope stripe (cyan/orange floats) used sparingly |

## Pages

| URL | Notes |
|---|---|
| `/` | Hero, course strip, services, what coaching includes, form |
| `/triathlon-coach/` | Coaching details, distances, course strip, form |
| `/coaches/` | Four coach bios with anchors (`/coaches/#kevin-leathers` etc.) |
| `/bike-shipping/` | Five-step shipping process, packing videos, shipping request form |
| `/contact-us/` | Address, phone, map, form |
| `/privacy-policy/`, `/terms-and-conditions/` | Original text |
| `/tri-memphis/`, `/hello-world/`, `/category/uncategorized/`, `/author/finadmin/` | Leftover WordPress URLs → **301 redirect to `/`** (in `worker/index.ts`) |

Same URLs as the live site for the main pages, so existing links and search rankings carry over.

## What changed from the live site
- Every broken or dead link removed: dead Facebook pages, the defunct `halfironmanmemphis.com` shipment form (now the on-site shipping request form), "Meet Me" / "Learn More" / `#` buttons, the directory "Social Link Bank".
- Typos fixed ("Availible", "Hights", "hug difference", etc.).
- Outdated "2020 IRONMAN 70.3 Memphis" line removed.
- One form instead of two (contact + newsletter), with a "What are you training for?" field so leads arrive pre-qualified.
- Universal Analytics tag removed (UA stopped collecting data in 2024).
- LocalBusiness structured data (schema.org) added for local search.
- YouTube embeds use `youtube-nocookie.com`.

## Form submissions
Same Worker as Version 1 (`worker/index.ts`): submissions go to the `SUBMISSIONS` KV namespace (auto-created on first deploy) and include the visitor's goal.
- Export as CSV: set `npx wrangler secret put ADMIN_TOKEN`, then open `/api/submissions?token=...`
- Email alerts: enable Email Routing on the domain, verify the inbox, uncomment `send_email` in `wrangler.jsonc`, set `FORM_TO` / `FORM_FROM`.
- Spam protection: honeypot built in; optional Turnstile via `TURNSTILE_SECRET`.

## Questions for the client

1. **Lead inbox:** Which email address should form submissions go to? Anyone else to copy?
2. **Response time:** Can we promise a reply window (e.g. "within one business day")? The copy avoids promising one for now.
3. **Coaches:** Are Trevor, Clark, Kevin and Kirsten all still coaching, and are their bios current (e.g. Trevor's head-coach roles)? Any new coaches?
4. **Pairing:** Is it right to present Trevor as swim, Clark as bike, Kevin as run and Kirsten as overall technique?
5. **Pricing:** Can we show coaching packages, bike-fit or shipping prices? Even "starting at" prices lift form completions.
6. **Bike shipping:** Should bikes be shipped to 2545 Broad Ave? Any cut-off dates before races, box requirements, or fees to list? Which races do you usually support?
7. **Bike fitting:** Who does the fits, how long does one take, and is it done at Broad Ave?
8. **Photos:** Do you have real photos of your athletes, coaches at work, group rides or the shop? The current site uses stock photos; real ones would make the biggest difference.
9. **Proof:** Any athlete results or testimonials (with permission) we can quote?
10. **Social:** Current Facebook / Instagram / Strava links? The ones on the live site are dead.
11. **Newsletter:** Is the "Guide to the best places and businesses in Memphis for athletes" real? If so, we can bring it back as a download.
12. **Hours:** Should business hours be listed?
13. **Analytics:** GA4, Cloudflare Web Analytics, or both?
14. **Domain & DNS:** Who manages trimemphis.com DNS and the current WordPress hosting?

## Develop

```bash
npm install
npm run dev        # Astro dev server
npm run preview    # build + run the Worker locally (forms work) at http://localhost:8787
npm run deploy     # build + deploy (needs `npx wrangler login`)
```

## Deploying from GitHub (Cloudflare Workers Builds)
Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → this repo.
Build command `npm run build`, deploy command `npx wrangler deploy`. Every push to `main` redeploys.

## Going live
1. `wrangler.jsonc`: set `"NOINDEX": "false"`.
2. `public/robots.txt`: `User-agent: *` / `Allow: /` and add a sitemap; delete `public/_headers`.
3. Remove `<meta name="robots" content="noindex, nofollow">` from `src/layouts/Base.astro`.
4. Worker **Settings → Domains & Routes** → add `trimemphis.com`.
