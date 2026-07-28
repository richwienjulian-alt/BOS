/* Mission BOS - Build 010P.7
   Presentation-grade symbolic Arena smartphone-to-confirmed-serving-cell links.
   Visualization only: no association, load, capacity or mission decisions are made here.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;
  var EPSILON = 1e-9;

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

  function createFailedRuntime(scene, message, plan) {
    var root = typeof THREE !== "undefined" ? new THREE.Group() : null;
    if (root) {
      root.name = "ArenaEventConnectivityRootFailed";
      root.visible = false;
      if (scene && scene.add) scene.add(root);
    }
    var expected = plan && plan.expectedCounts ? Number(plan.expectedCounts.phones || 0) : 8;
    var manifest = {
      title: "MISSION BOS ARENA EVENT CONNECTIVITY MANIFEST",
      endpointCount: 0,
      coreLines: 0,
      glowLines: 0,
      packetMarkers: 0,
      lines: 0,
      aggregateLines: 0,
      particleSystems: 0,
      fixedServingTowerDefinitions: 0,
      towerAnchorMode: "BEACON_CENTER",
      towerBeaconYOffset: 0.35,
      actual: { lines: 0, aggregateLines: 0, particleSystems: 0, fixedServingTowerDefinitions: 0 },
      expected: { lines: expected, aggregateLines: 0, particleSystems: 0, fixedServingTowerDefinitions: 0 },
      status: "FAILED"
    };
    var safety = {
      title: "MISSION BOS ARENA EVENT CONNECTIVITY RUNTIME SAFETY",
      endpointResolutionErrors: 1,
      unknownTowerErrors: 0,
      renderCountErrors: 0,
      hiddenStateErrors: 0,
      duplicateLineErrors: 0,
      sourceMutationErrors: 0,
      capacityErrors: 0,
      towerAnchorErrors: 0,
      status: "FAILED",
      failed: true,
      errors: [message || "Arena Event connectivity initialization failed."]
    };
    console.error(message || "MISSION BOS ARENA EVENT CONNECTIVITY: FAILED");
    return {
      root: root,
      update: function () {},
      setVisible: function () { return false; },
      reset: function () { return false; },
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); },
      getConnectionSnapshot: function () { return []; },
      dispose: function () { if (root && root.parent) root.parent.remove(root); }
    };
  }

  function create(options) {
    options = options || {};
    var scene = options.scene;
    var layout = options.layout;
    var plan = options.plan;
    var eventRuntime = options.eventRuntime;
    var eventRenderer = options.eventRenderer;
    var capacityRuntime = options.capacityRuntime;

    if (typeof THREE === "undefined" || !scene || !layout || !plan || !eventRuntime || !eventRenderer || !capacityRuntime ||
        typeof eventRuntime.getServingTowerId !== "function" ||
        typeof eventRenderer.getPhonePosition !== "function") {
      return createFailedRuntime(scene, "Arena Event connectivity dependencies are incomplete.", plan);
    }

    var root = new THREE.Group();
    root.name = "ArenaEventConnectivityRoot";
    root.visible = false;
    scene.add(root);

    var visualStyle = (window.MISSION_BOS_TELEKOM_COMMUNICATION_PLAN || {}).visualStyle || {};
    var palette = {
      normal: colorValue(visualStyle.standbyColor, "#9bdfff"),
      deprioritized: colorValue(visualStyle.highLoadColor, "#ffc15c"),
      deferred: colorValue(visualStyle.overloadedColor, "#ff6b5c")
    };

    var TOWER_BEACON_Y_OFFSET = 0.35;
    var towersById = Object.create(null);
    (layout.mobileTowers || []).forEach(function (tower) {
      if (!tower || !tower.worldRect) return;
      var height = finite(tower.height, 15);
      towersById[tower.id] = {
        id: tower.id,
        x: Number(tower.worldRect.x),
        y: height + TOWER_BEACON_Y_OFFSET,
        z: Number(tower.worldRect.z),
        height: height
      };
    });

    var statesByEndpointId = Object.create(null);
    var states = [];
    var packetGeometry = new THREE.SphereGeometry(0.105, 7, 5);
    var sourceSignature = JSON.stringify({
      towers: layout.mobileTowers,
      endpoints: plan.visiblePhoneEndpoints
    });

    (plan.visiblePhoneEndpoints || []).forEach(function (definition, index) {
      var coreMaterial = new THREE.LineDashedMaterial({
        color: palette.normal,
        transparent: true,
        opacity: 0.30,
        depthWrite: false,
        depthTest: false,
        dashSize: 0.72,
        gapSize: 0.20
      });
      var glowMaterial = new THREE.LineBasicMaterial({
        color: palette.normal,
        transparent: true,
        opacity: 0.075,
        depthWrite: false,
        depthTest: false
      });
      var core = createLine("ARENA_PHONE_CORE_" + definition.id, coreMaterial, 38);
      var glow = createLine("ARENA_PHONE_GLOW_" + definition.id, glowMaterial, 37);
      core.line.userData.endpointId = definition.id;
      glow.line.userData.endpointId = definition.id;
      root.add(glow.line);
      root.add(core.line);

      var packetMaterial = new THREE.MeshBasicMaterial({
        color: palette.normal,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        depthTest: false
      });
      var packet = new THREE.Mesh(packetGeometry, packetMaterial);
      packet.name = "ARENA_PHONE_PACKET_" + definition.id;
      packet.userData.endpointId = definition.id;
      packet.renderOrder = 39;
      packet.frustumCulled = false;
      packet.visible = false;
      root.add(packet);

      var state = {
        endpointId: definition.id,
        index: index,
        core: core,
        glow: glow,
        packet: packet,
        packetMaterial: packetMaterial,
        servingTowerId: null,
        serviceState: "NORMAL",
        start: new THREE.Vector3(),
        target: new THREE.Vector3(),
        expectedTargetY: 0,
        targetYError: 0
      };
      statesByEndpointId[definition.id] = state;
      states.push(state);
    });

    var expectedEndpoints = Number((plan.expectedCounts || {}).phones || 0);
    var manifestPassed = states.length === expectedEndpoints && expectedEndpoints === 8;
    var manifest = {
      title: "MISSION BOS ARENA EVENT CONNECTIVITY MANIFEST",
      endpointCount: states.length,
      coreLines: states.length,
      glowLines: states.length,
      packetMarkers: states.length,
      lines: states.length,
      aggregateLines: 0,
      particleSystems: 0,
      fixedServingTowerDefinitions: 0,
      towerAnchorMode: "BEACON_CENTER",
      towerBeaconYOffset: TOWER_BEACON_Y_OFFSET,
      actual: {
        lines: states.length,
        aggregateLines: 0,
        particleSystems: 0,
        fixedServingTowerDefinitions: 0
      },
      expected: {
        lines: expectedEndpoints,
        aggregateLines: 0,
        particleSystems: 0,
        fixedServingTowerDefinitions: 0
      },
      status: manifestPassed ? "PASSED" : "FAILED"
    };

    console.group(manifest.title);
    console[manifest.status === "PASSED" ? "log" : "error"]("Endpoints: " + manifest.endpointCount + " / 8");
    console[manifest.status === "PASSED" ? "log" : "error"]("Core lines: " + manifest.coreLines + " / 8");
    console[manifest.status === "PASSED" ? "log" : "error"]("Glow lines: " + manifest.glowLines + " / 8");
    console[manifest.status === "PASSED" ? "log" : "error"]("Packet markers: " + manifest.packetMarkers + " / 8");
    console[manifest.status === "PASSED" ? "log" : "error"]("Aggregate-source links: 0 / 0");
    console[manifest.status === "PASSED" ? "log" : "error"]("Fixed serving-tower definitions: 0 / 0");
    console[manifest.status === "PASSED" ? "log" : "error"]("STATUS: " + manifest.status);
    console.groupEnd();

    var visible = false;
    var failed = manifest.status !== "PASSED";
    var disposed = false;
    var safetyAccumulator = 0;
    var initialChildCount = states.length * 3;
    var safety = {
      title: "MISSION BOS ARENA EVENT CONNECTIVITY RUNTIME SAFETY",
      endpointResolutionErrors: 0,
      unknownTowerErrors: 0,
      renderCountErrors: failed ? 1 : 0,
      hiddenStateErrors: 0,
      duplicateLineErrors: 0,
      sourceMutationErrors: 0,
      capacityErrors: 0,
      towerAnchorErrors: 0,
      status: failed ? "FAILED" : "PASSED",
      failed: failed,
      errors: failed ? ["Arena Event connectivity manifest failed."] : []
    };

    function setLinePoints(record, start, target) {
      var p = record.positions;
      p[0] = start.x; p[1] = start.y; p[2] = start.z;
      p[3] = target.x; p[4] = target.y; p[5] = target.z;
      record.geometry.attributes.position.needsUpdate = true;
      if (record.geometry.computeBoundingSphere) record.geometry.computeBoundingSphere();
    }

    function serviceStateFor(endpointId) {
      var service = typeof capacityRuntime.getEndpointServiceState === "function"
        ? capacityRuntime.getEndpointServiceState(endpointId) : null;
      return service && service.state ? service.state : "NORMAL";
    }

    function applyServiceStyle(state, elapsed) {
      var serviceState = state.serviceState;
      var color = palette.normal;
      var coreOpacity = 0.30;
      var glowOpacity = 0.075;
      var packetOpacity = 0.38;
      var packetSpeed = 0.075;
      var dashSize = 0.72;
      var gapSize = 0.20;
      var packetDuty = 1;

      if (serviceState === "DEPRIORITIZED") {
        color = palette.deprioritized;
        coreOpacity = 0.17;
        glowOpacity = 0.038;
        packetOpacity = 0.19;
        packetSpeed = 0.038;
        dashSize = 0.42;
        gapSize = 0.76;
        packetDuty = 0.55;
      } else if (serviceState === "DEFERRED") {
        color = palette.deferred;
        coreOpacity = 0.085;
        glowOpacity = 0.018;
        packetOpacity = 0.09;
        packetSpeed = 0.022;
        dashSize = 0.22;
        gapSize = 1.28;
        packetDuty = 0.23;
      }

      state.core.line.material.color.copy(color);
      state.glow.line.material.color.copy(color);
      state.packetMaterial.color.copy(color);
      state.core.line.material.opacity = coreOpacity;
      state.glow.line.material.opacity = glowOpacity;
      state.packetMaterial.opacity = packetOpacity;
      state.core.line.material.dashSize = dashSize;
      state.core.line.material.gapSize = gapSize;
      if (state.core.line.computeLineDistances) state.core.line.computeLineDistances();

      var phase = (finite(elapsed, 0) * packetSpeed + state.index / Math.max(1, states.length)) % 1;
      state.packet.position.set(
        state.start.x + (state.target.x - state.start.x) * phase,
        state.start.y + (state.target.y - state.start.y) * phase,
        state.start.z + (state.target.z - state.start.z) * phase
      );
      var dutyPhase = (finite(elapsed, 0) * 0.48 + state.index * 0.137) % 1;
      state.packet.visible = visible && dutyPhase <= packetDuty;
    }

    function hideState(state) {
      state.core.line.visible = false;
      state.glow.line.visible = false;
      state.packet.visible = false;
    }

    function updateState(state, elapsed) {
      var phone = eventRenderer.getPhonePosition(state.endpointId);
      var towerId = eventRuntime.getServingTowerId(state.endpointId);
      var tower = towerId ? towersById[towerId] : null;
      state.servingTowerId = towerId || null;
      if (!visible || !phone || !tower) {
        hideState(state);
        return;
      }

      state.start.set(Number(phone.x), Number(phone.y), Number(phone.z));
      state.expectedTargetY = Number(tower.height) + TOWER_BEACON_Y_OFFSET;
      state.target.set(Number(tower.x), state.expectedTargetY, Number(tower.z));
      state.targetYError = state.target.y - state.expectedTargetY;
      setLinePoints(state.core, state.start, state.target);
      setLinePoints(state.glow, state.start, state.target);
      state.serviceState = serviceStateFor(state.endpointId);
      applyServiceStyle(state, elapsed);
      state.core.line.visible = true;
      state.glow.line.visible = true;
    }

    function runSafetyCheck(initial) {
      var next = {
        title: safety.title,
        endpointResolutionErrors: 0,
        unknownTowerErrors: 0,
        renderCountErrors: 0,
        hiddenStateErrors: 0,
        duplicateLineErrors: 0,
        sourceMutationErrors: 0,
        capacityErrors: 0,
        towerAnchorErrors: 0,
        status: "PASSED",
        failed: false,
        errors: []
      };
      if (states.length !== 8 || root.children.length !== initialChildCount) {
        next.renderCountErrors += 1;
        next.errors.push("Arena Event connectivity object count changed.");
      }
      var seen = Object.create(null);
      states.forEach(function (state) {
        if (seen[state.endpointId]) {
          next.duplicateLineErrors += 1;
          next.errors.push("Duplicate Arena phone connection: " + state.endpointId);
        }
        seen[state.endpointId] = true;
        if (visible) {
          var phone = eventRenderer.getPhonePosition(state.endpointId);
          var towerId = eventRuntime.getServingTowerId(state.endpointId);
          if (!phone) {
            next.endpointResolutionErrors += 1;
            next.errors.push("Arena phone position missing: " + state.endpointId);
          }
          if (!towerId || !towersById[towerId]) {
            next.unknownTowerErrors += 1;
            next.errors.push("Arena phone serving cell missing: " + state.endpointId);
          } else {
            var expectedY = Number(towersById[towerId].height) + TOWER_BEACON_Y_OFFSET;
            var errorY = Math.abs(Number(state.target.y) - expectedY);
            if (!isFinite(errorY) || errorY > 0.001) {
              next.towerAnchorErrors += 1;
              next.errors.push("Arena phone connection misses tower beacon: " + state.endpointId);
            }
          }
        } else if (state.core.line.visible || state.glow.line.visible || state.packet.visible) {
          next.hiddenStateErrors += 1;
          next.errors.push("Arena phone visuals remained visible after deactivation: " + state.endpointId);
        }
      });
      if (JSON.stringify({ towers: layout.mobileTowers, endpoints: plan.visiblePhoneEndpoints }) !== sourceSignature) {
        next.sourceMutationErrors += 1;
        next.errors.push("Arena Event connectivity sources changed during runtime.");
      }
      if (!capacityRuntime.getSafetyStatus || capacityRuntime.getSafetyStatus().status !== "PASSED") {
        next.capacityErrors += 1;
        next.errors.push("Capacity runtime is unavailable for Arena phone effects.");
      }
      if (next.errors.length) {
        next.status = "FAILED";
        next.failed = true;
        failed = true;
        root.visible = false;
        states.forEach(hideState);
      }
      safety = next;
      if (initial || safety.failed) {
        console.group(safety.title);
        console[safety.status === "PASSED" ? "log" : "error"]("STATUS: " + safety.status);
        if (safety.errors.length) console.error(safety.errors);
        console.groupEnd();
      }
    }

    function setVisible(nextVisible) {
      if (disposed || failed) return false;
      visible = nextVisible === true;
      root.visible = visible;
      if (!visible) states.forEach(hideState);
      return true;
    }

    function update(delta, elapsed) {
      if (disposed || failed) return;
      var safeDelta = Math.max(0, Math.min(finite(delta, 0), 0.25));
      safetyAccumulator += safeDelta;
      root.visible = visible;
      states.forEach(function (state) { updateState(state, elapsed); });
      if (safetyAccumulator + EPSILON >= SAFETY_INTERVAL_SECONDS) {
        safetyAccumulator %= SAFETY_INTERVAL_SECONDS;
        runSafetyCheck(false);
      }
    }

    function reset() {
      if (disposed) return false;
      visible = false;
      root.visible = false;
      states.forEach(function (state) {
        state.servingTowerId = null;
        state.serviceState = "NORMAL";
        state.expectedTargetY = 0;
        state.targetYError = 0;
        state.target.set(0, 0, 0);
        hideState(state);
      });
      runSafetyCheck(false);
      return safety.status === "PASSED";
    }

    function getConnectionSnapshot() {
      return states.map(function (state) {
        var towerId = eventRuntime.getServingTowerId(state.endpointId) || state.servingTowerId || null;
        var tower = towerId ? towersById[towerId] : null;
        var expectedTargetY = tower ? Number(tower.height) + TOWER_BEACON_Y_OFFSET : 0;
        var target = tower
          ? { x: Number(tower.x), y: expectedTargetY, z: Number(tower.z) }
          : { x: Number(state.target.x), y: Number(state.target.y), z: Number(state.target.z) };
        return {
          endpointId: state.endpointId,
          servingTowerId: towerId,
          target: target,
          expectedTargetY: expectedTargetY,
          targetYError: tower ? target.y - expectedTargetY : 0
        };
      });
    }

    function dispose() {
      if (disposed) return;
      reset();
      states.forEach(function (state) {
        if (state.core.geometry && state.core.geometry.dispose) state.core.geometry.dispose();
        if (state.core.line.material && state.core.line.material.dispose) state.core.line.material.dispose();
        if (state.glow.geometry && state.glow.geometry.dispose) state.glow.geometry.dispose();
        if (state.glow.line.material && state.glow.line.material.dispose) state.glow.line.material.dispose();
        if (state.packetMaterial && state.packetMaterial.dispose) state.packetMaterial.dispose();
      });
      if (packetGeometry && packetGeometry.dispose) packetGeometry.dispose();
      if (root.parent) root.parent.remove(root);
      disposed = true;
    }

    runSafetyCheck(true);

    return {
      root: root,
      linesByEndpointId: statesByEndpointId,
      update: update,
      setVisible: setVisible,
      reset: reset,
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); },
      getConnectionSnapshot: getConnectionSnapshot,
      dispose: dispose
    };
  }

  window.MissionBosArenaEventConnectivityRenderer = { create: create };
})();
