# Fakebook Circusplace

The web edition of the cursed coffee table book. Live at https://fakebookcircus.place

Static site, no build step: `index.html`, `styles.css`, `app.js`, and `pages.js` (the book's 104 pages). Images are in `img/`.

Heckles and the Box Office run on Supabase (`heckle-config.js`). The Box Office takes print order requests (`print_orders` table) and Volume II submissions (`submissions` table, screenshots in the private `submissions` storage bucket). Visitors can only add to them; review them in the Supabase dashboard. `boxOffice: true` in `heckle-config.js` switches it on, and `?boxoffice-demo` previews it without sending anything.

Sideways book: Instagram's in-app browser (and any phone with rotation lock on) never turns to landscape, so phones in portrait get a sideways button in the nav and a tappable tip on arrival. It opens the site in a frame turned 90 degrees (`?sideways`), which always shows the book. Exiting lands the scrolling view on the same page; typing (heckles, the Box Office) hands back to the upright view.

© 2026 Craft Creative. All rights reserved.

Wood table texture: "Wood Table 001" by Poly Haven (CC0), https://polyhaven.com/a/wood_table_001
