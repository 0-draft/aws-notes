(() => {
  const noteCards = [...document.querySelectorAll(".note-card")];
  const search = document.querySelector("#note-search");
  const category = document.querySelector("#note-category");
  const empty = document.querySelector("#no-notes");

  if (search && category) {
    const filterNotes = () => {
      const query = search.value.trim().toLocaleLowerCase("ja");
      const selected = category.value;
      let visible = 0;
      noteCards.forEach((card) => {
        const text = `${card.textContent} ${card.dataset.search}`.toLocaleLowerCase("ja");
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
      nodes: ["Consumer VPC", "Interface Endpoint", "NLB", "API targets"],
      borders: ["Consumer VPC", "AWS PrivateLink", "Provider VPC"],
      colors: ["#527da8", "#087e8b", "#ec7211", "#527da8"],
    },
    "onprem-s3": {
      title: "Direct Connect + S3 Interface Endpoint",
      summary: "Direct ConnectでオンプレミスとAWS側ネットワークを接続し、TGW経由でS3 Interface Endpointへ到達させる構成です。",
      note: "BGPの双方向prefix、ResolverによるEndpoint DNS解決、Endpoint policy / IAM / bucket policyを個別に確認します。冗長回線の切替も試験します。",
      href: notes.network,
      nodes: ["Upload worker", "On-prem router", "Direct Connect", "TGW", "S3 Endpoint", "S3"],
      borders: ["On-premises", "AWS network", "AWS service"],
      colors: ["#527da8", "#657482", "#ec7211", "#ec7211", "#087e8b", "#ec7211"],
    },
    "aws-service": {
      title: "VPC Endpoint",
      summary: "VPCからAWSサービスへ接続する場合は、サービスと要件に応じてInterface EndpointまたはGateway Endpointを選びます。",
      note: "Interface EndpointはENI、SG、Private DNS、料金を確認します。Gateway Endpointは対応サービスとroute table associationを確認します。",
      href: notes.network,
      nodes: ["Application", "VPC Endpoint", "AWS service"],
      borders: ["Application VPC", "AWS service"],
      colors: ["#527da8", "#087e8b", "#ec7211"],
    },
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
      svgElement("title", { id: "diagram-title" }, `${model.title}の構成図`),
      svgElement("desc", { id: "diagram-desc" }, `${model.nodes.join("から")}へ向かう通信の流れとネットワーク境界を示します。`),
    );

    const count = model.nodes.length;
    const nodeWidth = count > 4 ? 112 : 144;
    const left = nodeWidth / 2 + 30;
    const right = 960 - nodeWidth / 2 - 30;
    const step = count === 1 ? 0 : (right - left) / (count - 1);
    const y = 172;
    const nodeHeight = 84;

    const regions = model.borders.length === 3
      ? (count === 4
        ? [{ x: 20, w: 230, title: model.borders[0] }, { x: 262, w: 168, title: model.borders[1] }, { x: 442, w: 498, title: model.borders[2] }]
        : count === 6
          ? [{ x: 20, w: 275, title: model.borders[0] }, { x: 308, w: 468, title: model.borders[1] }, { x: 790, w: 150, title: model.borders[2] }]
          : [])
      : model.borders.length === 2
        ? [{ x: 20, w: 590, title: model.borders[0] }, { x: 630, w: 310, title: model.borders[1] }]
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
      diagram.append(svgElement("rect", { x, y, width: 8, height: nodeHeight, rx: 4, fill: model.colors[index] }));
      diagram.append(svgElement("rect", { x: x + 17, y: y + 14, width: 38, height: 29, rx: 5, fill: model.colors[index] }));
      const iconText = label.includes("Transit") || label.includes("TGW") ? "TGW"
        : label.includes("Peering") ? "VPC"
          : label.includes("Endpoint") || label.includes("VPCE") ? "EP"
            : label.includes("PrivateLink") ? "PL"
              : label.includes("NLB") ? "NLB"
                : label.includes("S3") ? "S3"
                  : label.includes("Direct Connect") ? "DX"
                    : label.includes("worker") || label.includes("Application") || label.includes("API") ? "APP"
                      : "VPC";
      diagram.append(svgElement("text", { x: x + 36, y: y + 33, fill: "white", "font-size": 10, "font-weight": 800, "text-anchor": "middle" }, iconText));
      const parts = label.length > 17 ? [label.slice(0, Math.ceil(label.length / 2)), label.slice(Math.ceil(label.length / 2))] : [label];
      parts.forEach((part, line) => diagram.append(svgElement("text", {
        x: x + 19,
        y: y + 59 + line * 15,
        fill: "#182230",
        "font-size": 12,
        "font-weight": 700,
      }, part)));
    });

    const marker = svgElement("defs", {});
    const arrow = svgElement("marker", { id: "arrowhead", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" });
    arrow.append(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "#526477" }));
    marker.append(arrow);
    diagram.insertBefore(marker, diagram.children[2] || null);
    diagram.append(svgElement("text", { x: 480, y: 302, fill: "#586474", "font-size": 12, "text-anchor": "middle" }, "通信の方向 →"));
  };

  const updateArchitecture = () => {
    const useCase = document.querySelector("#use-case").value;
    const overlap = document.querySelector("#cidr-overlap").value;
    const hasHub = document.querySelector("#hub-exists").value;
    let model = cases[useCase];

    if (useCase === "vpc" && overlap === "yes") {
      model = {
        ...cases.service,
        title: "CIDR重複の解消、またはPrivateLink",
        summary: "CIDRが重複したVPC同士は通常のIP routingで接続できません。複数サービスへの接続が必要ならCIDR再設計を検討し、単一サービスならPrivateLinkを候補にします。",
        note: "PeeringやTGWへ接続する前に、全社CIDR割当と既存routeを確認します。PrivateLinkでは接続元へサービス単位の入口を作ります。",
      };
    } else if (useCase === "vpc" && overlap === "unknown") {
      model = {
        ...cases.vpc,
        title: "CIDR重複を確認してから選択",
        summary: "PeeringとTransit Gatewayで通常のIP routingを行う場合は、接続するCIDRが重複していないことが前提です。CIDR台帳と既存routeを確認します。",
        note: "CIDRが重複していれば再設計またはPrivateLinkを検討します。重複せず既存TGWがあれば、中央の接続方針を優先して確認します。",
      };
    } else if (useCase === "vpc" && hasHub === "no") {
      model = {
        ...cases.vpc,
        title: "VPC Peeringを比較",
        summary: "少数のVPCを一対一で接続する場合はPeeringが候補です。接続数や経路管理が増える場合はTransit Gatewayを比較します。",
        nodes: ["接続元VPC", "VPC Peering", "サービスVPC"],
        borders: ["接続元VPC", "AWS network", "サービスVPC"],
        colors: ["#527da8", "#ec7211", "#527da8"],
      };
    }

    document.querySelector("#result-title").textContent = model.title;
    document.querySelector("#result-summary").textContent = model.summary;
    document.querySelector("#result-note").textContent = model.note;
    document.querySelector("#result-link").href = `${document.querySelector("#result-link").href.split("/docs/")[0]}/docs/${model.href}`;
    drawDiagram(model);
  };

  form.addEventListener("change", updateArchitecture);
  updateArchitecture();
})();
