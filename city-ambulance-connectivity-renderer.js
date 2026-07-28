/* Mission BOS - Build 010P.7
   Presentation-grade symbolic ambulance-to-confirmed-serving-cell connection.
   Visualization only: no association, capacity or mission decisions are made here.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;

  function finite(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function copy(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function colorValue(value, fallback) {
    return new THREE.Color(value || fallback);
  }

  function createFailedRuntime(message) {
    var root = typeof THREE !== "undefined" ? new THREE.Group() : null;
    if (root) root.visible = false;
    var manifest = {
      title: "MISSION BOS AMBULANCE CONNECTIVITY RENDER MANIFEST",
      endpointCount: 0,
      coreLines: 0,
      glowLines: 0,
      packetMarkers: 0,
      lines: 0,
      fixedTowerDefinitions: 0,
      status: "FAILED"
    };
    var safety = {
      title: "MISSION BOS AMBULANCE CONNECTIVITY RUNTIME SAFETY",
      endpointResolutionErrors: 1,
      servingTowerErrors: 0,
      sourceMutationErrors: 0,
      renderCountErrors: 0,
      fixedTowerErrors: 0,
      capacityErrors: 0,
      status: "FAILED",
      errors: [message]
    };
    console.error(message);
    return {
      root: root,
      update: function () {},
      reset: function () { return false; },
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); },
      dispose: function () { if (root && root.parent) root.parent.remove(root); }
    };
  }

  function createLine(name, material, renderOrder) {
    var positions = new Float32Array(6);
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    var line = new THREE.Line(geometry, material);
    line.name = name;
    line.frustumCulled = false;
    line.renderOrder = renderOrder;
    line.visible = false;
    return { line: line, geometry: geometry, positions: positions };
  }

  function create(options) {
    options = options || {};
    if (typeof THREE === "undefined") return createFailedRuntime("Three.js is unavailable for ambulance connectivity.");
    var scene = options.scene;
    var layout = options.layout;
    var associationRuntime = options.associationRuntime;
    var ambulanceRuntime = options.ambulanceRuntime;
    var capacityRuntime = options.capacityRuntime;
    var plan = options.plan;
    var visibilityResolver = typeof options.isVisible === "function"
      ? options.isVisible
      : function () { return true; };
    if (!scene || !layout || !associationRuntime || !ambulanceRuntime || !capacityRuntime || !plan) {
      return createFailedRuntime("Ambulance connectivity dependencies are incomplete.");
    }

    var endpointId = plan.networkExtension.associationEndpointId;
    var visualStyle = (window.MISSION_BOS_TELEKOM_COMMUNICATION_PLAN || {}).visualStyle || {};
    var palette = {
      standby: colorValue(visualStyle.standbyColor, "#9bdfff"),
      overloaded: colorValue(visualStyle.overloadedColor, "#ff6b5c"),
      prioritizing: colorValue(visualStyle.priorityColor, "#e20074"),
      stable: colorValue(visualStyle.stableColor, "#00d4ff")
    };

    var root = new THREE.Group();
    root.name = "MISSION_BOS_AMBULANCE_CONNECTIVITY";

    var coreMaterial = new THREE.LineBasicMaterial({
      color: palette.standby,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      depthTest: false
    });
    var glowMaterial = new THREE.LineBasicMaterial({
      color: palette.standby,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      depthTest: false
    });
    var core = createLine("AMBULANCE_TO_SERVING_CELL_CORE", coreMaterial, 41);
    var glow = createLine("AMBULANCE_TO_SERVING_CELL_GLOW", glowMaterial, 40);
    root.add(glow.line);
    root.add(core.line);

    var packetGeometry = new THREE.SphereGeometry(0.15, 8, 6);
    var packetMaterials = [];
    var packets = [];
    for (var i = 0; i < 2; i += 1) {
      var packetMaterial = new THREE.MeshBasicMaterial({
        color: palette.standby,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        depthTest: false
      });
      var packet = new THREE.Mesh(packetGeometry, packetMaterial);
      packet.name = "AMBULANCE_PACKET_" + (i + 1);
      packet.renderOrder = 42;
      packet.frustumCulled = false;
      packet.visible = false;
      packetMaterials.push(packetMaterial);
      packets.push(packet);
      root.add(packet);
    }
    scene.add(root);

    var towerById = Object.create(null);
    (layout.mobileTowers || []).forEach(function (tower) { towerById[tower.id] = tower; });
    var sourceSignature = JSON.stringify({ towers: layout.mobileTowers, endpoint: plan.networkExtension });
    var disposed = false;
    var safetyAccumulator = 0;
    var lastStart = new THREE.Vector3();
    var lastTarget = new THREE.Vector3();
    var hasPath = false;
    var priorityVisualLatched = false;

    var safety = {
      title: "MISSION BOS AMBULANCE CONNECTIVITY RUNTIME SAFETY",
      endpointResolutionErrors: 0,
      servingTowerErrors: 0,
      sourceMutationErrors: 0,
      renderCountErrors: 0,
      fixedTowerErrors: 0,
      capacityErrors: 0,
      status: "PASSED",
      errors: []
    };
    var manifest = {
      title: "MISSION BOS AMBULANCE CONNECTIVITY RENDER MANIFEST",
      endpointCount: 1,
      coreLines: 1,
      glowLines: 1,
      packetMarkers: 2,
      lines: 1,
      fixedTowerDefinitions: 0,
      status: "PASSED"
    };

    function logManifest() {
      console.group(manifest.title);
      console.log("Endpoints: 1 / 1");
      console.log("Core lines: 1 / 1");
      console.log("Glow lines: 1 / 1");
      console.log("Packet markers: 2 / 2");
      console.log("Fixed serving-tower definitions: 0 / 0");
      console.log("STATUS: " + manifest.status);
      console.groupEnd();
    }

    function setLinePoints(record, start, target) {
      var p = record.positions;
      p[0] = start.x; p[1] = start.y; p[2] = start.z;
      p[3] = target.x; p[4] = target.y; p[5] = target.z;
      record.geometry.attributes.position.needsUpdate = true;
      if (record.geometry.computeBoundingSphere) record.geometry.computeBoundingSphere();
    }

    function resolveVisualState(capacityCell) {
      if (capacityCell && capacityCell.bosEndpointIds && capacityCell.bosEndpointIds.indexOf(endpointId) >= 0) {
        if (capacityCell.prioritySettled) {
          priorityVisualLatched = true;
          return "stable";
        }
        if (capacityCell.priorityApplied) {
          priorityVisualLatched = true;
          return "prioritizing";
        }
        if (Number(capacityCell.bosUnserved) > 0) return "overloaded";
      }
      return priorityVisualLatched ? "stable" : "standby";
    }

    function applyVisualState(state, elapsed) {
      var pulse = 0.5 + 0.5 * Math.sin(finite(elapsed, 0) * 3.2);
      var color = palette[state] || palette.standby;
      var coreOpacity = 0.52;
      var glowOpacity = 0.13;
      var packetOpacity = 0.72;
      var packetSpeed = 0.16;
      if (state === "overloaded") {
        coreOpacity = 0.43 + pulse * 0.18;
        glowOpacity = 0.10 + pulse * 0.08;
        packetOpacity = 0.38 + pulse * 0.22;
        packetSpeed = 0.09;
      } else if (state === "prioritizing") {
        coreOpacity = 0.68 + pulse * 0.12;
        glowOpacity = 0.18 + pulse * 0.08;
        packetOpacity = 0.82;
        packetSpeed = 0.22;
      } else if (state === "stable") {
        coreOpacity = 0.88;
        glowOpacity = 0.22;
        packetOpacity = 0.96;
        packetSpeed = 0.28;
      }
      coreMaterial.color.copy(color);
      glowMaterial.color.copy(color);
      coreMaterial.opacity = coreOpacity;
      glowMaterial.opacity = glowOpacity;
      packetMaterials.forEach(function (material) {
        material.color.copy(color);
        material.opacity = packetOpacity;
      });
      return { speed: packetSpeed, state: state };
    }

    function hidePath() {
      hasPath = false;
      core.line.visible = false;
      glow.line.visible = false;
      packets.forEach(function (packet) { packet.visible = false; });
    }

    function updatePath(elapsed) {
      var towerId = associationRuntime.getServingTowerId(endpointId);
      var tower = towerId ? towerById[towerId] : null;
      var start = ambulanceRuntime.getCommsPosition();
      if (!tower || !tower.worldRect || !start) {
        hidePath();
        return;
      }
      lastStart.set(Number(start.x), Number(start.y), Number(start.z));
      lastTarget.set(Number(tower.worldRect.x), Number(tower.height || 0) + 0.55, Number(tower.worldRect.z));
      setLinePoints(core, lastStart, lastTarget);
      setLinePoints(glow, lastStart, lastTarget);
      var capacityCell = typeof capacityRuntime.getCell === "function" ? capacityRuntime.getCell(towerId) : null;
      var visuals = applyVisualState(resolveVisualState(capacityCell), elapsed);
      core.line.visible = true;
      glow.line.visible = true;
      hasPath = true;
      packets.forEach(function (packet, index) {
        var phase = (finite(elapsed, 0) * visuals.speed + index * 0.5) % 1;
        packet.position.set(
          lastStart.x + (lastTarget.x - lastStart.x) * phase,
          lastStart.y + (lastTarget.y - lastStart.y) * phase,
          lastStart.z + (lastTarget.z - lastStart.z) * phase
        );
        packet.visible = true;
      });
    }

    function runSafety() {
      var next = {
        title: safety.title,
        endpointResolutionErrors: 0,
        servingTowerErrors: 0,
        sourceMutationErrors: 0,
        renderCountErrors: 0,
        fixedTowerErrors: 0,
        capacityErrors: 0,
        status: "PASSED",
        errors: []
      };
      if (!ambulanceRuntime.vehiclesById || !ambulanceRuntime.vehiclesById.AMBULANCE_01) {
        next.endpointResolutionErrors += 1;
        next.errors.push("AMBULANCE_01 is not resolvable.");
      }
      var towerId = associationRuntime.getServingTowerId(endpointId);
      if (towerId && !towerById[towerId]) {
        next.servingTowerErrors += 1;
        next.errors.push("Unknown serving tower: " + towerId);
      }
      if (root.children.length !== 4) {
        next.renderCountErrors += 1;
        next.errors.push("Ambulance connectivity object count changed.");
      }
      if (JSON.stringify({ towers: layout.mobileTowers, endpoint: plan.networkExtension }) !== sourceSignature) {
        next.sourceMutationErrors += 1;
        next.errors.push("A connectivity source changed during runtime.");
      }
      if (!capacityRuntime.getSafetyStatus || capacityRuntime.getSafetyStatus().status !== "PASSED") {
        next.capacityErrors += 1;
        next.errors.push("Capacity runtime is unavailable for ambulance connectivity.");
      }
      if (plan.networkExtension.fixedServingTowerId) {
        next.fixedTowerErrors += 1;
        next.errors.push("A fixed ambulance serving tower was configured.");
      }
      if (next.errors.length) {
        next.status = "FAILED";
        root.visible = false;
        hidePath();
        console.error("MISSION BOS AMBULANCE CONNECTIVITY FAILED:", next.errors);
      }
      safety = next;
    }

    function update(delta, elapsed) {
      if (disposed || safety.status === "FAILED") return;
      var presentationVisible = visibilityResolver() === true;
      root.visible = presentationVisible;
      if (presentationVisible) updatePath(elapsed);
      else hidePath();
      safetyAccumulator += Math.max(0, finite(delta, 0));
      if (safetyAccumulator >= SAFETY_INTERVAL_SECONDS) {
        safetyAccumulator %= SAFETY_INTERVAL_SECONDS;
        runSafety();
      }
    }

    function reset() {
      if (disposed) return false;
      hidePath();
      priorityVisualLatched = false;
      safetyAccumulator = 0;
      safety = {
        title: safety.title,
        endpointResolutionErrors: 0,
        servingTowerErrors: 0,
        sourceMutationErrors: 0,
        renderCountErrors: 0,
        fixedTowerErrors: 0,
        capacityErrors: 0,
        status: "PASSED",
        errors: []
      };
      return true;
    }

    function dispose() {
      disposed = true;
      hidePath();
      if (root.parent) root.parent.remove(root);
      core.geometry.dispose();
      glow.geometry.dispose();
      coreMaterial.dispose();
      glowMaterial.dispose();
      packetGeometry.dispose();
      packetMaterials.forEach(function (material) { material.dispose(); });
    }

    logManifest();
    runSafety();
    console.group(safety.title);
    console.log("STATUS: " + safety.status);
    console.groupEnd();

    return {
      root: root,
      update: update,
      reset: reset,
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); },
      dispose: dispose
    };
  }

  window.MissionBosAmbulanceConnectivityRenderer = { create: create };
})();
