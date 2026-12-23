(() => {
  const locale = document.body.dataset.locale === "ja" ? "ja" : "en";
  const siteRoot = document.body.dataset.root;
  const $ = (selector) => document.querySelector(selector);

  /* Home: filter the notes */
  const search = $("#note-search");
  if (search) {
    const rows = [...document.querySelectorAll(".note-row")];
    search.addEventListener("input", () => {
      const query = search.value.trim().toLocaleLowerCase(locale);
      let visible = 0;
      rows.forEach((row) => {
        const matches = `${row.textContent} ${row.dataset.search}`.toLocaleLowerCase(locale).includes(query);
        row.hidden = !matches;
        if (matches) visible += 1;
      });
      $("#no-notes").hidden = visible !== 0;
    });
  }

  /* Notes: boxes that scroll sideways must be reachable from the keyboard */
  const scrollers = [...document.querySelectorAll(".page-content table, .page-content pre, .page-content figure")];
  const markScrollers = () => scrollers.forEach((box) => {
    const scrolls = box.scrollWidth > box.clientWidth + 1;
    box.classList.toggle("scrolls", scrolls);
    if (scrolls) box.tabIndex = 0;
    else box.removeAttribute("tabindex");
  });
  if (scrollers.length) {
    markScrollers();
    addEventListener("resize", markScrollers);
    addEventListener("load", markScrollers);
  }

  /* Notes: show the current section in the side contents */
  const tocLinks = [...document.querySelectorAll(".toc a")];
  if (tocLinks.length) {
    const toc = $(".toc");
    const headings = tocLinks.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
    const back = $(".to-contents");
    const contents = document.getElementById(decodeURIComponent(back.hash.slice(1)));
    let current = -1;
    let queued = false;
    const update = () => {
      queued = false;
      let next = 0;
      headings.forEach((heading, index) => { if (heading && heading.getBoundingClientRect().top < 140) next = index; });
      if (contents) back.hidden = contents.getBoundingClientRect().top > -900;
      if (next === current) return;
      tocLinks[current]?.removeAttribute("aria-current");
      current = next;
      const link = tocLinks[current];
      link.setAttribute("aria-current", "true");
      const top = link.offsetTop;
      if (top < toc.scrollTop || top + link.offsetHeight > toc.scrollTop + toc.clientHeight) toc.scrollTop = top - toc.clientHeight / 2;
    };
    addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  /* Home: the connection picker */
  const form = $("#architecture-form");
  if (!form) return;

  // Each region is [boundary name or null, [[node label, icon], ...]].
  const text = {
    en: {
      describe: (nodes) => `Traffic flow from ${nodes.slice(0, -1).join(" through ")} to ${nodes.at(-1)}.`,
      vpc: {
        title: "Start with Transit Gateway",
        summary: "For connectivity to multiple services, a Transit Gateway can centralize routes. Compare peering for a small, one-to-one connection without an existing hub.",
        note: "Check forward and return VPC routes, TGW route-table associations and propagation, and overlapping CIDRs.",
        link: ["Read about Transit Gateway", "5-transit-gateway"],
        regions: [[null, [["Source VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["Service VPC", "vpc"]]]],
      },
      peering: {
        title: "Compare VPC peering first",
        summary: "Peering can fit a small number of one-to-one VPC connections. Compare Transit Gateway as the number of networks and routes grows.",
        note: "Check both VPC route tables, non-overlapping CIDRs, and the return path.",
        link: ["Read about VPC peering", "4-vpc-peering"],
        regions: [[null, [["Source VPC", "vpc"]]], [null, [["VPC peering", "vpc"]]], [null, [["Service VPC", "vpc"]]]],
      },
      unknown: {
        title: "Check for CIDR overlap before choosing",
        summary: "Ordinary IP routing through peering or Transit Gateway requires non-overlapping CIDRs. Review the address inventory and existing routes first.",
        note: "If ranges overlap, consider redesign or PrivateLink. If they do not and a TGW exists, start with its central connectivity policy.",
        link: ["Read about CIDR overlap", "12-cidr-overlap"],
        regions: [[null, [["Source VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["Service VPC", "vpc"]]]],
      },
      "hub-unknown": {
        title: "Check for an existing Transit Gateway first",
        summary: "Even with non-overlapping CIDRs, an existing organizational TGW and connectivity policy take precedence. Compare peering only for a small one-to-one connection without a central hub.",
        note: "Check the network owner, CIDR inventory, existing TGW, and route-change process.",
        link: ["Read about Transit Gateway", "5-transit-gateway"],
        regions: [[null, [["Source VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["Service VPC", "vpc"]]]],
      },
      overlap: {
        title: "Resolve the CIDR overlap, or use PrivateLink",
        summary: "VPCs with overlapping CIDRs cannot use ordinary IP routing between them. For several services, consider CIDR redesign or Transit Gateway 1:1 NAT; for one service, consider PrivateLink.",
        note: "Check the organization-wide CIDR allocation and existing routes before choosing peering or TGW. PrivateLink provides a service-specific entry point.",
        link: ["Read what overlap rules out", "124-do-cidrs-overlap"],
      },
      service: {
        title: "Start with PrivateLink",
        summary: "Expose only a service entry point instead of routing the consumer to the provider VPC. The provider creates an endpoint service; the consumer creates an interface endpoint.",
        note: "PrivateLink works with overlapping CIDRs. Check the NLB, allowed principals, connection acceptance, endpoint DNS, and security groups on both sides.",
        link: ["Read about PrivateLink", "6-privatelink"],
        regions: [["Consumer VPC", [["Caller", "app"], ["Interface endpoint", "link"]]], ["Provider VPC", [["NLB", "lb"], ["API targets", "api"]]]],
      },
      "onprem-s3": {
        title: "Start with Direct Connect and an S3 interface endpoint",
        summary: "Connect the on-premises network to AWS with Direct Connect and route through a DX gateway, virtual private gateway, or Transit Gateway, depending on the existing network, to an S3 interface endpoint.",
        note: "Check BGP prefixes in both directions, endpoint DNS through Resolver, endpoint/IAM/bucket policies, and redundant-link failover. Check the VPC’s CIDR range for overlap as well.",
        link: ["Read the on-premises to S3 example", "102-example-upload-to-s3-from-on-premises"],
        regions: [["On premises", [["Upload worker", "app"], ["On-prem router", "router"]]], ["AWS network", [["Direct Connect", "dx"], ["DXGW / VGW / TGW", "tgw"], ["S3 interface endpoint", "link"]]], ["AWS service", [["S3", "s3"]]]],
      },
      "aws-service": {
        title: "Start with a VPC endpoint",
        summary: "For VPC access to an AWS service, choose an interface or gateway endpoint based on service support and the required path.",
        note: "For interface endpoints, check ENIs, security groups, private DNS, and cost. For gateway endpoints, check supported services and route-table associations.",
        link: ["Read about interface and gateway endpoints", "7-interface-and-gateway-endpoints"],
        regions: [["Application VPC", [["Application", "app"], ["VPC endpoint", "link"]]], ["AWS", [["AWS service", "aws"]]]],
      },
    },
    ja: {
      describe: (nodes) => `${nodes[0]}から${nodes.slice(1, -1).join("、")}を経由して${nodes.at(-1)}へ向かう通信の流れ。`,
      vpc: {
        title: "まずはTransit Gateway",
        summary: "複数のサービスへ接続するなら、中央のTransit Gatewayへ経路を集約する構成が候補です。既存の基盤がない小規模な一対一接続では、Peeringとも比較します。",
        note: "往路と復路のVPCルート、TGWルートテーブルの関連付けと伝播、CIDRの重複を確認します。",
        link: ["Transit Gatewayの説明を読む", "5-transit-gateway"],
        regions: [[null, [["接続元VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["サービスVPC", "vpc"]]]],
      },
      peering: {
        title: "まずはVPC Peeringと比べる",
        summary: "少数のVPCを一対一で接続するなら、Peeringが候補です。接続数や管理する経路が増える場合は、Transit Gatewayと比較します。",
        note: "両側のVPCルートテーブル、CIDRが重複していないこと、復路の経路を確認します。",
        link: ["VPC Peeringの説明を読む", "4-vpc-peering"],
        regions: [[null, [["接続元VPC", "vpc"]]], [null, [["VPC Peering", "vpc"]]], [null, [["サービスVPC", "vpc"]]]],
      },
      unknown: {
        title: "選ぶ前に、CIDRの重複を確認",
        summary: "PeeringやTransit Gatewayで通常のIPルーティングを行うには、接続するCIDRが重複していないことが前提です。CIDRの台帳と既存のルートを先に確認します。",
        note: "重複していれば、CIDRの再設計かPrivateLinkを検討します。重複がなく既存のTGWがあれば、まず中央の接続方針を確認します。",
        link: ["CIDRの重複について読む", "12-cidrの重複"],
        regions: [[null, [["接続元VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["サービスVPC", "vpc"]]]],
      },
      "hub-unknown": {
        title: "選ぶ前に、既存のTGWを確認",
        summary: "CIDRが重複していなくても、組織に既存のTGWや接続方針があれば、それに合わせるのが先です。中央の基盤がない小規模な一対一接続なら、Peeringとも比較します。",
        note: "ネットワークの担当者、CIDRの台帳、既存TGWの有無、ルート変更の手順を確認します。",
        link: ["Transit Gatewayの説明を読む", "5-transit-gateway"],
        regions: [[null, [["接続元VPC", "vpc"]]], [null, [["Transit Gateway", "tgw"]]], [null, [["サービスVPC", "vpc"]]]],
      },
      overlap: {
        title: "CIDRの重複を解消するか、PrivateLink",
        summary: "CIDRが重複したVPC同士は、通常のIPルーティングでは接続できません。複数のサービスへ接続するならCIDRの再設計かTransit Gatewayの1:1 NATを、単一のサービスならPrivateLinkを検討します。",
        note: "PeeringやTGWを選ぶ前に、全社のCIDR割り当てと既存のルートを確認します。PrivateLinkでは、接続元にサービス単位の入口を作ります。",
        link: ["重複している場合の選び方を読む", "124-cidrは重複していないか"],
      },
      service: {
        title: "まずはPrivateLink",
        summary: "VPC全体への経路を開かず、提供するサービスの入口だけを公開できます。提供側はエンドポイントサービスを、利用側はInterface Endpointを用意します。",
        note: "CIDRが重複していても構成できます。NLB、許可するプリンシパル、接続要求の承認、エンドポイントのDNS、両側のセキュリティグループを確認します。",
        link: ["PrivateLinkの説明を読む", "6-privatelink"],
        regions: [["利用側VPC", [["呼び出し元", "app"], ["Interface Endpoint", "link"]]], ["提供側VPC", [["NLB", "lb"], ["API", "api"]]]],
      },
      "onprem-s3": {
        title: "まずはDirect ConnectとS3のInterface Endpoint",
        summary: "オンプレミスとAWSのネットワークをDirect Connectで接続し、S3のInterface Endpointへ届ける構成です。途中の経路は、今のネットワークに合わせてDXGW、VGW、TGWから選びます。",
        note: "BGPで双方向に広報するプレフィックス、Resolverによるエンドポイントの名前解決、エンドポイントポリシー・IAM・バケットポリシー、冗長回線への切り替えを確認します。VPC側のCIDRが重複していないかも確認します。",
        link: ["オンプレミスからS3への例を読む", "102-オンプレミスからs3へ上げる例"],
        regions: [["オンプレミス", [["アップロード処理", "app"], ["ルーター", "router"]]], ["AWSネットワーク", [["Direct Connect", "dx"], ["DXGW / VGW / TGW", "tgw"], ["S3 Interface Endpoint", "link"]]], ["AWSサービス", [["S3", "s3"]]]],
      },
      "aws-service": {
        title: "まずはVPC Endpoint",
        summary: "VPCからAWSサービスへ接続するときは、サービスの対応状況と必要な経路に応じて、Interface EndpointかGateway Endpointを選びます。",
        note: "Interface EndpointはENI、セキュリティグループ、Private DNS、料金を確認します。Gateway Endpointは対応サービスと、ルートテーブルへの関連付けを確認します。",
        link: ["2種類のEndpointの違いを読む", "7-interface-endpointとgateway-endpoint"],
        regions: [["アプリケーションVPC", [["アプリ", "app"], ["VPC Endpoint", "link"]]], ["AWS", [["AWSサービス", "aws"]]]],
      },
    },
  }[locale];
  text.overlap.regions = text.service.regions;

  const awsIcons = {
    vpc: "Arch_Amazon-Virtual-Private-Cloud_48.svg",
    tgw: "Arch_AWS-Transit-Gateway_48.svg",
    link: "Arch_AWS-PrivateLink_48.svg",
    lb: "Arch_Elastic-Load-Balancing_48.svg",
    dx: "Arch_AWS-Direct-Connect_48.svg",
    s3: "Arch_Amazon-Simple-Storage-Service_48.svg",
  };
  // Things that are not an AWS service get a plain drawn icon.
  const glyphs = {
    app: "M9 13h30v22H9zM9 20h30M13 16.5h.1M17 16.5h.1",
    router: "M8 26h32v10H8zM14 31h.1M20 31h.1M24 21v-9M18 15l6-6 6 6",
    api: "M19 11c-6 0-5 4-5 7s-1 5-4 6c3 1 4 3 4 6s-1 7 5 7M29 11c6 0 5 4 5 7s1 5 4 6c-3 1-4 3-4 6s1 7-5 7",
    aws: "M10 12h28v10H10zM10 26h28v10H10zM15 17h.1M15 31h.1",
  };

  const make = (tag, className, content) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  };
  const arrow = () => {
    const element = make("span", "arrow");
    element.innerHTML = '<svg viewBox="0 0 28 16" width="28" height="16"><path d="M2 8h22M18 2l7 6-7 6"/></svg>';
    return element;
  };
  const icon = (name) => {
    if (awsIcons[name]) {
      const image = make("img");
      image.src = `${siteRoot}docs/assets/aws-icons/${awsIcons[name]}`;
      image.alt = "";
      image.width = image.height = 44;
      return image;
    }
    const element = make("span", "glyph");
    element.innerHTML = `<svg viewBox="0 0 48 48" width="44" height="44"><path d="${glyphs[name]}"/></svg>`;
    return element;
  };

  const flow = $("#architecture-diagram");
  const draw = (regions) => {
    flow.replaceChildren();
    flow.setAttribute("aria-label", text.describe(regions.flatMap(([, nodes]) => nodes.map(([label]) => label))));
    flow.classList.toggle("stacked", regions.flatMap(([, nodes]) => nodes).length > 4);
    regions.forEach(([name, nodes], index) => {
      if (index) flow.append(arrow());
      const region = make("div", name ? "region" : "region bare");
      if (name) region.append(make("span", "region-name", name));
      const row = make("div", "nodes");
      nodes.forEach(([label, iconName], position) => {
        if (position) row.append(arrow());
        const node = make("div", "node");
        node.append(icon(iconName), make("span", "", label));
        row.append(node);
      });
      region.append(row);
      flow.append(region);
    });
  };

  const cloud = $(".cloud");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const update = (event) => {
    const { "use-case": useCase, "cidr-overlap": overlap, "hub-exists": hub } = Object.fromEntries(new FormData(form));
    // Only ask what changes the answer.
    $("#cidr-overlap").hidden = useCase !== "vpc";
    $("#hub-exists").hidden = useCase !== "vpc" || overlap !== "no";

    let key = useCase;
    if (useCase === "vpc") {
      if (overlap === "yes") key = "overlap";
      else if (overlap === "unknown") key = "unknown";
      else if (hub === "no") key = "peering";
      else if (hub === "unknown") key = "hub-unknown";
    }
    const model = text[key];
    $("#result-title").textContent = model.title;
    $("#result-summary").textContent = model.summary;
    $("#result-note").textContent = model.note;
    const link = $("#result-link");
    link.textContent = model.link[0];
    link.href = `${siteRoot}${locale === "ja" ? "ja/" : ""}docs/aws-vpc-networking.html#${model.link[1]}`;
    draw(model.regions);
    if (event && !calm.matches) {
      cloud.animate([{ transform: "none" }, { transform: "translateY(-14px) rotate(-2deg)" }, { transform: "none" }], { duration: 320, easing: "ease-out" });
    }
  };
  form.addEventListener("change", update);
  form.addEventListener("submit", (event) => event.preventDefault());
  update();
})();
