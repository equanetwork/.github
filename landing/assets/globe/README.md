# Hero globe assets

Copied from the accepted local globe study (October 26, 2026).

`geography.json` contains Natural Earth 1:110m land boundaries, public domain,
plus the decorative coastal weave and connections generated for the Equa study.
Connections are illustration, not a factual map of Equa infrastructure.

R25 bakes 70 coast-to-coast great-circle routes into this geography. The original
44 routes meet exact coastline vertices; 24 shore-to-shore additions replace
R19's detached Arctic, Southern Ocean and Mediterranean routes. Every endpoint
joins a permanent coast, including endpoints behind the horizon or viewport.
R25 adds Japan–Chile and Fiji–Ecuador through the open South Pacific while
preserving all 68 R24 routes. The coastline, coastal weave and crossing geometry
are unchanged.
Run `node gesture-r25/tools/build-connected-routes.cjs` to regenerate the routes
from the preserved R24 source, then regenerate the fallback below.

Source: https://www.naturalearthdata.com/about/terms-of-use/

R20 regenerates the static SVG with the site's initial pose (longitude -25,
latitude 12, roll -23.5), matching projection and thin non-scaling strokes.
Run `node gesture-r25/tools/build-globe-fallback.cjs` to regenerate it using the
same anchored route data as the live canvas.
It is reserved for no-script and error states. Normal loading keeps the globe
hidden until the first correctly sized canvas frame has painted, so a slow
module or geography request never swaps a different still for the live globe.

The copied d3-array 3.2.4 and d3-geo 3.1.1 bundles retain their upstream copyright
headers and match the existing local study dependencies. No runtime CDN is used.
