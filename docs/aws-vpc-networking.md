---
layout: default
title: AWS VPC Networking
permalink: /docs/aws-vpc-networking.html
lang: en
ja_url: /ja/docs/aws-vpc-networking.html
---

# AWS VPC Networking

Last reviewed: 2026-12-20

Use routing when workloads need general IP reachability, PrivateLink when a consumer needs one published service, and VPC endpoints for private access to supported AWS APIs. Each method has a different traffic path and trust boundary. A valid route does not prove that DNS, a security group, a network ACL, an endpoint policy, IAM, TLS, or the application will allow the request.

## 0. One-line model

> **Transit Gateway is a road; PrivateLink is a service entrance. An interface endpoint is in the consumer VPC; the provider NLB is on the service side. Direct Connect is the physical path between routers.**

<figure tabindex="0"><img src="{{ '/docs/assets/vpc-networking.svg' | relative_url }}" alt="AWS network connectivity patterns"><figcaption>Transit Gateway provides routed connectivity; PrivateLink exposes a specific service.</figcaption></figure>

### Contents

- [0. One-line model](#0-one-line-model)
- [1. VPC building blocks](#1-vpc-building-blocks)
- [2. ALB and NLB](#2-alb-and-nlb)
- [3. What network connectivity provides](#3-what-network-connectivity-provides)
- [4. VPC peering](#4-vpc-peering)
- [5. Transit Gateway](#5-transit-gateway)
- [6. PrivateLink](#6-privatelink)
- [7. Interface and gateway endpoints](#7-interface-and-gateway-endpoints)
- [8. VPC Lattice](#8-vpc-lattice)
- [9. Shared VPC](#9-shared-vpc)
- [10. Direct Connect and on-premises access](#10-direct-connect-and-on-premises-access)
- [11. Pattern comparison](#11-pattern-comparison)
- [12. Decision order for migrations](#12-decision-order-for-migrations)
- [13. Representative architectures](#13-representative-architectures)
- [14. Troubleshooting](#14-troubleshooting)
- [15. Common misconceptions](#15-common-misconceptions)
- [16. Glossary](#16-glossary)
- [17. Official documentation](#17-official-documentation)

## 1. VPC building blocks

### 1.1 VPC and CIDR ranges

A VPC is a regional virtual network with IPv4 and/or IPv6 CIDR ranges. Plan ranges against the organization’s address-allocation scheme before creating the VPC. The VPC CIDR must not overlap with networks that require ordinary routed connectivity to it.

### 1.2 CIDR overlap

VPC peering and ordinary Transit Gateway routing require non-overlapping address ranges for the relevant networks. If ranges overlap, route selection cannot reliably distinguish the same destination address in both networks. Renumbering may be the right long-term fix; PrivateLink can expose a service without routing the two VPC CIDR spaces together.

Transit Gateway also offers 1:1 NAT on an attachment. It maps a CIDR to another CIDR of the same length, so overlapping networks can reach each other through translated addresses. It is stateless and IPv4 only. When both sides use the same CIDR, translate both. It cannot be used on a VPC attachment that has appliance mode enabled.

Check all VPC, on-premises, VPN, and future allocation ranges, not only the two application VPCs.

### 1.3 Subnets

A subnet is an IPv4 or IPv6 address range in one Availability Zone. A subnet is not public because it is named “public.” Its route table, address assignment, and security controls determine its behavior. For resilient zonal design, select subnets in each intended AZ and verify that the relevant endpoint or attachment is present there.

### 1.4 Route tables

A subnet route table maps destination prefixes to next hops. The most specific matching route is selected. A subnet needs both a forward path to a destination and a valid return path. VPC route tables and Transit Gateway route tables are separate and must be reviewed separately.

### 1.5 Public and private subnets

A public IPv4 subnet normally has a route to an Internet Gateway, and an instance or network interface needs a public IPv4 address for direct IPv4 internet communication. A private subnet does not route directly to an Internet Gateway. It may route outbound IPv4 traffic through a NAT Gateway, or use service-specific VPC endpoints.

IPv6 has separate route targets and egress-only internet gateway behavior. Do not infer IPv6 connectivity from IPv4 routes.

### 1.6 Internet Gateway and NAT Gateway

An Internet Gateway provides internet routing for a VPC when routes and addresses permit it. A NAT Gateway lets private-subnet resources initiate IPv4 connections to external destinations; it does not accept unsolicited inbound connections. Consider AZ placement and failure domains. A single NAT Gateway can create cross-AZ paths or a single-AZ dependency; one per AZ changes both resilience and fixed cost. A regional NAT Gateway is a single gateway that expands across the AZs where the VPC has workloads and needs no public subnet. It is billed per AZ, expansion into a new AZ can take up to 60 minutes, and it does not support private NAT.

NAT charges can include hourly use, data processing, and data transfer. A NAT route is broad egress, not a replacement for destination controls or application authorization.

### 1.7 Security groups

A security group is a stateful firewall associated with a network interface. Return traffic for an allowed connection is automatically permitted by connection tracking. Use source security-group references when they represent the intended trust boundary. Middleboxes and cross-network paths can affect whether a reference is valid; check feature support rather than assuming the reference follows every forwarded packet.

### 1.8 Network ACLs

A network ACL is a stateless subnet-level filter. It evaluates inbound and outbound traffic separately, so return paths and ephemeral ports may need explicit rules. When troubleshooting, inspect the source subnet and destination subnet ACLs in both directions.

### 1.9 DNS

Routing operates on addresses; DNS maps names to addresses. Check where a query is sent, which resolver answers, and whether the answer is a private endpoint address or a public address. Private hosted-zone associations, Route 53 Resolver rules, inbound/outbound endpoints, and endpoint private-DNS settings are distinct parts of the design.

When a private hosted zone matches the queried domain but has no such record, the answer is NXDOMAIN by default; the public zone of the same name is not consulted. Public DNS fallback, an option of the Advanced tier that is off by default, returns the public answer instead.

When a name resolves to a public address, opening a security group on a private interface will not make the client use that interface. Record the answer from the actual client network.

## 2. ALB and NLB

### 2.1 Why use a load balancer?

A load balancer provides a stable listener and chooses healthy targets. It separates client addressing from task or instance replacement, supports health checks, and can distribute requests across targets and AZs. It does not create network reachability by itself; routes, security groups, listener rules, and target health must also work.

### 2.2 Application Load Balancer

An ALB works at HTTP request level. It can route by host and path, terminate TLS, and integrate with supported authentication and web-application controls. Use it when HTTP semantics and request routing matter. Check listener certificates, SNI/host behavior, listener rules, target protocol, health-check path, and target security groups.

### 2.3 Network Load Balancer

An NLB forwards TCP, TLS, and UDP flows at the connection level. It supports static addresses per enabled AZ and high connection scale. Choose it when the protocol, static addressing, or PrivateLink service integration needs an NLB. Confirm target type, health checks, TLS termination or pass-through, client address behavior, and cross-zone settings.

### 2.4 `internal` and `internet-facing`

An internal load balancer uses private addresses. An internet-facing load balancer has internet-routable front-end addresses. The scheme alone does not authorize access. Routes, security groups, listeners, and healthy targets still govern the path.

### 2.5 Why PrivateLink uses an NLB

An endpoint service is backed by an NLB or Gateway Load Balancer. The consumer places an interface endpoint ENI in its own VPC; the provider publishes an endpoint service. This avoids a routed connection between the consumer and provider VPC CIDRs. A provider can use a supported NLB-to-ALB target arrangement when both PrivateLink and ALB HTTP routing are required; verify current target-type and health-check constraints.

With PrivateLink, the provider target generally sees the NLB-side address rather than the original consumer address. Proxy Protocol v2 can carry client and endpoint connection metadata to supported targets. Confirm application support and handling before enabling it.

## 3. What network connectivity provides

Connecting networks provides an address path. It does not prove that an application accepts a request or identify the user behind it.

```text
Route table       Where should this packet go?
Security group    Is this network flow allowed at the interface?
DNS               Which address does this name resolve to?
IAM / token / TLS Who is calling, and may they perform this operation?
```

Peering and Transit Gateway provide routed connectivity. PrivateLink exposes a service-specific entrance. VPC Lattice provides service-to-service connectivity and policy features. The right choice depends on scope, direction, CIDR overlap, ownership, and organizational standards.

## 4. VPC peering

### 4.1 What it is

VPC peering is a direct private IP connection between two VPCs. It is non-transitive: a VPC cannot use one peering connection to route through a second VPC to reach a third. The participating CIDR ranges must not overlap for ordinary IP routing.

### 4.2 Setup sequence

1. Create the peering request from one VPC.
2. Accept it from the peer owner, including in the other account if applicable.
3. Add a route to the peer CIDR in every required source subnet route table.
4. Add the return route in the other VPC’s route tables.
5. Permit the flow through security groups and network ACLs.
6. Configure DNS resolution options if private names must resolve across the connection.
7. Test from the actual client and verify both directions.

### 4.3 Traffic sequence

```text
Client in VPC A
  → subnet route for VPC B CIDR → peering connection
  → destination subnet route and security controls in VPC B
  → target
  ← return route in VPC B → peering → route in VPC A
```

The request can fail even when the peering state is active if either VPC route table or a security control is missing.

### 4.4 Constraints

- No transitive routing through another peering connection.
- Overlapping CIDRs prevent ordinary routed connectivity.
- Every pair needs routes and lifecycle management; route count grows with the number of VPCs.
- The connection does not provide application identity or authorize an API call.
- Check DNS behavior separately from the routes.

### 4.5 When it fits

Peering can fit a small number of stable one-to-one VPC connections where address ranges are distinct and direct reachability is intended. As VPC count and route ownership grow, compare a central Transit Gateway.

## 5. Transit Gateway

### 5.1 What it is

Transit Gateway is a regional hub for VPC, VPN, and Direct Connect gateway attachments. It can route transitively between attached networks when its route tables permit the path. Attachments and processed traffic have charges; check the current regional price.

### 5.2 Joining an existing TGW

“Use the existing TGW” means follow the organization’s central connectivity design: account ownership, attachment approval, route-table association, propagation policy, segmentation, inspection, and change process. Creating a separate peering or TGW can violate those boundaries even if it is technically possible.

### 5.3 Attachments

A VPC attachment selects subnets in the AZs through which the TGW can reach that VPC. Ensure every needed AZ has an attachment subnet. The attachment state must be available before relying on the path.

### 5.4 Two kinds of route table

There is a VPC subnet route table and a Transit Gateway route table:

```text
Source subnet route table
  destination network → Transit Gateway

TGW route table
  destination prefix → destination attachment

Destination VPC subnet route table
  return prefix → Transit Gateway
```

An attachment is associated with a TGW route table, which determines the table used for traffic entering from that attachment. Routes can be propagated from attachments or added statically. Propagation does not automatically mean every source attachment is allowed to use every route; design association and segmentation deliberately.

### 5.5 Setup sequence

1. Create or accept the VPC attachment and select subnets in the required AZs.
2. Associate the attachment with the intended TGW route table.
3. Propagate its prefixes or add approved static routes.
4. Add VPC subnet routes toward the TGW for required destinations.
5. Configure the destination VPC return routes.
6. Verify security groups, network ACLs, firewalls, and inspection paths.
7. Test each direction and the failure behavior for a missing AZ or attachment.

### 5.6 Traffic sequence

The source subnet sends a packet to the TGW. The TGW route table associated with that source attachment selects the next attachment. The destination VPC route table handles the return path. A TGW attachment alone does not make all VPCs reachable from each other.

### 5.7 Constraints and cost

Check CIDR overlap (ordinary routing cannot join overlapping ranges without 1:1 NAT), attachment state, AZ coverage, TGW route propagation, association, VPC routes, security controls, and inspection appliances. Security-group referencing across TGW has prerequisites and does not replace these checks. Current charges can include attachment hours and data processing. Central routing simplifies connection count but makes route-table design and change ownership important.

## 6. PrivateLink

### 6.1 What it is

AWS PrivateLink exposes a provider service to consumers through interface endpoint ENIs in the consumer VPC. The provider creates an endpoint service backed by an NLB (or Gateway Load Balancer for supported appliance patterns) and controls allowed principals. The consumer creates an endpoint and may need provider approval.

Traffic uses AWS networking without a routed connection between the two VPC CIDR spaces. This supports overlapping CIDRs and avoids exposing a general route to the provider VPC.

### 6.2 Component mapping

```text
Provider side
  application targets → NLB → endpoint service → allowed principals / acceptance

Consumer side
  application → endpoint DNS → interface endpoint ENI → PrivateLink
```

The interface endpoint belongs to the consumer VPC. The endpoint service and NLB belong to the provider side.

### 6.3 Establish the relationship first

The provider configures the endpoint service, enabled AZs, allowed principals, and optional acceptance. The consumer then creates an endpoint referencing that service name. When acceptance is required, the provider approves the request. Application traffic should be tested only after the endpoint reaches the expected state.

### 6.4 Endpoint IPs and DNS

Each selected consumer subnet receives an endpoint ENI with a private IP. Use endpoint-specific DNS names or a configured private DNS name. Validate resolution from the actual consumer network. A public or provider-side address does not direct traffic to the consumer endpoint.

### 6.5 Setup sequence

1. Provider creates an NLB and target group; confirm target health.
2. Provider creates an endpoint service from the NLB and enables the required AZs.
3. Provider adds allowed AWS principals and chooses acceptance behavior.
4. Consumer creates interface endpoint ENIs in selected subnets and assigns endpoint security groups.
5. Provider accepts the request if manual acceptance is enabled.
6. Consumer verifies endpoint state, DNS answer, TCP/TLS, and application response.
7. Both sides verify application authentication and authorization independently.

### 6.6 Traffic sequence

```text
Consumer application
  → consumer endpoint DNS / endpoint ENI
  → AWS PrivateLink service path
  → provider NLB listener and target group
  → provider service target
```

### 6.7 Directionality

PrivateLink provides consumer-to-provider service access. It does not create a general route for the provider to initiate connections into the consumer VPC. If the opposite direction also needs service access, design a separate endpoint relationship or a routed network pattern.

### 6.8 Source address visibility

The provider target generally sees an NLB-side source address for PrivateLink traffic, not the original consumer IP. Where supported, Proxy Protocol v2 can pass connection and endpoint metadata to the target. Security controls and application logging must account for that behavior.

### 6.9 When it fits

- Publish one API or service without exposing a whole VPC route.
- Consumer and provider CIDR ranges overlap.
- The provider needs account-level control over who can connect.
- Consumers are distributed across accounts or grow independently.

### 6.10 Trade-offs

PrivateLink adds interface endpoint charges per AZ, data processing, an NLB, provider-side acceptance and lifecycle work, and DNS requirements. It narrows network exposure but does not authenticate the application caller or authorize a business operation.

## 7. Interface and gateway endpoints

### 7.1 Interface endpoints

An interface endpoint creates ENIs in selected subnets and uses AWS PrivateLink to reach a supported AWS service or published endpoint service. It can use private DNS. Review endpoint state, endpoint security group, service availability, endpoint policy where supported, AZ coverage, DNS, and hourly/data processing charges.

For AWS service calls from on premises, an interface endpoint may be reachable through Direct Connect or VPN if routes and DNS are configured. For S3, use the endpoint-specific DNS name or Route 53 Resolver inbound endpoints for on-premises resolution. The S3 “private DNS only for inbound Resolver endpoints” mode requires an S3 gateway endpoint for VPC-originated traffic.

### 7.2 Gateway endpoints

Gateway endpoints are route-table targets for Amazon S3 and DynamoDB. They do not create endpoint ENIs and have no endpoint hourly charge. Associate the gateway endpoint with every required VPC route table and review endpoint policy, IAM, and the resource policy.

A gateway endpoint is not directly reachable from an on-premises network, Transit Gateway, or peered VPC. It is a route-table mechanism inside the VPC, not a private IP entrance for remote networks.

## 8. VPC Lattice

VPC Lattice provides service-to-service connectivity, routing, and optional authentication policies across VPCs and accounts. Services can be registered in service networks and reached using service DNS and configured listener/routing behavior.

VPC Lattice also supports resource configurations and resource gateways for selected resources, including supported database targets. Resource configurations have a distinct authorization model: service-network auth policies do not apply to resource configurations. Do not depict them as interchangeable with Lattice service access.

Choose Lattice when service-level connectivity, service discovery, and policy integration fit the operational model. Account for service and data-processing charges, security groups, resource configuration behavior, and the exact authorization path.

## 9. Shared VPC

With a shared VPC, the VPC owner shares selected subnets with participant accounts through AWS Resource Access Manager. Participants can create supported resources in shared subnets while the owner retains control of the VPC and its network boundary.

Before sharing, define IP allocation, route ownership, security-group responsibility, who can change the VPC, operational access, and what happens when an account leaves. Shared VPC is a resource ownership and subnet-sharing model; it is not a separate routing protocol.

## 10. Direct Connect and on-premises access

### 10.1 Direct Connect is a physical connection

AWS Direct Connect establishes a dedicated physical network connection from an on-premises or colocation router to an AWS Direct Connect location, usually using a connectivity partner. It is not an encrypted logical tunnel over the public internet like a Site-to-Site VPN. It requires circuit provisioning, router configuration, redundancy planning, and failover procedures. Existing enterprise circuits may already provide the physical path, leaving a new workload to configure VIFs and routes.

```text
On-premises router
  → dedicated circuit / provider network
  → AWS Direct Connect location
  → Transit Gateway or Virtual Private Gateway
  → VPC
```

### 10.2 Example: upload to S3 from on premises

```text
On premises                          AWS
server 192.168.10.20                 Transit Gateway
router 192.168.10.1                      ↓
  → Direct Connect                   VPC 10.0.0.0/16
                                         S3 interface endpoint 10.0.1.50
                                           → PrivateLink → S3
```

Direct Connect provides a private route between the on-premises network and AWS. An S3 interface endpoint in the VPC provides the service entrance. AWS operates the S3 PrivateLink service, so the customer does not create an NLB for S3. The endpoint is on the source/consumer side.

An S3 gateway endpoint is not a remote on-premises endpoint: it affects VPC route tables and has no private interface IP for the data center to target. Use an S3 interface endpoint for this private on-premises path.

### 10.3 What “send it over Direct Connect” means

The application does not select Direct Connect. It sends to a destination address; the on-premises router chooses an egress path based on its route table.

<figure tabindex="0"><img src="{{ '/docs/assets/dx-packet-journey.svg' | relative_url }}" alt="Direct Connect route from on premises to an S3 interface endpoint"><figcaption>DNS and route tables select the destination; routers forward frames over the circuit.</figcaption></figure>

For example, DNS might resolve `s3.ap-northeast-1.amazonaws.com` to `10.0.1.50`, and the router may have:

```text
10.0.0.0/16      → Direct Connect interface
192.168.10.0/24  → corporate LAN
0.0.0.0/0        → internet
```

The route for `10.0.1.50` selects the Direct Connect port. VLAN IDs identify logical connections carried over the physical circuit. DNS gives a name its address; Direct Connect provides the route to that address. A private DNS answer without a route still fails. A route without the intended DNS answer may send traffic to the wrong destination.

### 10.4 Packet layers

The circuit does not carry an unwrapped IP packet in isolation. IP packets are carried inside link-layer frames, which are represented as physical signals over the circuit.

<figure tabindex="0"><img src="{{ '/docs/assets/dx-layers.svg' | relative_url }}" alt="Packet layers from an on-premises server to a VPC endpoint over Direct Connect"><figcaption>The destination IP usually stays fixed while Ethernet frames change at each routed hop.</figcaption></figure>

| Layer | Unit | Role |
| --- | --- | --- |
| L4 | TCP segment | Ports, retransmission, and ordering |
| L3 | IP packet | Source and destination IP; routers choose the next path from this information |
| L2 | Ethernet frame | Carries the packet to the next router; VLAN tagging is here |
| L1 | Physical signal | Electrical/optical signal, cable, and port |

At each routed hop, a router removes the incoming frame, examines the destination IP, selects an egress route, and wraps the packet in a new frame for the next hop. The IP endpoints usually remain `192.168.10.20 → 10.0.1.50`; frame destination and VLAN details change by segment.

```text
IP packet       Final destination
Ethernet frame  Next device on this link
Circuit         Carries the link signal
Router          Reads the IP destination and chooses the next exit
```

### 10.5 Packet walkthrough: three destinations

The word “destination” means three different things on this path. The final destination IP names the endpoint, the destination MAC address names the next router on the current segment, and the circuit or VLAN names the logical link. All addresses below are examples.

```text
VM                   192.168.10.20/24
Default gateway      192.168.10.1
Interface endpoint   10.0.1.50:443
On-premises DX peer  169.254.10.1/30
AWS DX peer          169.254.10.2/30
```

<figure tabindex="0"><img src="{{ '/docs/assets/dx-three-destinations.svg' | relative_url }}" alt="What the VM, on-premises router, carrier, and AWS router each look at, and what changes per segment"><figcaption>The destination IP and TCP port stay constant; the frame destination and egress port change per segment.</figcaption></figure>

| Actor | Looks at | Sends to |
| --- | --- | --- |
| VM | Destination IP `10.0.1.50`, outside its own subnet | MAC address of the default gateway |
| On-premises router | Destination IP, matched against its route table | MAC address of the AWS router, with the VLAN ID, out of the Direct Connect port |
| Carrier | Incoming port and circuit or VLAN identifier | The provisioned port at the Direct Connect location |
| AWS router | Destination IP, after removing the frame | VGW or TGW path toward the VPC |

**VM.** The VM compares `10.0.1.50` with its own subnet, `192.168.10.0/24`. The address is outside it, so the VM puts the packet in a frame addressed to the MAC address of the default gateway. The destination IP in the packet is still `10.0.1.50`.

A default gateway is a role, not another kind of device or destination: it is the next hop a host uses when it has no more specific route. A router usually fills that role. VMs on a site normally receive the same gateway and DNS server settings, often through DHCP, so they do not each need a Direct Connect route. The routes live on the router. DNS is also handled once, by having the site resolver forward the relevant queries to a Route 53 Resolver inbound endpoint, or by using the endpoint-specific DNS name.

**On-premises router.** The router removes the LAN frame and reads the destination IP. `10.0.1.50` matches `10.0.0.0/16`, learned over BGP with the AWS peer `169.254.10.2` as the next hop. The router uses ARP to find the MAC address for that next hop, then sends the same IP packet in a new frame with the VLAN ID of the VIF. Routers choose the path by IP, but an Ethernet link delivers frames, so each routed hop needs a new frame.

The Direct Connect port in that route is a physical socket on the router. Port `443` is a number in the TCP header that identifies the service on the endpoint. The router does not need port `443` to choose the physical port.

**Carrier.** With a Layer 2 circuit, the carrier does not route by `10.0.1.50`. It carries the frame from the port where it arrived to the provisioned port at the Direct Connect location, using the circuit or VLAN identifier. The implementation varies, and some carriers add an outer VLAN tag. With a carrier-managed Layer 3 service such as an MPLS VPN, the carrier's router becomes the next hop and does read the destination IP, but in a routing table kept separate for each customer.

**AWS router.** The frame is addressed to the AWS router at the Direct Connect location, which removes it and reads `10.0.1.50`. A private VIF leads to the VPC through a VGW, attached directly or through a Direct Connect gateway. A transit VIF leads through a Direct Connect gateway association to a TGW. The Direct Connect gateway distributes routes and is not a hop in the data path.

#### Why a private IP can cross Direct Connect

Nothing in the RFC 1918 ranges `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16` stops a router from forwarding them. They do not work across the internet because many networks reuse them, so their routes are not exchanged there. Direct Connect works because both ends exchange routes for these prefixes over their own BGP session, and the circuit does not pass through internet routing.

If the `10.0.0.0/16` route disappears, the example router falls back to `0.0.0.0/0` and sends the packet toward the internet, where it cannot reach the VPC. The destination IP did not change; the route did.

#### What the 169.254 addresses are

`169.254.0.0/16` is the IPv4 link-local range from RFC 3927. It is not RFC 1918 private address space: a link-local address is valid only on one link, and routers must not forward packets to or from it. Here `169.254.10.1` and `169.254.10.2` only identify the two ends of the VIF for BGP. They are not VM or VPC addresses, and they do not appear in the VM's packet.

AWS can assign the IPv4 peer addresses of a private or transit VIF from this range, or you can specify your own, for example from RFC 1918. Specify your own if the router's peer address must also be a source or destination for traffic.

### 10.6 What the application needs to know

The application needs the destination hostname or private address, bucket name, and AWS credentials. It does not need to know whether the route behind the address uses Direct Connect, a Transit Gateway, or PrivateLink.

```text
Application     Destination, bucket, credentials
Network         DX, route tables, endpoint path
Authorization   Whether the identity may call PutObject
```

Being able to reach S3 does not grant permission to write to it.

### 10.7 Provisioning sequence

Direct Connect setup has three broad stages: provision the physical connection, create the AWS logical connection, and exchange routes.

1. Select a Direct Connect location and bandwidth; order the connection through AWS or a partner.
2. Complete physical cross-connect or provider circuit work.
3. Create a virtual interface (VIF) on the connection.
4. Configure BGP between the on-premises router and AWS.
5. Add or propagate on-premises and VPC routes through the VGW or DXGW/TGW path.
6. Configure DNS, security groups, endpoint policy, IAM, and resource policy.
7. Test redundant circuits and actual failover.

BGP exchanges reachable prefixes. Align the VLAN ID, autonomous system numbers, peer IP addresses, advertised prefixes, and route preference. For the example, on premises advertises `192.168.10.0/24` and learns the AWS prefix; AWS advertises the required VPC prefix and learns the on-premises return prefix.

### 10.8 VIF types

A virtual interface is a logical connection carried by the dedicated circuit.

| VIF | Connects toward | Typical use |
| --- | --- | --- |
| Private VIF | Virtual Private Gateway | Reach a VPC through a VGW |
| Transit VIF | Direct Connect gateway and Transit Gateway | Aggregate multiple VPCs and sites through a TGW |
| Public VIF | Supported public AWS services | Reach public AWS service endpoints over the dedicated circuit |

For private IP access to an interface endpoint in a VPC, use a private or transit VIF route path to that VPC.

### 10.9 Direct Connect and VPN

| Site-to-Site VPN | Direct Connect |
| --- | --- |
| Encrypted tunnel over the internet | Dedicated circuit that avoids the public internet path |
| Often quicker to establish | Requires circuit provisioning and physical work |
| Performance depends on internet path | Can provide more predictable bandwidth and latency |
| Provides encryption for the tunnel | Does not encrypt traffic by default |

Use TLS or an appropriate encryption design when confidentiality is required. VPN can also be a backup path; design routing and failover deliberately.

### 10.10 Questions to answer first

- Is there an existing corporate Direct Connect circuit?
- Can the workload use the established Transit Gateway and route policy?
- Do on-premises and VPC CIDRs overlap?
- Are redundant circuits or VPN backup required?
- Can DNS return the endpoint’s private addresses to on-premises clients?
- Who owns the endpoint security group and endpoint policy?

In a migration, check whether an existing DX/TGW path can be reused before ordering a new physical circuit.

## 11. Pattern comparison

| Pattern | Connects | Know peer IPs? | Overlapping CIDRs? | Initiate in both directions? | Main controls |
| --- | --- | --- | --- | --- | --- |
| VPC peering | Two VPCs | Yes | No | Yes | Route tables and security groups |
| Transit Gateway | Many VPCs and sites | Yes | No for ordinary routing; possible with 1:1 NAT | Yes | TGW route tables and security groups |
| PrivateLink | A specific service | Consumer uses endpoint DNS | Yes | Normally one direction | Allowed principals and endpoint SG |
| VPC Lattice | Services/resources | Usually abstracted by service name | More manageable in service model | Depends on design | Auth policies and security groups |
| Shared VPC | Subnets in one VPC | Yes | Same VPC address space | Yes | Security groups and centrally owned routes |

| Pattern | Fixed-cost shape | Data charges |
| --- | --- | --- |
| VPC peering | No charge for the connection itself | Transfer charges can apply |
| Transit Gateway | Per attachment | Processing charges apply |
| PrivateLink | Per-AZ endpoint plus provider NLB | Processing charges apply |
| VPC Lattice | Per service | Processing charges apply |
| Gateway endpoint | No endpoint fee | No endpoint processing fee |

Rates vary by Region and date. Use current AWS pricing pages for estimates.

## 12. Decision order for migrations

For an on-premises-to-AWS migration where other VPCs or accounts will call the application, answer these questions in order.

### 12.1 Is there an existing network foundation?

Check for an existing Transit Gateway, shared VPC standard, CIDR allocation policy, centralized internet egress/firewall inspection, and organization standard for PrivateLink or VPC Lattice. An existing foundation often takes priority over a technically possible standalone connection.

### 12.2 How many consumers will connect?

```text
One or a few fixed VPCs      Peering is a candidate.
Many VPCs, accounts, or sites Transit Gateway is a candidate.
Unbounded consumer accounts   PrivateLink is a candidate.
```

### 12.3 Can the exposed scope be narrowed?

For one API on port 443, PrivateLink can expose a smaller boundary. For several services, ports, databases, and administrative flows, routed peering or TGW connectivity may be more direct.

### 12.4 Do CIDRs overlap?

Overlapping CIDRs make ordinary peering/TGW IP routing difficult or impossible. Consider address redesign, PrivateLink for a specific service, or Transit Gateway 1:1 NAT when the networks need general IP reachability. Non-overlapping ranges make routed connectivity a candidate, not an automatic choice.

### 12.5 Is new inbound traffic required in both directions?

If only the consumer initiates requests to the provider, PrivateLink may be sufficient. If the provider must initiate new connections back into the consumer, consider peering/TGW or a separate reverse-direction PrivateLink service.

### 12.6 Where are authentication and authorization enforced?

Choose the network path separately from caller identity and authorization. Decide whether the application needs mTLS, IAM signing, an OAuth access token, delegated user context, and audit identity. A TGW, security group, or PrivateLink connection only establishes network reachability; it does not prove workload identity.

## 13. Representative architectures

### 13.1 Existing Transit Gateway and internal ALB

```text
Consumer account / VPC                       Service account / VPC
Application → DNS → VPC route → TGW → TGW route → internal ALB → target group → service
```

Use this when the company has a shared TGW, CIDRs are managed, multiple services or ports are required, or both sides need routed communication. Configure the consumer route, attachment association, TGW route/propagation, service VPC return route, and ALB/security-group rules.

### 13.2 PrivateLink and NLB

```text
Consumer VPC                                  Provider VPC
Application → endpoint DNS → interface ENI → PrivateLink → NLB → target group → service
```

Use this when one service should be shared, CIDRs overlap, consumers should not receive routes to the provider VPC, or consumer accounts may grow independently.

### 13.3 PrivateLink, NLB, and ALB

```text
Interface endpoint → PrivateLink → NLB → ALB → application service
```

Use this only when service publishing through PrivateLink and ALB HTTP features such as host/path routing or supported WAF/authentication integration are both needed. The additional ALB increases components and cost. Confirm the supported NLB target arrangement and health-check behavior in current Elastic Load Balancing documentation.

### 13.4 Publish an internal API with PrivateLink

For overlapping consumer/provider VPC CIDRs, publish only the API:

1. Create provider NLB and target group; verify healthy API targets.
2. Create an endpoint service, enable required AZs, and allow the intended AWS principals.
3. Create the consumer interface endpoint in selected subnets.
4. If manual acceptance is enabled, approve the consumer connection on the provider side.
5. Resolve the endpoint DNS name in the consumer VPC and test TCP, TLS, and an authenticated API call.

Check endpoint state, endpoint ENI security group, NLB listener, target health, and TLS hostname. Creating PrivateLink does not authenticate an API caller; add a token or mTLS mechanism as required.

### 13.5 Connect from on premises to S3 privately

Use Direct Connect, the correct VIF/TGW route chain, an S3 interface endpoint, and a DNS path that resolves the S3 hostname to endpoint addresses. Test three layers separately:

- **Routes:** BGP prefixes, TGW routes, VPC routes, and return routes.
- **Names:** on-premises DNS query reaches Route 53 Resolver and returns the endpoint IP.
- **Permissions:** endpoint policy, IAM policy, and bucket policy allow the requested operation.

Private DNS without routes fails; routes without authorization cannot write the object. A gateway endpoint does not provide the on-premises entry point.

### 13.6 Attach a new VPC to an existing TGW

Creating the attachment is not enough. Review the source VPC subnet route, attachment subnet/AZs, TGW route-table association, propagated or static destination routes, service VPC route, and return path as one chain. Follow central segmentation policy, confirm address allocation, and use Reachability Analyzer for supported configuration analysis after setup.

## 14. Troubleshooting

### 14.1 Start from the symptom

| Symptom | First check | Then check |
| --- | --- | --- |
| DNS fails or returns a public IP | Resolver used and returned A/AAAA records | Private hosted-zone association, missing record in the private zone, public DNS fallback, Resolver rule, private DNS setting |
| TCP times out | Destination IP/port and source/destination routes | SG/NACL, TGW/peering path, endpoint state |
| Connection is refused immediately | Whether the destination is reached and listening | LB listener, target port, application bind address |
| Load balancer returns 5xx | LB access log and target-health reason | Target SG, health-check path/port, application response |
| TCP/TLS works but API returns 401/403 | Calling identity | IAM/S3/endpoint policy, token, WAF |
| One direction works | Return route and stateful/stateless filters | TGW route table, NACL ephemeral ports, firewall path |
| One AZ fails | Endpoint and target presence in that AZ | Subnet route, AZ enablement, cross-zone and target placement |

Use `dig` or `nslookup` to record the DNS answer. Use `nc -vz host port` or `curl -v` to separate DNS, TCP, TLS, and HTTP behavior. VPC Flow Logs do not explain every service authorization decision; use service logs and CloudTrail for AWS API access failures.

### 14.2 Shared troubleshooting sequence

```text
1. Does the name resolve to the intended private address?
2. Does the source subnet have a forward route?
3. Does the destination have a return route?
4. Do security groups and NACLs allow both directions?
5. Is the load-balancer listener on the expected port?
6. Are targets healthy?
7. Is the application listening on the target port?
8. Do certificate SAN, SNI, and Host header match?
9. Does application authentication/authorization allow the request?
```

| Symptom | Likely area |
| --- | --- |
| DNS resolution fails | Private hosted zone, private DNS, Resolver |
| Timeout | Route, SG, NACL, reachability |
| Connection refused | Listener, target port, stopped application |
| ALB 502 | Invalid target response, TLS, target health |
| ALB 503 | No healthy target or unmatched rule |
| TLS error | Certificate SAN, SNI, trust chain |
| 401 / 403 | Authentication, authorization, WAF, auth policy |

### 14.3 Peering does not connect

Check that the peering state is active; both route tables include the peer CIDR and correct peering ID; security groups allow the source; DNS returns private addresses; and no transitive route is assumed.

### 14.4 Transit Gateway does not connect

Check attachment availability and subnet coverage in the required AZs, VPC route to the TGW, route-table association, propagated/static route, return VPC route, CIDR overlap, and intentional segmentation in the central network.

### 14.5 PrivateLink endpoint is unavailable

Check endpoint state and provider acceptance; allowed principals; consumer endpoint subnet and AZ; endpoint SG; endpoint/private DNS answer; NLB listener and target health; provider-side NLB/target SG behavior; and certificate name. An interface endpoint may not answer ICMP ping; use a TCP connection check.

Reachability Analyzer models supported static network configuration. It does not send packets or test DNS, application behavior, TLS, or IAM. A “reachable” result is not an application-level test.

## 15. Common misconceptions

### 15.1 “Without PrivateLink, traffic uses the internet.”

No. Peering and Transit Gateway can route private IP traffic inside AWS. The difference is the scope of reachability.

### 15.2 “Opening the security group is enough.”

No. A route is the road; a security group is a permission at the interface. DNS, return path, NACL, listener, target health, and application policy matter too.

### 15.3 “A target must be in a public subnet to be reached from another VPC.”

No. An internal ALB or private target can be reached over a private route when the route and security controls permit it.

### 15.4 “An interface endpoint is the entrance to the provider VPC.”

No. It is an ENI in the consumer VPC. The provider side is an endpoint service and its load balancer.

### 15.5 “The consumer should use the NLB IP.”

No. The consumer normally uses the interface endpoint DNS name. The NLB addresses are on the provider side.

### 15.6 “A gateway endpoint publishes my service.”

No. Gateway endpoints are for S3 and DynamoDB route-table paths. They do not publish a customer service.

### 15.7 “A TGW attachment connects every VPC.”

Not by itself. TGW route-table association, propagation, static routes, and VPC routes determine reachability.

### 15.8 “Passing through SGs or PrivateLink authenticates the caller.”

No. Reachability and identity are separate. Design workload or user authentication and authorization independently.

### 15.9 “Direct Connect resolves private IP names.”

No. DNS resolves a name; Direct Connect carries traffic to a reachable address.

### 15.10 “The application chooses Direct Connect.”

No. The application sends to a destination IP. The on-premises router selects a port using its route table.

## 16. Glossary

| Term | Meaning |
| --- | --- |
| VPC | Virtual network in AWS |
| Subnet | CIDR range in one Availability Zone |
| CIDR | Notation for an IP address range |
| Route table | Mapping from destination to next hop |
| Security group | Stateful firewall associated with an ENI |
| NACL | Stateless subnet-level firewall |
| IGW | Internet Gateway; VPC/internet boundary |
| NAT Gateway | Outbound IPv4 path for private subnets |
| ALB | Layer 7 HTTP/HTTPS load balancer |
| NLB | Layer 4 TCP/UDP/TLS load balancer |
| Target group | Collection of load-balancer targets |
| Peering | Direct one-to-one VPC connection |
| Transit Gateway | Hub router for many networks |
| Attachment | Connection of a VPC or other network to a TGW |
| PrivateLink | Service-specific private connectivity mechanism |
| Endpoint service | Provider service published through PrivateLink |
| Interface endpoint | Consumer-side endpoint ENIs |
| Gateway endpoint | Route-table endpoint for S3/DynamoDB |
| VPC Lattice | Service connectivity and authorization platform |
| Shared VPC | Model for sharing centrally owned VPC subnets across accounts |
| L1 | Physical signal, cable, and port layer |
| L2 | Ethernet frame and VLAN layer |
| L3 | IP packet and routing layer |
| L4 | TCP/UDP and port layer |
| Direct Connect | Dedicated circuit connectivity between on premises and AWS |
| VIF | Logical virtual interface carried by a Direct Connect circuit |
| BGP | Protocol for exchanging reachable network prefixes |
| VLAN ID | Identifier for a logical connection on a shared physical link |
| Default gateway | Next hop a host uses when no more specific route matches |
| Link-local address | Address valid only on one link; `169.254.0.0/16` in IPv4 |
| RAM | AWS Resource Access Manager, used to share resources across accounts |
| ENI | Elastic Network Interface, a virtual network interface |
| AZ | Availability Zone, an isolated location within a Region |

## 17. Official documentation

- [How Amazon VPC works](https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html)
- [How VPC peering connections work](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html)
- [Transit gateways](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-transit-gateways.html)
- [Amazon VPC attachments in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-vpc-attachments.html)
- [How AWS Transit Gateway works](https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html#TGW_Scenarios)
- [Transit Gateway NAT](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
- [Private hosted zone public DNS fallback](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/hosted-zone-private-public-dns-fallback.html)
- [Reachability Analyzer](https://docs.aws.amazon.com/vpc/latest/userguide/reachability-analyzer.html)
- [Create a service powered by AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html)
- [Interface VPC endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/create-interface-endpoint.html)
- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html)
- [AWS PrivateLink connectivity options](https://docs.aws.amazon.com/whitepapers/latest/aws-vpc-connectivity-options/aws-privatelink.html)
- [VPC Lattice resource configurations](https://docs.aws.amazon.com/vpc-lattice/latest/ug/resource-configuration.html)
- [VPC Lattice service network access](https://docs.aws.amazon.com/vpc-lattice/latest/ug/service-network-access.html)
- [AWS Direct Connect user guide](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [AWS Direct Connect virtual interfaces](https://docs.aws.amazon.com/directconnect/latest/UserGuide/WorkingWithVirtualInterfaces.html)
- [AWS Direct Connect Resiliency Toolkit](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_toolkit.html)
- [Direct Connect failover test](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_failover.html)
- [Access Amazon S3 from on-premises networks using AWS PrivateLink](https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html)
- [Add a BGP peer to a Direct Connect virtual interface](https://docs.aws.amazon.com/directconnect/latest/UserGuide/add-peer-to-vif.html)
- [Direct Connect gateways](https://docs.aws.amazon.com/directconnect/latest/UserGuide/direct-connect-gateways-intro.html)
- [Troubleshoot Direct Connect layer 2 (data link) issues](https://docs.aws.amazon.com/directconnect/latest/UserGuide/ts-layer-2.html)
- [AWS Direct Connect Layer 1 Explained](https://aws.amazon.com/blogs/networking-and-content-delivery/aws-direct-connect-layer-1-explained-from-data-centers-to-cloud-connectivity/)
- [RFC 1122: Requirements for Internet Hosts](https://www.rfc-editor.org/rfc/rfc1122)
- [RFC 1812: Requirements for IP Version 4 Routers](https://www.rfc-editor.org/rfc/rfc1812)
- [RFC 1918: Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918)
- [RFC 3927: Dynamic Configuration of IPv4 Link-Local Addresses](https://www.rfc-editor.org/rfc/rfc3927)
