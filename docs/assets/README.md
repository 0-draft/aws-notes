# Architecture diagrams

The SVG files in this directory are the editable source and the files embedded by the notes. They are plain vector XML; the site does not need a diagram service or build step to render them. Official AWS service icons are embedded in each SVG so they remain visible when the diagram is opened on its own.

| Subject | English SVG | Japanese SVG | Used by |
| --- | --- | --- | --- |
| AWS overview | `architecture-overview.svg` | `ja/architecture-overview.svg` | Repository README and both landing pages |
| VPC connectivity | `vpc-networking.svg` | `ja/vpc-networking.svg` | VPC networking notes |
| ECS service and task flow | `ecs-service.svg` | `ja/ecs-service.svg` | ECS and App Runner notes |
| IAM role flow | `iam-role-flow.svg` | `ja/iam-role-flow.svg` | IAM notes |
| RDS and DynamoDB access | `data-choice.svg` | `ja/data-choice.svg` | Database notes |
| Event delivery | `event-delivery.svg` | `ja/event-delivery.svg` | Messaging notes |
| Cost structure | `cost-structure.svg` | `ja/cost-structure.svg` | Cost notes |
| Direct Connect route | `dx-packet-journey.svg` | `ja/dx-packet-journey.svg` | VPC networking notes |
| Direct Connect packet layers | `dx-layers.svg` | `ja/dx-layers.svg` | VPC networking notes |
| Direct Connect three destinations | `dx-three-destinations.svg` | `ja/dx-three-destinations.svg` | VPC networking notes |

The Direct Connect figures show the route from on premises to an S3 interface endpoint, the packet layers on that path, and the destination each device reads. Both language variants appear in the matching VPC note.

## Diagram conventions

- Use an icon only when it represents the service named by the adjacent label. Keep official icon colors unchanged.
- Keep each diagram focused on one flow or decision. Show network and service boundaries explicitly.
- Use solid arrows for traffic and dashed arrows for configuration or control relationships.
- Use a white background, dark readable text, and short labels. Put explanatory details in the note text or figure caption.
- Give each figure concise alternative text in the Markdown source.
- Keep English and Japanese variants structurally aligned when a figure contains prose.

The AWS icon package and its release are documented in [`aws-icons/README.md`](aws-icons/README.md). The AWS-maintained [networking conventions](https://github.com/aws/aws-networking-best-practices/blob/main/content/community/conventions.md) provide additional examples; their PNG and draw.io file requirements describe that guide's contribution format, while this site keeps SVG as its requested vector format and editable source.
