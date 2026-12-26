# Research notes

Everything the site says is backed by these notes. Each page ends with the AWS documentation, What's New posts, pricing pages and blogs it was checked against. All pages were verified on 2026-10-10; prices, quotas and launches were re-checked on 2026-12-24 (pages that were re-checked say so in their opening paragraph). Prices are USD list prices, mostly for Asia Pacific (Tokyo), taken from the AWS Price List API.

| # | Page | Covers |
| --- | --- | --- |
| 01 | [The map](01-overview.md) | Taxonomy of every path, one diagram, comparison matrix |
| 02 | [Site-to-Site VPN](02-site-to-site-vpn.md) | Termination options, tunnels, bandwidth, large tunnels, Concentrator, IKE options, MTU, quotas, pricing |
| 03 | [SD-WAN and Connect](03-sd-wan-and-connect.md) | Transit Gateway Connect, Cloud WAN Connect, tunnel-less Connect, appliances in a VPC |
| 04 | [Direct Connect](04-direct-connect.md) | Connections, VIFs, DX gateway, SiteLink, MACsec, resiliency, Japanese carrier services, lead times |
| 05 | [Hubs](05-hubs.md) | VGW, DX gateway, Transit Gateway, Cloud WAN, inspection, quotas, pricing |
| 06 | [Routing and path selection](06-routing-and-path-selection.md) | Exact evaluation orders for VPC route tables, VGW, TGW, Cloud WAN and DX; worked examples |
| 07 | [User and device access](07-user-access.md) | Client VPN, Verified Access, Session Manager, EC2 Instance Connect Endpoint, WorkSpaces |
| 08 | [The internet as the path](08-internet-paths.md) | Public endpoints, source-IP conditions, Global Accelerator, CloudFront VPC origins |
| 09 | [Private service access](09-private-service-access.md) | Gateway vs interface endpoints, PrivateLink, cross-Region PrivateLink, VPC Lattice |
| 10 | [Hybrid DNS](10-hybrid-dns.md) | Route 53 VPC Resolver endpoints, forwarding rules, Profiles, DNS Firewall, worked flows |
| 11 | [Edge and data paths](11-edge-and-data-paths.md) | Outposts, Local Zones, AWS Interconnect, DataSync, Storage Gateway, Snowball |
| 12 | [Security, operations and cost](12-security-and-operations.md) | Encryption per path, overlapping CIDRs, MTU table, observability, cost comparison |
| 13 | [Design patterns](13-design-patterns.md) | Reference architectures, decision tree, anti-patterns |
| 14 | [Why hybrid is hard](14-why-hybrid-is-hard.md) | Ranked confusion points with evidence and the site's fix for each |
| 15 | [Timeline](15-timeline.md) | Launches from 2009 to 2026 |
| 16 | [Glossary](16-glossary.md) | Terms with official Japanese names and what each is confused with |

## Direct Connect deep dive

[direct-connect/](direct-connect/README.md) holds the research notes behind the site's second page, the Direct Connect deep dive (`direct-connect/` on the site). They were the separate 0-draft/cross-connect repository until 2026-11-08. [direct-connect/10-pricing.md](direct-connect/10-pricing.md) is the only Direct Connect price list in this repository; the other pages link to it.
