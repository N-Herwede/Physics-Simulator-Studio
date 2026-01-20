(() => {
  const lab = window.PhysicsLab;
  if (!lab) {
    return;
  }
  const { registerCategory, registerExperiment, createScenarioInstance, utils } = lab;
  const { vec, add, sub, scale, dot, length, normalize, clamp, toRadians, makeView, drawArrow, drawForceArrow, drawSpring, drawGrid, massToRadius, resolveElasticCollision, EARTH_G } = utils;


  const springScenario = {
    key: "spring",
    label: "Mass + Spring (Hooke)",
    params: {
      mass: 2,
      k: 20,
      damping: 0.6,
      restLength: 2,
    },
    controls: [
      { key: "mass", label: "Mass", min: 0.5, max: 5, step: 0.1, unit: "kg" },
      { key: "k", label: "Spring k", min: 5, max: 40, step: 1, unit: "N/m" },
      { key: "damping", label: "Damping", min: 0, max: 2, step: 0.05, unit: "N*s/m" },
      { key: "restLength", label: "Rest length", min: 1, max: 3, step: 0.1, unit: "m" },
    ],
    state: {
      x: 2.6,
      v: 0,
      a: 0,
      springForce: 0,
      dragging: false,
    },
    reset() {
      this.state.x = this.params.restLength + 0.6;
      this.state.v = 0;
      this.state.a = 0;
      this.state.springForce = 0;
      this.state.dragging = false;
    },
    update(dt) {
      if (this.state.dragging) {
        this.state.a = 0;
        return;
      }
      const displacement = this.state.x - this.params.restLength;
      const springForce = -this.params.k * displacement;
      const dampingForce = -this.params.damping * this.state.v;
      const force = springForce + dampingForce;
      const a = force / this.params.mass;
      this.state.v += a * dt;
      this.state.x += this.state.v * dt;
      this.state.a = a;
      this.state.springForce = springForce;
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.25, dims.y + dims.height * 0.6, 80);
      const anchor = { x: 0, y: 0 };
      const rest = { x: this.params.restLength, y: 0 };
      const massPos = { x: this.state.x, y: 0 };

      drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

      ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
      ctx2d.lineWidth = 2;
      const axisStart = view.toScreen({ x: -0.2, y: 0 });
      const axisEnd = view.toScreen({ x: 4.6, y: 0 });
      ctx2d.beginPath();
      ctx2d.moveTo(axisStart.x, axisStart.y);
      ctx2d.lineTo(axisEnd.x, axisEnd.y);
      ctx2d.stroke();

      const anchorScreen = view.toScreen(anchor);
      const massScreen = view.toScreen(massPos);
      drawSpring(ctx2d, anchorScreen, massScreen, 7, 8);

      const restScreen = view.toScreen(rest);
      ctx2d.strokeStyle = "rgba(196, 113, 76, 0.6)";
      ctx2d.beginPath();
      ctx2d.moveTo(restScreen.x, restScreen.y - 14);
      ctx2d.lineTo(restScreen.x, restScreen.y + 14);
      ctx2d.stroke();

      ctx2d.fillStyle = "#1f4e5f";
      ctx2d.beginPath();
      ctx2d.arc(anchorScreen.x, anchorScreen.y, 6, 0, Math.PI * 2);
      ctx2d.fill();

      ctx2d.fillStyle = "#c4714c";
      ctx2d.beginPath();
      ctx2d.arc(massScreen.x, massScreen.y, 14, 0, Math.PI * 2);
      ctx2d.fill();

      drawForceArrow(view, massPos, { x: this.state.springForce, y: 0 }, "#1f4e5f", 0.04, 80);
      return view;
    },
    getData() {
      return [
        { label: "Position x", value: this.state.x, unit: "m" },
        { label: "Velocity x", value: this.state.v, unit: "m/s" },
        { label: "Acceleration x", value: this.state.a, unit: "m/s^2" },
        { label: "Spring force", value: this.state.springForce, unit: "N" },
        { label: "Mass", value: this.params.mass, unit: "kg" },
      ];
    },
    onPointerDown(info) {
      const massPos = { x: this.state.x, y: 0 };
      if (length(sub(info.world, massPos)) < 0.25) {
        this.state.dragging = true;
      }
    },
    onPointerMove(info) {
      if (this.state.dragging) {
        this.state.x = clamp(info.world.x, 0.3, 4.2);
        this.state.v = 0;
      }
    },
    onPointerUp() {
      this.state.dragging = false;
    },
  };
  const projectileScenario = {
    key: "projectile",
    label: "Projectile + Drag",
    params: {
      mass: 1,
      gravity: EARTH_G,
      drag: 0.12,
      restitution: 0.65,
      launchScale: 3,
      wallEnabled: true,
      obstacleEnabled: true,
    },
    controls: [
      { key: "mass", label: "Mass", min: 0.5, max: 4, step: 0.1, unit: "kg" },
      { key: "gravity", label: "Gravity", min: 1, max: 15, step: 0.1, unit: "m/s^2" },
      { key: "drag", label: "Air drag", min: 0, max: 0.4, step: 0.01, unit: "N*s^2/m^2" },
      { key: "restitution", label: "Restitution", min: 0, max: 0.9, step: 0.05, unit: "" },
      { key: "launchScale", label: "Launch scale", min: 1, max: 6, step: 0.1, unit: "m/s per m" },
      { key: "wallEnabled", label: "Wall", type: "toggle", onLabel: "On", offLabel: "Off" },
      { key: "obstacleEnabled", label: "Obstacle", type: "toggle", onLabel: "On", offLabel: "Off" },
    ],
    state: {
      pos: vec(1, 1),
      vel: vec(6.5, 7),
      acc: vec(0, 0),
      dragForce: vec(0, 0),
      trail: [],
      aiming: false,
      aimStart: null,
      aimCurrent: null,
      wallX: 7.2,
      wallHeight: 4,
      obstacle: { x: 5.6, y: 1.6, w: 1.6, h: 1 },
      draggingObstacle: false,
      draggingWall: false,
      dragOffset: vec(0, 0),
    },
    reset() {
      this.state.pos = vec(1, 1);
      this.state.vel = vec(6.5, 7);
      this.state.acc = vec(0, 0);
      this.state.dragForce = vec(0, 0);
      this.state.trail = [];
      this.state.aiming = false;
      this.state.aimStart = null;
      this.state.aimCurrent = null;
      this.state.wallX = 7.2;
      this.state.wallHeight = 4;
      this.state.obstacle = { x: 5.6, y: 1.6, w: 1.6, h: 1 };
      this.state.draggingObstacle = false;
      this.state.draggingWall = false;
      this.state.dragOffset = vec(0, 0);
    },
    update(dt) {
      if (this.state.aiming || this.state.draggingObstacle || this.state.draggingWall) {
        this.state.acc = vec(0, 0);
        return;
      }
      const ballRadius = 0.2;
      const prevPos = vec(this.state.pos.x, this.state.pos.y);
      const speed = length(this.state.vel);
      const dragMag = this.params.drag * speed * speed;
      const drag = speed > 0 ? scale(this.state.vel, -dragMag / speed) : vec(0, 0);
      const gravity = vec(0, -this.params.mass * this.params.gravity);
      const netForce = add(gravity, drag);
      const acc = scale(netForce, 1 / this.params.mass);

      this.state.vel.x += acc.x * dt;
      this.state.vel.y += acc.y * dt;
      this.state.pos.x += this.state.vel.x * dt;
      this.state.pos.y += this.state.vel.y * dt;
      this.state.acc = acc;
      this.state.dragForce = drag;

      if (this.params.wallEnabled) {
        const wallX = this.state.wallX;
        const wallTop = this.state.wallHeight;
        if (this.state.pos.y >= 0 && this.state.pos.y <= wallTop) {
          const crossedFromLeft =
            prevPos.x + ballRadius <= wallX && this.state.pos.x + ballRadius > wallX;
          const crossedFromRight =
            prevPos.x - ballRadius >= wallX && this.state.pos.x - ballRadius < wallX;
          if (crossedFromLeft) {
            this.state.pos.x = wallX - ballRadius;
            if (this.state.vel.x > 0) {
              this.state.vel.x = -this.state.vel.x * this.params.restitution;
            }
          } else if (crossedFromRight) {
            this.state.pos.x = wallX + ballRadius;
            if (this.state.vel.x < 0) {
              this.state.vel.x = -this.state.vel.x * this.params.restitution;
            }
          } else if (
            this.state.pos.x + ballRadius > wallX &&
            this.state.pos.x - ballRadius < wallX
          ) {
            const wasLeft = prevPos.x <= wallX;
            this.state.pos.x = wasLeft ? wallX - ballRadius : wallX + ballRadius;
            if (wasLeft && this.state.vel.x > 0) {
              this.state.vel.x = -this.state.vel.x * this.params.restitution;
            } else if (!wasLeft && this.state.vel.x < 0) {
              this.state.vel.x = -this.state.vel.x * this.params.restitution;
            }
          }
        }
      }

      if (this.params.obstacleEnabled) {
        const obstacle = this.state.obstacle;
        const halfW = obstacle.w / 2;
        const halfH = obstacle.h / 2;
        const dx = this.state.pos.x - obstacle.x;
        const dy = this.state.pos.y - obstacle.y;
        const overlapX = halfW + ballRadius - Math.abs(dx);
        const overlapY = halfH + ballRadius - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) {
            this.state.pos.x += Math.sign(dx) * overlapX;
            this.state.vel.x = -this.state.vel.x * this.params.restitution;
          } else {
            this.state.pos.y += Math.sign(dy) * overlapY;
            this.state.vel.y = -this.state.vel.y * this.params.restitution;
          }
        }
      }

      if (this.state.pos.y < ballRadius) {
        this.state.pos.y = ballRadius;
        if (this.state.vel.y < 0) {
          this.state.vel.y = -this.state.vel.y * this.params.restitution;
          this.state.vel.x *= 0.85;
        }
      }

      this.state.trail.push({ x: this.state.pos.x, y: this.state.pos.y });
      if (this.state.trail.length > 140) {
        this.state.trail.shift();
      }
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.1, dims.y + dims.height * 0.85, 60);
      drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.05)");

      if (this.params.wallEnabled) {
        const wallTop = view.toScreen({ x: this.state.wallX, y: this.state.wallHeight });
        const wallBottom = view.toScreen({ x: this.state.wallX, y: 0 });
        ctx2d.strokeStyle = "rgba(31, 78, 95, 0.5)";
        ctx2d.lineWidth = 4;
        ctx2d.beginPath();
        ctx2d.moveTo(wallBottom.x, wallBottom.y);
        ctx2d.lineTo(wallTop.x, wallTop.y);
        ctx2d.stroke();
      }

      if (this.params.obstacleEnabled) {
        const obstacle = this.state.obstacle;
        const center = view.toScreen({ x: obstacle.x, y: obstacle.y });
        const widthPx = obstacle.w * view.scale;
        const heightPx = obstacle.h * view.scale;
        ctx2d.fillStyle = "rgba(90, 143, 123, 0.18)";
        ctx2d.strokeStyle = "rgba(90, 143, 123, 0.45)";
        ctx2d.lineWidth = 2;
        ctx2d.fillRect(center.x - widthPx / 2, center.y - heightPx / 2, widthPx, heightPx);
        ctx2d.strokeRect(center.x - widthPx / 2, center.y - heightPx / 2, widthPx, heightPx);
      }

      const groundStart = view.toScreen({ x: -1, y: 0 });
      const groundEnd = view.toScreen({ x: 12, y: 0 });
      ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      ctx2d.moveTo(groundStart.x, groundStart.y);
      ctx2d.lineTo(groundEnd.x, groundEnd.y);
      ctx2d.stroke();

      if (this.state.trail.length > 1) {
        ctx2d.strokeStyle = "rgba(31, 78, 95, 0.35)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        this.state.trail.forEach((point, index) => {
          const p = view.toScreen(point);
          if (index === 0) {
            ctx2d.moveTo(p.x, p.y);
          } else {
            ctx2d.lineTo(p.x, p.y);
          }
        });
        ctx2d.stroke();
      }

      const posScreen = view.toScreen(this.state.pos);
      const ballRadius = 0.2;
      ctx2d.fillStyle = "#c4714c";
      ctx2d.beginPath();
      ctx2d.arc(posScreen.x, posScreen.y, ballRadius * view.scale, 0, Math.PI * 2);
      ctx2d.fill();

      const gravityForce = vec(0, -this.params.mass * this.params.gravity);
      drawForceArrow(view, this.state.pos, gravityForce, "#1f4e5f", 0.03, 70);
      drawForceArrow(view, this.state.pos, this.state.dragForce, "#c4714c", 0.03, 70);

      if (this.state.aiming && this.state.aimCurrent) {
        const start = view.toScreen(this.state.pos);
        const end = view.toScreen(this.state.aimCurrent);
        drawArrow(ctx2d, start, sub(end, start), "#5a8f7b");
      }
      return view;
    },
    getData() {
      return [
        { label: "Position x", value: this.state.pos.x, unit: "m" },
        { label: "Height", value: this.state.pos.y, unit: "m" },
        { label: "Speed", value: length(this.state.vel), unit: "m/s" },
        { label: "Acceleration", value: length(this.state.acc), unit: "m/s^2" },
        { label: "Drag force", value: length(this.state.dragForce), unit: "N" },
        { label: "Mass", value: this.params.mass, unit: "kg" },
      ];
    },
    onPointerDown(info) {
      const ballRadius = 0.2;
      if (length(sub(info.world, this.state.pos)) < ballRadius + 0.12) {
        this.state.aiming = true;
        this.state.aimStart = { ...this.state.pos };
        this.state.aimCurrent = info.world;
        return;
      }

      if (this.params.obstacleEnabled) {
        const obstacle = this.state.obstacle;
        const halfW = obstacle.w / 2;
        const halfH = obstacle.h / 2;
        if (
          Math.abs(info.world.x - obstacle.x) <= halfW &&
          Math.abs(info.world.y - obstacle.y) <= halfH
        ) {
          this.state.draggingObstacle = true;
          this.state.dragOffset = sub(info.world, obstacle);
          return;
        }
      }

      if (this.params.wallEnabled) {
        const wallGrab = Math.abs(info.world.x - this.state.wallX);
        if (wallGrab < 0.18 && info.world.y >= 0 && info.world.y <= this.state.wallHeight) {
          this.state.draggingWall = true;
          this.state.dragOffset = vec(info.world.x - this.state.wallX, 0);
        }
      }
    },
    onPointerMove(info) {
      if (this.state.aiming) {
        this.state.aimCurrent = info.world;
        return;
      }
      if (this.state.draggingObstacle) {
        const obstacle = this.state.obstacle;
        const halfW = obstacle.w / 2;
        const halfH = obstacle.h / 2;
        obstacle.x = clamp(info.world.x - this.state.dragOffset.x, 1 + halfW, 11 - halfW);
        obstacle.y = clamp(info.world.y - this.state.dragOffset.y, halfH, 5.5);
        return;
      }
      if (this.state.draggingWall) {
        this.state.wallX = clamp(info.world.x - this.state.dragOffset.x, 2, 11);
      }
    },
    onPointerUp() {
      if (this.state.aiming && this.state.aimCurrent) {
        const launchVec = sub(this.state.aimCurrent, this.state.aimStart);
        this.state.vel = scale(launchVec, this.params.launchScale);
        this.state.trail = [];
      }
      this.state.aiming = false;
      this.state.draggingObstacle = false;
      this.state.draggingWall = false;
    },
  };
  const chargeScenario = {
    key: "charges",
    label: "Electric Charges",
    params: {
      mass: 1.5,
      charge1: 5,
      charge2: -5,
      damping: 0.2,
    },
    controls: [
      { key: "mass", label: "Mass", min: 0.5, max: 4, step: 0.1, unit: "kg" },
      { key: "charge1", label: "Charge A", min: -10, max: 10, step: 0.5, unit: "uC" },
      { key: "charge2", label: "Charge B", min: -10, max: 10, step: 0.5, unit: "uC" },
      { key: "damping", label: "Damping", min: 0, max: 1, step: 0.05, unit: "N*s/m" },
    ],
    state: {
      pos: vec(1.6, 0),
      vel: vec(0, 0),
      acc: vec(0, 0),
      force: vec(0, 0),
      dragging: false,
    },
    reset() {
      this.state.pos = vec(1.6, 0);
      this.state.vel = vec(0, 0);
      this.state.acc = vec(0, 0);
      this.state.force = vec(0, 0);
      this.state.dragging = false;
    },
    update(dt) {
      if (this.state.dragging) {
        this.state.acc = vec(0, 0);
        return;
      }
      const k = 8.9875517923e9;
      const q1 = this.params.charge1 * 1e-6;
      const q2 = this.params.charge2 * 1e-6;
      const fixed = vec(0, 0);
      const rVec = sub(this.state.pos, fixed);
      const dist = Math.max(length(rVec), 0.25);
      const forceMag = (k * q1 * q2) / (dist * dist);
      let force = scale(normalize(rVec), forceMag);
      force = add(force, scale(this.state.vel, -this.params.damping));

      const acc = scale(force, 1 / this.params.mass);
      this.state.vel.x += acc.x * dt;
      this.state.vel.y += acc.y * dt;
      this.state.pos.x += this.state.vel.x * dt;
      this.state.pos.y += this.state.vel.y * dt;
      this.state.acc = acc;
      this.state.force = force;
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.55, dims.y + dims.height * 0.55, 120);
      drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

      const fixed = vec(0, 0);
      const fixedScreen = view.toScreen(fixed);
      const movingScreen = view.toScreen(this.state.pos);

      const drawCharge = (pos, charge) => {
        const color = charge >= 0 ? "#c74f3f" : "#2e6fb3";
        ctx2d.fillStyle = color;
        ctx2d.beginPath();
        ctx2d.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = "#fff";
        ctx2d.font = "bold 14px Trebuchet MS";
        ctx2d.textAlign = "center";
        ctx2d.textBaseline = "middle";
        ctx2d.fillText(charge >= 0 ? "+" : "-", pos.x, pos.y);
      };

      drawCharge(fixedScreen, this.params.charge1);
      drawCharge(movingScreen, this.params.charge2);

      drawForceArrow(view, this.state.pos, this.state.force, "#1f4e5f", 2, 80);
      return view;
    },
    getData() {
      return [
        { label: "Position x", value: this.state.pos.x, unit: "m" },
        { label: "Position y", value: this.state.pos.y, unit: "m" },
        { label: "Speed", value: length(this.state.vel), unit: "m/s" },
        { label: "Acceleration", value: length(this.state.acc), unit: "m/s^2" },
        { label: "Coulomb force", value: length(this.state.force), unit: "N" },
        { label: "Mass", value: this.params.mass, unit: "kg" },
      ];
    },
    onPointerDown(info) {
      if (length(sub(info.world, this.state.pos)) < 0.25) {
        this.state.dragging = true;
      }
    },
    onPointerMove(info) {
      if (this.state.dragging) {
        this.state.pos = info.world;
        this.state.vel = vec(0, 0);
      }
    },
    onPointerUp() {
      this.state.dragging = false;
    },
  };
  const gravityScenario = {
    key: "gravity",
    label: "Two-Body Gravity",
    params: {
      mass1: 5e10,
      mass2: 4e10,
      speedFactor: 1,
    },
    controls: [
      { key: "mass1", label: "Mass 1", min: 1e10, max: 1e11, step: 1e9, unit: "kg" },
      { key: "mass2", label: "Mass 2", min: 1e10, max: 1e11, step: 1e9, unit: "kg" },
      { key: "speedFactor", label: "Speed factor", min: 0.4, max: 1.6, step: 0.05, unit: "x" },
    ],
    state: {
      pos1: vec(-2, 0),
      pos2: vec(2, 0),
      vel1: vec(0, 0),
      vel2: vec(0, 0),
      force: vec(0, 0),
      trail1: [],
      trail2: [],
    },
    reset() {
      const separation = 4;
      const m1 = this.params.mass1;
      const m2 = this.params.mass2;
      const total = m1 + m2;
      const r1 = (separation * m2) / total;
      const r2 = (separation * m1) / total;
      this.state.pos1 = vec(-r2, 0);
      this.state.pos2 = vec(r1, 0);
      const G = 6.674e-11;
      const omega = Math.sqrt((G * total) / Math.pow(separation, 3));
      const v1 = omega * r1 * this.params.speedFactor;
      const v2 = omega * r2 * this.params.speedFactor;
      this.state.vel1 = vec(0, v1);
      this.state.vel2 = vec(0, -v2);
      this.state.trail1 = [];
      this.state.trail2 = [];
    },
    update(dt) {
      const G = 6.674e-11;
      const rVec = sub(this.state.pos2, this.state.pos1);
      const dist = Math.max(length(rVec), 0.3);
      const forceMag = (G * this.params.mass1 * this.params.mass2) / (dist * dist);
      const force = scale(normalize(rVec), forceMag);
      const acc1 = scale(force, 1 / this.params.mass1);
      const acc2 = scale(force, -1 / this.params.mass2);

      this.state.vel1.x += acc1.x * dt;
      this.state.vel1.y += acc1.y * dt;
      this.state.vel2.x += acc2.x * dt;
      this.state.vel2.y += acc2.y * dt;
      this.state.pos1.x += this.state.vel1.x * dt;
      this.state.pos1.y += this.state.vel1.y * dt;
      this.state.pos2.x += this.state.vel2.x * dt;
      this.state.pos2.y += this.state.vel2.y * dt;
      this.state.force = force;

      const r1 = massToRadius(this.params.mass1);
      const r2 = massToRadius(this.params.mass2);
      if (dist < r1 + r2) {
        resolveElasticCollision(
          this.state.pos1,
          this.state.vel1,
          this.params.mass1,
          this.state.pos2,
          this.state.vel2,
          this.params.mass2,
          0.85
        );
        const overlap = r1 + r2 - dist;
        if (overlap > 0) {
          const correction = scale(normalize(rVec), overlap / 2);
          this.state.pos1.x -= correction.x;
          this.state.pos1.y -= correction.y;
          this.state.pos2.x += correction.x;
          this.state.pos2.y += correction.y;
        }
      }

      this.state.trail1.push({ x: this.state.pos1.x, y: this.state.pos1.y });
      this.state.trail2.push({ x: this.state.pos2.x, y: this.state.pos2.y });
      if (this.state.trail1.length > 180) {
        this.state.trail1.shift();
        this.state.trail2.shift();
      }
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.5, dims.y + dims.height * 0.55, 90);
      drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

      const drawTrail = (trail, color) => {
        if (trail.length < 2) return;
        ctx2d.strokeStyle = color;
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        trail.forEach((point, index) => {
          const p = view.toScreen(point);
          if (index === 0) {
            ctx2d.moveTo(p.x, p.y);
          } else {
            ctx2d.lineTo(p.x, p.y);
          }
        });
        ctx2d.stroke();
      };

      drawTrail(this.state.trail1, "rgba(31, 78, 95, 0.35)");
      drawTrail(this.state.trail2, "rgba(196, 113, 76, 0.35)");

      const r1 = massToRadius(this.params.mass1);
      const r2 = massToRadius(this.params.mass2);
      const p1 = view.toScreen(this.state.pos1);
      const p2 = view.toScreen(this.state.pos2);
      ctx2d.fillStyle = "#1f4e5f";
      ctx2d.beginPath();
      ctx2d.arc(p1.x, p1.y, r1 * view.scale, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.fillStyle = "#c4714c";
      ctx2d.beginPath();
      ctx2d.arc(p2.x, p2.y, r2 * view.scale, 0, Math.PI * 2);
      ctx2d.fill();

      drawForceArrow(view, this.state.pos1, this.state.force, "#1f4e5f", 0.000000002, 80);
      return view;
    },
    getData() {
      const forceMag = length(this.state.force);
      return [
        { label: "Separation", value: length(sub(this.state.pos2, this.state.pos1)), unit: "m" },
        { label: "Speed 1", value: length(this.state.vel1), unit: "m/s" },
        { label: "Speed 2", value: length(this.state.vel2), unit: "m/s" },
        { label: "Accel 1", value: forceMag / this.params.mass1, unit: "m/s^2" },
        { label: "Gravity force", value: forceMag, unit: "N" },
        { label: "Mass 1", value: this.params.mass1, unit: "kg" },
        { label: "Mass 2", value: this.params.mass2, unit: "kg" },
      ];
    },
    onParamChange(key) {
      if (key === "mass1" || key === "mass2" || key === "speedFactor") {
        this.reset();
      }
    },
  };
  const inclineScenario = {
    key: "incline",
    label: "Inclined Plane",
    params: {
      mass: 1.5,
      gravity: EARTH_G,
      angle: 25,
      friction: 0.3,
    },
    controls: [
      { key: "mass", label: "Mass", min: 0.5, max: 4, step: 0.1, unit: "kg" },
      { key: "gravity", label: "Gravity", min: 1, max: 15, step: 0.1, unit: "m/s^2" },
      { key: "angle", label: "Angle", min: 10, max: 40, step: 1, unit: "deg" },
      { key: "friction", label: "Friction", min: 0, max: 0.8, step: 0.05, unit: "" },
    ],
    state: {
      s: 4,
      v: 0,
      a: 0,
      frictionForce: 0,
      normalForce: 0,
      dragging: false,
    },
    reset() {
      this.state.s = 4;
      this.state.v = 0;
      this.state.a = 0;
      this.state.frictionForce = 0;
      this.state.normalForce = 0;
      this.state.dragging = false;
    },
    update(dt) {
      if (this.state.dragging) {
        this.state.a = 0;
        return;
      }
      const theta = toRadians(this.params.angle);
      const normal = this.params.mass * this.params.gravity * Math.cos(theta);
      const downhillForce = -this.params.mass * this.params.gravity * Math.sin(theta);
      let frictionForce = 0;
      let netForce = 0;

      if (Math.abs(this.state.v) < 0.02 && Math.abs(downhillForce) <= this.params.friction * normal) {
        frictionForce = -downhillForce;
        netForce = 0;
        this.state.v = 0;
      } else {
        const direction = this.state.v !== 0 ? -Math.sign(this.state.v) : -Math.sign(downhillForce);
        frictionForce = direction * this.params.friction * normal;
        netForce = downhillForce + frictionForce;
        this.state.v += (netForce / this.params.mass) * dt;
        this.state.s += this.state.v * dt;
      }

      const slopeLength = 6;
      if (this.state.s < 0) {
        this.state.s = 0;
        this.state.v = 0;
      }
      if (this.state.s > slopeLength) {
        this.state.s = slopeLength;
        this.state.v = 0;
      }

      this.state.a = netForce / this.params.mass;
      this.state.frictionForce = frictionForce;
      this.state.normalForce = normal;
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.2, dims.y + dims.height * 0.8, 70);
      drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

      const theta = toRadians(this.params.angle);
      const slopeLength = 6;
      const base = vec(0, 0);
      const top = vec(Math.cos(theta) * slopeLength, Math.sin(theta) * slopeLength);
      const baseScreen = view.toScreen(base);
      const topScreen = view.toScreen(top);
      ctx2d.strokeStyle = "rgba(31, 44, 51, 0.45)";
      ctx2d.lineWidth = 3;
      ctx2d.beginPath();
      ctx2d.moveTo(baseScreen.x, baseScreen.y);
      ctx2d.lineTo(topScreen.x, topScreen.y);
      ctx2d.stroke();

      const pos = vec(Math.cos(theta) * this.state.s, Math.sin(theta) * this.state.s);
      const posScreen = view.toScreen(pos);
      ctx2d.save();
      ctx2d.translate(posScreen.x, posScreen.y);
      ctx2d.rotate(-theta);
      ctx2d.fillStyle = "#c4714c";
      ctx2d.fillRect(-18, -10, 36, 20);
      ctx2d.restore();

      const gravityForce = vec(0, -this.params.mass * this.params.gravity);
      const normalDir = vec(-Math.sin(theta), Math.cos(theta));
      const frictionDir = vec(Math.cos(theta), Math.sin(theta));
      drawForceArrow(view, pos, gravityForce, "#1f4e5f", 0.03, 80);
      drawForceArrow(view, pos, scale(normalDir, this.state.normalForce), "#5a8f7b", 0.03, 80);
      drawForceArrow(view, pos, scale(frictionDir, this.state.frictionForce), "#c4714c", 0.03, 80);
      return view;
    },
    getData() {
      return [
        { label: "Position", value: this.state.s, unit: "m along slope" },
        { label: "Velocity", value: this.state.v, unit: "m/s" },
        { label: "Acceleration", value: this.state.a, unit: "m/s^2" },
        { label: "Friction force", value: this.state.frictionForce, unit: "N" },
        { label: "Normal force", value: this.state.normalForce, unit: "N" },
        { label: "Mass", value: this.params.mass, unit: "kg" },
      ];
    },
    onPointerDown(info) {
      const theta = toRadians(this.params.angle);
      const dir = vec(Math.cos(theta), Math.sin(theta));
      const blockPos = vec(dir.x * this.state.s, dir.y * this.state.s);
      if (length(sub(info.world, blockPos)) < 0.3) {
        this.state.dragging = true;
      }
    },
    onPointerMove(info) {
      if (!this.state.dragging) return;
      const theta = toRadians(this.params.angle);
      const dir = vec(Math.cos(theta), Math.sin(theta));
      const s = dot(info.world, dir);
      this.state.s = clamp(s, 0, 6);
      this.state.v = 0;
    },
    onPointerUp() {
      this.state.dragging = false;
    },
  };
  const bridgeScenario = {
    key: "bridge",
    label: "Spring Bridge",
    params: {
      mass: 0.8,
      stiffness: 80,
      damping: 1.2,
      load: 20,
    },
    controls: [
      { key: "mass", label: "Node mass", min: 0.4, max: 2, step: 0.1, unit: "kg" },
      { key: "stiffness", label: "Stiffness", min: 30, max: 140, step: 2, unit: "N/m" },
      { key: "damping", label: "Damping", min: 0, max: 3, step: 0.1, unit: "N*s/m" },
      { key: "load", label: "Center load", min: 0, max: 60, step: 1, unit: "N" },
    ],
    state: {
      nodes: [],
      vels: [],
      forces: [],
      rest: [],
      dragIndex: null,
      maxSpring: 0,
    },
    reset() {
      const count = 9;
      const span = 6;
      const startX = -span / 2;
      const step = span / (count - 1);
      this.state.nodes = [];
      this.state.vels = [];
      this.state.forces = [];
      this.state.rest = [];
      for (let i = 0; i < count; i += 1) {
        this.state.nodes.push(vec(startX + i * step, 1));
        this.state.vels.push(vec(0, 0));
        this.state.forces.push(vec(0, 0));
        if (i > 0) {
          const prev = this.state.nodes[i - 1];
          const current = this.state.nodes[i];
          this.state.rest.push(length(sub(current, prev)));
        }
      }
      this.state.dragIndex = null;
    },
    update(dt) {
      const count = this.state.nodes.length;
      const mid = Math.floor(count / 2);
      this.state.maxSpring = 0;

      for (let i = 0; i < count; i += 1) {
        this.state.forces[i] = vec(0, -this.params.mass * EARTH_G);
      }
      this.state.forces[mid].y -= this.params.load;

      for (let i = 0; i < count - 1; i += 1) {
        const a = this.state.nodes[i];
        const b = this.state.nodes[i + 1];
        const delta = sub(b, a);
        const dist = Math.max(length(delta), 0.01);
        const stretch = dist - this.state.rest[i];
        const forceMag = this.params.stiffness * stretch;
        const dir = scale(delta, 1 / dist);
        const force = scale(dir, forceMag);
        this.state.forces[i] = add(this.state.forces[i], force);
        this.state.forces[i + 1] = add(this.state.forces[i + 1], scale(force, -1));
        this.state.maxSpring = Math.max(this.state.maxSpring, Math.abs(forceMag));
      }

      for (let i = 0; i < count; i += 1) {
        this.state.forces[i].x += -this.params.damping * this.state.vels[i].x;
        this.state.forces[i].y += -this.params.damping * this.state.vels[i].y;
      }

      for (let i = 1; i < count - 1; i += 1) {
        if (this.state.dragIndex === i) continue;
        const acc = scale(this.state.forces[i], 1 / this.params.mass);
        this.state.vels[i].x += acc.x * dt;
        this.state.vels[i].y += acc.y * dt;
        this.state.nodes[i].x += this.state.vels[i].x * dt;
        this.state.nodes[i].y += this.state.vels[i].y * dt;
      }
    },
    render(ctx2d, dims) {
      const view = makeView(dims.x + dims.width * 0.5, dims.y + dims.height * 0.35, 80);
      drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

      ctx2d.strokeStyle = "rgba(31, 44, 51, 0.5)";
      ctx2d.lineWidth = 3;
      ctx2d.beginPath();
      this.state.nodes.forEach((node, index) => {
        const p = view.toScreen(node);
        if (index === 0) {
          ctx2d.moveTo(p.x, p.y);
        } else {
          ctx2d.lineTo(p.x, p.y);
        }
      });
      ctx2d.stroke();

      this.state.nodes.forEach((node, index) => {
        const p = view.toScreen(node);
        ctx2d.fillStyle = index === this.state.dragIndex ? "#5a8f7b" : "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx2d.fill();
      });

      const mid = Math.floor(this.state.nodes.length / 2);
      drawForceArrow(view, this.state.nodes[mid], this.state.forces[mid], "#c4714c", 0.02, 80);
      return view;
    },
    getData() {
      const mid = Math.floor(this.state.nodes.length / 2);
      const anchorY = this.state.nodes[0].y;
      const midSag = this.state.nodes[mid].y - anchorY;
      const accMid = length(this.state.forces[mid]) / this.params.mass;
      return [
        { label: "Mid span y", value: this.state.nodes[mid].y, unit: "m" },
        { label: "Sag from anchors", value: midSag, unit: "m" },
        { label: "Mid acceleration", value: accMid, unit: "m/s^2" },
        { label: "Max spring force", value: this.state.maxSpring, unit: "N" },
        { label: "Center load", value: this.params.load, unit: "N" },
        { label: "Node mass", value: this.params.mass, unit: "kg" },
      ];
    },
    onPointerDown(info) {
      const count = this.state.nodes.length;
      let nearest = null;
      let nearestDist = Infinity;
      for (let i = 1; i < count - 1; i += 1) {
        const dist = length(sub(info.world, this.state.nodes[i]));
        if (dist < nearestDist) {
          nearestDist = dist;
          nearest = i;
        }
      }
      if (nearest !== null && nearestDist < 0.3) {
        this.state.dragIndex = nearest;
      }
    },
    onPointerMove(info) {
      if (this.state.dragIndex === null) return;
      const span = 6;
      const left = -span / 2;
      const right = span / 2;
      this.state.nodes[this.state.dragIndex].x = clamp(info.world.x, left, right);
      this.state.nodes[this.state.dragIndex].y = clamp(info.world.y, -1, 2.5);
      this.state.vels[this.state.dragIndex] = vec(0, 0);
    },
    onPointerUp() {
      this.state.dragIndex = null;
    },
  };

  function makeCollisionScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mass1: 1.2,
        mass2: 1.6,
        restitution: config.restitution,
        drag: 0.08,
      },
      controls: [
        { key: "mass1", label: "Mass A", min: 0.5, max: 3, step: 0.1, unit: "kg" },
        { key: "mass2", label: "Mass B", min: 0.5, max: 3, step: 0.1, unit: "kg" },
        { key: "restitution", label: "Restitution", min: 0, max: 1, step: 0.05, unit: "" },
        { key: "drag", label: "Drag", min: 0, max: 0.2, step: 0.01, unit: "N*s/m" },
      ],
      state: {
        pos1: vec(-2.6, 0),
        pos2: vec(2.6, 0),
        vel1: vec(2.4, 0),
        vel2: vec(-1.8, 0),
        force1: vec(0, 0),
        force2: vec(0, 0),
      },
      reset() {
        this.state.pos1 = vec(-2.6, 0);
        this.state.pos2 = vec(2.6, 0);
        this.state.vel1 = vec(2.4, 0);
        this.state.vel2 = vec(-1.8, 0);
        this.state.force1 = vec(0, 0);
        this.state.force2 = vec(0, 0);
      },
      update(dt) {
        const drag1 = scale(this.state.vel1, -this.params.drag);
        const drag2 = scale(this.state.vel2, -this.params.drag);
        const acc1 = scale(drag1, 1 / this.params.mass1);
        const acc2 = scale(drag2, 1 / this.params.mass2);

        this.state.vel1.x += acc1.x * dt;
        this.state.vel1.y += acc1.y * dt;
        this.state.vel2.x += acc2.x * dt;
        this.state.vel2.y += acc2.y * dt;
        this.state.pos1.x += this.state.vel1.x * dt;
        this.state.pos1.y += this.state.vel1.y * dt;
        this.state.pos2.x += this.state.vel2.x * dt;
        this.state.pos2.y += this.state.vel2.y * dt;

        this.state.force1 = drag1;
        this.state.force2 = drag2;

        const radius1 = 0.25 + this.params.mass1 * 0.05;
        const radius2 = 0.25 + this.params.mass2 * 0.05;
        const leftWall = -4;
        const rightWall = 4;

        if (this.state.pos1.x - radius1 < leftWall) {
          this.state.pos1.x = leftWall + radius1;
          this.state.vel1.x = -this.state.vel1.x * this.params.restitution;
        }
        if (this.state.pos2.x + radius2 > rightWall) {
          this.state.pos2.x = rightWall - radius2;
          this.state.vel2.x = -this.state.vel2.x * this.params.restitution;
        }

        const rVec = sub(this.state.pos2, this.state.pos1);
        const dist = Math.max(length(rVec), 0.001);
        if (dist < radius1 + radius2) {
          resolveElasticCollision(
            this.state.pos1,
            this.state.vel1,
            this.params.mass1,
            this.state.pos2,
            this.state.vel2,
            this.params.mass2,
            this.params.restitution
          );
          const overlap = radius1 + radius2 - dist;
          const correction = scale(normalize(rVec), overlap / 2);
          this.state.pos1.x -= correction.x;
          this.state.pos2.x += correction.x;
        }
      },
      render(ctx2d, dims) {
        const view = makeView(dims.x + dims.width * 0.5, dims.y + dims.height * 0.55, 80);
        drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.05)");

        const trackStart = view.toScreen({ x: -4, y: 0 });
        const trackEnd = view.toScreen({ x: 4, y: 0 });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
        ctx2d.lineWidth = 3;
        ctx2d.beginPath();
        ctx2d.moveTo(trackStart.x, trackStart.y);
        ctx2d.lineTo(trackEnd.x, trackEnd.y);
        ctx2d.stroke();

        const radius1 = (0.25 + this.params.mass1 * 0.05) * view.scale;
        const radius2 = (0.25 + this.params.mass2 * 0.05) * view.scale;
        const p1 = view.toScreen(this.state.pos1);
        const p2 = view.toScreen(this.state.pos2);
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(p1.x, p1.y, radius1, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(p2.x, p2.y, radius2, 0, Math.PI * 2);
        ctx2d.fill();

        drawForceArrow(view, this.state.pos1, this.state.force1, "#1f4e5f", 0.6, 80);
        drawForceArrow(view, this.state.pos2, this.state.force2, "#c4714c", 0.6, 80);
        return view;
      },
      getData() {
        return [
          { label: "Speed A", value: length(this.state.vel1), unit: "m/s" },
          { label: "Speed B", value: length(this.state.vel2), unit: "m/s" },
          { label: "Momentum A", value: this.params.mass1 * this.state.vel1.x, unit: "kg*m/s" },
          { label: "Momentum B", value: this.params.mass2 * this.state.vel2.x, unit: "kg*m/s" },
          { label: "Restitution", value: this.params.restitution, unit: "" },
        ];
      },
    };
  }

  const elasticCollisionScenario = makeCollisionScenario({
    key: "elastic-collision",
    label: "Elastic Collision",
    restitution: 0.9,
  });

  const inelasticCollisionScenario = makeCollisionScenario({
    key: "inelastic-collision",
    label: "Inelastic Collision",
    restitution: 0.35,
  });

  registerCategory({ key: "mechanics", label: "Mechanics" });
  registerCategory({ key: "collision", label: "Collision & Impact" });
  registerCategory({ key: "electric", label: "Electricity & Magnetism" });

  registerExperiment("mechanics", {
    key: "spring",
    label: "Mass + Spring (Hooke)",
    create: () => createScenarioInstance(springScenario),
  });
  registerExperiment("mechanics", {
    key: "projectile",
    label: "Projectile + Drag",
    create: () => createScenarioInstance(projectileScenario),
  });
  registerExperiment("mechanics", {
    key: "incline",
    label: "Inclined Plane",
    create: () => createScenarioInstance(inclineScenario),
  });
  registerExperiment("mechanics", {
    key: "gravity",
    label: "Two-Body Gravity",
    create: () => createScenarioInstance(gravityScenario),
  });
  registerExperiment("mechanics", {
    key: "bridge",
    label: "Spring Bridge",
    create: () => createScenarioInstance(bridgeScenario),
  });

  registerExperiment("collision", {
    key: elasticCollisionScenario.key,
    label: elasticCollisionScenario.label,
    create: () => createScenarioInstance(elasticCollisionScenario),
  });
  registerExperiment("collision", {
    key: inelasticCollisionScenario.key,
    label: inelasticCollisionScenario.label,
    create: () => createScenarioInstance(inelasticCollisionScenario),
  });
})();
