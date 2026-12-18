## 2026-12-18 · Sidebar: pin, filter, collapse all, and remembered folding

With many repositories the sidebar got long. It now has:
- **Pin to top** in a repository's context menu. Pinned repositories sit in a "Pinned" block above the rest, outside the organisation groups.
- **Filter box**, shown once there are six or more repositories. It matches repository names (showing all their sessions) and session titles (showing only the matching ones), and opens everything it finds.
- **Collapse/expand all** button beside the Repositories label.
- Which repositories and organisations are folded, and the pins, are remembered across restarts (`localStorage`, like "show archived").

Why: user asked for ways to keep a large sidebar tidy. All client-side; pins are per device for now.
