/* Mission BOS - Build 008R.6
   Validated Response Vehicle Foundation - deterministic production renderer.

   No modules. No fetch. No random placement. No legacy routes.
   Access surfaces, routes, vehicle dimensions, colors, speeds and dispatch
   timing are read exclusively from window.MISSION_BOS_RESPONSE_VEHICLE_PLAN.
*/

(function () {
  "use strict";

  var STATES = Object.freeze({
    AT_STATIONS: "AT_STATIONS",
    DISPATCHING: "DISPATCHING",
    ENROUTE: "ENROUTE",
    HOLDING: "HOLDING",
    RETURNING: "RETURNING",
    FAILED: "FAILED"
  });

  var VEHICLE_PHASES = Object.freeze({
    AT_STATION: "AT_STATION",
    WAITING: "WAITING",
    ENROUTE: "ENROUTE",
    HOLDING: "HOLDING",
    RETURNING: "RETURNING",
    FAILED: "FAILED"
  });

  function createFailedResult(message, validation, plan) {
    var root = typeof THREE !== "undefined" ? new THREE.Group() : null;
    if (root) root.name = "MISSION_BOS_VALIDATED_RESPONSE_VEHICLES_FAILED";

    var expected = plan && plan.expectedCounts ? plan.expectedCounts : {};
    var rendered = {
      accessSurfaces: 0,
      routes: 0,
      responseVehicles: 0,
      fireTrucks: 0,
      policeCars: 0,
      wheels: 0,
      lightbars: 0,
      ladders: 0
    };
    var manifest = createManifest(rendered, expected);
    manifest.status = "FAILED";
    manifest.lines[manifest.lines.length - 1] = "RENDER MANIFEST: FAILED";
    logManifest(manifest);

    var safety = {
      title: "MISSION BOS RUNTIME RESPONSE VEHICLE SAFETY",
      responseResponseCollisions: 0,
      responseCivilianVehicleCollisions: 0,
      responsePedestrianCollisions: 0,
      status: "FAILED",
      collisions: [],
      halted: true,
      message: message || "Response vehicle renderer failed."
    };

    console.error("MISSION BOS RESPONSE VEHICLE RENDERING ABORTED: " + safety.message);

    return {
      root: root,
      groups: { accessSurfaces: null, vehicles: null },
      vehiclesById: Object.create(null),
      validation: validation || null,
      renderedCounts: rendered,
      update: function () {},
      dispatch: function () { return false; },
      returnToStations: function () { return false; },
      reset: function () { return false; },
      getVehicleCount: function () { return 0; },
      getWheelCount: function () { return 0; },
      getState: function () { return STATES.FAILED; },
      getVehicleStatus: function () { return "Fehlgeschlagen"; },
      getFireTruckStatus: function () { return "Fehlgeschlagen"; },
      getFireTruckCommsPosition: function () {
        return typeof THREE !== "undefined" ? new THREE.Vector3() : null;
      },
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copySafety(safety); },
      dispose: function () {
        if (root && root.parent) root.parent.remove(root);
      }
    };
  }

  function create(options) {
    options = options || {};

    try {
      if (typeof THREE === "undefined") {
        return createFailedResult("Three.js is not available.", null, options.plan);
      }

      var scene = options.scene;
      var layout = options.layout;
      var propsPlan = options.propsPlan;
      var trafficPlan = options.trafficPlan;
      var pedestrianPlan = options.pedestrianPlan;
      var plan = options.plan;
      var validator = options.validator;
      var trafficRuntime = options.trafficRuntime;
      var pedestrianRuntime = options.pedestrianRuntime;

      if (!scene || typeof scene.add !== "function") {
        return createFailedResult("A valid Three.js scene is required.", null, plan);
      }
      if (!layout || !propsPlan || !trafficPlan || !pedestrianPlan || !plan) {
        return createFailedResult("One or more frozen source plans are missing.", null, plan);
      }
      if (
        !validator ||
        typeof validator.validate !== "function" ||
        typeof validator.logResult !== "function" ||
        typeof validator.prepareOpenRoute !== "function" ||
        typeof validator.sampleOpenRoute !== "function" ||
        typeof validator.rectangleCorners !== "function" ||
        typeof validator.polygonsOverlapSAT !== "function" ||
        typeof validator.circleOrientedRectOverlap !== "function"
      ) {
        return createFailedResult("MissionBosResponseVehicleValidator is incomplete.", null, plan);
      }
      if (!trafficRuntime || !trafficRuntime.vehiclesById) {
        return createFailedResult("Validated civilian traffic runtime is required.", null, plan);
      }
      if (!pedestrianRuntime || !pedestrianRuntime.personsById) {
        return createFailedResult("Validated pedestrian runtime is required.", null, plan);
      }

      var validation = validator.validate(
        layout,
        propsPlan,
        trafficPlan,
        pedestrianPlan,
        plan
      );
      validator.logResult(validation);

      if (validation.status !== "PASSED") {
        return createFailedResult("Response vehicle validation returned FAILED.", validation, plan);
      }

      var root = new THREE.Group();
      root.name = "MISSION_BOS_VALIDATED_RESPONSE_VEHICLES";
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      root.scale.set(1, 1, 1);

      var accessGroup = new THREE.Group();
      accessGroup.name = "RESPONSE_STATION_ACCESS_SURFACES";
      root.add(accessGroup);

      var vehicleGroup = new THREE.Group();
      vehicleGroup.name = "VALIDATED_RESPONSE_VEHICLE_MODELS";
      root.add(vehicleGroup);

      scene.add(root);

      var routesById = Object.create(null);
      (plan.routes || []).forEach(function (routeDefinition) {
        routesById[routeDefinition.id] = validator.prepareOpenRoute(routeDefinition);
      });

      var renderedCounts = {
        accessSurfaces: 0,
        routes: Object.keys(routesById).length,
        responseVehicles: 0,
        fireTrucks: 0,
        policeCars: 0,
        wheels: 0,
        lightbars: 0,
        ladders: 0
      };

      createAccessSurfaces(plan, accessGroup, renderedCounts);

      var shared = createSharedResources();
      var vehiclesById = Object.create(null);
      var vehicleStates = [];
      var vehicleY = finiteNumber(plan.simulation && plan.simulation.vehicleY, 0.42);
      var turnSmoothing = finiteNumber(plan.simulation && plan.simulation.turnSmoothing, 10.0);
      var maxDelta = finiteNumber(plan.simulation && plan.simulation.maxDeltaSeconds, 0.05);
      var safetyInterval = finiteNumber(plan.simulation && plan.simulation.runtimeSafetyCheckInterval, 0.2);
      var safetyMargin = finiteNumber(plan.simulation && plan.simulation.collisionSafetyMargin, 0.05);
      var flashHz = finiteNumber(plan.simulation && plan.simulation.blueLightFlashHz, 4.5);

      (plan.vehicles || []).forEach(function (definition) {
        var route = routesById[definition.routeId];
        if (!route) return;

        var model = createResponseVehicleModel(definition, shared);
        var initialSample = validator.sampleOpenRoute(route, 0, false);

        model.root.name = definition.id;
        model.root.userData.id = definition.id;
        model.root.userData.kind = definition.kind;
        model.root.userData.routeId = definition.routeId;
        model.root.userData.wheels = model.wheels;
        model.root.position.set(initialSample.x, vehicleY, initialSample.z);
        model.root.rotation.y = normalizeAngle(initialSample.angle);
        vehicleGroup.add(model.root);

        var state = {
          definition: definition,
          route: route,
          mesh: model.root,
          wheels: model.wheels,
          lightbarMaterials: model.lightbarMaterials,
          wheelRadius: model.wheelRadius,
          wheelRotation: 0,
          distance: 0,
          lastDistance: 0,
          currentAngle: normalizeAngle(initialSample.angle),
          targetPose: initialSample,
          pose: {
            x: initialSample.x,
            z: initialSample.z,
            angle: normalizeAngle(initialSample.angle)
          },
          phase: VEHICLE_PHASES.AT_STATION,
          dispatchDelaySeconds: finiteNumber(definition.dispatchDelaySeconds, 0),
          started: false
        };

        vehicleStates.push(state);
        vehiclesById[definition.id] = state;
        renderedCounts.responseVehicles += 1;
        renderedCounts.wheels += model.wheels.length;
        renderedCounts.lightbars += model.counts.lightbars;
        renderedCounts.ladders += model.counts.ladders;
        if (definition.kind === "fire-truck") renderedCounts.fireTrucks += 1;
        if (definition.kind === "police-car") renderedCounts.policeCars += 1;
      });

      var manifest = createManifest(renderedCounts, plan.expectedCounts || {});
      logManifest(manifest);

      var globalState = manifest.status === "PASSED" ? STATES.AT_STATIONS : STATES.FAILED;
      var dispatchElapsed = 0;
      var movementEnabled = manifest.status === "PASSED";
      var safety = {
        title: "MISSION BOS RUNTIME RESPONSE VEHICLE SAFETY",
        responseResponseCollisions: 0,
        responseCivilianVehicleCollisions: 0,
        responsePedestrianCollisions: 0,
        status: movementEnabled ? "PASSED" : "FAILED",
        collisions: [],
        halted: !movementEnabled,
        elapsedSinceCheck: 0,
        loggedFailure: false
      };

      function setLightbarActive(state, active, elapsed) {
        var pulse = active ? (0.5 + 0.5 * Math.sin(elapsed * Math.PI * 2 * flashHz)) : 0;
        state.lightbarMaterials.forEach(function (material, index) {
          var alternate = index % 2 === 0 ? pulse : 1 - pulse;
          var intensity = active ? 0.35 + alternate * 1.9 : 0;
          material.opacity = active ? 0.48 + alternate * 0.52 : 0.16;
          if ("emissiveIntensity" in material) material.emissiveIntensity = intensity;
        });
      }

      function applyPose(state, sample, delta) {
        var targetAngle = normalizeAngle(sample.angle);
        var blend = 1 - Math.exp(-turnSmoothing * delta);
        state.currentAngle = lerpAngle(state.currentAngle, targetAngle, blend);
        state.targetPose = sample;
        state.pose = {
          x: sample.x,
          z: sample.z,
          angle: state.currentAngle
        };
        state.mesh.position.x = sample.x;
        state.mesh.position.z = sample.z;
        state.mesh.rotation.y = state.currentAngle;
      }

      function applyRoutePose(state, sample) {
        state.currentAngle = normalizeAngle(sample.angle);
        state.targetPose = sample;
        state.pose = {
          x: sample.x,
          z: sample.z,
          angle: state.currentAngle
        };
        state.mesh.position.x = sample.x;
        state.mesh.position.z = sample.z;
        state.mesh.rotation.y = state.currentAngle;
      }

      function rotateWheels(state, traveledDistance) {
        if (traveledDistance <= 0 || state.wheelRadius <= 0) return;
        state.wheelRotation -= traveledDistance / state.wheelRadius;
        state.wheels.forEach(function (wheelHolder) {
          wheelHolder.rotation.x = state.wheelRotation;
        });
      }

      function moveOutbound(state, clampedDelta) {
        var oldDistance = state.distance;
        state.distance = Math.min(
          state.route.length,
          state.distance + finiteNumber(state.definition.outboundSpeed, 0) * clampedDelta
        );
        var sample = validator.sampleOpenRoute(state.route, state.distance, false);
        applyRoutePose(state, sample);
        rotateWheels(state, Math.abs(state.distance - oldDistance));

        if (state.distance >= state.route.length - 1e-7) {
          state.distance = state.route.length;
          state.phase = VEHICLE_PHASES.HOLDING;
        }
      }

      function moveReturning(state, clampedDelta) {
        var sampleBeforeMove = validator.sampleOpenRoute(state.route, state.distance, true);
        var targetAngle = normalizeAngle(sampleBeforeMove.angle);
        var angleDifference = Math.abs(shortestAngleDifference(state.currentAngle, targetAngle));

        applyPose(state, sampleBeforeMove, clampedDelta);

        if (angleDifference > 0.12) {
          return;
        }

        var oldDistance = state.distance;
        state.distance = Math.max(
          0,
          state.distance - finiteNumber(state.definition.returnSpeed, 0) * clampedDelta
        );
        var sample = validator.sampleOpenRoute(state.route, state.distance, true);
        applyRoutePose(state, sample);
        rotateWheels(state, Math.abs(state.distance - oldDistance));

        if (state.distance <= 1e-7) {
          state.distance = 0;
          state.phase = VEHICLE_PHASES.AT_STATION;
          state.started = false;
          var stationSample = validator.sampleOpenRoute(state.route, 0, false);
          state.currentAngle = normalizeAngle(stationSample.angle);
          state.pose = {
            x: stationSample.x,
            z: stationSample.z,
            angle: state.currentAngle
          };
          state.mesh.position.x = stationSample.x;
          state.mesh.position.z = stationSample.z;
          state.mesh.rotation.y = state.currentAngle;
        }
      }

      function updateGlobalState() {
        if (globalState === STATES.FAILED) return;

        if (globalState === STATES.DISPATCHING || globalState === STATES.ENROUTE) {
          var allHolding = vehicleStates.every(function (state) {
            return state.phase === VEHICLE_PHASES.HOLDING;
          });
          if (allHolding) {
            globalState = STATES.HOLDING;
            return;
          }

          var anyWaiting = vehicleStates.some(function (state) {
            return state.phase === VEHICLE_PHASES.WAITING;
          });
          globalState = anyWaiting ? STATES.DISPATCHING : STATES.ENROUTE;
          return;
        }

        if (globalState === STATES.RETURNING) {
          var allAtStations = vehicleStates.every(function (state) {
            return state.phase === VEHICLE_PHASES.AT_STATION;
          });
          if (allAtStations) globalState = STATES.AT_STATIONS;
        }
      }

      function evaluateSafety(forceLog) {
        if (globalState === STATES.FAILED && safety.collisions.length > 0) return copySafety(safety);

        var responseResponse = [];
        var responseCivilian = [];
        var responsePedestrian = [];

        for (var i = 0; i < vehicleStates.length; i += 1) {
          for (var j = i + 1; j < vehicleStates.length; j += 1) {
            var first = vehicleStates[i];
            var second = vehicleStates[j];
            var firstPolygon = validator.rectangleCorners(
              first.pose,
              finiteNumber(first.definition.footprintLength, 0),
              finiteNumber(first.definition.footprintWidth, 0),
              safetyMargin
            );
            var secondPolygon = validator.rectangleCorners(
              second.pose,
              finiteNumber(second.definition.footprintLength, 0),
              finiteNumber(second.definition.footprintWidth, 0),
              safetyMargin
            );
            if (validator.polygonsOverlapSAT(firstPolygon, secondPolygon)) {
              responseResponse.push({
                type: "response-response",
                responseVehicleA: first.definition.id,
                responseVehicleB: second.definition.id
              });
            }
          }
        }

        vehicleStates.forEach(function (responseState) {
          var responsePolygon = validator.rectangleCorners(
            responseState.pose,
            finiteNumber(responseState.definition.footprintLength, 0),
            finiteNumber(responseState.definition.footprintWidth, 0),
            safetyMargin
          );

          Object.keys(trafficRuntime.vehiclesById).forEach(function (civilianId) {
            var civilianState = trafficRuntime.vehiclesById[civilianId];
            if (!civilianState || !civilianState.pose || !civilianState.definition) return;
            var civilianPolygon = validator.rectangleCorners(
              civilianState.pose,
              finiteNumber(civilianState.definition.footprintLength, 0),
              finiteNumber(civilianState.definition.footprintWidth, 0),
              safetyMargin
            );
            if (validator.polygonsOverlapSAT(responsePolygon, civilianPolygon)) {
              responseCivilian.push({
                type: "response-civilian",
                responseVehicleId: responseState.definition.id,
                civilianVehicleId: civilianId
              });
            }
          });

          Object.keys(pedestrianRuntime.personsById).forEach(function (pedestrianId) {
            var personRoot = pedestrianRuntime.personsById[pedestrianId];
            var pedestrianDefinition = findById(pedestrianPlan.pedestrians, pedestrianId);
            if (!personRoot || !pedestrianDefinition) return;
            var circle = { x: personRoot.position.x, z: personRoot.position.z };
            var radius = finiteNumber(pedestrianDefinition.personalSpaceRadius, 0.28);
            if (validator.circleOrientedRectOverlap(
              circle,
              radius,
              responseState.pose,
              finiteNumber(responseState.definition.footprintLength, 0),
              finiteNumber(responseState.definition.footprintWidth, 0),
              safetyMargin
            )) {
              responsePedestrian.push({
                type: "response-pedestrian",
                responseVehicleId: responseState.definition.id,
                pedestrianId: pedestrianId
              });
            }
          });
        });

        safety.responseResponseCollisions = responseResponse.length;
        safety.responseCivilianVehicleCollisions = responseCivilian.length;
        safety.responsePedestrianCollisions = responsePedestrian.length;
        safety.collisions = responseResponse.concat(responseCivilian, responsePedestrian);
        safety.status = safety.collisions.length === 0 ? "PASSED" : "FAILED";

        if (safety.collisions.length > 0) {
          safety.halted = true;
          movementEnabled = false;
          globalState = STATES.FAILED;
          vehicleStates.forEach(function (state) {
            state.phase = VEHICLE_PHASES.FAILED;
            setLightbarActive(state, false, 0);
          });
          if (!safety.loggedFailure) {
            logSafety(safety, true);
            safety.loggedFailure = true;
          }
        } else if (forceLog) {
          logSafety(safety, false);
        }

        return copySafety(safety);
      }

      function dispatch() {
        if (!movementEnabled || safety.halted || globalState !== STATES.AT_STATIONS) return false;

        dispatchElapsed = 0;
        vehicleStates.forEach(function (state) {
          state.phase = state.dispatchDelaySeconds > 0
            ? VEHICLE_PHASES.WAITING
            : VEHICLE_PHASES.ENROUTE;
          state.started = state.dispatchDelaySeconds <= 0;
        });
        globalState = STATES.DISPATCHING;
        return true;
      }

      function returnToStations() {
        if (!movementEnabled || safety.halted || globalState !== STATES.HOLDING) return false;

        vehicleStates.forEach(function (state) {
          state.phase = VEHICLE_PHASES.RETURNING;
          state.started = true;
        });
        globalState = STATES.RETURNING;
        return true;
      }

      function reset() {
        if (manifest.status !== "PASSED") return false;

        safety.halted = false;
        safety.status = "PASSED";
        safety.responseResponseCollisions = 0;
        safety.responseCivilianVehicleCollisions = 0;
        safety.responsePedestrianCollisions = 0;
        safety.collisions = [];
        safety.elapsedSinceCheck = 0;
        safety.loggedFailure = false;
        movementEnabled = true;
        dispatchElapsed = 0;

        vehicleStates.forEach(function (state) {
          var stationSample = validator.sampleOpenRoute(state.route, 0, false);
          state.distance = 0;
          state.lastDistance = 0;
          state.currentAngle = normalizeAngle(stationSample.angle);
          state.targetPose = stationSample;
          state.pose = {
            x: stationSample.x,
            z: stationSample.z,
            angle: state.currentAngle
          };
          state.phase = VEHICLE_PHASES.AT_STATION;
          state.started = false;
          state.mesh.position.set(stationSample.x, vehicleY, stationSample.z);
          state.mesh.rotation.y = state.currentAngle;
          state.wheelRotation = 0;
          state.wheels.forEach(function (wheel) { wheel.rotation.x = 0; });
          setLightbarActive(state, false, 0);
        });

        globalState = STATES.AT_STATIONS;
        evaluateSafety(false);
        return globalState !== STATES.FAILED;
      }

      function update(delta, elapsed) {
        if (!movementEnabled || safety.halted || globalState === STATES.FAILED) return;

        var clampedDelta = Math.max(0, Math.min(finiteNumber(delta, 0), maxDelta));
        var safeElapsed = finiteNumber(elapsed, 0);

        if (globalState === STATES.DISPATCHING || globalState === STATES.ENROUTE) {
          dispatchElapsed += clampedDelta;

          vehicleStates.forEach(function (state) {
            if (state.phase === VEHICLE_PHASES.WAITING && dispatchElapsed >= state.dispatchDelaySeconds) {
              state.phase = VEHICLE_PHASES.ENROUTE;
              state.started = true;
            }
            if (state.phase === VEHICLE_PHASES.ENROUTE) {
              moveOutbound(state, clampedDelta);
            }
          });
        } else if (globalState === STATES.RETURNING) {
          vehicleStates.forEach(function (state) {
            if (state.phase === VEHICLE_PHASES.RETURNING) {
              moveReturning(state, clampedDelta);
            }
          });
        }

        vehicleStates.forEach(function (state) {
          var lightsActive =
            state.phase === VEHICLE_PHASES.ENROUTE ||
            state.phase === VEHICLE_PHASES.HOLDING ||
            state.phase === VEHICLE_PHASES.RETURNING;
          setLightbarActive(state, lightsActive, safeElapsed);
        });

        updateGlobalState();

        safety.elapsedSinceCheck += clampedDelta;
        if (safety.elapsedSinceCheck >= safetyInterval) {
          safety.elapsedSinceCheck = 0;
          evaluateSafety(false);
        }
      }

      function getVehicleStatus(vehicleId) {
        var state = vehiclesById[vehicleId];
        if (!state) return "Nicht verfügbar";
        if (state.phase === VEHICLE_PHASES.AT_STATION) return "In Station";
        if (state.phase === VEHICLE_PHASES.WAITING) return "Alarmiert – Start verzögert";
        if (state.phase === VEHICLE_PHASES.ENROUTE) return "Auf Anfahrt";
        if (state.phase === VEHICLE_PHASES.HOLDING) return "Bereitstellung erreicht";
        if (state.phase === VEHICLE_PHASES.RETURNING) return "Rückfahrt zur Station";
        return "Fehlgeschlagen";
      }

      function getFireTruckState() {
        for (var i = 0; i < vehicleStates.length; i += 1) {
          if (vehicleStates[i].definition.kind === "fire-truck") return vehicleStates[i];
        }
        return null;
      }

      function getFireTruckCommsPosition() {
        var fireState = getFireTruckState();
        if (!fireState) return new THREE.Vector3();
        return new THREE.Vector3(
          fireState.mesh.position.x,
          fireState.mesh.position.y + 1.75,
          fireState.mesh.position.z
        );
      }

      function dispose() {
        if (root.parent) root.parent.remove(root);
        var geometries = [];
        var materials = [];
        root.traverse(function (object) {
          if (object.geometry && geometries.indexOf(object.geometry) === -1) {
            geometries.push(object.geometry);
          }
          if (object.material) {
            var objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
            objectMaterials.forEach(function (material) {
              if (material && materials.indexOf(material) === -1) materials.push(material);
            });
          }
        });
        geometries.forEach(function (geometry) {
          if (geometry && typeof geometry.dispose === "function") geometry.dispose();
        });
        materials.forEach(function (material) {
          if (material && typeof material.dispose === "function") material.dispose();
        });
        vehicleStates.length = 0;
      }

      evaluateSafety(true);

      return {
        root: root,
        groups: { accessSurfaces: accessGroup, vehicles: vehicleGroup },
        vehiclesById: vehiclesById,
        validation: validation,
        renderedCounts: renderedCounts,
        update: update,
        dispatch: dispatch,
        returnToStations: returnToStations,
        reset: reset,
        getVehicleCount: function () { return vehicleStates.length; },
        getWheelCount: function () { return renderedCounts.wheels; },
        getState: function () { return globalState; },
        getVehicleStatus: getVehicleStatus,
        getFireTruckStatus: function () {
          var fire = getFireTruckState();
          return fire ? getVehicleStatus(fire.definition.id) : "Nicht verfügbar";
        },
        getFireTruckCommsPosition: getFireTruckCommsPosition,
        getManifest: function () { return manifest; },
        getSafetyStatus: function () { return copySafety(safety); },
        dispose: dispose
      };
    } catch (error) {
      console.error("MISSION BOS RESPONSE VEHICLE RENDERING ABORTED:", error);
      return createFailedResult("Response vehicle renderer returned a safe failed state.", null, options.plan);
    }
  }

  function createAccessSurfaces(plan, group, counts) {
    (plan.accessSurfaces || []).forEach(function (definition) {
      var rect = definition.renderRect;
      if (!rect) return;

      var surface = new THREE.Mesh(
        new THREE.PlaneGeometry(Number(rect.width), Number(rect.depth)),
        new THREE.MeshStandardMaterial({
          color: definition.color || "#343b43",
          roughness: 0.9
        })
      );
      surface.name = definition.id;
      surface.rotation.x = -Math.PI / 2;
      surface.position.set(Number(rect.x), 0.061, Number(rect.z));
      surface.receiveShadow = true;
      group.add(surface);

      var isVertical = Number(rect.depth) >= Number(rect.width);
      var marking = new THREE.Mesh(
        isVertical
          ? new THREE.PlaneGeometry(Math.min(0.11, Number(rect.width) * 0.12), Number(rect.depth) * 0.72)
          : new THREE.PlaneGeometry(Number(rect.width) * 0.72, Math.min(0.11, Number(rect.depth) * 0.12)),
        new THREE.MeshBasicMaterial({
          color: definition.markingColor || "#f0f3f5",
          transparent: true,
          opacity: 0.55
        })
      );
      marking.rotation.x = -Math.PI / 2;
      marking.position.set(Number(rect.x), 0.066, Number(rect.z));
      group.add(marking);

      counts.accessSurfaces += 1;
    });
  }

  function createSharedResources() {
    return {
      tireMaterial: new THREE.MeshStandardMaterial({ color: 0x171a1f, roughness: 0.9 }),
      rimMaterial: new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.38, metalness: 0.52 }),
      darkTrimMaterial: new THREE.MeshStandardMaterial({ color: 0x27313a, roughness: 0.58, metalness: 0.08 }),
      headlightMaterial: new THREE.MeshStandardMaterial({
        color: 0xfff7cf,
        emissive: 0xffd36b,
        emissiveIntensity: 0.9,
        roughness: 0.24
      }),
      tailLightMaterial: new THREE.MeshStandardMaterial({
        color: 0xc72e35,
        emissive: 0x7d1015,
        emissiveIntensity: 0.75,
        roughness: 0.3
      })
    };
  }

  function createResponseVehicleModel(definition, shared) {
    if (definition.kind === "fire-truck") {
      return createFireTruckModel(definition, shared);
    }
    return createPoliceCarModel(definition, shared);
  }

  function createFireTruckModel(definition, shared) {
    var root = new THREE.Group();
    var bodyLength = Number(definition.bodyLength);
    var bodyWidth = Number(definition.bodyWidth);
    var footprintWidth = Number(definition.footprintWidth);

    var bodyMaterial = new THREE.MeshStandardMaterial({
      color: definition.bodyColor,
      roughness: 0.46,
      metalness: 0.06
    });
    var cabinMaterial = new THREE.MeshStandardMaterial({
      color: definition.cabinColor,
      roughness: 0.44,
      metalness: 0.05
    });
    var glassMaterial = new THREE.MeshStandardMaterial({
      color: definition.glassColor,
      roughness: 0.18,
      transparent: true,
      opacity: 0.84
    });
    var ladderMaterial = new THREE.MeshStandardMaterial({
      color: definition.ladderColor,
      roughness: 0.45,
      metalness: 0.48
    });

    var lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth, 0.72, bodyLength),
      bodyMaterial
    );
    lowerBody.name = definition.id + "_BODY";
    lowerBody.position.y = 0.36;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    root.add(lowerBody);

    var equipmentBody = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth * 0.94, 0.78, bodyLength * 0.58),
      bodyMaterial
    );
    equipmentBody.name = definition.id + "_EQUIPMENT_BODY";
    equipmentBody.position.set(0, 1.03, -bodyLength * 0.17);
    equipmentBody.castShadow = true;
    root.add(equipmentBody);

    var cabin = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth * 0.96, 0.82, bodyLength * 0.31),
      cabinMaterial
    );
    cabin.name = definition.id + "_CABIN";
    cabin.position.set(0, 0.96, bodyLength * 0.32);
    cabin.castShadow = true;
    root.add(cabin);

    var windshield = new THREE.Mesh(
      new THREE.PlaneGeometry(bodyWidth * 0.78, 0.45),
      glassMaterial
    );
    windshield.name = definition.id + "_WINDSHIELD";
    windshield.position.set(0, 1.11, bodyLength / 2 + 0.012);
    root.add(windshield);

    var rearPanel = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth * 0.72, 0.34, 0.04),
      shared.darkTrimMaterial
    );
    rearPanel.name = definition.id + "_REAR_PANEL";
    rearPanel.position.set(0, 0.75, -bodyLength / 2 - 0.012);
    root.add(rearPanel);

    var ladderGroup = createRoofLadder(definition, ladderMaterial, bodyLength, bodyWidth);
    root.add(ladderGroup);

    var lightbar = createLightbar(definition, bodyWidth * 0.62, definition.lightColor);
    lightbar.group.position.set(0, 1.55, bodyLength * 0.31);
    root.add(lightbar.group);

    addFrontRearLights(root, definition, shared, bodyWidth, bodyLength, 0.53);
    var wheels = createWheels(root, definition, shared, bodyLength, bodyWidth, footprintWidth, 0.275);

    return {
      root: root,
      wheels: wheels.items,
      wheelRadius: wheels.radius,
      lightbarMaterials: lightbar.materials,
      counts: { lightbars: 1, ladders: 1 }
    };
  }

  function createPoliceCarModel(definition, shared) {
    var root = new THREE.Group();
    var bodyLength = Number(definition.bodyLength);
    var bodyWidth = Number(definition.bodyWidth);
    var footprintWidth = Number(definition.footprintWidth);

    var bodyMaterial = new THREE.MeshStandardMaterial({
      color: definition.bodyColor,
      roughness: 0.45,
      metalness: 0.08
    });
    var stripeMaterial = new THREE.MeshStandardMaterial({
      color: definition.stripeColor,
      roughness: 0.42,
      metalness: 0.06
    });
    var glassMaterial = new THREE.MeshStandardMaterial({
      color: definition.glassColor,
      roughness: 0.18,
      transparent: true,
      opacity: 0.84
    });

    var lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth, 0.48, bodyLength),
      bodyMaterial
    );
    lowerBody.name = definition.id + "_BODY";
    lowerBody.position.y = 0.28;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    root.add(lowerBody);

    var cabinLength = bodyLength * 0.48;
    var cabin = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth * 0.82, 0.48, cabinLength),
      bodyMaterial
    );
    cabin.name = definition.id + "_CABIN";
    cabin.position.set(0, 0.65, -bodyLength * 0.03);
    cabin.castShadow = true;
    root.add(cabin);

    [-1, 1].forEach(function (side) {
      var stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.17, bodyLength * 0.72),
        stripeMaterial
      );
      stripe.name = definition.id + "_POLICE_STRIPE_" + (side < 0 ? "L" : "R");
      stripe.position.set(side * (bodyWidth / 2 + 0.012), 0.42, 0);
      root.add(stripe);
    });

    var frontWindshield = new THREE.Mesh(
      new THREE.PlaneGeometry(bodyWidth * 0.68, 0.31),
      glassMaterial
    );
    frontWindshield.name = definition.id + "_WINDSHIELD";
    frontWindshield.position.set(0, 0.72, -bodyLength * 0.03 + cabinLength / 2 + 0.012);
    root.add(frontWindshield);

    var rearWindshield = new THREE.Mesh(
      new THREE.PlaneGeometry(bodyWidth * 0.68, 0.29),
      glassMaterial
    );
    rearWindshield.name = definition.id + "_REAR_WINDSHIELD";
    rearWindshield.position.set(0, 0.72, -bodyLength * 0.03 - cabinLength / 2 - 0.012);
    rearWindshield.rotation.y = Math.PI;
    root.add(rearWindshield);

    var lightbar = createLightbar(definition, bodyWidth * 0.58, definition.lightColor);
    lightbar.group.position.set(0, 0.96, -bodyLength * 0.05);
    root.add(lightbar.group);

    addFrontRearLights(root, definition, shared, bodyWidth, bodyLength, 0.36);
    var wheels = createWheels(root, definition, shared, bodyLength, bodyWidth, footprintWidth, 0.215);

    return {
      root: root,
      wheels: wheels.items,
      wheelRadius: wheels.radius,
      lightbarMaterials: lightbar.materials,
      counts: { lightbars: 1, ladders: 0 }
    };
  }

  function createLightbar(definition, width, lightColor) {
    var group = new THREE.Group();
    group.name = definition.id + "_LIGHTBAR";
    var materials = [];

    [-1, 1].forEach(function (side, index) {
      var material = new THREE.MeshStandardMaterial({
        color: lightColor,
        emissive: lightColor,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.16,
        roughness: 0.24
      });
      materials.push(material);

      var lens = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.46, 0.12, 0.24),
        material
      );
      lens.name = definition.id + "_LIGHTBAR_LENS_" + index;
      lens.position.x = side * width * 0.245;
      group.add(lens);
    });

    var base = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.055, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x303942, roughness: 0.55 })
    );
    base.position.y = -0.07;
    group.add(base);

    return { group: group, materials: materials };
  }

  function createRoofLadder(definition, material, bodyLength, bodyWidth) {
    var group = new THREE.Group();
    group.name = definition.id + "_ROOF_LADDER";
    group.position.set(0, 1.52, -bodyLength * 0.16);

    var railX = bodyWidth * 0.22;
    [-1, 1].forEach(function (side) {
      var rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.055, bodyLength * 0.52),
        material
      );
      rail.position.x = side * railX;
      group.add(rail);
    });

    for (var i = -3; i <= 3; i += 1) {
      var rung = new THREE.Mesh(
        new THREE.BoxGeometry(railX * 2, 0.045, 0.055),
        material
      );
      rung.position.z = i * bodyLength * 0.072;
      group.add(rung);
    }

    return group;
  }

  function addFrontRearLights(root, definition, shared, bodyWidth, bodyLength, y) {
    [-1, 1].forEach(function (side) {
      var headlight = new THREE.Mesh(
        new THREE.BoxGeometry(bodyWidth * 0.18, 0.12, 0.045),
        shared.headlightMaterial
      );
      headlight.name = definition.id + "_HEADLIGHT_" + (side < 0 ? "L" : "R");
      headlight.position.set(side * bodyWidth * 0.3, y, bodyLength / 2 + 0.012);
      root.add(headlight);

      var tailLight = new THREE.Mesh(
        new THREE.BoxGeometry(bodyWidth * 0.18, 0.12, 0.045),
        shared.tailLightMaterial
      );
      tailLight.name = definition.id + "_TAILLIGHT_" + (side < 0 ? "L" : "R");
      tailLight.position.set(side * bodyWidth * 0.3, y, -bodyLength / 2 - 0.012);
      root.add(tailLight);
    });
  }

  function createWheels(root, definition, shared, bodyLength, bodyWidth, footprintWidth, requestedRadius) {
    var wheelRadius = requestedRadius;
    var availableMargin = Math.max(0.08, footprintWidth - bodyWidth);
    var wheelThickness = Math.min(0.14, Math.max(0.09, availableMargin * 0.56));
    var wheelCenterX = footprintWidth / 2 - wheelThickness / 2;
    var axleZ = bodyLength / 2 - wheelRadius - 0.12;
    var wheels = [];

    [-1, 1].forEach(function (side) {
      [-1, 1].forEach(function (axle) {
        var holder = new THREE.Group();
        holder.name = definition.id + "_WHEEL_" + (side < 0 ? "L" : "R") + (axle < 0 ? "R" : "F");
        holder.position.set(side * wheelCenterX, -0.15, axle * axleZ);

        var tire = new THREE.Mesh(
          new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelThickness, 18),
          shared.tireMaterial
        );
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        holder.add(tire);

        var rim = new THREE.Mesh(
          new THREE.CylinderGeometry(wheelRadius * 0.46, wheelRadius * 0.46, wheelThickness + 0.008, 14),
          shared.rimMaterial
        );
        rim.rotation.z = Math.PI / 2;
        holder.add(rim);

        root.add(holder);
        wheels.push(holder);
      });
    });

    return { items: wheels, radius: wheelRadius };
  }

  function createManifest(rendered, expected) {
    var passed =
      rendered.accessSurfaces === Number(expected.accessSurfaces || 0) &&
      rendered.responseVehicles === Number(expected.vehicles || 0) &&
      rendered.fireTrucks === Number(expected.fireTrucks || 0) &&
      rendered.policeCars === Number(expected.policeCars || 0) &&
      rendered.wheels === Number(expected.wheels || 0) &&
      rendered.lightbars === Number(expected.lightbars || 0) &&
      rendered.ladders === Number(expected.ladders || 0);

    var lines = [
      "MISSION BOS RESPONSE VEHICLE RENDER MANIFEST",
      "Rendered access surfaces: " + rendered.accessSurfaces + " / " + Number(expected.accessSurfaces || 0),
      "Rendered response vehicles: " + rendered.responseVehicles + " / " + Number(expected.vehicles || 0),
      "Rendered fire trucks: " + rendered.fireTrucks + " / " + Number(expected.fireTrucks || 0),
      "Rendered police cars: " + rendered.policeCars + " / " + Number(expected.policeCars || 0),
      "Rendered wheels: " + rendered.wheels + " / " + Number(expected.wheels || 0),
      "Rendered lightbars: " + rendered.lightbars + " / " + Number(expected.lightbars || 0),
      "Rendered ladders: " + rendered.ladders + " / " + Number(expected.ladders || 0),
      "RENDER MANIFEST: " + (passed ? "PASSED" : "FAILED")
    ];

    return {
      title: lines[0],
      status: passed ? "PASSED" : "FAILED",
      lines: lines,
      renderedCounts: rendered,
      expectedCounts: expected
    };
  }

  function logManifest(manifest) {
    var method = manifest.status === "PASSED" ? "log" : "error";
    console.group(manifest.title);
    manifest.lines.slice(1).forEach(function (line) {
      console[method](line);
    });
    console.groupEnd();
  }

  function logSafety(safety, failed) {
    var method = failed ? "error" : "log";
    console.group(safety.title);
    console[method]("Response / response collisions: " + safety.responseResponseCollisions);
    console[method]("Response / civilian vehicle collisions: " + safety.responseCivilianVehicleCollisions);
    console[method]("Response / pedestrian collisions: " + safety.responsePedestrianCollisions);
    console[method]("STATUS: " + safety.status);
    safety.collisions.forEach(function (collision) {
      console.error("Response vehicle safety conflict", collision);
    });
    console.groupEnd();
  }

  function copySafety(safety) {
    return {
      title: safety.title,
      responseResponseCollisions: safety.responseResponseCollisions,
      responseCivilianVehicleCollisions: safety.responseCivilianVehicleCollisions,
      responsePedestrianCollisions: safety.responsePedestrianCollisions,
      status: safety.status,
      collisions: safety.collisions.slice(),
      halted: safety.halted,
      message: safety.message || ""
    };
  }

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function findById(items, id) {
    for (var i = 0; i < (items || []).length; i += 1) {
      if (items[i].id === id) return items[i];
    }
    return null;
  }

  function normalizeAngle(angle) {
    var value = Number(angle) || 0;
    while (value > Math.PI) value -= Math.PI * 2;
    while (value < -Math.PI) value += Math.PI * 2;
    return value;
  }

  function shortestAngleDifference(from, to) {
    return normalizeAngle(to - from);
  }

  function lerpAngle(from, to, amount) {
    return normalizeAngle(from + shortestAngleDifference(from, to) * Math.max(0, Math.min(1, amount)));
  }

  window.MissionBosResponseVehicleRenderer = {
    create: create,
    STATES: STATES
  };
})();
