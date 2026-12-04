const container = document.getElementById("graph-container");
const width = container.clientWidth;
const height = container.clientHeight;
const centerX = width / 2;
const centerY = height / 2;

const svg = d3.select("#graph-container")
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", [0, 0, width, height]);

const g = svg.append("g");

// Configurazione Zoom & Pan
const zoom = d3.zoom()
    .scaleExtent([0.2, 5])
    .on("zoom", (event) => {
        g.attr("transform", event.transform);
    });

svg.call(zoom).on("dblclick.zoom", null);

d3.select("#zoom-in").on("click", () => {
    svg.transition().duration(300).call(zoom.scaleBy, 1.3);
});
d3.select("#zoom-out").on("click", () => {
    svg.transition().duration(300).call(zoom.scaleBy, 0.75);
});
d3.select("#zoom-reset").on("click", () => {
    svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity);
});

// Gestione apertura/chiusura pannelli laterali (Task a sinistra, Legenda a destra)
d3.select("#tasks-toggle").on("click", () => {
    const panel = d3.select("#tasks-panel");
    const isCollapsed = panel.classed("collapsed");
    panel.classed("collapsed", !isCollapsed);
    d3.select("#tasks-arrow").text(isCollapsed ? "▾" : "▸");
});

d3.select("#legend-toggle").on("click", () => {
    const panel = d3.select("#legend-panel");
    const isCollapsed = panel.classed("collapsed");
    panel.classed("collapsed", !isCollapsed);
    d3.select("#legend-arrow").text(isCollapsed ? "▾" : "▸");
});

const tooltip = d3.select("#tooltip");

// Layer ordinati
const linksLayer = g.append("g").attr("class", "links-layer");
const nodesLayer = g.append("g").attr("class", "nodes-layer");
const labelsLayer = g.append("g").attr("class", "labels-layer");

d3.json("dataset/egoNetwork.json").then(data => {
    const rawNodes = data.nodes;

    // Indicizzazione dei nodi grezzi e raggruppamento per cerchia
    const nodeById = new Map();
    const nodeByStringId = new Map();
    const circlesMap = new Map();
    const adjacencyMap = new Map();
    let egoRawNode = null;

    rawNodes.forEach(n => {

        if(n.circle !== "EGO"){
            n.label = n.label ? n.label.replace(/^Utente\s+/i, "U") : 'U${n.id}';
        }

        nodeById.set(n.id, n);
        nodeByStringId.set(String(n.id), n);
        adjacencyMap.set(String(n.id), new Set());
        if (n.circle === "EGO") {
            egoRawNode = n;
        } else {
            if (!circlesMap.has(n.circle)) {
                circlesMap.set(n.circle, []);
            }
            circlesMap.get(n.circle).push(n);
        }
    });

    // Deduplicazione degli archi non orientati e costruzione liste di adiacenza
    const uniqueEdgesMap = new Map();
    const rawEdgePairs = new Set();

    data.edges.forEach(e => {
        if (e.source === e.target) return;
        if (!nodeById.has(e.source) || !nodeById.has(e.target)) return;

        const sStr = String(e.source);
        const tStr = String(e.target);
        const key = [sStr, tStr].sort().join("||");

        rawEdgePairs.add(key);
        adjacencyMap.get(sStr).add(tStr);
        adjacencyMap.get(tStr).add(sStr);

        if (!uniqueEdgesMap.has(key)) {
            uniqueEdgesMap.set(key, { ...e });
        } else if (e.value === 2) {
            uniqueEdgesMap.get(key).value = 2;
        }
    });
    const rawEdges = Array.from(uniqueEdgesMap.values());

    // Calcolo del grado totale, grado intra-cerchia e grado inter-cerchia (escluso EGO)
    const totalDegreeMap = new Map();
    const intraCircleDegreeMap = new Map();
    const interCircleDegreeMap = new Map();
    rawNodes.forEach(n => {
        totalDegreeMap.set(n.id, 0);
        intraCircleDegreeMap.set(n.id, 0);
        interCircleDegreeMap.set(n.id, 0);
    });

    rawEdges.forEach(e => {
        totalDegreeMap.set(e.source, (totalDegreeMap.get(e.source) || 0) + 1);
        totalDegreeMap.set(e.target, (totalDegreeMap.get(e.target) || 0) + 1);

        const nodeS = nodeById.get(e.source);
        const nodeT = nodeById.get(e.target);
        if (nodeS && nodeT && nodeS.circle !== "EGO" && nodeT.circle !== "EGO") {
            if (nodeS.circle === nodeT.circle) {
                intraCircleDegreeMap.set(e.source, (intraCircleDegreeMap.get(e.source) || 0) + 1);
                intraCircleDegreeMap.set(e.target, (intraCircleDegreeMap.get(e.target) || 0) + 1);
            } else {
                interCircleDegreeMap.set(e.source, (interCircleDegreeMap.get(e.source) || 0) + 1);
                interCircleDegreeMap.set(e.target, (interCircleDegreeMap.get(e.target) || 0) + 1);
            }
        }
    });

    rawNodes.forEach(n => {
        n.totalDegree = totalDegreeMap.get(n.id) || 0;
        n.intraCircleDegree = intraCircleDegreeMap.get(n.id) || 0;
        n.interCircleDegree = interCircleDegreeMap.get(n.id) || 0;
    });

    // Calcolo range del grado tra i nodi delle cerchie (escluso EGO) per scalare i raggi
    const alterNodes = rawNodes.filter(n => n.circle !== "EGO");
    const minAlterDegree = d3.min(alterNodes, n => n.totalDegree) || 1;
    const maxAlterDegree = Math.max(minAlterDegree + 1, d3.max(alterNodes, n => n.totalDegree) || 2);

    // Ordina le cerchie nominali per numero di membri decrescente
    const namedCircles = Array.from(circlesMap.keys())
        .filter(c => c !== "Nessuna cerchia")
        .sort((a, b) => circlesMap.get(b).length - circlesMap.get(a).length);

    // Top 12 cerchie principali e cerchie minori
    const top12Circles = namedCircles.slice(0, 12);
    const minorCircles = namedCircles.slice(12);
    const top12Set = new Set(top12Circles);

    const allCircleNames = [
        ...namedCircles,
        ...(circlesMap.has("Nessuna cerchia") ? ["Nessuna cerchia"] : [])
    ];

    const maxCircleSize = d3.max(allCircleNames, c => circlesMap.get(c).length) || 1;

    // Distribuzione angolare alternata (grande/piccola) per evitare collisioni tra cluster espansi
    const interleavedCircles = [];
    let leftIdx = 0;
    let rightIdx = allCircleNames.length - 1;
    while (leftIdx <= rightIdx) {
        interleavedCircles.push(allCircleNames[leftIdx++]);
        if (leftIdx <= rightIdx) {
            interleavedCircles.push(allCircleNames[rightIdx--]);
        }
    }

    const circleAngleMap = new Map();
    interleavedCircles.forEach((c, idx) => {
        const angle = (2 * Math.PI * idx) / interleavedCircles.length - Math.PI / 2;
        circleAngleMap.set(c, angle);
    });

    const baseOrbitRadius = Math.max(185, Math.min(width, height) * 0.28);

    function getClusterAnchor(circleName, isExpanded = false) {
        if (circleName === "EGO") return { x: centerX, y: centerY };
        const angle = circleAngleMap.get(circleName) || 0;
        const size = (circlesMap.get(circleName) || []).length;
        const radiusOffset = isExpanded ? Math.sqrt(size) * 14 : Math.sqrt(size) * 3.5;
        const r = baseOrbitRadius + radiusOffset;
        return {
            x: centerX + r * Math.cos(angle),
            y: centerY + r * Math.sin(angle)
        };
    }

    const expandedCircles = new Set();
    const positionCache = new Map();

    // Stati attivi dei Task
    let searchedNodeId = null;        // Task 1: String(id) del singolo nodo cercato
    let searchedEdgeNodes = null;     // Task 2: [String(idA), String(idB)] se esiste il legame diretto
    let searchedCircleHubId = null;   // Task 4: String(id) del nodo con più collegamenti nella cerchia
    let searchedCommonNodes = null;   // Task 7: Set di String(id) dei vicini in comune (escluso EGO)
    let searchedIsolatedNodes = null; // Task 8: Set di String(id) degli utenti isolati (grado = 1)
    let searchedBridgeNodes = null;   // Task 9: Set di String(id) degli utenti bridge (legami inter-cerchia)

    // Palette a 12 tinte univoche
    const customTop12Colors = [
        "#e05263", // 1. Rosso
        "#3b82f6", // 2. Blu
        "#4caf50", // 3. Verde
        "#fb8c00", // 4. Arancione
        "#7e57c2", // 5. Viola
        "#f2c94c", // 6. Giallo
        "#26c6da", // 7. Ciano
        "#f48fb1", // 8. Rosa
        "#8d6e63", // 9. Marrone
        "#aed581", // 10. Verde lime
        "#9fa8da", // 11. Indaco / Pervinca
        "#ffab91"  // 12. Pesca / Corallo chiaro
    ];

    const circleScale = d3.scaleOrdinal(customTop12Colors).domain(top12Circles);

    const supernodeRadiusScale = d3.scaleSqrt()
        .domain([1, maxCircleSize])
        .range([13, 38]);

    const alterRadiusScale = d3.scaleSqrt()
        .domain([minAlterDegree, maxAlterDegree])
        .range([4.5, 14.5]);

    function getNodeColor(d) {
        if (d.circle === "EGO") return "#0f172a";
        if (d.circle === "Nessuna cerchia") return "#475569";
        if (top12Set.has(d.circle)) return circleScale(d.circle);
        return "#cbd5e1";
    }

    function getNodeRadius(d) {
        if (d.circle === "EGO") return 22;
        if (d.isSupernode) return supernodeRadiusScale(d.memberCount);
        return alterRadiusScale(d.totalDegree || 1);
    }

    function formatSupernodeLabel(circleName) {
        if (circleName === "Nessuna cerchia") return "nc";
        return circleName.replace(/^(?:circle|cerchia)[\s_-]*(\d+)$/i, "C$1");
    }

    // Risolve l'input utente (es. "circle 8", "C8", "8", "nc") nel nome esatto della cerchia
    function resolveCircleName(rawQuery) {
        const cleaned = rawQuery.trim().toLowerCase();
        if (!cleaned) return null;

        const exactMatch = allCircleNames.find(c => c.toLowerCase() === cleaned);
        if (exactMatch) return exactMatch;

        if (cleaned === "nc" && circlesMap.has("Nessuna cerchia")) {
            return "Nessuna cerchia";
        }

        const numMatch = cleaned.match(/^(?:c|circle|cerchia)?[\s_-]*(\d+)$/i);
        if (numMatch) {
            const targetNum = numMatch[1];
            const matchedCircle = allCircleNames.find(c => {
                const cMatch = c.match(/^(?:circle|cerchia)[\s_-]*(\d+)$/i);
                return cMatch && cMatch[1] === targetNum;
            });
            if (matchedCircle) return matchedCircle;
        }

        return null;
    }

    function getLinkEndpointIds(d) {
        const sId = typeof d.source === "object" ? String(d.source.id) : String(d.source);
        const tId = typeof d.target === "object" ? String(d.target.id) : String(d.target);
        return [sId, tId];
    }

    function isEgoLink(d) {
        const [sId, tId] = getLinkEndpointIds(d);
        return d.isClusterLink || d.value === 2 || sId === String(egoRawNode.id) || tId === String(egoRawNode.id);
    }

    function getDefaultLinkOpacity(d) {
        if (d.isClusterLink) return 0.5;
        if (isEgoLink(d)) return 0.28;
        if (d.isInterCluster) return 0.35;
        return 0.6;
    }

    function getDefaultLinkWidth(d) {
        if (d.isClusterLink) return Math.min(1.5 + Math.sqrt(d.bundleCount) * 0.4, 6);
        if (d.isInterCluster) return Math.min(1 + Math.log2(d.bundleCount) * 0.6, 4);
        return isEgoLink(d) ? 1.15 : 0.9;
    }

    function isTargetDirectLink(d) {
        if (!searchedEdgeNodes) return false;
        const [sId, tId] = getLinkEndpointIds(d);
        const [idA, idB] = searchedEdgeNodes;
        return (sId === idA && tId === idB) || (sId === idB && tId === idA);
    }

    // Costruzione della legenda laterale destra
    function renderLegend() {
        const legendContent = d3.select("#legend-content");
        legendContent.html("");

        function addSectionTitle(text) {
            legendContent.append("div")
                .attr("class", "legend-section-title")
                .text(text);
        }

        function addLegendRow(labelText, colorHex, countText, circleKey) {
            const item = legendContent.append("div")
                .attr("class", "legend-item")
                .attr("title", circleKey === "EGO"
                    ? "Passa il mouse per evidenziare il nodo Ego"
                    : `Passa il mouse per evidenziare • Clicca per espandere/comprimere "${labelText}"`);

            const left = item.append("div").attr("class", "legend-item-left");
            left.append("span")
                .attr("class", "legend-swatch")
                .style("background-color", colorHex);
            left.append("span")
                .attr("class", "legend-label")
                .text(labelText);

            if (countText !== null) {
                item.append("span")
                    .attr("class", "legend-count")
                    .text(countText);
            }

            item.on("mouseover", () => {
                nodesLayer.selectAll("circle")
                    .style("opacity", d => d.circle === circleKey ? 1 : 0.15);
                labelsLayer.selectAll("text")
                    .style("opacity", d => d.circle === circleKey ? 1 : 0.15);
                linksLayer.selectAll("line")
                    .style("stroke-opacity", 0.06);
            })
            .on("mouseout", () => {
                resetHighlight();
            });

            if (circleKey !== "EGO") {
                item.on("click", () => {
                    if (expandedCircles.has(circleKey)) {
                        expandedCircles.delete(circleKey);
                    } else {
                        expandedCircles.add(circleKey);
                    }
                    updateGraph();
                });
            }
        }

        addSectionTitle("Ruoli Strutturali");
        addLegendRow(egoRawNode.label || "Utente Ego", "#0f172a", null, "EGO");
        if (circlesMap.has("Nessuna cerchia")) {
            addLegendRow("Nessuna cerchia", "#475569", `(${circlesMap.get("Nessuna cerchia").length})`, "Nessuna cerchia");
        }

        addSectionTitle(`Top ${top12Circles.length} Cerchie Principali`);
        top12Circles.forEach(c => {
            addLegendRow(c, circleScale(c), `(${circlesMap.get(c).length})`, c);
        });

        if (minorCircles.length > 0) {
            addSectionTitle(`Cerchie Minori (${minorCircles.length})`);
            minorCircles.forEach(c => {
                addLegendRow(c, "#cbd5e1", `(${circlesMap.get(c).length})`, c);
            });
        }
    }

    // Ripristina lo stato visivo tenendo conto di eventuali Task attivi
    function resetHighlight() {
        if (searchedNodeId !== null) {
            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && String(d.id) === searchedNodeId) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && String(d.id) === searchedNodeId) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", 0.06)
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        } else if (searchedEdgeNodes !== null) {
            const targetSet = new Set(searchedEdgeNodes);

            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && targetSet.has(String(d.id))) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && targetSet.has(String(d.id))) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", d => isTargetDirectLink(d) ? 1 : 0.06)
                .attr("stroke-width", d => isTargetDirectLink(d) ? 2.4 : getDefaultLinkWidth(d));
        } else if (searchedCircleHubId !== null) {
            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && String(d.id) === searchedCircleHubId) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && String(d.id) === searchedCircleHubId) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", 0.06)
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        } else if (searchedCommonNodes !== null) {
            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && searchedCommonNodes.has(String(d.id))) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && searchedCommonNodes.has(String(d.id))) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", 0.06)
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        } else if (searchedIsolatedNodes !== null) {
            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && searchedIsolatedNodes.has(String(d.id))) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && searchedIsolatedNodes.has(String(d.id))) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", 0.06)
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        } else if (searchedBridgeNodes !== null) {
            nodesLayer.selectAll("circle")
                .style("opacity", d => (!d.isSupernode && searchedBridgeNodes.has(String(d.id))) ? 1 : 0.15);

            labelsLayer.selectAll("text")
                .style("opacity", d => (!d.isSupernode && searchedBridgeNodes.has(String(d.id))) ? 1 : 0.15);

            linksLayer.selectAll("line")
                .style("stroke-opacity", 0.06)
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        } else {
            nodesLayer.selectAll("circle")
                .style("opacity", 1);

            labelsLayer.selectAll("text")
                .style("opacity", 1);

            linksLayer.selectAll("line")
                .style("stroke-opacity", d => getDefaultLinkOpacity(d))
                .attr("stroke-width", d => getDefaultLinkWidth(d));
        }
    }

    // Costruisce dinamicamente i nodi e gli archi visibili
    function buildVisibleGraph() {
        const visibleNodes = [];
        const visibleLinks = [];

        const egoPos = positionCache.get(egoRawNode.id) || { x: centerX, y: centerY };
        visibleNodes.push({
            ...egoRawNode,
            label: "EGO",
            isSupernode: false,
            x: egoPos.x,
            y: egoPos.y,
            fx: egoPos.x,
            fy: egoPos.y
        });

        allCircleNames.forEach(circleName => {
            const members = circlesMap.get(circleName);
            const clusterId = `cluster_${circleName}`;

            if (!expandedCircles.has(circleName)) {
                let initPos = positionCache.get(clusterId);
                if (!initPos) {
                    const memberPositions = members
                        .map(m => positionCache.get(m.id))
                        .filter(Boolean);
                    if (memberPositions.length > 0) {
                        initPos = {
                            x: d3.mean(memberPositions, p => p.x),
                            y: d3.mean(memberPositions, p => p.y)
                        };
                    } else {
                        initPos = getClusterAnchor(circleName, false);
                    }
                }

                visibleNodes.push({
                    id: clusterId,
                    label: formatSupernodeLabel(circleName),
                    circle: circleName,
                    isSupernode: true,
                    memberCount: members.length,
                    x: initPos.x,
                    y: initPos.y
                });

                visibleLinks.push({
                    source: egoRawNode.id,
                    target: clusterId,
                    value: 2,
                    isClusterLink: true,
                    bundleCount: members.length
                });
            } else {
                const parentPos = positionCache.get(clusterId) || getClusterAnchor(circleName, true);

                members.forEach((m, mIdx) => {
                    let mPos = positionCache.get(m.id);
                    if (!mPos) {
                        const angle = (2 * Math.PI * mIdx) / members.length;
                        mPos = {
                            x: parentPos.x + 22 * Math.cos(angle),
                            y: parentPos.y + 22 * Math.sin(angle)
                        };
                    }
                    visibleNodes.push({
                        ...m,
                        isSupernode: false,
                        x: mPos.x,
                        y: mPos.y
                    });
                });
            }
        });

        function getRepresentativeId(rawId) {
            if (rawId === egoRawNode.id) return egoRawNode.id;
            const rawNode = nodeById.get(rawId);
            if (!rawNode) return null;
            return expandedCircles.has(rawNode.circle) ? rawId : `cluster_${rawNode.circle}`;
        }

        const edgeBundles = new Map();

        rawEdges.forEach(e => {
            const repS = getRepresentativeId(e.source);
            const repT = getRepresentativeId(e.target);
            if (!repS || !repT || repS === repT) return;

            if (e.value === 2 && (repS.startsWith("cluster_") || repT.startsWith("cluster_"))) {
                return;
            }

            const rawS = nodeById.get(e.source);
            const rawT = nodeById.get(e.target);
            const crossCircle = rawS && rawT &&
                rawS.circle !== "EGO" && rawT.circle !== "EGO" &&
                rawS.circle !== rawT.circle;

            const key = [repS, repT].sort().join("||");
            if (!edgeBundles.has(key)) {
                edgeBundles.set(key, {
                    source: repS,
                    target: repT,
                    value: e.value,
                    bundleCount: 1,
                    isInterCluster: Boolean(crossCircle)
                });
            } else {
                edgeBundles.get(key).bundleCount += 1;
            }
        });

        edgeBundles.forEach(linkObj => visibleLinks.push(linkObj));

        const degreeMap = new Map();
        visibleNodes.forEach(n => degreeMap.set(n.id, 0));
        visibleLinks.forEach(l => {
            degreeMap.set(l.source, (degreeMap.get(l.source) || 0) + 1);
            degreeMap.set(l.target, (degreeMap.get(l.target) || 0) + 1);
        });
        visibleNodes.forEach(n => n.visibleDegree = degreeMap.get(n.id) || 0);

        return { visibleNodes, visibleLinks };
    }

    // Simulazione Force-Directed calibrata a cluster raggruppati
    const simulation = d3.forceSimulation()
        .force("link", d3.forceLink()
            .id(d => d.id)
            .distance(d => {
                if (d.isClusterLink) return baseOrbitRadius;
                if (d.value === 2) return baseOrbitRadius + 20;
                if (d.isInterCluster) return 220;
                return 28;
            })
            .strength(d => {
                if (d.isClusterLink) return 0.25;
                if (d.value === 2) return 0.02;
                if (d.isInterCluster) return 0.025;
                return 0.85;
            })
        )
        .force("charge", d3.forceManyBody().strength(d => {
            if (d.circle === "EGO") return -450;
            if (d.isSupernode) return -380;
            return -55;
        }))
        .force("x", d3.forceX(d => getClusterAnchor(d.circle, !d.isSupernode).x)
            .strength(d => d.circle === "EGO" ? 0.5 : (d.isSupernode ? 0.14 : 0.18))
        )
        .force("y", d3.forceY(d => getClusterAnchor(d.circle, !d.isSupernode).y)
            .strength(d => d.circle === "EGO" ? 0.5 : (d.isSupernode ? 0.14 : 0.18))
        )
        .force("collide", d3.forceCollide()
            .radius(d => getNodeRadius(d) + (d.isSupernode ? 10 : 4))
            .strength(0.85)
        );

    let currentNodes = [];
    let currentLinks = [];

    function updateGraph() {
        currentNodes.forEach(n => {
            if (n.x !== undefined && n.y !== undefined) {
                positionCache.set(n.id, { x: n.x, y: n.y });
            }
        });

        const { visibleNodes, visibleLinks } = buildVisibleGraph();
        currentNodes = visibleNodes;
        currentLinks = visibleLinks;

        d3.select("#network-stats").text(
            `${visibleNodes.length} Nodi visibili (${expandedCircles.size}/${allCircleNames.length} cerchie espanse) | ${visibleLinks.length} Legami`
        );

        // 1. Rendering Archi
        const linkSelection = linksLayer
            .selectAll("line")
            .data(visibleLinks, d => `${d.source}-${d.target}`);

        linkSelection.exit().remove();

        const linkEnter = linkSelection.enter()
            .append("line");

        const linkMerged = linkEnter.merge(linkSelection)
            .attr("class", d => isEgoLink(d) ? "link link-ego" : "link link-alter")
            .attr("stroke-width", d => getDefaultLinkWidth(d))
            .attr("stroke-opacity", d => getDefaultLinkOpacity(d));

        // 2. Rendering Nodi
        const nodeSelection = nodesLayer
            .selectAll("circle")
            .data(visibleNodes, d => d.id);

        nodeSelection.exit().remove();

        const nodeEnter = nodeSelection.enter()
            .append("circle")
            .attr("class", d => {
                if (d.circle === "EGO") return "node node-ego";
                if (d.isSupernode) return "node node-supernode";
                return "node";
            })
            .attr("r", d => getNodeRadius(d))
            .attr("fill", d => getNodeColor(d))
            .call(drag(simulation))
            .on("click", (event, d) => {
                if (event.defaultPrevented) return;
                if (d.isSupernode) {
                    positionCache.set(d.id, { x: d.x, y: d.y });
                    expandedCircles.add(d.circle);
                    tooltip.style("opacity", 0);
                    updateGraph();
                }
            })
            .on("dblclick", (event, d) => {
                if (!d.isSupernode && d.circle !== "EGO" && expandedCircles.has(d.circle)) {
                    expandedCircles.delete(d.circle);
                    tooltip.style("opacity", 0);
                    updateGraph();
                }
            })
            .on("mouseover", (event, d) => {
                if (d.isSupernode) {
                    tooltip.style("opacity", 1).html(`
                        <strong>Cerchia: ${d.circle}</strong><br>
                        Utenti nel gruppo: <strong>${d.memberCount}</strong><br>
                        Connessioni esterne: ${d.visibleDegree}
                        <span class="tooltip-hint">Clicca per espandere il cluster</span>
                    `);
                } else if (d.circle === "EGO") {
                    tooltip.style("opacity", 1).html(`
                        <strong>${egoRawNode.label || "Utente Ego"}</strong> (Fulcro della rete)<br>
                        Connessioni totali: <strong>${d.totalDegree}</strong><br>
                        Cerchie sociali: ${allCircleNames.length}
                    `);
                } else {
                    const hasGrouped = d.totalDegree > d.visibleDegree;
                    const visibleLine = hasGrouped
                        ? `<br>Connessioni visibili: <strong>${d.visibleDegree}</strong>`
                        : "";
                    tooltip.style("opacity", 1).html(`
                        <strong>${d.label}</strong> (ID: ${d.id})<br>
                        Cerchia: <strong>${d.circle}</strong><br>
                        Connessioni totali: <strong>${d.totalDegree}</strong>${visibleLine}
                        <span class="tooltip-hint">Doppio click per comprimere la cerchia</span>
                    `);
                }
            })
            .on("mousemove", (event) => {
                tooltip
                    .style("left", (event.pageX + 12) + "px")
                    .style("top", (event.pageY - 28) + "px");
            })
            .on("mouseout", () => {
                tooltip.style("opacity", 0);
            });

        const nodeMerged = nodeEnter.merge(nodeSelection);
        resetHighlight();

        // 3. Rendering Etichette
        const labelSelection = labelsLayer
            .selectAll("text")
            .data(visibleNodes, d => d.id);

        labelSelection.exit().remove();

        const labelEnter = labelSelection.enter()
            .append("text")
            .attr("class", d => {
                if (d.circle === "EGO") return "node-label ego-label";
                if (d.isSupernode) return "node-label supernode-label";
                return "node-label";
            })
            .attr("dx", d => getNodeRadius(d) + 5)
            .attr("dy", 4)
            .text(d => d.label);

        const labelMerged = labelEnter.merge(labelSelection)
            .attr("dx", d => getNodeRadius(d) + 5)
            .text(d => d.label);

        applyLabelVisibility(labelMerged);

        simulation.nodes(visibleNodes);
        simulation.force("link").links(visibleLinks);
        simulation.alpha(0.8).restart();

        simulation.on("tick", () => {
            linkMerged
                .attr("x1", d => d.source.x)
                .attr("y1", d => d.source.y)
                .attr("x2", d => d.target.x)
                .attr("y2", d => d.target.y);

            nodeMerged
                .attr("cx", d => d.x)
                .attr("cy", d => d.y);

            labelMerged
                .attr("x", d => d.x)
                .attr("y", d => d.y);
        });
    }

    function applyLabelVisibility(selection) {
        const mode = d3.select("#label-mode").property("value");
        selection.style("display", d => {
            if (searchedNodeId !== null && !d.isSupernode && String(d.id) === searchedNodeId) {
                return "block";
            }
            if (searchedEdgeNodes !== null && !d.isSupernode && searchedEdgeNodes.includes(String(d.id))) {
                return "block";
            }
            if (searchedCircleHubId !== null && !d.isSupernode && String(d.id) === searchedCircleHubId) {
                return "block";
            }
            if (searchedCommonNodes !== null && !d.isSupernode && searchedCommonNodes.has(String(d.id))) {
                return "block";
            }
            if (searchedIsolatedNodes !== null && !d.isSupernode && searchedIsolatedNodes.has(String(d.id))) {
                return "block";
            }
            if (searchedBridgeNodes !== null && !d.isSupernode && searchedBridgeNodes.has(String(d.id))) {
                return "block";
            }
            if (mode === "all") return "block";
            if (mode === "none") return "none";
            return (d.circle === "EGO" || d.isSupernode) ? "block" : "none";
        });
    }

    // --- Task 1: Ricerca singolo nodo ---
    function executeNodeSearch() {
        const query = d3.select("#node-search").property("value").trim();

        if (!query) {
            clearNodeSearch();
            return;
        }

        const foundRaw = nodeByStringId.get(query);
        if (!foundRaw) return;

        if (searchedEdgeNodes !== null) clearEdgeSearch(false);
        if (searchedCircleHubId !== null) clearCircleHubSearch(false);
        if (searchedCommonNodes !== null) clearCommonNeighborsSearch(false);
        if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch(false);
        if (searchedBridgeNodes !== null) clearBridgeNodesSearch(false);

        searchedNodeId = String(foundRaw.id);

        if (foundRaw.circle !== "EGO" && !expandedCircles.has(foundRaw.circle)) {
            expandedCircles.add(foundRaw.circle);
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearNodeSearch(refresh = true) {
        searchedNodeId = null;
        d3.select("#node-search").property("value", "");
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#node-search").on("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            executeNodeSearch();
        } else if (event.key === "Escape") {
            clearNodeSearch();
        }
    });

    d3.select("#node-search").on("input", function() {
        if (this.value.trim() === "" && searchedNodeId !== null) {
            clearNodeSearch();
        }
    });

    d3.select("#search-btn").on("click", executeNodeSearch);

    // --- Task 2: Verifica legame diretto (idA, idB) ---
    function executeEdgeSearch() {
        const rawQuery = d3.select("#edge-search").property("value").trim();

        if (!rawQuery) {
            clearEdgeSearch();
            return;
        }

        const parts = rawQuery.split(",").map(s => s.trim()).filter(Boolean);
        if (parts.length !== 2) return;

        const [idA, idB] = parts;
        const nodeA = nodeByStringId.get(idA);
        const nodeB = nodeByStringId.get(idB);
        const pairKey = [idA, idB].sort().join("||");

        if (!nodeA || !nodeB || idA === idB || !rawEdgePairs.has(pairKey)) return;

        if (searchedNodeId !== null) clearNodeSearch(false);
        if (searchedCircleHubId !== null) clearCircleHubSearch(false);
        if (searchedCommonNodes !== null) clearCommonNeighborsSearch(false);
        if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch(false);
        if (searchedBridgeNodes !== null) clearBridgeNodesSearch(false);

        searchedEdgeNodes = [String(nodeA.id), String(nodeB.id)];

        let needsGraphUpdate = false;
        if (nodeA.circle !== "EGO" && !expandedCircles.has(nodeA.circle)) {
            expandedCircles.add(nodeA.circle);
            needsGraphUpdate = true;
        }
        if (nodeB.circle !== "EGO" && !expandedCircles.has(nodeB.circle)) {
            expandedCircles.add(nodeB.circle);
            needsGraphUpdate = true;
        }

        if (needsGraphUpdate) {
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearEdgeSearch(refresh = true) {
        searchedEdgeNodes = null;
        d3.select("#edge-search").property("value", "");
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#edge-search").on("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            executeEdgeSearch();
        } else if (event.key === "Escape") {
            clearEdgeSearch();
        }
    });

    d3.select("#edge-search").on("input", function() {
        if (this.value.trim() === "" && searchedEdgeNodes !== null) {
            clearEdgeSearch();
        }
    });

    d3.select("#edge-search-btn").on("click", executeEdgeSearch);

    // --- Task 4: Nodo con più collegamenti nella cerchia circleID ---
    function executeCircleHubSearch() {
        const rawQuery = d3.select("#circle-hub-search").property("value").trim();

        if (!rawQuery) {
            clearCircleHubSearch();
            return;
        }

        const matchedCircle = resolveCircleName(rawQuery);
        if (!matchedCircle) return;

        const members = circlesMap.get(matchedCircle);
        if (!members || members.length === 0) return;

        if (searchedNodeId !== null) clearNodeSearch(false);
        if (searchedEdgeNodes !== null) clearEdgeSearch(false);
        if (searchedCommonNodes !== null) clearCommonNeighborsSearch(false);
        if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch(false);
        if (searchedBridgeNodes !== null) clearBridgeNodesSearch(false);

        const hubNode = members.reduce((best, curr) => {
            if (curr.totalDegree !== best.totalDegree) {
                return curr.totalDegree > best.totalDegree ? curr : best;
            }
            return curr.intraCircleDegree > best.intraCircleDegree ? curr : best;
        }, members[0]);

        searchedCircleHubId = String(hubNode.id);

        if (!expandedCircles.has(matchedCircle)) {
            expandedCircles.add(matchedCircle);
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearCircleHubSearch(refresh = true) {
        searchedCircleHubId = null;
        d3.select("#circle-hub-search").property("value", "");
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#circle-hub-search").on("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            executeCircleHubSearch();
        } else if (event.key === "Escape") {
            clearCircleHubSearch();
        }
    });

    d3.select("#circle-hub-search").on("input", function() {
        if (this.value.trim() === "" && searchedCircleHubId !== null) {
            clearCircleHubSearch();
        }
    });

    d3.select("#circle-hub-btn").on("click", executeCircleHubSearch);

    // --- Task 7: Nodi in comune tra idA e idB (escluso EGO) ---
    function executeCommonNeighborsSearch() {
        const rawQuery = d3.select("#common-nodes-search").property("value").trim();

        if (!rawQuery) {
            clearCommonNeighborsSearch();
            return;
        }

        const parts = rawQuery.split(",").map(s => s.trim()).filter(Boolean);
        if (parts.length !== 2) return;

        const [idA, idB] = parts;
        const nodeA = nodeByStringId.get(idA);
        const nodeB = nodeByStringId.get(idB);
        if (!nodeA || !nodeB || idA === idB) return;

        const neighborsA = adjacencyMap.get(String(nodeA.id));
        const neighborsB = adjacencyMap.get(String(nodeB.id));
        const egoIdStr = String(egoRawNode.id);

        const commonIds = [];
        neighborsA.forEach(nId => {
            if (nId !== egoIdStr && nId !== String(nodeA.id) && nId !== String(nodeB.id) && neighborsB.has(nId)) {
                commonIds.push(nId);
            }
        });

        if (commonIds.length === 0) return;

        if (searchedNodeId !== null) clearNodeSearch(false);
        if (searchedEdgeNodes !== null) clearEdgeSearch(false);
        if (searchedCircleHubId !== null) clearCircleHubSearch(false);
        if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch(false);
        if (searchedBridgeNodes !== null) clearBridgeNodesSearch(false);

        searchedCommonNodes = new Set(commonIds);

        let needsGraphUpdate = false;
        commonIds.forEach(cId => {
            const cNode = nodeByStringId.get(cId);
            if (cNode && cNode.circle !== "EGO" && !expandedCircles.has(cNode.circle)) {
                expandedCircles.add(cNode.circle);
                needsGraphUpdate = true;
            }
        });

        if (needsGraphUpdate) {
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearCommonNeighborsSearch(refresh = true) {
        searchedCommonNodes = null;
        d3.select("#common-nodes-search").property("value", "");
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#common-nodes-search").on("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            executeCommonNeighborsSearch();
        } else if (event.key === "Escape") {
            clearCommonNeighborsSearch();
        }
    });

    d3.select("#common-nodes-search").on("input", function() {
        if (this.value.trim() === "" && searchedCommonNodes !== null) {
            clearCommonNeighborsSearch();
        }
    });

    d3.select("#common-nodes-btn").on("click", executeCommonNeighborsSearch);

    // --- Task 8: Trova utenti isolati (grado = 1) ---
    function executeIsolatedNodesSearch() {
        if (searchedIsolatedNodes !== null) {
            clearIsolatedNodesSearch();
            return;
        }

        const isolatedIds = alterNodes
            .filter(n => n.totalDegree === 1)
            .map(n => String(n.id));

        if (isolatedIds.length === 0) return;

        if (searchedNodeId !== null) clearNodeSearch(false);
        if (searchedEdgeNodes !== null) clearEdgeSearch(false);
        if (searchedCircleHubId !== null) clearCircleHubSearch(false);
        if (searchedCommonNodes !== null) clearCommonNeighborsSearch(false);
        if (searchedBridgeNodes !== null) clearBridgeNodesSearch(false);

        searchedIsolatedNodes = new Set(isolatedIds);
        d3.select("#isolated-nodes-btn").classed("active", true);

        let needsGraphUpdate = false;
        isolatedIds.forEach(isoId => {
            const isoNode = nodeByStringId.get(isoId);
            if (isoNode && isoNode.circle !== "EGO" && !expandedCircles.has(isoNode.circle)) {
                expandedCircles.add(isoNode.circle);
                needsGraphUpdate = true;
            }
        });

        if (needsGraphUpdate) {
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearIsolatedNodesSearch(refresh = true) {
        searchedIsolatedNodes = null;
        d3.select("#isolated-nodes-btn").classed("active", false);
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#isolated-nodes-btn").on("click", executeIsolatedNodesSearch);

    // --- Task 9: Trova utenti bridge (legami con utenti di cerchie diverse) ---
    function executeBridgeNodesSearch() {
        if (searchedBridgeNodes !== null) {
            clearBridgeNodesSearch();
            return;
        }

        const bridgeIds = alterNodes
            .filter(n => n.interCircleDegree > 0)
            .map(n => String(n.id));

        if (bridgeIds.length === 0) return;

        if (searchedNodeId !== null) clearNodeSearch(false);
        if (searchedEdgeNodes !== null) clearEdgeSearch(false);
        if (searchedCircleHubId !== null) clearCircleHubSearch(false);
        if (searchedCommonNodes !== null) clearCommonNeighborsSearch(false);
        if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch(false);

        searchedBridgeNodes = new Set(bridgeIds);
        d3.select("#bridge-nodes-btn").classed("active", true);

        let needsGraphUpdate = false;
        bridgeIds.forEach(bridgeId => {
            const bridgeNode = nodeByStringId.get(bridgeId);
            if (bridgeNode && bridgeNode.circle !== "EGO" && !expandedCircles.has(bridgeNode.circle)) {
                expandedCircles.add(bridgeNode.circle);
                needsGraphUpdate = true;
            }
        });

        if (needsGraphUpdate) {
            updateGraph();
        } else {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    function clearBridgeNodesSearch(refresh = true) {
        searchedBridgeNodes = null;
        d3.select("#bridge-nodes-btn").classed("active", false);
        if (refresh) {
            resetHighlight();
            applyLabelVisibility(labelsLayer.selectAll("text"));
        }
    }

    d3.select("#bridge-nodes-btn").on("click", executeBridgeNodesSearch);

    d3.select(document).on("keydown", (event) => {
        if (event.key === "Escape") {
            if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch();
            if (searchedBridgeNodes !== null) clearBridgeNodesSearch();
        }
    });

    // Cliccando sullo sfondo vuoto si annullano eventuali evidenziazioni dei Task
    svg.on("click", (event) => {
        if (event.target === svg.node()) {
            if (searchedNodeId !== null) clearNodeSearch();
            if (searchedEdgeNodes !== null) clearEdgeSearch();
            if (searchedCircleHubId !== null) clearCircleHubSearch();
            if (searchedCommonNodes !== null) clearCommonNeighborsSearch();
            if (searchedIsolatedNodes !== null) clearIsolatedNodesSearch();
            if (searchedBridgeNodes !== null) clearBridgeNodesSearch();
        }
    });

    // Eventi UI
    d3.select("#label-mode").on("change", () => {
        applyLabelVisibility(labelsLayer.selectAll("text"));
    });

    d3.select("#expand-all").on("click", () => {
        allCircleNames.forEach(c => expandedCircles.add(c));
        updateGraph();
    });

    d3.select("#collapse-all").on("click", () => {
        expandedCircles.clear();
        updateGraph();
    });

    function drag(sim) {
        function dragstarted(event, d) {
            if (!event.active) sim.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
        }
        function dragged(event, d) {
            d.fx = event.x;
            d.fy = event.y;
        }
        function dragended(event, d) {
            if (!event.active) sim.alphaTarget(0);
            if (d.circle !== "EGO") {
                d.fx = null;
                d.fy = null;
            }
        }
        return d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended);
    }

    renderLegend();
    updateGraph();

}).catch(error => {
    console.error("Errore nel caricamento del dataset:", error);
    d3.select("#network-stats").text("Errore caricamento JSON");
});