# Oslo 2028 comparison

Current address search and current district remain authoritative and the default. The
build-time environment variable `PUBLIC_OSLO_2028_PREVIEW=1` adds an Oslo-only
comparison toggle. It does not change any API, D1 data, or date-based behavior.

The comparison draws today's district shapes from the existing API and displays
the eight **preliminary** future district polygons and Marka from
[Oslo kommune's published comparison map](https://www.oslo.kommune.no/statistikk/slik-regner-du-om-statistikk-til-de-nye-bydelene/),
retrieved 2026-12-14. Pan/zoom and the selected address marker match in the two panes.
Future address labels are geographic estimates based on the chart geometry. The
municipality's address spreadsheet is a different, more precise source for
addresses near preliminary boundaries; the statistical crosswalk is not an address source.
Do not use a name or bare numeric code as a cross-version ID.

Update the snapshot with `python3 scripts/update-oslo-2028.py`, review the diff,
and verify geometry before publishing. The script contains no address records and
extracts only the nine future geometries, not the chart code, metadata or split-area layers.

Local preview: `PUBLIC_OSLO_2028_PREVIEW=1 bun run --cwd app dev`.
Before any official 2028 switch, verify the final source and exact address mapping,
then review that separately from this display-only feature.

The isolated Workers PR preview enables the flag for the `oslo-2028` branch only.
Production CI does not enable it. Opt in from the production build environment
only after review.
