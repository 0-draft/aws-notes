---
layout: default
title: AWS VPC Networking
permalink: /docs/en/aws-vpc-networking.html
lang: en
ja_url: /ja/docs/aws-vpc-networking.html
---

# AWS VPC Networking

Use routing for network reachability, PrivateLink to expose a specific service, and service endpoints for private access to supported AWS APIs. These patterns have different traffic paths and trust boundaries. A successful route does not prove that DNS, security groups, network ACLs, endpoint policies, IAM, or the application will allow a request.

<figure><img src="{{ '/docs/assets/vpc-networking.svg' | relative_url }}" alt="AWS network connectivity patterns"><figcaption>Service boundaries and request flow.</figcaption></figure>

## Contents

1. [VPC fundamentals](#1-vpc-fundamentals)
2. [Load balancers](#2-load-balancers)
3. [VPC peering](#3-vpc-peering)
4. [Transit Gateway](#4-transit-gateway)
5. [PrivateLink](#5-privatelink)
6. [VPC endpoints](#6-vpc-endpoints)
7. [VPC Lattice and shared VPC](#7-vpc-lattice-and-shared-vpc)
8. [Direct Connect and on-premises access](#8-direct-connect-and-on-premises-access)
9. [Pattern comparison and selection](#9-pattern-comparison-and-selection)
10. [Representative architectures](#10-representative-architectures)
11. [Troubleshooting](#11-troubleshooting)
12. [Common misconceptions](#12-common-misconceptions)

## 1. VPC fundamentals

A VPC is a regional network boundary with one or more IPv4 or IPv6 CIDR ranges. A subnet is a range in one Availability Zone. Route tables decide the next hop for traffic leaving a subnet; a subnet is not public merely because of its name. A route to an Internet Gateway and a public address are required for ordinary direct IPv4 internet access.

Security groups are stateful controls on network interfaces. Network ACLs are stateless subnet controls and require return traffic rules. DNS settings and resolver paths determine whether a name resolves to the intended address. Diagnose each layer independently.

An Internet Gateway provides a path between a VPC and the internet when addressing and routes permit it. A NAT Gateway allows instances in private subnets to initiate IPv4 connections toward external destinations; it does not accept unsolicited inbound connections. Place NAT gateways with failure domains in mind and account for hourly, processing, and transfer charges.

## 2. Load balancers

An Application Load Balancer operates at HTTP request level and supports host- and path-based rules. A Network Load Balancer handles TCP, TLS, and UDP flows with static-address options and high connection scale. Choose by protocol and required behavior, then verify target health, listener configuration, security groups, and client address visibility.

An `internal` load balancer has private addresses. An `internet-facing` load balancer has public-facing addresses. The scheme alone does not grant access: routes, security groups, listeners, and target health still apply.

PrivateLink endpoint services use a Network Load Balancer or Gateway Load Balancer. The consumer creates an interface endpoint in its own VPC; the provider does not expose a routed path to the consumer VPC. With PrivateLink, the provider generally sees the NLB-side source address. Proxy Protocol v2 can carry endpoint and client connection metadata to supported targets; validate application handling before enabling it.

## 3. VPC peering

VPC peering provides direct private IP routing between two VPCs. It is non-transitive: a VPC cannot use a peering connection as a router to reach a third VPC. The participating CIDR ranges must not overlap for ordinary IP routing.

To establish traffic, accept the peering request, add routes on both sides, and allow the flow in security groups and network ACLs. Check DNS resolution settings when private names must resolve across the connection. Test both directions and the return route.

Peering is often suitable for a small number of stable, one-to-one connections. As the number of VPCs and routes grows, central route management with Transit Gateway may be easier to operate.

## 4. Transit Gateway

Transit Gateway is a regional hub for VPC, VPN, and Direct Connect gateway attachments. A VPC attachment connects selected subnets in Availability Zones. A Transit Gateway route table controls traffic entering the gateway; each attachment is associated with a route table, and routes can be propagated or added statically.

The VPC route table and Transit Gateway route table are separate. A working path requires a forward route from the source subnet to the TGW, a TGW route to the destination attachment, and a return path through the corresponding tables. Attaching a VPC does not automatically grant reachability to every other attachment. Use route-table segmentation to control which networks can communicate.

Transit Gateway supports transitive routing where its tables permit it. Verify CIDR overlap, attachment state, AZ coverage, route propagation, security groups, network ACLs, and any inspection appliance path. Security-group referencing across TGW has specific prerequisites and does not replace route or firewall checks.

## 5. AWS PrivateLink

PrivateLink exposes a service through an interface endpoint in the consumer VPC. The provider publishes an endpoint service backed by an NLB and controls which principals may connect. The consumer creates an endpoint, selects subnets and security groups, and may need provider approval. Traffic uses AWS networking and does not require a routed connection between the two VPC CIDR spaces.

The endpoint ENIs receive private addresses in selected consumer subnets. Endpoint-specific DNS names are available; private DNS can provide a service name inside the consumer VPC when configured and verified. A common name-resolution error is to connect to a public or provider-side address instead of the consumer endpoint.

PrivateLink is directional service access. It does not create general network reachability from the provider back into the consumer VPC. The consumer controls outbound access to the endpoint, and the provider controls the service and its targets. Authentication and authorization at the application layer remain necessary.

### Provider and consumer checks

| Side | Checks |
| --- | --- |
| Provider | NLB listeners and target health, endpoint service AZs, allowed principals, acceptance setting, provider SG behavior |
| Consumer | Endpoint state, selected subnet and AZ, endpoint SG ingress, private DNS, application destination name |
| Both | TLS name, application authentication, quotas, endpoint policy where supported, and failure behavior |

PrivateLink narrows the network exposure to a service but adds endpoint and data processing charges and provider-side operational work. It is a strong fit for service sharing across accounts, overlapping CIDR spaces, and APIs that should not become routable across entire VPCs.

## 6. VPC endpoints

Interface endpoints create endpoint ENIs and use AWS PrivateLink. They support many AWS services and can use private DNS. Check endpoint security groups, endpoint policy, service support, and per-AZ charges.

Gateway endpoints are route-table targets for Amazon S3 and DynamoDB. They do not create endpoint ENIs and have no endpoint hourly charge. Associate the endpoint with each required route table and check the endpoint policy, IAM policy, and resource policy.

For S3 access from on premises over Direct Connect, a gateway endpoint is not directly reachable from on-premises, a transit gateway, or a peered VPC. An S3 interface endpoint can provide that access. Configure DNS deliberately: use the endpoint-specific DNS name or Route 53 Resolver inbound endpoints as appropriate. The “private DNS only for inbound Resolver endpoints” option has additional gateway endpoint requirements. See [S3 interface endpoint documentation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html).

## 7. VPC Lattice and shared VPC

VPC Lattice provides service-to-service connectivity, routing, and optional authentication policies across VPCs and accounts. Resource configurations can expose selected resources, including supported database targets, through resource gateways. Review the resource configuration model separately from service-network auth policies: auth policies do not apply to resource configurations.

In a shared VPC, a VPC owner shares subnets with participant accounts through AWS RAM. Participants create supported resources in those subnets, while the owner retains control of the VPC and shared network boundary. Agree on IP allocation, route ownership, security-group responsibility, and operational access before deployment.

## 8. Direct Connect and on-premises access

Direct Connect is a dedicated physical network connection to AWS. A virtual interface (VIF) carries traffic to a chosen AWS routing boundary: a private VIF to a virtual private gateway, a transit VIF to a Direct Connect gateway and Transit Gateway, or a public VIF for supported public AWS services. BGP exchanges reachable prefixes; Direct Connect does not automatically provide routes to every VPC.

For a private S3 upload from a data center, the path may be: upload worker → local router → Direct Connect → transit VIF → Direct Connect gateway → Transit Gateway → S3 interface endpoint → S3. The worker opens a normal connection to an S3 hostname. DNS must resolve that hostname to the intended endpoint addresses, and routes, endpoint security groups, IAM, endpoint policy, and bucket policy must allow the request.

Plan redundant connections and test BGP failover. A VPN can provide an encrypted path over the internet or backup connectivity; Direct Connect itself does not encrypt traffic by default. Use application-layer TLS or an appropriate encryption design where confidentiality is required.

## 9. Pattern comparison and selection

| Pattern | Reachability | Main fit | Main constraint |
| --- | --- | --- | --- |
| VPC peering | Direct IP routing between two VPCs | Small, stable one-to-one connectivity | Non-transitive; overlapping CIDRs block ordinary routing |
| Transit Gateway | Hub routing among attached networks | Many VPCs, hybrid connectivity, segmentation | Route-table design and attachment/data processing costs |
| PrivateLink | Consumer to a published service | Narrow service exposure and overlapping CIDRs | Service-specific, directional, endpoint/NLB costs |
| Interface endpoint | VPC to supported AWS service | Private API access with endpoint ENIs | Per-AZ charges, security group, DNS and policy setup |
| Gateway endpoint | VPC route to S3 or DynamoDB | High-volume in-VPC access to supported services | Not a direct on-premises or TGW endpoint path |

Decide in this order: identify whether general IP routing or one-service access is needed; determine whether a hub already exists; estimate the number of networks; check CIDR overlap; define directionality; then locate authentication and authorization controls.

## 10. Representative architectures

### Existing Transit Gateway and internal ALB

Attach the application VPC to the existing TGW, associate it with the intended TGW route table, propagate or add the necessary routes, and configure the application VPC subnet routes. Put an internal ALB in suitable subnets and allow traffic from the intended source. Confirm the return path and DNS behavior.

### PrivateLink and NLB

Place service targets behind an NLB, create an endpoint service, configure allowed principals and acceptance, then have consumers create interface endpoints. Validate endpoint state, DNS, target health, security groups, and application authorization.

### PrivateLink, NLB, and ALB

An NLB can front an ALB target in supported configurations when PrivateLink service exposure and ALB HTTP routing are both required. Confirm the supported target type, health checks, protocol behavior, and source metadata handling in current ELB documentation.

### Direct Connect to S3

Use the correct VIF and routing chain, an S3 interface endpoint for on-premises access, and a deliberate DNS design. Validate BGP prefixes in both directions and test the endpoint and bucket authorization separately.

## 11. Troubleshooting

Start at the failing layer and follow the packet path in order:

1. Resolve the destination name from the actual client environment.
2. Verify the chosen destination address and listener port.
3. Check the source subnet route and every intermediate route table.
4. Check security groups, network ACLs, and firewall appliances in both directions.
5. Check endpoint or load-balancer state, target health, and service policy.
6. Check TLS hostname, application authentication, and application logs.

For peering, inspect both VPC route tables and CIDR overlap. For Transit Gateway, inspect attachment state, association, propagation, TGW routes, and both VPC routes. For PrivateLink, inspect allowed principals, acceptance, endpoint state, endpoint DNS, endpoint security group, NLB target health, and provider policy. Reachability Analyzer evaluates supported static network configuration; it does not send packets or validate DNS, application behavior, TLS, or IAM authorization.

## 12. Common misconceptions

- **“Without PrivateLink, traffic must use the public internet.”** Peering, Transit Gateway, VPN, and Direct Connect can provide private routed connectivity.
- **“Opening a security group makes a destination reachable.”** Routes, return paths, ACLs, DNS, listeners, and policies also matter.
- **“A public subnet is required for VPC-to-VPC traffic.”** Private routed paths can reach private addresses.
- **“An interface endpoint is an entrance into the provider VPC.”** It is a consumer-side network interface for reaching a specific service.
- **“The consumer connects to the provider NLB address.”** The consumer normally connects to the interface endpoint DNS name.
- **“A gateway endpoint publishes my service.”** Gateway endpoints provide routes to supported AWS services; they are not service publishing mechanisms.
- **“A TGW attachment gives access to all VPCs.”** TGW route tables and VPC routes determine reachability.
- **“Private networking authenticates a request.”** Network access and application authorization are separate controls.
- **“Direct Connect resolves private names automatically.”** Routing and DNS are separate systems and both need configuration.

## Official references

- [Amazon VPC and peering](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html)
- [Transit Gateway route tables](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-route-tables.html)
- [Create a service powered by AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html)
- [S3 interface endpoints](https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html)
- [VPC Lattice resource configurations](https://docs.aws.amazon.com/vpc-lattice/latest/ug/resource-configuration.html)
- [Reachability Analyzer](https://docs.aws.amazon.com/vpc/latest/userguide/reachability-analyzer.html)
