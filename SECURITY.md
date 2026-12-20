# Security policy

The current development version supports Next.js 16.5.x. Prefer the latest patch of the explorer and your supported Next.js version.

Report potential vulnerabilities privately through GitHub's private vulnerability reporting feature if enabled, or contact the repository owner privately. Do not post exploit details, raw HARs, credentials or proprietary analyzer data in public issues.

The dashboard is intended for use on a trusted local workstation only. It binds to IPv4 loopback, restricts the HTTP host and origin, and does not send bundle data to a remote service. It is not designed to be exposed through a reverse proxy or shared web hosting. Treat imported analysis and HAR data as sensitive.
