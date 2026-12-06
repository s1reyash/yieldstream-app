# Empty & Error State Audit for Dashboard Routes

Inventory of async surfaces across `app/` routes and their coverage for **loading**, **empty**, **error (with retry)**, and **offline RPC failure** states.

| Route | Loading | Empty | Error + Retry | Offline RPC | Notes |
| --- | --- | --- | --- | --- | --- |
| `/dashboard` (`app/dashboard/page.tsx`) | Partial | Partial | Missing retry | Missing | Needs explicit retry action and offline RPC banner |
| `/` (`app/page.tsx`) | Static | N/A | N/A | N/A | Landing page |
| `/docs/*` (`app/docs/**/page.tsx`) | Static | N/A | N/A | N/A | Static documentation routes |

## Next Steps
1. Add a shared `AsyncState` / `RpcErrorBanner` component with a `Retry` callback.
2. Wire `loading`, `empty`, `error`, and `offline` states into `app/dashboard/page.tsx`.
