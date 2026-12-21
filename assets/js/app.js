(() => {
  const locale = document.body.dataset.locale === "ja" ? "ja" : "en";
  const siteRoot = new URL(document.querySelector('link[rel="stylesheet"]').href).pathname.split("/assets/")[0];
  const noteCards = [...document.querySelectorAll(".note-card")];
  const search = document.querySelector("#note-search");
  const category = document.querySelector("#note-category");
  const empty = document.querySelector("#no-notes");

  if (search && category) {
    const filterNotes = () => {
      const query = search.value.trim().toLocaleLowerCase(locale);
      const selected = category.value;
      let visible = 0;
      noteCards.forEach((card) => {
        const text = `${card.textContent} ${card.dataset.search}`.toLocaleLowerCase(locale);
        const matches = (selected === "all" || card.dataset.category === selected) && text.includes(query);
        card.hidden = !matches;
        if (matches) visible += 1;
      });
      if (empty) empty.hidden = visible !== 0;
    };
    search.addEventListener("input", filterNotes);
    category.addEventListener("change", filterNotes);
  }

  const form = document.querySelector("#architecture-form");
  const diagram = document.querySelector("#architecture-diagram");
  if (!form || !diagram) return;

  const notes = {
    network: "aws-vpc-networking.html",
    compute: "ecs-and-app-runner.html",
  };
  const cases = {
    vpc: {
      title: "Transit Gateway",
      summary: "複数のサービスへ接続する要件では、中央のTransit Gatewayへ経路を集約する構成が候補になります。既存基盤がない小規模な一対一接続ではPeeringも比較します。",
      note: "往路と復路のVPC route、TGW route tableのassociation / propagation、CIDR重複を確認します。",
      href: notes.network,
      nodes: ["接続元VPC", "Transit Gateway", "サービスVPC"],
      borders: ["接続元VPC", "Transit Gateway", "サービスVPC"],
      colors: ["#527da8", "#ec7211", "#527da8"],
    },
    service: {
      title: "PrivateLink",
      summary: "接続元へVPC全体の経路を公開せず、提供するサービスの入口だけを公開できます。provider側はEndpoint Service、consumer側はInterface Endpointを用意します。",
      note: "CIDR重複時も構成できます。NLB、許可principal、接続要求の承認、Endpoint DNS、両側SGを確認します。",
      href: notes.network,
      nodes: ["利用側VPC", "Interface Endpoint", "NLB", "API接続先"],
      borders: ["利用側VPC", "提供側VPC"],
      colors: ["#527da8", "#087e8b", "#ec7211", "#527da8"],
    },
    "onprem-s3": {
      title: "Direct Connect + S3 Interface Endpoint",
      summary: "Direct ConnectでオンプレミスとAWS側ネットワークを接続し、既存構成に応じてDXGW、VGW、またはTGW経由でS3 Interface Endpointへ到達させる構成です。",
      note: "BGPの双方向prefix、ResolverによるEndpoint DNS解決、Endpoint policy / IAM / bucket policyを個別に確認します。冗長回線の切替も試験します。",
      href: notes.network,
      nodes: ["アップロード処理", "オンプレミスルータ", "Direct Connect", "DXGW / TGW", "S3 Interface Endpoint", "S3"],
      borders: ["オンプレミス", "AWSネットワーク", "AWSサービス"],
      colors: ["#527da8", "#657482", "#ec7211", "#ec7211", "#087e8b", "#ec7211"],
    },
    "aws-service": {
      title: "VPC Endpoint",
      summary: "VPCからAWSサービスへ接続する場合は、サービスと要件に応じてInterface EndpointまたはGateway Endpointを選びます。",
      note: "Interface EndpointはENI、SG、Private DNS、料金を確認します。Gateway Endpointは対応サービスとroute table associationを確認します。",
      href: notes.network,
      nodes: ["アプリケーション", "VPC Endpoint", "AWSサービス"],
      borders: ["アプリケーションVPC", "AWSサービス"],
      colors: ["#527da8", "#087e8b", "#ec7211"],
    },
  };

  const englishModels = {
    vpc: { title: "Transit Gateway", summary: "For connectivity to multiple services, a Transit Gateway can centralize routes. Compare peering for a small, one-to-one connection without an existing hub.", note: "Check forward and return VPC routes, TGW route-table associations and propagation, and overlapping CIDRs.", nodes: ["Source VPC", "Transit Gateway", "Service VPC"], borders: ["Source VPC", "Transit Gateway", "Service VPC"] },
    service: { title: "PrivateLink", summary: "Expose only a service entry point instead of routing the consumer to the provider VPC. The provider creates an endpoint service; the consumer creates an interface endpoint.", note: "PrivateLink works with overlapping CIDRs. Check the NLB, allowed principals, connection acceptance, endpoint DNS, and security groups on both sides.", nodes: ["Consumer VPC", "Interface Endpoint", "NLB", "API targets"], borders: ["Consumer VPC", "Provider VPC"] },
    "onprem-s3": { title: "Direct Connect + S3 interface endpoint", summary: "Connect the on-premises network to AWS with Direct Connect and route through a DX gateway, virtual private gateway, or Transit Gateway, depending on the existing network, to an S3 interface endpoint.", note: "Check BGP prefixes in both directions, endpoint DNS through Resolver, endpoint/IAM/bucket policies, and redundant-link failover.", nodes: ["Upload worker", "On-prem router", "Direct Connect", "DXGW / TGW", "S3 Interface Endpoint", "S3"], borders: ["On premises", "AWS network", "AWS service"] },
    "aws-service": { title: "VPC endpoint", summary: "For VPC access to an AWS service, choose an interface or gateway endpoint based on service support and the required path.", note: "For interface endpoints, check ENIs, security groups, private DNS, and cost. For gateway endpoints, check supported services and route-table associations.", nodes: ["Application", "VPC endpoint", "AWS service"], borders: ["Application VPC", "AWS service"] },
  };

  const svgElement = (name, attrs, text) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
    if (text !== undefined) element.textContent = text;
    return element;
  };

  const drawDiagram = (model) => {
    diagram.replaceChildren();
    diagram.append(
      svgElement("title", { id: "diagram-title" }, locale === "ja" ? `${model.title}の構成図` : `${model.title} architecture diagram`),
      svgElement("desc", { id: "diagram-desc" }, locale === "ja" ? `${model.nodes.join("から")}へ向かう通信の流れとネットワーク境界を示します。` : `Traffic flow from ${model.nodes.join(" through ")} and its network boundaries.`),
    );

    const count = model.nodes.length;
    const nodeWidth = count > 4 ? 112 : 144;
    const left = nodeWidth / 2 + 30;
    const right = 960 - nodeWidth / 2 - 30;
    const step = count === 1 ? 0 : (right - left) / (count - 1);
    const y = 145;
    const nodeHeight = 104;

    const regions = model.borders.length === 3
      ? (count === 4
        ? [{ x: 20, w: 230, title: model.borders[0] }, { x: 262, w: 168, title: model.borders[1] }, { x: 442, w: 498, title: model.borders[2] }]
        : count === 6
          ? [{ x: 20, w: 275, title: model.borders[0] }, { x: 308, w: 468, title: model.borders[1] }, { x: 790, w: 150, title: model.borders[2] }]
          : count === 3
            ? [{ x: 20, w: 280, title: model.borders[0] }, { x: 340, w: 280, title: model.borders[1] }, { x: 660, w: 280, title: model.borders[2] }]
            : [])
      : model.borders.length === 2
        ? (count === 4
          ? [{ x: 20, w: 420, title: model.borders[0] }, { x: 460, w: 480, title: model.borders[1] }]
          : [{ x: 20, w: 630, title: model.borders[0] }, { x: 670, w: 270, title: model.borders[1] }])
        : model.borders.map((title, index) => ({ x: 20 + index * (900 / model.borders.length), w: 880 / model.borders.length, title }));

    regions.forEach((region, index) => {
      diagram.append(svgElement("rect", {
        x: region.x,
        y: 46,
        width: region.w,
        height: 220,
        rx: 13,
        fill: index % 2 === 0 ? "#f2f6fa" : "#fbfcfd",
        stroke: index === 1 && model.borders.length === 3 ? "#b4c0cb" : "#c9d3dc",
        "stroke-width": 1.5,
        "stroke-dasharray": index === 1 && model.borders.length === 3 && model.title.includes("PrivateLink") ? "5 5" : "none",
      }));
      diagram.append(svgElement("text", { x: region.x + 14, y: 70, fill: "#52606d", "font-size": 12, "font-weight": 700 }, region.title));
    });

    model.nodes.forEach((label, index) => {
      const x = count === 1 ? 480 - nodeWidth / 2 : left + step * index - nodeWidth / 2;
      if (index < count - 1) {
        const nextX = left + step * (index + 1) - nodeWidth / 2;
        diagram.append(svgElement("line", {
          x1: x + nodeWidth,
        y1: y + nodeHeight / 2,
          x2: nextX - 5,
          y2: y + nodeHeight / 2,
          stroke: "#526477",
          "stroke-width": 2.3,
          "marker-end": "url(#arrowhead)",
        }));
      }
      diagram.append(svgElement("rect", { x, y, width: nodeWidth, height: nodeHeight, rx: 9, fill: "white", stroke: model.colors[index], "stroke-width": 2 }));
      const iconText = label.includes("Transit") || label.includes("TGW") ? "TGW"
        : label.includes("Peering") ? "VPC"
          : label.includes("router") || label.includes("ルータ") ? "RTR"
          : label.includes("Endpoint") || label.includes("VPCE") ? "EP"
            : label.includes("PrivateLink") ? "PL"
              : label.includes("NLB") ? "NLB"
                : label.includes("S3") ? "S3"
                  : label.includes("Direct Connect") ? "DX"
                    : label.includes("worker") || label.includes("Application") || label.includes("アプリケーション") ? "APP"
                      : label.includes("API") ? "API"
                      : "VPC";
      const iconFile = label.includes("Transit") || label.includes("TGW") ? "Arch_AWS-Transit-Gateway_48.svg"
        : label.includes("PrivateLink") || label.includes("Interface Endpoint") ? "Arch_AWS-PrivateLink_48.svg"
          : label.includes("NLB") || label.includes("ALB") ? "Arch_Elastic-Load-Balancing_48.svg"
            : label.includes("S3") ? "Arch_Amazon-Simple-Storage-Service_48.svg"
              : label.includes("Direct Connect") || label === "DX" ? "Arch_AWS-Direct-Connect_48.svg"
                : label.includes("Task") ? "Arch_AWS-Fargate_48.svg"
                    : label.includes("VPC") || label.includes("Peering") ? "Arch_Amazon-Virtual-Private-Cloud_48.svg"
                      : null;
      if (iconFile) {
        diagram.append(svgElement("image", {
          x: x + (nodeWidth - 42) / 2,
          y: y + 5,
          width: 42,
          height: 42,
          href: `${siteRoot}/docs/assets/aws-icons/${iconFile}`,
          "aria-hidden": "true",
        }));
      } else {
        diagram.append(svgElement("rect", { x: x + (nodeWidth - 42) / 2, y: y + 6, width: 42, height: 42, rx: 7, fill: model.colors[index] }));
        diagram.append(svgElement("text", { x: x + nodeWidth / 2, y: y + 32, fill: "white", "font-size": 10, "font-weight": 800, "text-anchor": "middle" }, iconText));
      }
      const parts = label.length > 17
        ? (label.includes(" ")
          ? (() => { const words = label.split(" "); const midpoint = Math.ceil(words.length / 2); return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")]; })()
          : [label.slice(0, Math.ceil(label.length / 2)), label.slice(Math.ceil(label.length / 2))])
        : [label];
      parts.forEach((part, line) => diagram.append(svgElement("text", {
        x: x + nodeWidth / 2,
        y: y + 65 + line * 14,
        fill: "#182230",
        "font-size": 11,
        "font-weight": 700,
        "text-anchor": "middle",
      }, part)));
    });

    const marker = svgElement("defs", {});
    const arrow = svgElement("marker", { id: "arrowhead", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" });
    arrow.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "#526477" }));
    marker.append(arrow);
    diagram.insertBefore(marker, diagram.children[2] || null);
    diagram.append(svgElement("text", { x: 480, y: 302, fill: "#586474", "font-size": 12, "text-anchor": "middle" }, locale === "ja" ? "通信の方向 →" : "Traffic direction →"));
  };

  const updateArchitecture = () => {
    const useCase = document.querySelector("#use-case").value;
    const overlap = document.querySelector("#cidr-overlap").value;
    const hasHub = document.querySelector("#hub-exists").value;
    const networkInputsApply = useCase === "vpc";
    document.querySelector("#cidr-overlap").disabled = !networkInputsApply;
    document.querySelector("#hub-exists").disabled = !networkInputsApply;
    let model = cases[useCase];

    if (locale === "en") model = { ...model, ...englishModels[useCase] };

    if (useCase === "vpc" && overlap === "yes") {
      model = {
        ...(locale === "ja" ? cases.service : englishModels.service),
        title: "CIDR重複の解消、またはPrivateLink",
        summary: "CIDRが重複したVPC同士は通常のIP routingで接続できません。複数サービスへの接続が必要ならCIDR再設計を検討し、単一サービスならPrivateLinkを候補にします。",
        note: "PeeringやTGWへ接続する前に、全社CIDR割当と既存routeを確認します。PrivateLinkでは接続元へサービス単位の入口を作ります。",
      };
      if (locale === "en") Object.assign(model, { title: "Resolve CIDR overlap or use PrivateLink", summary: "VPCs with overlapping CIDRs cannot use ordinary IP routing between them. For several services, consider CIDR redesign; for one service, consider PrivateLink.", note: "Check the organization-wide CIDR allocation and existing routes before choosing peering or TGW. PrivateLink provides a service-specific entry point." });
    } else if (useCase === "vpc" && overlap === "unknown") {
      model = {
        ...(locale === "ja" ? cases.vpc : englishModels.vpc),
        title: "CIDR重複を確認してから選択",
        summary: "PeeringとTransit Gatewayで通常のIP routingを行う場合は、接続するCIDRが重複していないことが前提です。CIDR台帳と既存routeを確認します。",
        note: "CIDRが重複していれば再設計またはPrivateLinkを検討します。重複せず既存TGWがあれば、中央の接続方針を優先して確認します。",
      };
      if (locale === "en") Object.assign(model, { title: "Check CIDR overlap before choosing", summary: "Ordinary IP routing through peering or Transit Gateway requires non-overlapping CIDRs. Review the address inventory and existing routes first.", note: "If ranges overlap, consider redesign or PrivateLink. If they do not and a TGW exists, start with its central connectivity policy." });
    } else if (useCase === "vpc" && hasHub === "unknown") {
      model = {
        ...(locale === "ja" ? cases.vpc : englishModels.vpc),
        title: "既存TGWを確認してから選択",
        summary: "CIDRが重複していなくても、組織の既存TGWや接続方針がある場合は、それに乗るのが先です。中央基盤がない小規模な一対一接続ではPeeringも比較します。",
        note: "ネットワーク担当、CIDR台帳、既存TGWの有無、route変更手順を確認します。",
      };
      if (locale === "en") Object.assign(model, { title: "Check for an existing TGW before choosing", summary: "Even with non-overlapping CIDRs, an existing organizational TGW and connectivity policy take precedence. Compare peering only for a small one-to-one connection without a central hub.", note: "Check the network owner, CIDR inventory, existing TGW, and route-change process." });
    } else if (useCase === "vpc" && hasHub === "no") {
      model = {
        ...(locale === "ja" ? cases.vpc : englishModels.vpc),
        title: "VPC Peeringを比較",
        summary: "少数のVPCを一対一で接続する場合はPeeringが候補です。接続数や経路管理が増える場合はTransit Gatewayを比較します。",
        note: "両側のVPC Route Table、CIDRの非重複、復路の経路を確認します。",
        nodes: ["接続元VPC", "VPC Peering", "サービスVPC"],
        borders: ["接続元VPC", "VPC Peering", "サービスVPC"],
        colors: ["#527da8", "#ec7211", "#527da8"],
      };
      if (locale === "en") Object.assign(model, { title: "Compare VPC peering", summary: "Peering can fit a small number of one-to-one VPC connections. Compare Transit Gateway as the number of networks and routes grows.", note: "Check both VPC route tables, non-overlapping CIDRs, and the return path.", nodes: ["Source VPC", "VPC peering", "Service VPC"], borders: ["Source VPC", "VPC peering", "Service VPC"] });
    }

    model.href ||= notes.network;
    model.colors ||= (useCase === "vpc" && overlap === "yes" ? cases.service : cases[useCase]).colors;

    document.querySelector("#result-title").textContent = model.title;
    document.querySelector("#result-summary").textContent = model.summary;
    document.querySelector("#result-note").textContent = model.note;
    const base = document.querySelector("#result-link").href.split("/docs/")[0];
    document.querySelector("#result-link").href = `${base}/docs/${locale === "ja" ? "ja/" : ""}${model.href}`;
    drawDiagram(model);
  };

  form.addEventListener("change", updateArchitecture);
  updateArchitecture();
})();
