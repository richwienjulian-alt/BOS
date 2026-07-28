/* Mission BOS - Build 009N.6
   Shared Cell Capacity, Civilian Deprioritization & BOS Priority communication renderer.

   Symbolic visualization only. No modules. No fetch. No random placement.
   Mobile links resolve their serving cell exclusively through the validated
   Network Association runtime.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;
  var KNOWN_STATES = [
    "READY", "CALL_RECEIVED", "CLEARING_CORRIDOR", "DISPATCHING", "ENROUTE",
    "ON_SCENE", "OVERLOADED", "BOS_ACTIVE", "COMMS_STABLE", "COMPLETED",
    "RETURNING", "FAILED"
  ];

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function findById(items, id) {
    for (var i = 0; i < (items || []).length; i += 1) {
      if (items[i] && items[i].id === id) return items[i];
    }
    return null;
  }

  function isFiniteVector(vector) {
    return !!vector && isFinite(Number(vector.x)) && isFinite(Number(vector.y)) && isFinite(Number(vector.z));
  }

  function colorValue(value, fallback) {
    try {
      return new THREE.Color(value || fallback);
    } catch (error) {
      return new THREE.Color(fallback);
    }
  }

  function copySafety(safety) {
    return {
      title: safety.title,
      endpointResolutionErrors: safety.endpointResolutionErrors,
      invalidRuntimeStateErrors: safety.invalidRuntimeStateErrors,
      sourceMutationErrors: safety.sourceMutationErrors,
      renderCountErrors: safety.renderCountErrors,
      legacyRendererConflicts: safety.legacyRendererConflicts,
      associationErrors: safety.associationErrors,
      fixedServingTowerErrors: safety.fixedServingTowerErrors,
      cellLoadErrors: safety.cellLoadErrors,
      capacityErrors: safety.capacityErrors,
      status: safety.status,
      failed: safety.failed,
      errors: safety.errors.slice()
    };
  }

  function createManifest(rendered, expected) {
    expected = expected || {};
    var keys = [
      "endpoints", "endpointMarkers", "bosLinks", "civilianLinks",
      "bosPackets", "civilianPackets", "towerHalos"
    ];
    var status = keys.every(function (key) {
      return Number(rendered[key] || 0) === Number(expected[key] || 0);
    }) ? "PASSED" : "FAILED";
    return {
      title: "MISSION BOS TELEKOM COMMUNICATION RENDER MANIFEST",
      rendered: rendered,
      expected: expected,
      status: status,
      lines: [
        "MISSION BOS TELEKOM COMMUNICATION RENDER MANIFEST",
        "Rendered endpoints: " + rendered.endpoints + " / " + Number(expected.endpoints || 0),
        "Rendered endpoint markers: " + rendered.endpointMarkers + " / " + Number(expected.endpointMarkers || 0),
        "Rendered BOS links: " + rendered.bosLinks + " / " + Number(expected.bosLinks || 0),
        "Rendered civilian links: " + rendered.civilianLinks + " / " + Number(expected.civilianLinks || 0),
        "Rendered BOS packets: " + rendered.bosPackets + " / " + Number(expected.bosPackets || 0),
        "Rendered civilian packets: " + rendered.civilianPackets + " / " + Number(expected.civilianPackets || 0),
        "Rendered tower halos: " + rendered.towerHalos + " / " + Number(expected.towerHalos || 0),
        "RENDER MANIFEST: " + status
      ]
    };
  }

  function logManifest(manifest) {
    var method = manifest.status === "PASSED" ? "log" : "error";
    console.group(manifest.title);
    manifest.lines.slice(1).forEach(function (line) { console[method](line); });
    console.groupEnd();
  }

  function createFallbackSnapshot(plan) {
    var dashboard = plan && plan.dashboard ? plan.dashboard : {};
    return {
      pathLabel: dashboard.pathLabel || "Leitstelle → dynamische Funkzelle → Feuerwehr + Polizei",
      civilianStatus: "Nicht verfügbar",
      bosStatus: "Nicht verfügbar",
      comparisonText: "Die validierte Kommunikationsdarstellung ist nicht verfügbar.",
      symbolicHint: dashboard.symbolicHint || "Vereinfachte symbolische Visualisierung.",
      priorityActive: false,
      civilianFill: 0,
      bosFill: 0,
      civilianMode: "failed",
      bosMode: "failed",
      linkStatus: "Nicht verfügbar",
      fireTowerId: null,
      fireTowerLabel: "Nicht verfügbar",
      policeTowerId: null,
      policeTowerLabel: "Nicht verfügbar",
      lastHandoverLabel: "Nicht verfügbar"
    };
  }

  function createFailedRuntime(message, validation, plan) {
    var rendered = {
      endpoints: 0, endpointMarkers: 0, bosLinks: 0, civilianLinks: 0,
      bosPackets: 0, civilianPackets: 0, towerHalos: 0
    };
    var manifest = createManifest(rendered, plan && plan.expectedCounts ? plan.expectedCounts : {});
    manifest.status = "FAILED";
    manifest.lines[manifest.lines.length - 1] = "RENDER MANIFEST: FAILED";
    logManifest(manifest);
    var safety = {
      title: "MISSION BOS TELEKOM COMMUNICATION RUNTIME SAFETY",
      endpointResolutionErrors: 1,
      invalidRuntimeStateErrors: 0,
      sourceMutationErrors: 0,
      renderCountErrors: 1,
      legacyRendererConflicts: 0,
      associationErrors: 1,
      fixedServingTowerErrors: 0,
      cellLoadErrors: 1,
      capacityErrors: 1,
      status: "FAILED",
      failed: true,
      errors: [message || "Communication initialization failed."]
    };
    logSafety(safety);
    var snapshot = createFallbackSnapshot(plan);
    return {
      root: null,
      groups: {},
      validation: validation || null,
      update: function () {},
      setState: function () { return false; },
      getDashboardSnapshot: function () { return Object.assign({}, snapshot); },
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copySafety(safety); },
      dispose: function () {}
    };
  }

  function create(options) {
    options = options || {};
    if (typeof THREE === "undefined") return createFailedRuntime("Three.js is not available.", null, options.plan);

    var scene = options.scene;
    var layout = options.layout;
    var responseRuntime = options.responseRuntime;
    var associationRuntime = options.associationRuntime;
    var associationPlan = options.associationPlan || window.MISSION_BOS_NETWORK_ASSOCIATION_PLAN;
    var cellLoadRuntime = options.cellLoadRuntime;
    var cellLoadPlan = options.cellLoadPlan || window.MISSION_BOS_CELL_LOAD_PLAN;
    var capacityRuntime = options.capacityRuntime;
    var capacityPlan = options.capacityPlan || window.MISSION_BOS_CELL_CAPACITY_PLAN;
    var responsePlan = window.MISSION_BOS_RESPONSE_VEHICLE_PLAN;
    var missionPlan = options.missionPlan;
    var scenePlan = options.scenePlan;
    var plan = options.plan;
    var validator = options.validator;

    if (!scene || typeof scene.add !== "function") return createFailedRuntime("A valid Three.js scene is required.", null, plan);
    if (!layout || !responsePlan || !missionPlan || !scenePlan || !plan || !associationPlan || !cellLoadPlan || !capacityPlan) {
      return createFailedRuntime("One or more frozen communication or capacity sources are missing.", null, plan);
    }
    if (!responseRuntime || !responseRuntime.vehiclesById) {
      return createFailedRuntime("The validated response runtime is required.", null, plan);
    }
    if (!associationRuntime || typeof associationRuntime.getAssociation !== "function" ||
        typeof associationRuntime.getServingTower !== "function") {
      return createFailedRuntime("The validated network-association runtime is required.", null, plan);
    }
    if (!cellLoadRuntime || typeof cellLoadRuntime.getCell !== "function" ||
        typeof cellLoadRuntime.getCellLoad !== "function" || typeof cellLoadRuntime.getSafetyStatus !== "function") {
      return createFailedRuntime("The validated local cell-load runtime is required.", null, plan);
    }
    if (!capacityRuntime || typeof capacityRuntime.getCell !== "function" ||
        typeof capacityRuntime.getEndpointServiceState !== "function" ||
        typeof capacityRuntime.getSafetyStatus !== "function") {
      return createFailedRuntime("The validated shared-cell capacity runtime is required.", null, plan);
    }
    if (!validator || typeof validator.validate !== "function" || typeof validator.logResult !== "function") {
      return createFailedRuntime("MissionBosTelekomCommunicationValidator is incomplete.", null, plan);
    }

    var validation = validator.validate(layout, responsePlan, missionPlan, scenePlan, plan, associationPlan, cellLoadPlan);
    validator.logResult(validation);
    if (!validation || validation.status !== "PASSED") {
      return createFailedRuntime("Telekom communication validation returned FAILED.", validation, plan);
    }

    var root = new THREE.Group();
    root.name = "TelekomCommunicationRoot";
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.scale.set(1, 1, 1);

    var groups = {
      bosLinks: new THREE.Group(),
      civilianLinks: new THREE.Group(),
      bosPackets: new THREE.Group(),
      civilianPackets: new THREE.Group(),
      endpointMarkers: new THREE.Group(),
      towerHalos: new THREE.Group()
    };
    groups.bosLinks.name = "BOSLinks";
    groups.civilianLinks.name = "CivilianLinks";
    groups.bosPackets.name = "BOSPackets";
    groups.civilianPackets.name = "CivilianPackets";
    groups.endpointMarkers.name = "EndpointMarkers";
    groups.towerHalos.name = "TowerHalos";
    Object.keys(groups).forEach(function (key) { root.add(groups[key]); });
    scene.add(root);

    var style = plan.visualStyle || {};
    var markerGeometry = new THREE.SphereGeometry(finiteNumber(style.endpointMarkerRadius, 0.25), 14, 10);
    var packetGeometry = new THREE.SphereGeometry(finiteNumber(style.packetRadius, 0.14), 12, 8);
    var endpointById = Object.create(null);
    var buildingById = Object.create(null);
    var actorById = Object.create(null);
    var towerSourceById = Object.create(null);
    (layout.buildings || []).forEach(function (item) { buildingById[item.id] = item; });
    (layout.mobileTowers || []).forEach(function (item) { towerSourceById[item.id] = item; });
    (scenePlan.actors || []).forEach(function (item) { actorById[item.id] = item; });

    var endpointRecords = [];
    (plan.endpoints || []).forEach(function (definition) {
      endpointById[definition.id] = definition;
      var material = new THREE.MeshBasicMaterial({
        color: colorValue(style.standbyColor, "#9bdfff"),
        transparent: true,
        opacity: 0.5,
        depthWrite: false
      });
      var marker = new THREE.Mesh(markerGeometry, material);
      marker.name = definition.id + "_MARKER";
      groups.endpointMarkers.add(marker);
      endpointRecords.push({ definition: definition, marker: marker, position: new THREE.Vector3() });
    });

    var towerRecords = [];
    (associationPlan.towers || []).forEach(function (definition) {
      var source = towerSourceById[definition.referenceId];
      var material = new THREE.MeshBasicMaterial({
        color: colorValue(style.standbyColor, "#9bdfff"),
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      var marker = new THREE.Mesh(markerGeometry, material);
      marker.name = "COMM_" + definition.referenceId + "_MARKER";
      groups.endpointMarkers.add(marker);
      var position = new THREE.Vector3(
        source ? Number(source.worldRect.x) : 0,
        source ? finiteNumber(source.height, 0) + 0.35 : 0,
        source ? Number(source.worldRect.z) : 0
      );
      marker.position.copy(position);
      towerRecords.push({ definition: definition, source: source, marker: marker, position: position, halos: [] });
    });

    var haloRadii = style.towerHaloRadii || [];
    towerRecords.forEach(function (towerRecord, towerIndex) {
      haloRadii.forEach(function (radius, haloIndex) {
        var material = new THREE.MeshBasicMaterial({
          color: colorValue(style.standbyColor, "#9bdfff"),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        var ring = new THREE.Mesh(new THREE.RingGeometry(Number(radius) - 0.035, Number(radius) + 0.035, 48), material);
        ring.name = towerRecord.definition.referenceId + "_HALO_" + (haloIndex + 1);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(towerRecord.position.x, towerRecord.position.y + 0.04 + haloIndex * 0.015, towerRecord.position.z);
        ring.userData.phase = (towerIndex * haloRadii.length + haloIndex) / Math.max(1, towerRecords.length * haloRadii.length);
        towerRecord.halos.push(ring);
        groups.towerHalos.add(ring);
      });
    });

    var bosLinkRecords = (plan.bosLinks || []).map(function (definition) {
      return createLinkRecord(definition, "bos", groups.bosLinks, style);
    });
    var civilianLinkRecords = (plan.civilianLinks || []).map(function (definition) {
      return createLinkRecord(definition, "civilian", groups.civilianLinks, style);
    });
    var bosPackets = createPackets(bosLinkRecords, "bos", groups.bosPackets, packetGeometry, style);
    var civilianPackets = createPackets(civilianLinkRecords, "civilian", groups.civilianPackets, packetGeometry, style);

    var renderedCounts = {
      endpoints: endpointRecords.length + towerRecords.length,
      endpointMarkers: endpointRecords.length + towerRecords.length,
      bosLinks: bosLinkRecords.length,
      civilianLinks: civilianLinkRecords.length,
      bosPackets: bosPackets.length,
      civilianPackets: civilianPackets.length,
      towerHalos: towerRecords.reduce(function (sum, record) { return sum + record.halos.length; }, 0)
    };
    var manifest = createManifest(renderedCounts, plan.expectedCounts || {});
    logManifest(manifest);

    var currentState = "READY";
    var currentPresentation = plan.statePresentation.READY;
    var lastRuntimeState = { missionState: "READY", networkLoad: 38, bosActive: false };
    var dashboardSnapshot = buildDashboardSnapshot(plan, currentPresentation, lastRuntimeState, associationRuntime);
    var sourceSignature = createSourceSignature(layout, responsePlan, missionPlan, scenePlan, plan, associationPlan, cellLoadPlan, capacityPlan);
    var safety = {
      title: "MISSION BOS TELEKOM COMMUNICATION RUNTIME SAFETY",
      endpointResolutionErrors: 0,
      invalidRuntimeStateErrors: 0,
      sourceMutationErrors: 0,
      renderCountErrors: manifest.status === "PASSED" ? 0 : 1,
      legacyRendererConflicts: 0,
      associationErrors: 0,
      fixedServingTowerErrors: 0,
      cellLoadErrors: 0,
      capacityErrors: 0,
      status: manifest.status === "PASSED" ? "PASSED" : "FAILED",
      failed: manifest.status !== "PASSED",
      errors: []
    };
    var safetyTimer = 0;
    var safetyLogged = false;
    var disposed = false;
    var priorityPulseRemainingByTowerId = Object.create(null);
    var previousCapacityPriorityByTowerId = Object.create(null);
    var transferPulseSeconds = finiteNumber(((capacityPlan.civilianImpact || {}).activationTransferPulseSeconds), 1.2);
    var transferPulseColor = colorValue(((capacityPlan.civilianImpact || {}).activationTransferPulseColor), "#e20074");

    function resolveLogicalEndpoint(definition) {
      if (definition.kind === "building") {
        var building = buildingById[definition.referenceId];
        if (!building || !building.worldRect) return null;
        return new THREE.Vector3(
          Number(building.worldRect.x),
          finiteNumber(building.height, 0) + finiteNumber(definition.yOffset, 0),
          Number(building.worldRect.z)
        );
      }
      if (definition.kind === "response-vehicle") {
        var vehicle = responseRuntime.vehiclesById[definition.referenceId];
        if (!vehicle || !vehicle.mesh || !vehicle.mesh.position) return null;
        return new THREE.Vector3(
          Number(vehicle.mesh.position.x),
          Number(vehicle.mesh.position.y) + finiteNumber(definition.yOffset, 0),
          Number(vehicle.mesh.position.z)
        );
      }
      if (definition.kind === "mission-phone") {
        var actor = actorById[definition.referenceId];
        if (!actor || !actor.position) return null;
        return new THREE.Vector3(
          Number(actor.position.x),
          Number(actor.position.y || 0) + finiteNumber(definition.yOffset, 0),
          Number(actor.position.z)
        );
      }
      return null;
    }

    function getEndpointPosition(endpointId) {
      for (var i = 0; i < endpointRecords.length; i += 1) {
        if (endpointRecords[i].definition.id === endpointId) return endpointRecords[i].position;
      }
      return null;
    }

    function getServingTowerPosition(associationEndpointId) {
      var tower = associationRuntime.getServingTower(associationEndpointId);
      if (!tower || !tower.position) return null;
      return new THREE.Vector3(Number(tower.position.x), Number(tower.position.y), Number(tower.position.z));
    }

    function resolveLink(record) {
      var definition = record.definition;
      var association = associationRuntime.getAssociation(definition.associationEndpointId);
      if (!association || !association.active || !association.servingTowerId) return null;
      var towerPosition = getServingTowerPosition(definition.associationEndpointId);
      if (!towerPosition) return null;
      if (definition.role === "dispatch-to-serving-tower") {
        return { start: getEndpointPosition(definition.from), end: towerPosition, towerId: association.servingTowerId };
      }
      if (definition.role === "serving-tower-to-mobile") {
        return { start: towerPosition, end: getEndpointPosition(definition.to), towerId: association.servingTowerId };
      }
      if (definition.role === "mobile-to-serving-tower") {
        return { start: getEndpointPosition(definition.from), end: towerPosition, towerId: association.servingTowerId };
      }
      return null;
    }

    function updateEndpointPositions(elapsed) {
      var bosVisual = getBosVisualStyle(currentPresentation.bosMode, elapsed, style);
      var civilianVisual = getCivilianVisualStyle(currentPresentation.civilianMode, elapsed, style);
      endpointRecords.forEach(function (record, index) {
        var resolved = resolveLogicalEndpoint(record.definition);
        if (resolved && isFiniteVector(resolved)) record.position.copy(resolved);
        record.marker.position.copy(record.position);
        var association = record.definition.associationEndpointId
          ? associationRuntime.getAssociation(record.definition.associationEndpointId)
          : null;
        var isPhone = record.definition.kind === "mission-phone";
        var visible = root.visible && (!isPhone || (currentPresentation.civilianLinksVisible && association && association.active));
        record.marker.visible = visible;
        var visual = isPhone ? civilianVisual : bosVisual;
        record.marker.material.color.copy(visual.markerColor);
        record.marker.material.opacity = visible ? (isPhone ? 0.68 : 0.5 + visual.markerPulse * 0.25) : 0;
        record.marker.scale.setScalar(1 + Math.sin(elapsed * 3.2 + index * 0.72) * visual.markerPulse);
      });
    }

    function getCivilianCapacityVisual(endpointId) {
      var stateSnapshot = capacityRuntime.getEndpointServiceState(endpointId);
      var stateId = stateSnapshot && stateSnapshot.state ? stateSnapshot.state : "NORMAL";
      var configured = (((capacityPlan || {}).civilianImpact || {}).states || {})[stateId] ||
        ((((capacityPlan || {}).civilianImpact || {}).states || {}).NORMAL) || {};
      return {
        state: stateId,
        lineOpacityScale: clamp(finiteNumber(configured.lineOpacityScale, 1), 0, 1),
        glowOpacityScale: clamp(finiteNumber(configured.glowOpacityScale, 1), 0, 1),
        packetSpeedScale: clamp(finiteNumber(configured.packetSpeedScale, 1), 0, 1),
        packetDutyCycle: clamp(finiteNumber(configured.packetDutyCycle, 1), 0, 1),
        dashed: configured.dashed === true
      };
    }

    function updateCapacityTransferPulses(delta) {
      towerRecords.forEach(function (record) {
        var towerId = record.definition.referenceId;
        var capacityCell = capacityRuntime.getCell(towerId);
        var priorityNow = !!capacityCell && capacityCell.priorityApplied === true;
        if (priorityNow && previousCapacityPriorityByTowerId[towerId] !== true) {
          priorityPulseRemainingByTowerId[towerId] = transferPulseSeconds;
        }
        previousCapacityPriorityByTowerId[towerId] = priorityNow;
        priorityPulseRemainingByTowerId[towerId] = Math.max(
          0,
          finiteNumber(priorityPulseRemainingByTowerId[towerId], 0) - Math.max(0, finiteNumber(delta, 0))
        );
      });
    }

    function updateLinks(elapsed) {
      var bosVisual = getBosVisualStyle(currentPresentation.bosMode, elapsed, style);
      var civilianVisual = getCivilianVisualStyle(currentPresentation.civilianMode, elapsed, style);
      var usedDispatchTowerIds = Object.create(null);

      bosLinkRecords.forEach(function (record) {
        var resolved = resolveLink(record);
        var visible = !!resolved && root.visible;
        if (visible && record.definition.role === "dispatch-to-serving-tower") {
          if (usedDispatchTowerIds[resolved.towerId]) visible = false;
          else usedDispatchTowerIds[resolved.towerId] = true;
        }
        applyLink(record, resolved, visible, bosVisual, elapsed);
      });

      civilianLinkRecords.forEach(function (record) {
        var resolved = resolveLink(record);
        var visible = !!resolved && root.visible && currentPresentation.civilianLinksVisible;
        record.capacityVisual = getCivilianCapacityVisual(record.definition.associationEndpointId);
        applyLink(record, resolved, visible, civilianVisual, elapsed, record.capacityVisual);
      });
    }

    function applyLink(record, resolved, visible, visual, elapsed, capacityVisual) {
      record.visible = visible;
      record.group.visible = visible;
      if (!resolved || !resolved.start || !resolved.end) return;
      record.start.copy(resolved.start);
      record.end.copy(resolved.end);
      record.towerId = resolved.towerId;
      updateLineGeometry(record.core, record.start, record.end);
      updateLineGeometry(record.glow, record.start, record.end);
      var dropout = currentPresentation.bosMode === "degraded" && record.kind === "bos"
        ? 0.48 + 0.52 * Math.sin(elapsed * finiteNumber(style.deterministicDropoutFrequency, 8) + record.index * 1.7)
        : 1;
      var lineScale = capacityVisual ? capacityVisual.lineOpacityScale : 1;
      var glowScale = capacityVisual ? capacityVisual.glowOpacityScale : 1;
      record.core.material.color.copy(visual.lineColor);
      record.glow.material.color.copy(visual.glowColor);
      record.core.material.opacity = visible ? visual.lineOpacity * lineScale * Math.max(0.08, dropout) : 0;
      record.glow.material.opacity = visible ? visual.glowOpacity * glowScale * Math.max(0.12, dropout) : 0;
      if (record.core.material && record.core.material.isLineDashedMaterial) {
        record.core.material.dashSize = capacityVisual && capacityVisual.dashed ?
          (capacityVisual.state === "DEFERRED" ? 0.20 : 0.48) : 1000;
        record.core.material.gapSize = capacityVisual && capacityVisual.dashed ?
          (capacityVisual.state === "DEFERRED" ? 0.72 : 0.34) : 0.001;
        if (typeof record.core.computeLineDistances === "function") record.core.computeLineDistances();
      }
    }

    function updatePackets(records, elapsed, visual) {
      records.forEach(function (packet) {
        var link = packet.link;
        var visible = link.visible;
        if (!visible) {
          packet.mesh.visible = false;
          return;
        }
        var capacityVisual = link.kind === "civilian" && link.capacityVisual ? link.capacityVisual : null;
        var speedScale = capacityVisual ? capacityVisual.packetSpeedScale : 1;
        var progress = (elapsed * visual.packetSpeed * speedScale + packet.offset) % 1;
        if (packet.direction < 0) progress = 1 - progress;
        var dropout = link.kind === "bos" && currentPresentation.bosMode === "degraded"
          ? Math.sin(elapsed * finiteNumber(style.deterministicDropoutFrequency, 8) + packet.index * 1.91) > 0.25
          : true;
        var dutyFrequency = finiteNumber(((capacityPlan.civilianImpact || {}).deterministicPacketDutyFrequency), 2.4);
        var dutyCycle = capacityVisual ? capacityVisual.packetDutyCycle : 1;
        var dutyPhase = (elapsed * dutyFrequency + packet.index * 0.173) % 1;
        var dutyVisible = dutyPhase < dutyCycle;
        packet.mesh.visible = dropout && dutyVisible;
        packet.mesh.position.lerpVectors(link.start, link.end, progress);
        packet.mesh.material.color.copy(visual.packetColor);
        packet.mesh.material.opacity = dropout && dutyVisible
          ? visual.packetOpacity * (capacityVisual ? Math.max(0.18, capacityVisual.lineOpacityScale) : 1) *
            (0.85 + 0.15 * Math.sin(elapsed * 4 + packet.index))
          : 0;
      });
    }

    function updateTowerPresentation(elapsed) {
      var colors = (cellLoadPlan || {}).visualization || {};
      var normalColor = colorValue(colors.normalColor, "#55c7ff");
      var highColor = colorValue(colors.highLoadColor, "#ffc15c");
      var overloadedColor = colorValue(colors.overloadedColor, "#ff5c5c");
      var priorityColor = colorValue(colors.bosPriorityColor, "#e20074");
      towerRecords.forEach(function (record, towerIndex) {
        var towerId = record.definition.referenceId;
        var cell = cellLoadRuntime.getCell(towerId);
        var status = cell ? cell.status : "FAILED";
        var loadColor = status === "OVERLOADED" ? overloadedColor : (status === "HIGH_LOAD" ? highColor : normalColor);
        var baseOpacity = status === "OVERLOADED" ? 0.24 : (status === "HIGH_LOAD" ? 0.16 : 0.08);
        var priority = !!cell && cell.bosPriorityActive === true;
        var transferRemaining = finiteNumber(priorityPulseRemainingByTowerId[towerId], 0);
        var transferStrength = transferPulseSeconds > 0 ? clamp(transferRemaining / transferPulseSeconds, 0, 1) : 0;
        var pulse = 0.5 + 0.5 * Math.sin(elapsed * finiteNumber(style.deterministicPulseFrequency, 3.5) + towerIndex * 0.7);
        var visible = root.visible && !!cell;
        record.marker.visible = visible;
        record.marker.material.color.copy(transferStrength > 0 ? transferPulseColor : (priority ? priorityColor : loadColor));
        record.marker.material.opacity = visible ? (priority ? 0.9 : 0.62) + transferStrength * 0.08 : 0;
        record.marker.scale.setScalar(priority ? 1.12 + pulse * 0.12 + transferStrength * 0.14 : 1 + pulse * 0.04);
        record.halos.forEach(function (ring, haloIndex) {
          var haloPulse = 0.5 + 0.5 * Math.sin(elapsed * finiteNumber(style.deterministicPulseFrequency, 3.5) + ring.userData.phase * Math.PI * 2);
          ring.visible = visible;
          if (priority && haloIndex === 0) {
            ring.material.color.copy(transferStrength > 0 ? transferPulseColor : priorityColor);
            ring.material.opacity = visible ? 0.28 + haloPulse * 0.18 + transferStrength * 0.22 : 0;
          } else {
            ring.material.color.copy(loadColor);
            ring.material.opacity = visible ? baseOpacity * (0.7 + haloPulse * 0.3) : 0;
          }
        });
      });
    }

    function setState(stateId) {
      if (KNOWN_STATES.indexOf(stateId) < 0 || !plan.statePresentation[stateId]) return false;
      currentState = stateId;
      currentPresentation = plan.statePresentation[stateId];
      return true;
    }

    function update(delta, elapsed, runtimeState) {
      if (disposed || safety.failed) return;
      var clampedDelta = Math.max(0, Math.min(finiteNumber(delta, 0), 0.25));
      var vehiclePositionsBefore = captureResponseVehiclePositions(responseRuntime);
      runtimeState = runtimeState || {};
      lastRuntimeState = {
        missionState: runtimeState.missionState || "READY",
        networkLoad: Number(runtimeState.networkLoad),
        bosActive: runtimeState.bosActive === true
      };
      setState(lastRuntimeState.missionState);
      if (lastRuntimeState.missionState === "READY") {
        priorityPulseRemainingByTowerId = Object.create(null);
        previousCapacityPriorityByTowerId = Object.create(null);
      }
      updateCapacityTransferPulses(clampedDelta);
      root.visible = currentPresentation.experienceVisible === true;
      updateEndpointPositions(elapsed);
      updateLinks(elapsed);
      updatePackets(bosPackets, elapsed, getBosVisualStyle(currentPresentation.bosMode, elapsed, style));
      updatePackets(civilianPackets, elapsed, getCivilianVisualStyle(currentPresentation.civilianMode, elapsed, style));
      updateTowerPresentation(elapsed);
      dashboardSnapshot = buildDashboardSnapshot(plan, currentPresentation, lastRuntimeState, associationRuntime);
      safetyTimer += clampedDelta;
      if (safetyTimer >= SAFETY_INTERVAL_SECONDS) {
        safetyTimer %= SAFETY_INTERVAL_SECONDS;
        runSafetyCheck(vehiclePositionsBefore, false);
      }
    }

    function runSafetyCheck(vehiclePositionsBefore, initial) {
      var next = {
        title: "MISSION BOS TELEKOM COMMUNICATION RUNTIME SAFETY",
        endpointResolutionErrors: 0,
        invalidRuntimeStateErrors: 0,
        sourceMutationErrors: 0,
        renderCountErrors: 0,
        legacyRendererConflicts: 0,
        associationErrors: 0,
        fixedServingTowerErrors: 0,
        cellLoadErrors: 0,
        capacityErrors: 0,
        status: "PASSED",
        failed: false,
        errors: []
      };
      endpointRecords.forEach(function (record) {
        var position = resolveLogicalEndpoint(record.definition);
        if (!isFiniteVector(position)) {
          next.endpointResolutionErrors += 1;
          next.errors.push("Endpoint could not be resolved: " + record.definition.id);
        }
      });
      towerRecords.forEach(function (record) {
        if (!record.source || !isFiniteVector(record.position)) {
          next.endpointResolutionErrors += 1;
          next.errors.push("Tower could not be resolved: " + record.definition.referenceId);
        }
      });
      if (KNOWN_STATES.indexOf(lastRuntimeState.missionState) < 0 ||
          !isFinite(lastRuntimeState.networkLoad) || lastRuntimeState.networkLoad < 0 || lastRuntimeState.networkLoad > 100 ||
          typeof lastRuntimeState.bosActive !== "boolean") {
        next.invalidRuntimeStateErrors += 1;
        next.errors.push("Invalid communication runtime state.");
      }
      var associationSafety = associationRuntime.getSafetyStatus();
      if (!associationSafety || associationSafety.status !== "PASSED") {
        next.associationErrors += 1;
        next.errors.push("Network association runtime is not safe.");
      }
      var cellLoadSafety = cellLoadRuntime.getSafetyStatus();
      if (!cellLoadSafety || cellLoadSafety.status !== "PASSED") {
        next.cellLoadErrors += 1;
        next.errors.push("Local cell-load runtime is not safe.");
      }
      var capacitySafety = capacityRuntime.getSafetyStatus();
      if (!capacitySafety || capacitySafety.status !== "PASSED") {
        next.capacityErrors += 1;
        next.errors.push("Shared-cell capacity runtime is not safe.");
      }
      if (createSourceSignature(layout, responsePlan, missionPlan, scenePlan, plan, associationPlan, cellLoadPlan, capacityPlan) !== sourceSignature) {
        next.sourceMutationErrors += 1;
        next.errors.push("A frozen communication source changed during runtime.");
      }
      if (vehiclePositionsBefore && !responseVehiclePositionsEqual(vehiclePositionsBefore, captureResponseVehiclePositions(responseRuntime))) {
        next.sourceMutationErrors += 1;
        next.errors.push("Communication runtime changed a response-vehicle position.");
      }
      if (createManifest(renderedCounts, plan.expectedCounts || {}).status !== "PASSED") {
        next.renderCountErrors += 1;
        next.errors.push("Communication render counts changed.");
      }
      if (countFixedServingTowerDefinitions(plan) !== 0) {
        next.fixedServingTowerErrors += 1;
        next.errors.push("A fixed serving-tower definition remains.");
      }
      if (window.MISSION_BOS_LEGACY_COMMUNICATION_ACTIVE === true) {
        next.legacyRendererConflicts += 1;
        next.errors.push("Legacy and validated communication renderers are active together.");
      }
      if (next.endpointResolutionErrors || next.invalidRuntimeStateErrors || next.sourceMutationErrors ||
          next.renderCountErrors || next.legacyRendererConflicts || next.associationErrors ||
          next.fixedServingTowerErrors || next.cellLoadErrors || next.capacityErrors) {
        next.status = "FAILED";
        next.failed = true;
      }
      safety = next;
      if (safety.failed) {
        root.visible = false;
        logSafety(safety);
      } else if (initial && !safetyLogged) {
        safetyLogged = true;
        logSafety(safety);
      }
    }

    function getDashboardSnapshot() {
      return Object.assign({}, dashboardSnapshot);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (root.parent) root.parent.remove(root);
      root.traverse(function (object) {
        if (object.geometry && typeof object.geometry.dispose === "function") object.geometry.dispose();
        if (object.material) {
          var materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(function (material) {
            if (material && typeof material.dispose === "function") material.dispose();
          });
        }
      });
    }

    updateEndpointPositions(0);
    updateLinks(0);
    updateTowerPresentation(0);
    runSafetyCheck(captureResponseVehiclePositions(responseRuntime), true);

    return {
      root: root,
      groups: groups,
      validation: validation,
      update: update,
      setState: setState,
      getDashboardSnapshot: getDashboardSnapshot,
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copySafety(safety); },
      dispose: dispose
    };
  }

  function createLinkRecord(definition, kind, parent, style) {
    var group = new THREE.Group();
    group.name = definition.id;
    var glow = createDynamicLine(kind === "bos" ? style.standbyColor : style.civilianCongestionColor, 0.12, style.depthWrite, false);
    var core = createDynamicLine(kind === "bos" ? style.standbyColor : style.civilianCongestionColor, 0.42, style.depthWrite, kind === "civilian");
    glow.name = definition.id + "_GLOW";
    core.name = definition.id + "_CORE";
    group.add(glow);
    group.add(core);
    parent.add(group);
    return {
      definition: definition,
      kind: kind,
      index: parent.children.length - 1,
      group: group,
      glow: glow,
      core: core,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      towerId: null,
      visible: false,
      capacityVisual: null
    };
  }

  function createDynamicLine(color, opacity, depthWrite, dashed) {
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    var MaterialType = dashed && THREE.LineDashedMaterial ? THREE.LineDashedMaterial : THREE.LineBasicMaterial;
    var materialOptions = {
      color: colorValue(color, "#9bdfff"),
      transparent: true,
      opacity: opacity,
      depthWrite: depthWrite === true
    };
    if (dashed) {
      materialOptions.dashSize = 1000;
      materialOptions.gapSize = 0.001;
      materialOptions.scale = 1;
    }
    return new THREE.Line(geometry, new MaterialType(materialOptions));
  }

  function updateLineGeometry(line, start, end) {
    var array = line.geometry.attributes.position.array;
    array[0] = start.x; array[1] = start.y; array[2] = start.z;
    array[3] = end.x; array[4] = end.y; array[5] = end.z;
    line.geometry.attributes.position.needsUpdate = true;
    if (typeof line.geometry.computeBoundingSphere === "function") line.geometry.computeBoundingSphere();
    if (line.material && line.material.isLineDashedMaterial && typeof line.computeLineDistances === "function") {
      line.computeLineDistances();
    }
  }

  function createPackets(links, kind, parent, geometry, style) {
    var records = [];
    links.forEach(function (link) {
      var count = Number(link.definition.packetCount || 0);
      for (var i = 0; i < count; i += 1) {
        var material = new THREE.MeshBasicMaterial({
          color: colorValue(kind === "bos" ? style.standbyColor : style.civilianCongestionColor, kind === "bos" ? "#9bdfff" : "#ff6b5c"),
          transparent: true,
          opacity: kind === "bos" ? 0.6 : 0.72,
          depthWrite: false
        });
        var mesh = new THREE.Mesh(geometry, material);
        mesh.name = link.definition.id + "_PACKET_" + (i + 1);
        parent.add(mesh);
        records.push({
          index: records.length,
          localIndex: i,
          link: link,
          mesh: mesh,
          offset: (i + 0.5) / Math.max(1, count),
          direction: link.definition.logicalBidirectional && i % 2 === 1 ? -1 : 1
        });
      }
    });
    return records;
  }

  function getBosVisualStyle(mode, elapsed, style) {
    var pulse = 0.5 + 0.5 * Math.sin(elapsed * finiteNumber(style.deterministicPulseFrequency, 3.5));
    var standby = colorValue(style.standbyColor, "#9bdfff");
    var high = colorValue(style.highLoadColor, "#ffc15c");
    var overloaded = colorValue(style.overloadedColor, "#ff6b5c");
    var priority = colorValue(style.priorityColor, "#e20074");
    var stable = colorValue(style.stableColor, "#00d4ff");
    var result = { lineColor: standby, glowColor: standby, packetColor: standby, markerColor: standby, lineOpacity: 0.46, glowOpacity: 0.11, packetOpacity: 0.62, packetSpeed: 0.23, markerPulse: 0.08, haloOpacity: 0.14 };
    if (mode === "high-load") Object.assign(result, { lineColor: high, glowColor: high, packetColor: high, markerColor: high, lineOpacity: 0.38 + pulse * 0.12, glowOpacity: 0.08 + pulse * 0.08, packetOpacity: 0.58, packetSpeed: 0.2, markerPulse: 0.12, haloOpacity: 0.12 + pulse * 0.05 });
    else if (mode === "degraded") Object.assign(result, { lineColor: overloaded, glowColor: overloaded, packetColor: overloaded, markerColor: overloaded, lineOpacity: 0.12 + pulse * 0.24, glowOpacity: 0.04 + pulse * 0.09, packetOpacity: 0.34, packetSpeed: 0.1, markerPulse: 0.15, haloOpacity: 0.09 + pulse * 0.07 });
    else if (mode === "prioritizing") Object.assign(result, { lineColor: priority, glowColor: priority, packetColor: stable, markerColor: priority, lineOpacity: 0.52 + pulse * 0.18, glowOpacity: 0.12 + pulse * 0.11, packetOpacity: 0.76, packetSpeed: 0.3, markerPulse: 0.16, haloOpacity: 0.19 + pulse * 0.11 });
    else if (mode === "stable" || mode === "returning-priority") Object.assign(result, { lineColor: stable, glowColor: priority, packetColor: stable, markerColor: stable, lineOpacity: mode === "stable" ? 0.88 : 0.76, glowOpacity: 0.18, packetOpacity: 0.94, packetSpeed: 0.37, markerPulse: 0.14, haloOpacity: 0.25 });
    else if (mode === "failed") Object.assign(result, { lineOpacity: 0, glowOpacity: 0, packetOpacity: 0, haloOpacity: 0 });
    return result;
  }

  function getCivilianVisualStyle(mode, elapsed, style) {
    var pulse = 0.5 + 0.5 * Math.sin(elapsed * finiteNumber(style.deterministicPulseFrequency, 3.5) + 0.8);
    var standby = colorValue(style.standbyColor, "#9bdfff");
    var high = colorValue(style.highLoadColor, "#ffc15c");
    var congested = colorValue(style.civilianCongestionColor, "#ff6b5c");
    var result = { lineColor: standby, glowColor: standby, packetColor: standby, markerColor: standby, lineOpacity: 0.32, glowOpacity: 0.06, packetOpacity: 0.5, packetSpeed: 0.18, markerPulse: 0.08, haloOpacity: 0.08 };
    if (mode === "rising" || mode === "recovering") Object.assign(result, { lineColor: high, glowColor: high, packetColor: high, markerColor: high, lineOpacity: 0.36 + pulse * 0.14, glowOpacity: 0.07 + pulse * 0.05, packetOpacity: 0.68, packetSpeed: 0.22, markerPulse: 0.12, haloOpacity: 0.1 });
    else if (mode === "congested") Object.assign(result, { lineColor: congested, glowColor: congested, packetColor: congested, markerColor: congested, lineOpacity: 0.55 + pulse * 0.16, glowOpacity: 0.1 + pulse * 0.08, packetOpacity: 0.88, packetSpeed: 0.16, markerPulse: 0.15, haloOpacity: 0.14 });
    else if (mode === "failed") Object.assign(result, { lineOpacity: 0, glowOpacity: 0, packetOpacity: 0, haloOpacity: 0 });
    return result;
  }

  function towerDisplay(associationRuntime, endpointId) {
    var tower = associationRuntime.getServingTower(endpointId);
    if (!tower) return { id: null, label: "Nicht aktiv" };
    var label = String(tower.label || tower.id).replace(/^Funkzelle\s+/i, "");
    return { id: tower.id, label: tower.id + " · " + label };
  }

  function buildDashboardSnapshot(plan, presentation, runtimeState, associationRuntime) {
    presentation = presentation || plan.statePresentation.READY;
    var dashboard = plan.dashboard || {};
    var civilianFillMap = dashboard.civilianFillByMode || {};
    var bosFillMap = dashboard.bosFillByMode || {};
    var fire = towerDisplay(associationRuntime, "NET_FIRE_01");
    var police = towerDisplay(associationRuntime, "NET_POLICE_01");
    var last = associationRuntime.getLastHandover();
    var pathLabel;
    if (fire.id && police.id && fire.id === police.id) {
      pathLabel = "Leitstelle → " + fire.id + " → Feuerwehr + Polizei";
    } else {
      pathLabel = "Leitstelle → " + (fire.id || "–") + " (Feuerwehr) / " + (police.id || "–") + " (Polizei)";
    }
    return {
      pathLabel: pathLabel,
      civilianStatus: presentation.civilianStatus,
      bosStatus: presentation.bosStatus,
      comparisonText: presentation.comparisonText,
      symbolicHint: dashboard.symbolicHint || plan.communicationStory.disclaimer,
      priorityActive: presentation.priorityActive === true && runtimeState.bosActive === true,
      civilianFill: clamp(finiteNumber(civilianFillMap[presentation.civilianMode], 0), 0, 1),
      bosFill: clamp(finiteNumber(bosFillMap[presentation.bosMode], 0), 0, 1),
      civilianMode: presentation.civilianMode,
      bosMode: presentation.bosMode,
      linkStatus: getLinkStatus(presentation.bosMode),
      fireTowerId: fire.id,
      fireTowerLabel: fire.label,
      policeTowerId: police.id,
      policeTowerLabel: police.label,
      lastHandoverLabel: last
        ? last.label + " · " + last.fromTowerId + " → " + last.toTowerId
        : "Noch kein Handover"
    };
  }

  function getLinkStatus(mode) {
    var labels = { standby: "Bereit", normal: "Stabil", "high-load": "Belastet", degraded: "Instabil", prioritizing: "Priorisierung", stable: "Stabil", "returning-priority": "Priorisiert", failed: "Sicherheitsstopp" };
    return labels[mode] || "Bereit";
  }

  function countFixedServingTowerDefinitions(plan) {
    var count = 0;
    if (plan.communicationStory && plan.communicationStory.servingTowerId) count += 1;
    (plan.endpoints || []).forEach(function (endpoint) { if (endpoint && endpoint.kind === "tower") count += 1; });
    (plan.bosLinks || []).concat(plan.civilianLinks || []).forEach(function (link) {
      if (!link) return;
      if (link.fixedTowerId || link.servingTowerId) count += 1;
      if (/COMM_TOWER_/i.test(String(link.from || "")) || /COMM_TOWER_/i.test(String(link.to || ""))) count += 1;
    });
    return count;
  }

  function captureResponseVehiclePositions(runtime) {
    var snapshot = Object.create(null);
    ["RESPONSE_FIRE_01", "RESPONSE_POLICE_01"].forEach(function (id) {
      var state = runtime.vehiclesById[id];
      if (state && state.mesh && state.mesh.position) snapshot[id] = { x: Number(state.mesh.position.x), y: Number(state.mesh.position.y), z: Number(state.mesh.position.z) };
    });
    return snapshot;
  }

  function responseVehiclePositionsEqual(a, b) {
    var ids = ["RESPONSE_FIRE_01", "RESPONSE_POLICE_01"];
    for (var i = 0; i < ids.length; i += 1) {
      var id = ids[i];
      if (!a[id] || !b[id]) return false;
      if (Math.abs(a[id].x - b[id].x) > 1e-9 || Math.abs(a[id].y - b[id].y) > 1e-9 || Math.abs(a[id].z - b[id].z) > 1e-9) return false;
    }
    return true;
  }

  function createSourceSignature(layout, responsePlan, missionPlan, scenePlan, plan, associationPlan, cellLoadPlan, capacityPlan) {
    return JSON.stringify({
      buildings: (layout.buildings || []).filter(function (item) { return item.id === "B01"; }),
      towers: layout.mobileTowers,
      responseVehicles: responsePlan.vehicles,
      phones: (scenePlan.actors || []).filter(function (actor) { return actor.role === "spectator" && actor.phone === true; }),
      missionStateOrder: missionPlan.stateOrder,
      communication: plan,
      associationTowers: associationPlan.towers,
      associationEndpoints: associationPlan.mobileEndpoints,
      cellLoadPlan: cellLoadPlan,
      capacityPlan: capacityPlan
    });
  }

  function logSafety(safety) {
    var method = safety.status === "PASSED" ? "log" : "error";
    console.group(safety.title);
    console[method]("Endpoint resolution errors: " + safety.endpointResolutionErrors);
    console[method]("Invalid runtime state errors: " + safety.invalidRuntimeStateErrors);
    console[method]("Source mutation errors: " + safety.sourceMutationErrors);
    console[method]("Render count errors: " + safety.renderCountErrors);
    console[method]("Legacy renderer conflicts: " + safety.legacyRendererConflicts);
    console[method]("Association errors: " + safety.associationErrors);
    console[method]("Fixed serving-tower errors: " + safety.fixedServingTowerErrors);
    console[method]("Cell-load errors: " + safety.cellLoadErrors);
    console[method]("Capacity errors: " + safety.capacityErrors);
    console[method]("STATUS: " + safety.status);
    if (safety.errors.length) console.error(safety.errors);
    console.groupEnd();
  }

  window.MissionBosTelekomCommunicationExperience = { create: create };
})();
