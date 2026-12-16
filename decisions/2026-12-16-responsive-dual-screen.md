## 2026-12-16 · Cap safe-area insets on wide touch screens; slimmer composer on short ones

An unfolded dual-screen phone (wide, coarse pointer) reported large safe-area insets, leaving gaps above and below the app. On touch screens at least 768px wide the insets now go through `--safe-top`/`--safe-bottom`, capped at 24px/20px (an iPad's). Folded (touch, height ≤ 800px) the composer uses a one-line textarea (grows to 96px), drops the context percentage and tightens its button bar, so the transcript keeps the room.
