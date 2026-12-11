# Read both sides of a solo terrain crossing

A terrain window shift needs the saved pages entering the window. It also needs
any **clipped** page leaving it, because the old window contains only part of
that page and the rest must survive in the archive. When both sets were cold,
the solo preflight waited for the entering reads before discovering the clipped
departures. This could force a second storage round even with room in the
first batch. The owner archive window move has a separate preflight.

The solo preflight now requests both sets in the same attempt. It still waits
for both and the existing cache checks before reserving overwritten pages or
remapping the active grid. The 12 terrain / 4 memory reply limits, steady-state
cache budget, durable validation, and save publication are unchanged.

## Reproduction

The focused regression fixes the crossing at x=1930, y=0 with one cold entering
page and clipped departures. One departing page contains a nonempty saved
fragment just outside the old active window. The first batch in baseline
`89e33f7f` misses the departing page. The candidate advances after the first
12-slot batch, with a complete checkpoint identical to a fully resident
reference. Neither the active grid nor its archive changes before the reads.

```sh
cargo test --locked -p crabsim --lib solo_remap_requests_entering_and_clipped_departing_pages_together
```

A separate matched run of the `page_round_budget` model replayed the same
3,600 canyon ticks at 12 terrain pages per round, 4 memory pages, six model
frames per read (200 ms), and 30 model frames per save (one second). Both
versions finished with byte-identical mover and active terrain, 168 read
batches, 470 blocked model frames and 129 peak resident sleeping pages. That
route did not benefit from this change. The targeted result is one avoidable
round less when both cold strips fit, not a route-wide speedup or a physical
phone-latency measurement.
