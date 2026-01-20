
(() => {
  const lab = window.PhysicsLab;
  if (!lab) {
    return;
  }
  const { registerCategory, registerExperiment, createScenarioInstance, utils } = lab;
  const {
    vec,
    add,
    sub,
    scale,
    dot,
    length,
    normalize,
    clamp,
    toRadians,
    makeView,
    drawArrow,
    drawForceArrow,
    drawSpring,
    drawGrid,
    EARTH_G,
  } = utils;

  function randomInRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function makeCenteredView(dims, worldWidth, worldHeight, padding) {
    const pad = padding ?? 1;
    const scaleValue = Math.min(
      dims.width / (worldWidth + pad * 2),
      dims.height / (worldHeight + pad * 2)
    );
    const originX = dims.x + dims.width / 2 - (worldWidth * scaleValue) / 2;
    const originY = dims.y + dims.height / 2 + (worldHeight * scaleValue) / 2;
    return makeView(originX, originY, scaleValue);
  }

  function makeCenteredAroundView(dims, worldWidth, worldHeight, padding, cameraOffset, zoom) {
    const pad = padding ?? 1;
    const scaleValue =
      Math.min(dims.width / (worldWidth + pad * 2), dims.height / (worldHeight + pad * 2)) *
      (zoom ?? 1);
    const offset = cameraOffset || vec(0, 0);
    const originX = dims.x + dims.width / 2 - offset.x * scaleValue;
    const originY = dims.y + dims.height / 2 + offset.y * scaleValue;
    return makeView(originX, originY, scaleValue);
  }

  function sandNoise(x, y) {
    const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  function drawSandGrains(ctx2d, view, area, step, threshold, color) {
    ctx2d.fillStyle = color;
    for (let x = area.left; x <= area.right; x += step) {
      for (let y = area.bottom; y <= area.top; y += step) {
        const n = sandNoise(Math.floor(x / step), Math.floor(y / step));
        if (n > threshold) {
          const p = view.toScreen({ x, y });
          ctx2d.fillRect(p.x, p.y, 1.2, 1.2);
        }
      }
    }
  }


  function createWaterModel(bounds, config) {
    const width = bounds.right - bounds.left;
    const count = config.surfaceCount || 80;
    const surface = Array.from({ length: count }, () => 0);
    const velocity = Array.from({ length: count }, () => 0);
    const dx = width / (count - 1);
    const initialDepth = config.initialDepth ?? 1.2;
    return {
      width,
      count,
      dx,
      surface,
      velocity,
      volume: width * initialDepth,
    };
  }

  function sampleSurface(model, bounds, x) {
    const clampedX = clamp(x, bounds.left, bounds.right);
    const localX = clampedX - bounds.left;
    const index = clamp(Math.floor(localX / model.dx), 0, model.count - 2);
    const t = (localX - index * model.dx) / model.dx;
    const h0 = model.surface[index];
    const h1 = model.surface[index + 1];
    return h0 + (h1 - h0) * t;
  }

  function applySurfaceImpulse(model, bounds, x, strength) {
    const clampedX = clamp(x, bounds.left, bounds.right);
    const localX = clampedX - bounds.left;
    const index = clamp(Math.round(localX / model.dx), 0, model.count - 1);
    model.velocity[index] += strength;
  }

  function updateSurface(model, config, dt) {
    const tension = config.surfaceTension ?? 10;
    const stiffness = config.surfaceStiffness ?? 0.6;
    const damping = config.surfaceDamping ?? 1.2;
    const count = model.count;
    for (let i = 0; i < count; i += 1) {
      const left = i === 0 ? model.surface[i] : model.surface[i - 1];
      const right = i === count - 1 ? model.surface[i] : model.surface[i + 1];
      const lap = left + right - 2 * model.surface[i];
      const force = tension * lap - stiffness * model.surface[i] - damping * model.velocity[i];
      model.velocity[i] += force * dt;
      model.surface[i] += model.velocity[i] * dt;
      model.surface[i] = clamp(model.surface[i], -2, 2);
    }
    model.velocity[0] *= 0.9;
    model.velocity[count - 1] *= 0.9;
  }

  function createRainDrop(bounds, wind) {
    return {
      pos: vec(randomInRange(bounds.left, bounds.right), bounds.top + randomInRange(0.2, 1.6)),
      vel: vec(wind ?? 0, randomInRange(-6, -3)),
    };
  }
  function makeWaterScenario(config) {
    const bounds = config.bounds || { left: 0, right: 12, bottom: 0, top: 7 };
    const width = bounds.right - bounds.left;
    const maxDepth = config.maxDepth ?? bounds.top - bounds.bottom - 0.6;
    const minDepth = config.minDepth ?? 0.2;
    const maxVolume = width * maxDepth;
    const minVolume = width * minDepth;
    const surfaceCount = config.surfaceCount || 84;
    const hasRain = Boolean(config.rain);
    const hasRipples = Boolean(config.ripples);
    const hasPaddle = Boolean(config.paddle);
    const hasSlosh = Boolean(config.slosh);
    const hasBuoy = Boolean(config.buoy);
    const lockDepth = Boolean(config.lockDepth);
    const buoyConfig = config.buoy || null;
    const buoyRadius = buoyConfig?.radius ?? 0.35;

    return {
      key: config.key,
      label: config.label,
      params: {
        depth: config.depth ?? config.initialDepth ?? 1.2,
        rainRate: config.rainRate ?? 18,
        dropVolume: config.dropVolume ?? 0.05,
        rainWind: config.rainWind ?? 0,
        drainRate: config.drainRate ?? 0,
        paddleAmp: config.paddleAmp ?? 0.6,
        paddleFreq: config.paddleFreq ?? 0.45,
        sloshAmp: config.sloshAmp ?? 0.7,
        sloshFreq: config.sloshFreq ?? 0.25,
        rippleRate: config.rippleRate ?? 6,
        rippleStrength: config.rippleStrength ?? 1.4,
        surfaceTension: config.surfaceTension ?? 10,
        surfaceDamping: config.surfaceDamping ?? 1.2,
        surfaceStiffness: config.surfaceStiffness ?? 0.6,
        buoyMass: config.buoyMass ?? 2.2,
        buoyDamping: config.buoyDamping ?? 1.4,
        buoyancy: config.buoyancy ?? 24,
      },
      controls: config.controls || [],
      state: {
        model: null,
        baseDepth: 0,
        drops: [],
        dropAccumulator: 0,
        rippleAccumulator: 0,
        time: 0,
        overflow: 0,
        maxWave: 0,
        buoy: hasBuoy
          ? {
              x: bounds.left + width * 0.6,
              y: bounds.bottom + (config.initialDepth ?? 1.2) + buoyRadius,
              vel: 0,
              radius: buoyRadius,
              dragging: false,
              dragOffset: vec(0, 0),
            }
          : null,
      },
      reset() {
        const depth = clamp(this.params.depth, minDepth, maxDepth);
        this.state.model = createWaterModel(bounds, {
          surfaceCount,
          initialDepth: depth,
        });
        this.state.model.volume = depth * width;
        this.state.baseDepth = depth;
        this.state.drops = [];
        this.state.dropAccumulator = 0;
        this.state.rippleAccumulator = 0;
        this.state.time = 0;
        this.state.overflow = 0;
        this.state.maxWave = 0;
        if (this.state.buoy) {
          const buoy = this.state.buoy;
          buoy.x = clamp(
            buoyConfig?.x ?? bounds.left + width * 0.6,
            bounds.left + buoy.radius,
            bounds.right - buoy.radius
          );
          buoy.y = bounds.bottom + this.state.baseDepth + buoy.radius * 1.2;
          buoy.vel = 0;
          buoy.dragging = false;
          buoy.dragOffset = vec(0, 0);
        }
      },
      update(dt) {
        const model = this.state.model;
        if (!model) return;
        this.state.time += dt;
        if (lockDepth) {
          const depth = clamp(this.params.depth, minDepth, maxDepth);
          model.volume = depth * width;
        } else {
          model.volume = Math.max(minVolume, model.volume - this.params.drainRate * dt);
        }

        this.state.baseDepth = clamp(model.volume / width, minDepth, maxDepth);

        if (hasRain) {
          this.state.dropAccumulator += this.params.rainRate * dt;
          const maxDrops = 240;
          while (this.state.dropAccumulator >= 1 && this.state.drops.length < maxDrops) {
            this.state.drops.push(createRainDrop(bounds, this.params.rainWind));
            this.state.dropAccumulator -= 1;
          }
        }

        if (hasRipples) {
          this.state.rippleAccumulator += this.params.rippleRate * dt;
          while (this.state.rippleAccumulator >= 1) {
            const x = randomInRange(bounds.left + 0.5, bounds.right - 0.5);
            applySurfaceImpulse(model, bounds, x, this.params.rippleStrength);
            this.state.rippleAccumulator -= 1;
          }
        }

        if (hasSlosh) {
          const slosh =
            this.params.sloshAmp *
            Math.sin(this.state.time * this.params.sloshFreq * Math.PI * 2);
          const strength = 4.5;
          for (let i = 0; i < model.count; i += 1) {
            const offset = i / (model.count - 1) - 0.5;
            model.velocity[i] += slosh * offset * strength * dt;
          }
        }

        if (hasPaddle) {
          const paddle =
            this.params.paddleAmp *
            Math.sin(this.state.time * this.params.paddleFreq * Math.PI * 2);
          model.surface[0] = paddle;
          model.velocity[0] = 0;
          model.surface[1] += paddle * 0.35;
        }

        if (hasRain && this.state.drops.length) {
          const gravity = EARTH_G;
          for (let i = this.state.drops.length - 1; i >= 0; i -= 1) {
            const drop = this.state.drops[i];
            drop.vel.y -= gravity * dt;
            drop.vel.x += this.params.rainWind * dt;
            drop.pos.x += drop.vel.x * dt;
            drop.pos.y += drop.vel.y * dt;

            const waterHeight =
              bounds.bottom +
              this.state.baseDepth +
              sampleSurface(model, bounds, drop.pos.x);

            if (drop.pos.y <= waterHeight) {
              applySurfaceImpulse(model, bounds, drop.pos.x, -drop.vel.y * 0.12);
              if (config.fillFromRain && !lockDepth) {
                model.volume += this.params.dropVolume;
              }
              this.state.drops.splice(i, 1);
              continue;
            }

            if (
              drop.pos.y < bounds.bottom - 1 ||
              drop.pos.x < bounds.left - 1 ||
              drop.pos.x > bounds.right + 1
            ) {
              this.state.drops.splice(i, 1);
            }
          }
        }

        if (!lockDepth) {
          if (model.volume > maxVolume) {
            this.state.overflow = model.volume - maxVolume;
            model.volume = maxVolume;
          } else {
            this.state.overflow = 0;
          }
          if (model.volume < minVolume) {
            model.volume = minVolume;
          }
        } else {
          this.state.overflow = 0;
        }

        this.state.baseDepth = clamp(model.volume / width, minDepth, maxDepth);

        updateSurface(model, this.params, dt);

        if (this.state.buoy) {
          const buoy = this.state.buoy;
          const waterY =
            bounds.bottom + this.state.baseDepth + sampleSurface(model, bounds, buoy.x);
          if (!buoy.dragging) {
            const submerged = clamp(
              (waterY - (buoy.y - buoy.radius)) / (buoy.radius * 2),
              0,
              1
            );
            const buoyForce = this.params.buoyancy * submerged;
            const acc = buoyForce / this.params.buoyMass - EARTH_G;
            buoy.vel += acc * dt;
            buoy.vel -= buoy.vel * this.params.buoyDamping * dt;
            buoy.y += buoy.vel * dt;
            buoy.y = clamp(buoy.y, bounds.bottom + buoy.radius, bounds.top - buoy.radius);
            if (submerged > 0.1) {
              applySurfaceImpulse(model, bounds, buoy.x, -buoy.vel * 0.08);
            }
          }
        }

        let maxWave = 0;
        for (let i = 0; i < model.count; i += 1) {
          const amp = Math.abs(model.surface[i]);
          if (amp > maxWave) {
            maxWave = amp;
          }
        }
        this.state.maxWave = maxWave;
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(
          dims,
          bounds.right - bounds.left,
          bounds.top - bounds.bottom,
          0.8
        );
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.04)");

        const bottomLeft = view.toScreen({ x: bounds.left, y: bounds.bottom });
        const topRight = view.toScreen({ x: bounds.right, y: bounds.top });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.3)";
        ctx2d.lineWidth = 1.5;
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        const model = this.state.model;
        if (!model) return view;

        const waterSurfaceY = bounds.bottom + this.state.baseDepth;
        const surfaceTop = waterSurfaceY + this.state.maxWave;
        const topScreen = view.toScreen({ x: bounds.left, y: surfaceTop });
        const bottomScreen = view.toScreen({ x: bounds.left, y: bounds.bottom });
        const waterGradient = ctx2d.createLinearGradient(0, topScreen.y, 0, bottomScreen.y);
        waterGradient.addColorStop(0, "rgba(93, 172, 201, 0.75)");
        waterGradient.addColorStop(1, "rgba(31, 78, 95, 0.95)");

        ctx2d.beginPath();
        const leftBase = view.toScreen({ x: bounds.left, y: bounds.bottom });
        ctx2d.moveTo(leftBase.x, leftBase.y);
        for (let i = 0; i < model.count; i += 1) {
          const x = bounds.left + model.dx * i;
          const y = bounds.bottom + this.state.baseDepth + model.surface[i];
          const point = view.toScreen({ x, y });
          ctx2d.lineTo(point.x, point.y);
        }
        const rightBase = view.toScreen({ x: bounds.right, y: bounds.bottom });
        ctx2d.lineTo(rightBase.x, rightBase.y);
        ctx2d.closePath();
        ctx2d.fillStyle = waterGradient;
        ctx2d.fill();

        ctx2d.strokeStyle = "rgba(190, 230, 240, 0.9)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        for (let i = 0; i < model.count; i += 1) {
          const x = bounds.left + model.dx * i;
          const y = bounds.bottom + this.state.baseDepth + model.surface[i];
          const point = view.toScreen({ x, y });
          if (i === 0) {
            ctx2d.moveTo(point.x, point.y);
          } else {
            ctx2d.lineTo(point.x, point.y);
          }
        }
        ctx2d.stroke();

        if (hasRain) {
          ctx2d.fillStyle = "rgba(200, 235, 246, 0.9)";
          this.state.drops.forEach((drop) => {
            const screen = view.toScreen(drop.pos);
            ctx2d.beginPath();
            ctx2d.arc(screen.x, screen.y, 2, 0, Math.PI * 2);
            ctx2d.fill();
          });
        }

        if (this.state.buoy) {
          const buoy = this.state.buoy;
          const center = view.toScreen({ x: buoy.x, y: buoy.y });
          ctx2d.fillStyle = "#c4714c";
          ctx2d.beginPath();
          ctx2d.arc(center.x, center.y, buoy.radius * view.scale, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
          ctx2d.beginPath();
          ctx2d.moveTo(center.x, center.y);
          ctx2d.lineTo(center.x, center.y - buoy.radius * view.scale * 1.6);
          ctx2d.stroke();
        }

        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.25)";
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        return view;
      },
      getData() {
        const rows = [
          { label: "Water level", value: this.state.baseDepth, unit: "m" },
          { label: "Max wave", value: this.state.maxWave, unit: "m" },
        ];

        if (hasRain) {
          rows.push({ label: "Rain rate", value: this.params.rainRate, unit: "drops/s" });
        }
        if (hasRipples) {
          rows.push({ label: "Ripple rate", value: this.params.rippleRate, unit: "1/s" });
          rows.push({ label: "Ripple impulse", value: this.params.rippleStrength, unit: "m/s" });
        }
        if (!lockDepth) {
          rows.push({ label: "Drain rate", value: this.params.drainRate, unit: "m^2/s" });
          rows.push({ label: "Overflow", value: this.state.overflow, unit: "m^2" });
        }
        if (hasPaddle) {
          rows.push({ label: "Paddle amp", value: this.params.paddleAmp, unit: "m" });
          rows.push({ label: "Paddle freq", value: this.params.paddleFreq, unit: "Hz" });
        }
        if (hasSlosh) {
          rows.push({ label: "Slosh amp", value: this.params.sloshAmp, unit: "m" });
          rows.push({ label: "Slosh freq", value: this.params.sloshFreq, unit: "Hz" });
        }
        if (hasBuoy && this.state.buoy) {
          rows.push({ label: "Buoy height", value: this.state.buoy.y - bounds.bottom, unit: "m" });
          rows.push({ label: "Buoy speed", value: this.state.buoy.vel, unit: "m/s" });
        }

        return rows.slice(0, 6);
      },
      onPointerDown(info) {
        const model = this.state.model;
        if (!model) return;
        if (this.state.buoy) {
          const buoy = this.state.buoy;
          const dist = length(sub(info.world, vec(buoy.x, buoy.y)));
          if (dist < buoy.radius * 1.4) {
            buoy.dragging = true;
            buoy.dragOffset = vec(info.world.x - buoy.x, info.world.y - buoy.y);
            return;
          }
        }
        applySurfaceImpulse(model, bounds, info.world.x, 1.2);
      },
      onPointerMove(info) {
        if (!this.state.buoy) return;
        const buoy = this.state.buoy;
        if (!buoy.dragging) return;
        buoy.x = clamp(
          info.world.x - buoy.dragOffset.x,
          bounds.left + buoy.radius,
          bounds.right - buoy.radius
        );
        buoy.y = clamp(
          info.world.y - buoy.dragOffset.y,
          bounds.bottom + buoy.radius,
          bounds.top - buoy.radius
        );
        buoy.vel = 0;
      },
      onPointerUp() {
        if (this.state.buoy) {
          this.state.buoy.dragging = false;
        }
      },
    };
  }

  function seedParticleBlock(state, region, config, overrides) {
    const radius = config.particleRadius ?? 0.12;
    const spacing = config.seedSpacing ?? radius * 2.1;
    const maxParticles = config.maxParticles ?? Infinity;
    const left = region.left ?? region.x ?? 0;
    const right = region.right ?? left + (region.width ?? 1);
    const bottom = region.bottom ?? region.y ?? 0;
    const top = region.top ?? bottom + (region.height ?? 1);
    for (let y = bottom; y <= top; y += spacing) {
      for (let x = left; x <= right; x += spacing) {
        if (state.particles.length >= maxParticles) {
          return;
        }
        state.particles.push({
          pos: vec(x + randomInRange(-radius * 0.2, radius * 0.2), y + randomInRange(-radius * 0.2, radius * 0.2)),
          vel: vec(0, 0),
          mass: overrides?.mass ?? config.particleMass ?? 1,
          color: overrides?.color ?? config.particleColor ?? "rgba(43, 118, 150, 0.75)",
          density: config.restDensity ?? 10,
          pressure: 0,
          gravityScale: overrides?.gravityScale ?? 1,
        });
      }
    }
  }

  function spawnEmitterParticles(state, emitter, params, config, dt, maxParticles) {
    if (!emitter) return;
    const rate = emitter.rateKey ? params[emitter.rateKey] : emitter.rate ?? 0;
    if (rate <= 0) return;
    const idx = emitter.index;
    state.emitterAcc[idx] = (state.emitterAcc[idx] || 0) + dt * rate;
    while (state.emitterAcc[idx] >= 1 && state.particles.length < maxParticles) {
      state.emitterAcc[idx] -= 1;
      const spread = emitter.spread ?? 0.3;
      const speed = emitter.speedKey ? params[emitter.speedKey] : emitter.speed ?? 4;
      const baseAngle = emitter.angle ?? -Math.PI / 2;
      const angle = baseAngle + randomInRange(-spread, spread);
      const vel = vec(
        Math.cos(angle) * speed + (emitter.baseVel?.x ?? 0),
        Math.sin(angle) * speed + (emitter.baseVel?.y ?? 0)
      );
      const jitter = emitter.jitter ?? 0.1;
      state.particles.push({
        pos: vec(
          emitter.x + randomInRange(-jitter, jitter),
          emitter.y + randomInRange(-jitter, jitter)
        ),
        vel,
        mass: emitter.mass ?? config.particleMass ?? 1,
        color: emitter.color ?? config.particleColor ?? "rgba(43, 118, 150, 0.75)",
        density: config.restDensity ?? 10,
        pressure: 0,
        gravityScale: emitter.gravityScale ?? 1,
      });
    }
  }

  function applyParticleImpulse(particles, center, impulse, radius) {
    particles.forEach((particle) => {
      const delta = sub(particle.pos, center);
      const dist = length(delta);
      if (dist < radius) {
        const strength = 1 - dist / radius;
        particle.vel = add(particle.vel, scale(impulse, strength));
      }
    });
  }

  function resolveParticleBounds(particle, bounds, walls, radius, restitution) {
    if (walls.left && particle.pos.x - radius < bounds.left) {
      particle.pos.x = bounds.left + radius;
      if (particle.vel.x < 0) {
        particle.vel.x = -particle.vel.x * restitution;
      }
    }
    if (walls.right && particle.pos.x + radius > bounds.right) {
      particle.pos.x = bounds.right - radius;
      if (particle.vel.x > 0) {
        particle.vel.x = -particle.vel.x * restitution;
      }
    }
    if (walls.bottom && particle.pos.y - radius < bounds.bottom) {
      particle.pos.y = bounds.bottom + radius;
      if (particle.vel.y < 0) {
        particle.vel.y = -particle.vel.y * restitution;
      }
    }
    if (walls.top && particle.pos.y + radius > bounds.top) {
      particle.pos.y = bounds.top - radius;
      if (particle.vel.y > 0) {
        particle.vel.y = -particle.vel.y * restitution;
      }
    }
  }

  function resolveParticleObstacle(particle, obstacle, radius, restitution) {
    const halfW = obstacle.w / 2;
    const halfH = obstacle.h / 2;
    const dx = particle.pos.x - obstacle.x;
    const dy = particle.pos.y - obstacle.y;
    const overlapX = halfW + radius - Math.abs(dx);
    const overlapY = halfH + radius - Math.abs(dy);
    if (overlapX > 0 && overlapY > 0) {
      if (overlapX < overlapY) {
        particle.pos.x += Math.sign(dx) * overlapX;
        particle.vel.x = -particle.vel.x * restitution;
      } else {
        particle.pos.y += Math.sign(dy) * overlapY;
        particle.vel.y = -particle.vel.y * restitution;
      }
    }
  }

  function resolveParticleFloater(particle, floater, radius, restitution) {
    const dx = particle.pos.x - floater.pos.x;
    const dy = particle.pos.y - floater.pos.y;
    const minDist = radius + floater.radius;
    const dist2 = dx * dx + dy * dy;
    if (dist2 >= minDist * minDist) {
      return;
    }
    const dist = Math.max(Math.sqrt(dist2), 1e-4);
    const nx = dx / dist;
    const ny = dy / dist;
    const penetration = minDist - dist;
    const totalMass = particle.mass + floater.mass;
    const particleShare = floater.mass / totalMass;
    const floaterShare = particle.mass / totalMass;
    particle.pos.x += nx * penetration * particleShare;
    particle.pos.y += ny * penetration * particleShare;
    floater.pos.x -= nx * penetration * floaterShare;
    floater.pos.y -= ny * penetration * floaterShare;
    const rvx = particle.vel.x - floater.vel.x;
    const rvy = particle.vel.y - floater.vel.y;
    const relVel = rvx * nx + rvy * ny;
    if (relVel < 0) {
      const impulse =
        (-(1 + restitution) * relVel) / (1 / particle.mass + 1 / floater.mass);
      particle.vel.x += (impulse / particle.mass) * nx;
      particle.vel.y += (impulse / particle.mass) * ny;
      floater.vel.x -= (impulse / floater.mass) * nx;
      floater.vel.y -= (impulse / floater.mass) * ny;
    }
  }

  function makeParticleFluidScenario(config) {
    const bounds = config.bounds || { left: 0, right: 12, bottom: 0, top: 6 };
    const width = bounds.right - bounds.left;
    const height = bounds.top - bounds.bottom;
    const radius = config.particleRadius ?? 0.12;
    const smoothingRadius = config.smoothingRadius ?? radius * 4.6;
    const walls = { left: true, right: true, bottom: true, top: false, ...(config.walls || {}) };
    const obstacles = (config.obstacles || []).map((obstacle, index) => ({ ...obstacle, index }));
    const floaters = (config.floaters || []).map((floater, index) => ({ ...floater, index }));
    const emitters = (config.emitters || []).map((emitter, index) => ({ ...emitter, index }));
    const maxParticles = config.maxParticles ?? 240;
    const hasEmitter = emitters.length > 0;
    const hasField = typeof config.forceField === "function";

    const baseParams = {
      gravity: config.gravity ?? EARTH_G,
      viscosity: config.viscosity ?? 0.8,
      stiffness: config.stiffness ?? 18,
      restDensity: config.restDensity ?? 10,
      drag: config.drag ?? 0.02,
      restitution: config.restitution ?? 0.2,
    };
    const params = { ...baseParams, ...(config.params || {}) };
    obstacles.forEach((obstacle) => {
      if (obstacle.enabledKey && !(obstacle.enabledKey in params)) {
        params[obstacle.enabledKey] = obstacle.enabled ?? true;
      }
    });
    floaters.forEach((floater) => {
      if (floater.enabledKey && !(floater.enabledKey in params)) {
        params[floater.enabledKey] = floater.enabled ?? true;
      }
      if (floater.massKey && !(floater.massKey in params)) {
        params[floater.massKey] = floater.mass ?? 8;
      }
      if (floater.buoyancyKey && !(floater.buoyancyKey in params)) {
        params[floater.buoyancyKey] = floater.buoyancyScale ?? 1;
      }
    });

    const baseControls = [
      { key: "gravity", label: "Gravity", min: 2, max: 12, step: 0.2, unit: "m/s^2" },
      { key: "viscosity", label: "Viscosity", min: 0, max: 3, step: 0.05, unit: "Pa*s" },
      { key: "stiffness", label: "Gas constant", min: 6, max: 35, step: 1, unit: "Pa" },
      { key: "drag", label: "Drag", min: 0, max: 0.2, step: 0.01, unit: "1/s" },
    ];

    return {
      key: config.key,
      label: config.label,
      params,
      controls: baseControls.concat(config.controls || []),
      state: {
        particles: [],
        emitterAcc: [],
        time: 0,
        dragging: false,
        dragPos: vec(0, 0),
        floaters: [],
        draggingFloater: null,
      },
      reset() {
        this.state.particles = [];
        this.state.emitterAcc = emitters.map(() => 0);
        this.state.time = 0;
        this.state.dragging = false;
        this.state.draggingFloater = null;
        this.state.floaters = floaters.map((floater) => ({
          index: floater.index,
          pos: vec(
            floater.x ?? bounds.left + width * 0.5,
            floater.y ?? bounds.bottom + height * 0.75
          ),
          vel: vec(0, 0),
          mass: Math.max(floater.mass ?? 8, 0.2),
          radius: floater.radius ?? 0.45,
          restitution: floater.restitution ?? this.params.restitution,
          drag: floater.drag ?? 0.3,
          buoyancyScale: floater.buoyancyScale ?? 1,
          enabledKey: floater.enabledKey ?? null,
          massKey: floater.massKey ?? null,
          buoyancyKey: floater.buoyancyKey ?? null,
          color: floater.color ?? "rgba(196, 113, 76, 0.9)",
          isBoat: floater.isBoat ?? false,
          label: floater.label ?? null,
          force: vec(0, 0),
        }));
        if (config.seeds) {
          config.seeds.forEach((seed) => seedParticleBlock(this.state, seed, config, seed));
        }
      },
      update(dt) {
        const particles = this.state.particles;
        this.state.floaters.forEach((floater) => {
          if (floater.massKey && this.params[floater.massKey] != null) {
            floater.mass = Math.max(this.params[floater.massKey], 0.2);
          }
          if (floater.buoyancyKey && this.params[floater.buoyancyKey] != null) {
            floater.buoyancyScale = this.params[floater.buoyancyKey];
          }
        });
        const activeObstacles = obstacles.filter(
          (obstacle) => !obstacle.enabledKey || this.params[obstacle.enabledKey]
        );
        const activeFloaters = this.state.floaters.filter(
          (floater) => !floater.enabledKey || this.params[floater.enabledKey]
        );
        const draggingIndex = this.state.draggingFloater?.index ?? null;
        emitters.forEach((emitter) => {
          spawnEmitterParticles(this.state, emitter, this.params, config, dt, maxParticles);
        });

        const substeps = config.substeps ?? 3;
        const step = dt / substeps;
        for (let s = 0; s < substeps; s += 1) {
          this.state.time += step;
          const forces = particles.map(() => vec(0, 0));
          const h = smoothingRadius;
          const h2 = h * h;
          const poly6Coeff = 4 / (Math.PI * Math.pow(h, 8));
          const spikyGradCoeff = -30 / (Math.PI * Math.pow(h, 5));
          const viscLapCoeff = 20 / (3 * Math.PI * Math.pow(h, 5));

          for (let i = 0; i < particles.length; i += 1) {
            let density = 0;
            for (let j = 0; j < particles.length; j += 1) {
              const dx = particles[i].pos.x - particles[j].pos.x;
              const dy = particles[i].pos.y - particles[j].pos.y;
              const r2 = dx * dx + dy * dy;
              if (r2 < h2) {
                const term = h2 - r2;
                density += particles[j].mass * poly6Coeff * term * term * term;
              }
            }
            particles[i].density = Math.max(density, this.params.restDensity * 0.5);
            const pressureBase = particles[i].density - this.params.restDensity;
            particles[i].pressure = this.params.stiffness * Math.max(0, pressureBase);
          }

          for (let i = 0; i < particles.length; i += 1) {
            for (let j = 0; j < particles.length; j += 1) {
              if (i === j) continue;
              const dx = particles[i].pos.x - particles[j].pos.x;
              const dy = particles[i].pos.y - particles[j].pos.y;
              const r2 = dx * dx + dy * dy;
              if (r2 < h2 && r2 > 1e-6) {
                const r = Math.sqrt(r2);
                const dir = vec(dx / r, dy / r);
                const grad = spikyGradCoeff * (h - r) * (h - r);
                const pressureTerm =
                  particles[i].pressure / (particles[i].density * particles[i].density) +
                  particles[j].pressure / (particles[j].density * particles[j].density);
                const pressureForce = scale(dir, -particles[j].mass * pressureTerm * grad);
                forces[i] = add(forces[i], pressureForce);

                const visc = viscLapCoeff * (h - r);
                const viscForce = scale(
                  sub(particles[j].vel, particles[i].vel),
                  (this.params.viscosity * particles[j].mass * visc) / particles[j].density
                );
                forces[i] = add(forces[i], viscForce);
              }
            }
          }

          activeFloaters.forEach((floater) => {
            if (draggingIndex === floater.index) {
              floater.force = vec(0, 0);
              floater.vel = vec(0, 0);
              return;
            }
            const range = floater.radius + radius;
            const range2 = range * range;
            let displacedMass = 0;
            particles.forEach((particle) => {
              const dx = particle.pos.x - floater.pos.x;
              const dy = particle.pos.y - floater.pos.y;
              const dist2 = dx * dx + dy * dy;
              if (dist2 < range2) {
                const dist = Math.sqrt(dist2);
                const weight = 1 - dist / range;
                displacedMass += particle.mass * weight;
              }
            });
            const buoyancy = displacedMass * this.params.gravity * floater.buoyancyScale;
            const weight = floater.mass * this.params.gravity;
            const drag = scale(floater.vel, -floater.drag);
            floater.force = add(vec(0, buoyancy - weight), drag);
          });

          particles.forEach((particle, i) => {
            const gravity = vec(0, -this.params.gravity * particle.mass * particle.gravityScale);
            forces[i] = add(forces[i], gravity);
            if (hasField) {
              const field = config.forceField(particle.pos, this.state.time, this.params);
              forces[i] = add(forces[i], scale(field, particle.mass));
            }
            const acc = scale(forces[i], 1 / particle.mass);
            particle.vel = add(particle.vel, scale(acc, step));
            particle.vel = scale(particle.vel, Math.max(0, 1 - this.params.drag * step));
            particle.pos = add(particle.pos, scale(particle.vel, step));
            resolveParticleBounds(particle, bounds, walls, radius, this.params.restitution);
            activeObstacles.forEach((obstacle) => {
              resolveParticleObstacle(particle, obstacle, radius, this.params.restitution);
            });
            activeFloaters.forEach((floater) => {
              const restitution = floater.restitution ?? this.params.restitution;
              resolveParticleFloater(particle, floater, radius, restitution);
            });
          });

          activeFloaters.forEach((floater) => {
            if (draggingIndex === floater.index) {
              return;
            }
            const acc = scale(floater.force, 1 / floater.mass);
            floater.vel = add(floater.vel, scale(acc, step));
            floater.vel = scale(floater.vel, Math.max(0, 1 - floater.drag * step));
            floater.pos = add(floater.pos, scale(floater.vel, step));
            resolveParticleBounds(
              floater,
              bounds,
              walls,
              floater.radius,
              floater.restitution ?? this.params.restitution
            );
            activeObstacles.forEach((obstacle) => {
              resolveParticleObstacle(
                floater,
                obstacle,
                floater.radius,
                floater.restitution ?? this.params.restitution
              );
            });
          });
        }

        if (config.removeOutside ?? true) {
          const margin = 1.5;
          this.state.particles = particles.filter(
            (particle) =>
              particle.pos.x > bounds.left - margin &&
              particle.pos.x < bounds.right + margin &&
              particle.pos.y > bounds.bottom - margin &&
              particle.pos.y < bounds.top + margin
          );
        }
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, width, height, 0.8);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.04)");

        const bottomLeft = view.toScreen({ x: bounds.left, y: bounds.bottom });
        const topRight = view.toScreen({ x: bounds.right, y: bounds.top });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.25)";
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        const activeObstacles = obstacles.filter(
          (obstacle) => !obstacle.enabledKey || this.params[obstacle.enabledKey]
        );
        const activeFloaters = this.state.floaters.filter(
          (floater) => !floater.enabledKey || this.params[floater.enabledKey]
        );

        activeObstacles.forEach((obstacle) => {
          const center = view.toScreen({ x: obstacle.x, y: obstacle.y });
          ctx2d.fillStyle = "rgba(90, 143, 123, 0.2)";
          ctx2d.strokeStyle = "rgba(90, 143, 123, 0.5)";
          ctx2d.lineWidth = 2;
          ctx2d.fillRect(
            center.x - (obstacle.w * view.scale) / 2,
            center.y - (obstacle.h * view.scale) / 2,
            obstacle.w * view.scale,
            obstacle.h * view.scale
          );
          ctx2d.strokeRect(
            center.x - (obstacle.w * view.scale) / 2,
            center.y - (obstacle.h * view.scale) / 2,
            obstacle.w * view.scale,
            obstacle.h * view.scale
          );
        });

        activeFloaters.forEach((floater) => {
          const center = view.toScreen(floater.pos);
          const rPx = floater.radius * view.scale;
          ctx2d.save();
          ctx2d.translate(center.x, center.y);
          if (floater.isBoat) {
            const hullW = rPx * 2.2;
            const hullH = rPx * 0.9;
            ctx2d.fillStyle = floater.color;
            ctx2d.beginPath();
            ctx2d.moveTo(-hullW * 0.55, hullH * 0.45);
            ctx2d.lineTo(hullW * 0.55, hullH * 0.45);
            ctx2d.lineTo(hullW * 0.35, -hullH * 0.35);
            ctx2d.lineTo(-hullW * 0.35, -hullH * 0.35);
            ctx2d.closePath();
            ctx2d.fill();
            ctx2d.fillStyle = "rgba(31, 78, 95, 0.85)";
            ctx2d.fillRect(-hullW * 0.18, -hullH * 0.65, hullW * 0.36, hullH * 0.35);
          } else {
            ctx2d.fillStyle = floater.color;
            ctx2d.beginPath();
            ctx2d.arc(0, 0, rPx, 0, Math.PI * 2);
            ctx2d.fill();
          }
          ctx2d.restore();
        });

        emitters.forEach((emitter) => {
          const pos = view.toScreen({ x: emitter.x, y: emitter.y });
          ctx2d.fillStyle = "rgba(31, 78, 95, 0.5)";
          ctx2d.fillRect(pos.x - 6, pos.y - 4, 12, 8);
        });

        this.state.particles.forEach((particle) => {
          const screen = view.toScreen(particle.pos);
          ctx2d.fillStyle = particle.color;
          ctx2d.beginPath();
          ctx2d.arc(screen.x, screen.y, radius * view.scale, 0, Math.PI * 2);
          ctx2d.fill();
        });

        return view;
      },
      getData() {
        const count = this.state.particles.length || 1;
        let speedSum = 0;
        let densitySum = 0;
        let maxPressure = 0;
        this.state.particles.forEach((particle) => {
          speedSum += length(particle.vel);
          densitySum += particle.density;
          if (particle.pressure > maxPressure) {
            maxPressure = particle.pressure;
          }
        });
        const avgSpeed = speedSum / count;
        const avgDensity = densitySum / count;
        const rows = [];
        rows.push({ label: "Particles", value: this.state.particles.length, unit: "" });
        if (hasEmitter) {
          const rateKey = emitters[0].rateKey || "emitRate";
          if (rateKey in this.params) {
            rows.push({ label: "Emit rate", value: this.params[rateKey], unit: "1/s" });
          }
        }
        rows.push({ label: "Avg speed", value: avgSpeed, unit: "m/s" });
        const activeFloaters = this.state.floaters.filter(
          (floater) => !floater.enabledKey || this.params[floater.enabledKey]
        );
        if (activeFloaters.length) {
          const floater = activeFloaters[0];
          const name = floater.label || (floater.isBoat ? "Boat" : "Floater");
          rows.push({ label: `${name} height`, value: floater.pos.y, unit: "m" });
          rows.push({ label: `${name} speed`, value: length(floater.vel), unit: "m/s" });
        }
        rows.push({ label: "Avg density", value: avgDensity, unit: "kg/m^2" });
        rows.push({ label: "Max pressure", value: maxPressure, unit: "Pa" });
        if (hasField && "flowForce" in this.params) {
          rows.push({ label: "Flow force", value: this.params.flowForce, unit: "m/s^2" });
        }
        if (hasField && "swirl" in this.params) {
          rows.push({ label: "Swirl", value: this.params.swirl, unit: "m/s^2" });
        }
        rows.push({ label: "Viscosity", value: this.params.viscosity, unit: "Pa*s" });
        rows.push({ label: "Gas constant", value: this.params.stiffness, unit: "Pa" });
        return rows.slice(0, 6);
      },
      onPointerDown(info) {
        const activeFloaters = this.state.floaters.filter(
          (floater) => !floater.enabledKey || this.params[floater.enabledKey]
        );
        let pick = null;
        let pickDist = Infinity;
        activeFloaters.forEach((floater) => {
          const dist = length(sub(info.world, floater.pos));
          if (dist < floater.radius * 1.3 && dist < pickDist) {
            pick = floater;
            pickDist = dist;
          }
        });
        if (pick) {
          this.state.draggingFloater = {
            index: pick.index,
            offset: sub(info.world, pick.pos),
          };
          pick.vel = vec(0, 0);
          return;
        }
        this.state.dragging = true;
        this.state.dragPos = vec(info.world.x, info.world.y);
        applyParticleImpulse(
          this.state.particles,
          this.state.dragPos,
          vec(0, 0),
          config.dragRadius ?? 0.6
        );
      },
      onPointerMove(info) {
        if (this.state.draggingFloater) {
          const floater = this.state.floaters.find(
            (item) => item.index === this.state.draggingFloater.index
          );
          if (floater) {
            floater.pos.x = clamp(
              info.world.x - this.state.draggingFloater.offset.x,
              bounds.left + floater.radius,
              bounds.right - floater.radius
            );
            floater.pos.y = clamp(
              info.world.y - this.state.draggingFloater.offset.y,
              bounds.bottom + floater.radius,
              bounds.top - floater.radius
            );
            floater.vel = vec(0, 0);
          }
          return;
        }
        if (!this.state.dragging) return;
        const nextPos = vec(info.world.x, info.world.y);
        const delta = sub(nextPos, this.state.dragPos);
        applyParticleImpulse(
          this.state.particles,
          nextPos,
          scale(delta, config.dragImpulse ?? 6),
          config.dragRadius ?? 0.6
        );
        this.state.dragPos = nextPos;
      },
      onPointerUp() {
        this.state.dragging = false;
        this.state.draggingFloater = null;
      },
    };
  }

  const COULOMB_K = 8.9875517923e9;

  function computeElectricField(point, charges, softening) {
    const eps2 = softening * softening;
    let field = vec(0, 0);
    charges.forEach((charge) => {
      const q = (charge.charge ?? 0) * 1e-6;
      if (Math.abs(q) < 1e-12) return;
      const rVec = sub(point, charge.pos);
      const r2 = rVec.x * rVec.x + rVec.y * rVec.y + eps2;
      const invR = 1 / Math.sqrt(r2);
      const invR3 = invR * invR * invR;
      const scaleFactor = COULOMB_K * q * invR3;
      field = add(field, scale(rVec, scaleFactor));
    });
    return field;
  }

  function computeElectricPotential(point, charges, softening) {
    const eps2 = softening * softening;
    let potential = 0;
    charges.forEach((charge) => {
      const q = (charge.charge ?? 0) * 1e-6;
      if (Math.abs(q) < 1e-12) return;
      const rVec = sub(point, charge.pos);
      const r2 = rVec.x * rVec.x + rVec.y * rVec.y + eps2;
      potential += (COULOMB_K * q) / Math.sqrt(r2);
    });
    return potential;
  }

  function drawChargeMarker(ctx2d, view, position, charge, radius, outline) {
    const screen = view.toScreen(position);
    const px = radius * view.scale;
    const color = charge >= 0 ? "#c74f3f" : "#2e6fb3";
    ctx2d.beginPath();
    ctx2d.arc(screen.x, screen.y, px, 0, Math.PI * 2);
    if (outline) {
      ctx2d.strokeStyle = color;
      ctx2d.lineWidth = 2;
      ctx2d.stroke();
    } else {
      ctx2d.fillStyle = color;
      ctx2d.fill();
    }
    ctx2d.fillStyle = outline ? color : "#fff";
    ctx2d.font = "bold 12px Trebuchet MS";
    ctx2d.textAlign = "center";
    ctx2d.textBaseline = "middle";
    ctx2d.fillText(charge >= 0 ? "+" : "-", screen.x, screen.y);
  }

  function drawElectricFieldGrid(
    ctx2d,
    view,
    bounds,
    charges,
    spacing,
    scaleFactor,
    maxPixels,
    softening
  ) {
    for (let y = bounds.bottom; y <= bounds.top; y += spacing) {
      for (let x = bounds.left; x <= bounds.right; x += spacing) {
        const point = vec(x, y);
        const field = computeElectricField(point, charges, softening);
        const mag = length(field);
        if (mag < 1e-2) continue;
        let vecPixels = view.vecToScreen(scale(field, scaleFactor));
        const pixMag = Math.hypot(vecPixels.x, vecPixels.y);
        if (pixMag > maxPixels) {
          vecPixels = scale(vecPixels, maxPixels / pixMag);
        }
        drawArrow(ctx2d, view.toScreen(point), vecPixels, "rgba(31, 78, 95, 0.4)");
      }
    }
  }

  function makeElectricFieldScenario(config) {
    const bounds = config.bounds || { left: -3.6, right: 3.6, bottom: -2.6, top: 2.6 };
    const width = bounds.right - bounds.left;
    const height = bounds.top - bounds.bottom;
    const radius = config.testRadius ?? 0.18;
    const softening = config.softening ?? 0.2;
    const fieldSpacing = config.fieldSpacing ?? 0.8;
    const fieldScale = config.fieldScale ?? 5e-6;
    const maxFieldPixels = config.maxFieldPixels ?? 18;
    const restitution = config.restitution ?? 0.55;

    const baseParams = {
      mass: config.mass ?? 1.2,
      testCharge: config.testCharge ?? 2.5,
      damping: config.damping ?? 0.12,
    };
    const chargeControls = (config.chargeControls || []).map((control) => ({
      key: control.key,
      label: control.label,
      value: control.value,
      min: -10,
      max: 10,
      step: 0.5,
      unit: "uC",
    }));
    const params = { ...baseParams };
    chargeControls.forEach((control) => {
      params[control.key] = control.value ?? 5;
    });

    return {
      key: config.key,
      label: config.label,
      params,
      controls: [
        { key: "mass", label: "Mass", min: 0.5, max: 4, step: 0.1, unit: "kg" },
        { key: "testCharge", label: "Test charge", min: -8, max: 8, step: 0.5, unit: "uC" },
        { key: "damping", label: "Damping", min: 0, max: 0.8, step: 0.02, unit: "N*s/m" },
      ].concat(chargeControls),
      state: {
        charges: (config.charges || []).map((charge) => ({
          pos: vec(charge.pos.x, charge.pos.y),
          charge: charge.charge ?? 0,
          chargeKey: charge.chargeKey ?? null,
          draggable: charge.draggable ?? true,
          radius: charge.radius ?? 0.18,
        })),
        pos: vec(config.testPos?.x ?? 0, config.testPos?.y ?? 1.4),
        vel: vec(0, 0),
        acc: vec(0, 0),
        field: vec(0, 0),
        force: vec(0, 0),
        potential: 0,
        dragging: null,
        trail: [],
      },
      reset() {
        this.state.pos = vec(config.testPos?.x ?? 0, config.testPos?.y ?? 1.4);
        this.state.vel = vec(0, 0);
        this.state.acc = vec(0, 0);
        this.state.field = vec(0, 0);
        this.state.force = vec(0, 0);
        this.state.potential = 0;
        this.state.dragging = null;
        this.state.trail = [];
        this.state.charges = (config.charges || []).map((charge) => ({
          pos: vec(charge.pos.x, charge.pos.y),
          charge: charge.charge ?? 0,
          chargeKey: charge.chargeKey ?? null,
          draggable: charge.draggable ?? true,
          radius: charge.radius ?? 0.18,
        }));
      },
      update(dt) {
        if (this.state.dragging) {
          this.state.acc = vec(0, 0);
          return;
        }
        this.state.charges.forEach((charge) => {
          if (charge.chargeKey) {
            charge.charge = this.params[charge.chargeKey];
          }
        });
        const field = computeElectricField(this.state.pos, this.state.charges, softening);
        const q = this.params.testCharge * 1e-6;
        let force = scale(field, q);
        force = add(force, scale(this.state.vel, -this.params.damping));
        const acc = scale(force, 1 / this.params.mass);

        this.state.vel.x += acc.x * dt;
        this.state.vel.y += acc.y * dt;
        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;

        if (this.state.pos.x - radius < bounds.left) {
          this.state.pos.x = bounds.left + radius;
          if (this.state.vel.x < 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.x + radius > bounds.right) {
          this.state.pos.x = bounds.right - radius;
          if (this.state.vel.x > 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.y - radius < bounds.bottom) {
          this.state.pos.y = bounds.bottom + radius;
          if (this.state.vel.y < 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }
        if (this.state.pos.y + radius > bounds.top) {
          this.state.pos.y = bounds.top - radius;
          if (this.state.vel.y > 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }

        this.state.trail.push(vec(this.state.pos.x, this.state.pos.y));
        if (this.state.trail.length > 120) {
          this.state.trail.shift();
        }

        this.state.field = field;
        this.state.force = force;
        this.state.acc = acc;
        this.state.potential = computeElectricPotential(this.state.pos, this.state.charges, softening);
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, width, height, 0.6);
        drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.04)");

        drawElectricFieldGrid(
          ctx2d,
          view,
          bounds,
          this.state.charges,
          fieldSpacing,
          fieldScale,
          maxFieldPixels,
          softening
        );

        if (this.state.trail.length > 1) {
          ctx2d.strokeStyle = "rgba(31, 78, 95, 0.25)";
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

        this.state.charges.forEach((charge) => {
          drawChargeMarker(ctx2d, view, charge.pos, charge.charge, charge.radius, false);
        });
        drawChargeMarker(ctx2d, view, this.state.pos, this.params.testCharge, radius, true);
        drawForceArrow(view, this.state.pos, this.state.force, "#1f4e5f", 0.5, 80);
        return view;
      },
      getData() {
        const q = this.params.testCharge * 1e-6;
        return [
          { label: "Position x", value: this.state.pos.x, unit: "m" },
          { label: "Position y", value: this.state.pos.y, unit: "m" },
          { label: "Field |E|", value: length(this.state.field), unit: "N/C" },
          { label: "Force |F|", value: length(this.state.force), unit: "N" },
          { label: "Potential V", value: this.state.potential, unit: "V" },
          { label: "Energy U", value: q * this.state.potential, unit: "J" },
        ];
      },
      onPointerDown(info) {
        const testDist = length(sub(info.world, this.state.pos));
        if (testDist < radius * 1.4) {
          this.state.dragging = { type: "test" };
          this.state.vel = vec(0, 0);
          return;
        }
        for (let i = 0; i < this.state.charges.length; i += 1) {
          const charge = this.state.charges[i];
          if (!charge.draggable) continue;
          const dist = length(sub(info.world, charge.pos));
          if (dist < charge.radius * 1.4) {
            this.state.dragging = { type: "charge", index: i };
            return;
          }
        }
      },
      onPointerMove(info) {
        if (!this.state.dragging) return;
        if (this.state.dragging.type === "test") {
          this.state.pos = vec(info.world.x, info.world.y);
          this.state.vel = vec(0, 0);
        } else if (this.state.dragging.type === "charge") {
          const charge = this.state.charges[this.state.dragging.index];
          charge.pos = vec(info.world.x, info.world.y);
        }
      },
      onPointerUp() {
        this.state.dragging = null;
      },
    };
  }

  function makeCapacitorScenario(config) {
    const bounds = config.bounds || { left: -3.2, right: 3.2, bottom: -2.4, top: 2.4 };
    const width = bounds.right - bounds.left;
    const height = bounds.top - bounds.bottom;
    const radius = config.testRadius ?? 0.18;
    const plateWidth = config.plateWidth ?? width * 0.9;
    const restitution = config.restitution ?? 0.45;

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 0.6,
        testCharge: config.testCharge ?? 20,
        damping: config.damping ?? 0.05,
        voltage: config.voltage ?? 3000,
        separation: config.separation ?? 1.6,
      },
      controls: [
        { key: "mass", label: "Mass", min: 0.1, max: 3, step: 0.05, unit: "kg" },
        { key: "testCharge", label: "Test charge", min: -50, max: 50, step: 1, unit: "uC" },
        { key: "voltage", label: "Voltage", min: -5000, max: 5000, step: 50, unit: "V" },
        { key: "separation", label: "Plate gap", min: 0.8, max: 4, step: 0.1, unit: "m" },
        { key: "damping", label: "Damping", min: 0, max: 0.6, step: 0.02, unit: "N*s/m" },
      ],
      state: {
        pos: vec(0, 0.8),
        vel: vec(0, 0),
        acc: vec(0, 0),
        field: vec(0, 0),
        force: vec(0, 0),
        potential: 0,
        dragging: false,
      },
      reset() {
        this.state.pos = vec(0, 0.8);
        this.state.vel = vec(0, 0);
        this.state.acc = vec(0, 0);
        this.state.field = vec(0, 0);
        this.state.force = vec(0, 0);
        this.state.potential = 0;
        this.state.dragging = false;
      },
      update(dt) {
        if (this.state.dragging) {
          this.state.acc = vec(0, 0);
          return;
        }
        const separation = clamp(this.params.separation, 1, height - 0.4);
        const halfGap = separation / 2;
        const voltage = this.params.voltage;
        const eMag = voltage / separation;
        const inside = Math.abs(this.state.pos.y) <= halfGap;
        const field = inside ? vec(0, -eMag) : vec(0, 0);
        const q = this.params.testCharge * 1e-6;
        let force = scale(field, q);
        force = add(force, scale(this.state.vel, -this.params.damping));
        const acc = scale(force, 1 / this.params.mass);

        this.state.vel = add(this.state.vel, scale(acc, dt));
        this.state.pos = add(this.state.pos, scale(this.state.vel, dt));

        if (this.state.pos.x - radius < bounds.left) {
          this.state.pos.x = bounds.left + radius;
          if (this.state.vel.x < 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.x + radius > bounds.right) {
          this.state.pos.x = bounds.right - radius;
          if (this.state.vel.x > 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.y - radius < bounds.bottom) {
          this.state.pos.y = bounds.bottom + radius;
          if (this.state.vel.y < 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }
        if (this.state.pos.y + radius > bounds.top) {
          this.state.pos.y = bounds.top - radius;
          if (this.state.vel.y > 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }

        let potential = 0;
        if (inside) {
          potential = ((this.state.pos.y + halfGap) / separation) * voltage;
        }
        this.state.field = field;
        this.state.force = force;
        this.state.acc = acc;
        this.state.potential = potential;
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, width, height, 0.5);
        drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.04)");

        const separation = clamp(this.params.separation, 1, height - 0.4);
        const halfGap = separation / 2;
        const plateTop = view.toScreen({ x: 0, y: halfGap });
        const plateBottom = view.toScreen({ x: 0, y: -halfGap });
        const halfWidth = (plateWidth * view.scale) / 2;

        ctx2d.fillStyle = "rgba(200, 90, 70, 0.3)";
        ctx2d.fillRect(plateTop.x - halfWidth, plateTop.y - 6, halfWidth * 2, 12);
        ctx2d.fillStyle = "rgba(70, 120, 180, 0.3)";
        ctx2d.fillRect(plateBottom.x - halfWidth, plateBottom.y - 6, halfWidth * 2, 12);

        const eMag = this.params.voltage / separation;
        const arrowSpacing = 0.7;
        for (let x = bounds.left + 0.6; x <= bounds.right - 0.6; x += arrowSpacing) {
          const base = vec(x, 0);
          const arrow = scale(vec(0, -1), eMag * 0.08);
          drawForceArrow(view, base, arrow, "rgba(31, 78, 95, 0.4)", 1, 24);
        }

        drawChargeMarker(ctx2d, view, this.state.pos, this.params.testCharge, radius, true);
        drawForceArrow(view, this.state.pos, this.state.force, "#1f4e5f", 0.5, 80);
        return view;
      },
      getData() {
        const q = this.params.testCharge * 1e-6;
        return [
          { label: "Position y", value: this.state.pos.y, unit: "m" },
          { label: "Field |E|", value: Math.abs(this.state.field.y), unit: "N/C" },
          { label: "Voltage", value: this.params.voltage, unit: "V" },
          { label: "Force |F|", value: length(this.state.force), unit: "N" },
          { label: "Potential V", value: this.state.potential, unit: "V" },
          { label: "Energy U", value: q * this.state.potential, unit: "J" },
        ];
      },
      onPointerDown(info) {
        if (length(sub(info.world, this.state.pos)) < radius * 1.4) {
          this.state.dragging = true;
          this.state.vel = vec(0, 0);
        }
      },
      onPointerMove(info) {
        if (this.state.dragging) {
          this.state.pos = vec(info.world.x, info.world.y);
          this.state.vel = vec(0, 0);
        }
      },
      onPointerUp() {
        this.state.dragging = false;
      },
    };
  }

  function makeLorentzScenario(config) {
    const bounds = config.bounds || { left: -3.5, right: 3.5, bottom: -2.8, top: 2.8 };
    const width = bounds.right - bounds.left;
    const height = bounds.top - bounds.bottom;
    const radius = config.radius ?? 0.2;
    const restitution = config.restitution ?? 0.6;
    const eDir = normalize(config.eFieldDir || vec(1, 0));

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        charge: config.charge ?? 2.5,
        bField: config.bField ?? 1,
        eField: config.eField ?? 0,
        damping: config.damping ?? 0.02,
        launchSpeed: config.launchSpeed ?? 2.5,
        launchAngle: config.launchAngle ?? 20,
      },
      controls: [
        { key: "mass", label: "Mass", min: 0.5, max: 4, step: 0.1, unit: "kg" },
        { key: "charge", label: "Charge", min: -8, max: 8, step: 0.5, unit: "uC" },
        { key: "bField", label: "B field", min: -2, max: 2, step: 0.05, unit: "T" },
        { key: "eField", label: "E field", min: -10, max: 10, step: 0.2, unit: "V/m" },
        { key: "launchSpeed", label: "Launch speed", min: 0, max: 6, step: 0.1, unit: "m/s" },
        { key: "launchAngle", label: "Launch angle", min: -90, max: 90, step: 1, unit: "deg" },
        { key: "damping", label: "Damping", min: 0, max: 0.2, step: 0.01, unit: "N*s/m" },
      ],
      state: {
        pos: vec(0, 0),
        vel: vec(0, 0),
        acc: vec(0, 0),
        force: vec(0, 0),
        trail: [],
      },
      reset() {
        const angle = toRadians(this.params.launchAngle);
        this.state.pos = vec(0, 0);
        this.state.vel = vec(
          Math.cos(angle) * this.params.launchSpeed,
          Math.sin(angle) * this.params.launchSpeed
        );
        this.state.acc = vec(0, 0);
        this.state.force = vec(0, 0);
        this.state.trail = [];
      },
      update(dt) {
        const q = this.params.charge * 1e-6;
        const b = this.params.bField;
        const eField = scale(eDir, this.params.eField);
        const v = this.state.vel;
        const lorentz = scale(vec(v.y * b, -v.x * b), q);
        let force = add(scale(eField, q), lorentz);
        force = add(force, scale(v, -this.params.damping));
        const acc = scale(force, 1 / this.params.mass);

        this.state.vel = add(this.state.vel, scale(acc, dt));
        this.state.pos = add(this.state.pos, scale(this.state.vel, dt));
        this.state.acc = acc;
        this.state.force = force;

        if (this.state.pos.x - radius < bounds.left) {
          this.state.pos.x = bounds.left + radius;
          if (this.state.vel.x < 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.x + radius > bounds.right) {
          this.state.pos.x = bounds.right - radius;
          if (this.state.vel.x > 0) {
            this.state.vel.x = -this.state.vel.x * restitution;
          }
        }
        if (this.state.pos.y - radius < bounds.bottom) {
          this.state.pos.y = bounds.bottom + radius;
          if (this.state.vel.y < 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }
        if (this.state.pos.y + radius > bounds.top) {
          this.state.pos.y = bounds.top - radius;
          if (this.state.vel.y > 0) {
            this.state.vel.y = -this.state.vel.y * restitution;
          }
        }

        this.state.trail.push(vec(this.state.pos.x, this.state.pos.y));
        if (this.state.trail.length > 140) {
          this.state.trail.shift();
        }
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, width, height, 0.6);
        drawGrid(ctx2d, view, 0.5, "rgba(31, 44, 51, 0.04)");

        if (Math.abs(this.params.eField) > 0.01) {
          for (let y = bounds.bottom + 0.6; y <= bounds.top - 0.6; y += 0.8) {
            const arrow = scale(eDir, this.params.eField * 0.08);
            drawForceArrow(view, vec(bounds.left + 0.6, y), arrow, "rgba(31, 78, 95, 0.4)", 1, 24);
          }
        }

        const bCenter = view.toScreen({ x: bounds.right - 0.6, y: bounds.top - 0.6 });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.5)";
        ctx2d.lineWidth = 1.5;
        ctx2d.beginPath();
        ctx2d.arc(bCenter.x, bCenter.y, 10, 0, Math.PI * 2);
        ctx2d.stroke();
        if (this.params.bField >= 0) {
          ctx2d.fillStyle = "rgba(31, 44, 51, 0.5)";
          ctx2d.beginPath();
          ctx2d.arc(bCenter.x, bCenter.y, 3, 0, Math.PI * 2);
          ctx2d.fill();
        } else {
          ctx2d.beginPath();
          ctx2d.moveTo(bCenter.x - 6, bCenter.y - 6);
          ctx2d.lineTo(bCenter.x + 6, bCenter.y + 6);
          ctx2d.moveTo(bCenter.x - 6, bCenter.y + 6);
          ctx2d.lineTo(bCenter.x + 6, bCenter.y - 6);
          ctx2d.stroke();
        }

        if (this.state.trail.length > 1) {
          ctx2d.strokeStyle = "rgba(31, 78, 95, 0.25)";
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

        drawChargeMarker(ctx2d, view, this.state.pos, this.params.charge, radius, true);
        drawForceArrow(view, this.state.pos, this.state.force, "#1f4e5f", 0.5, 80);
        return view;
      },
      getData() {
        const speed = length(this.state.vel);
        const qAbs = Math.abs(this.params.charge * 1e-6);
        const bAbs = Math.abs(this.params.bField);
        const omega = bAbs > 0 ? (qAbs * bAbs) / this.params.mass : 0;
        const radiusValue = bAbs > 0 && qAbs > 0 ? (this.params.mass * speed) / (qAbs * bAbs) : 0;
        const drift = bAbs > 0 ? Math.abs(this.params.eField) / bAbs : 0;
        return [
          { label: "Speed", value: speed, unit: "m/s" },
          { label: "Cyclotron w", value: omega, unit: "rad/s" },
          { label: "Radius", value: radiusValue, unit: "m" },
          { label: "Drift v", value: drift, unit: "m/s" },
          { label: "B field", value: this.params.bField, unit: "T" },
          { label: "E field", value: this.params.eField, unit: "V/m" },
        ];
      },
    };
  }

  function makeDrivingScenario(config) {
    const bounds = config.bounds || { left: 0, right: 20, bottom: 0, top: 10 };
    const terrain = config.terrain || {};
    const sandZones = config.sandZones || [];
    const startPos = config.startPos || vec(bounds.left + 2, bounds.bottom + 5);
    const sideHeight = config.sideHeight ?? 4.5;

    function groundHeight(x) {
      let height = terrain.base ?? 0;
      if (terrain.waveAmp && terrain.waveFreq) {
        height += Math.sin(x * terrain.waveFreq) * terrain.waveAmp;
      }
      if (terrain.waveAmp2 && terrain.waveFreq2) {
        height += Math.sin(x * terrain.waveFreq2 + 1.2) * terrain.waveAmp2;
      }
      if (terrain.bumps) {
        terrain.bumps.forEach((bump) => {
          const dx = (x - bump.x) / bump.width;
          height += bump.height * Math.exp(-dx * dx);
        });
      }
      return height;
    }

    function groundSlope(x) {
      const sample = 0.2;
      return (groundHeight(x + sample) - groundHeight(x - sample)) / (sample * 2);
    }

    function surfaceProps(x) {
      let grip = 1;
      let rolling = 1;
      sandZones.forEach((zone) => {
        if (x >= zone.start && x <= zone.end) {
          grip *= zone.grip ?? 0.4;
          rolling *= zone.rolling ?? 2.2;
        }
      });
      return { grip, rolling };
    }

    function resolveTireForces(slipRatio, slipAngle, load, mu, longStiffness, cornering) {
      if (load <= 0 || mu <= 0) {
        return { fx: 0, fy: 0 };
      }
      const muLoad = mu * load;
      const fxLinear = longStiffness * slipRatio;
      const fyLinear = -cornering * slipAngle;
      const fx = muLoad * Math.tanh(fxLinear / Math.max(muLoad, 1e-3));
      const fy = muLoad * Math.tanh(fyLinear / Math.max(muLoad, 1e-3));
      const mag = Math.hypot(fx, fy);
      if (mag > muLoad) {
        const scaleValue = muLoad / mag;
        return { fx: fx * scaleValue, fy: fy * scaleValue };
      }
      return { fx, fy };
    }

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1200,
        engineForce: config.engineForce ?? 7000,
        brakeForce: config.brakeForce ?? 9000,
        drag: config.drag ?? 0.28,
        rolling: config.rolling ?? 26,
        grip: config.grip ?? 0.9,
        throttle: config.throttle ?? 0.7,
        brake: config.brake ?? 0,
        steer: config.steer ?? 0,
        maxSteer: config.maxSteer ?? 0.6,
        wheelBase: config.wheelBase ?? 2.8,
        wheelRadius: config.wheelRadius ?? 0.35,
        suspensionK: config.suspensionK ?? 28000,
        suspensionC: config.suspensionC ?? 4200,
        suspensionRest: config.suspensionRest ?? 0.7,
        cgHeight: config.cgHeight ?? 0.55,
        corneringFront: config.corneringFront ?? 80000,
        corneringRear: config.corneringRear ?? 90000,
        longStiffness: config.longStiffness ?? 45000,
        wheelInertia: config.wheelInertia ?? 1.2,
        wheelMassRatio: config.wheelMassRatio ?? 0.06,
        tireK: config.tireK ?? 140000,
        tireC: config.tireC ?? 2800,
      },
      controls: config.controls || [
        { key: "throttle", label: "Throttle", min: 0, max: 1, step: 0.01, unit: "" },
        { key: "brake", label: "Brake", min: 0, max: 1, step: 0.01, unit: "" },
        { key: "steer", label: "Steer", min: -0.6, max: 0.6, step: 0.01, unit: "rad" },
        { key: "grip", label: "Grip", min: 0.2, max: 1.2, step: 0.02, unit: "" },
        { key: "suspensionK", label: "Suspension k", min: 12000, max: 60000, step: 500, unit: "N/m" },
        { key: "suspensionC", label: "Suspension c", min: 1000, max: 9000, step: 100, unit: "N*s/m" },
        { key: "corneringFront", label: "Cornering front", min: 40000, max: 120000, step: 1000, unit: "N/rad" },
        { key: "corneringRear", label: "Cornering rear", min: 40000, max: 120000, step: 1000, unit: "N/rad" },
        { key: "longStiffness", label: "Long stiffness", min: 20000, max: 90000, step: 1000, unit: "N" },
      ],
      state: {
        pos: vec(startPos.x, startPos.y),
        heading: config.heading ?? 0,
        vel: vec(config.speed ?? 0, 0),
        velWorld: vec(0, 0),
        yawRate: 0,
        accelLong: 0,
        accelLat: 0,
        slipFront: 0,
        slipRear: 0,
        speed: 0,
        accel: 0,
        turnRadius: 0,
        wheelOmegaFront: 0,
        wheelOmegaRear: 0,
        wheelAngleFront: 0,
        wheelAngleRear: 0,
        wheelFrontY: 0,
        wheelRearY: 0,
        wheelFrontVel: 0,
        wheelRearVel: 0,
        trail: [],
        bodyY: 0,
        bodyVel: 0,
        pitch: 0,
        pitchVel: 0,
        frontCompression: 0,
        rearCompression: 0,
      },
      reset() {
        this.state.pos = vec(startPos.x, startPos.y);
        this.state.heading = config.heading ?? 0;
        const speed = config.speed ?? 0;
        this.state.vel = vec(speed, 0);
        this.state.velWorld = vec(
          Math.cos(this.state.heading) * speed,
          Math.sin(this.state.heading) * speed
        );
        this.state.yawRate = 0;
        this.state.accelLong = 0;
        this.state.accelLat = 0;
        this.state.slipFront = 0;
        this.state.slipRear = 0;
        this.state.speed = Math.abs(speed);
        this.state.accel = 0;
        this.state.turnRadius = 0;
        this.state.wheelOmegaFront = speed / this.params.wheelRadius;
        this.state.wheelOmegaRear = speed / this.params.wheelRadius;
        this.state.wheelAngleFront = 0;
        this.state.wheelAngleRear = 0;
        this.state.trail = [];
        const rest = this.params.suspensionRest;
        const wheelRadius = this.params.wheelRadius;
        const halfBase = this.params.wheelBase / 2;
        const frontX = this.state.pos.x + halfBase;
        const rearX = this.state.pos.x - halfBase;
        this.state.wheelFrontY = groundHeight(frontX) + wheelRadius;
        this.state.wheelRearY = groundHeight(rearX) + wheelRadius;
        this.state.wheelFrontVel = 0;
        this.state.wheelRearVel = 0;
        this.state.bodyY =
          Math.max(this.state.wheelFrontY, this.state.wheelRearY) + rest + 0.1;
        this.state.bodyVel = 0;
        this.state.pitch = 0;
        this.state.pitchVel = 0;
        this.state.frontCompression = 0;
        this.state.rearCompression = 0;
      },
      update(dt) {
        const surface = surfaceProps(this.state.pos.x);
        const localGrip = this.params.grip * surface.grip;
        const localRolling = this.params.rolling * surface.rolling;

        const steer = clamp(this.params.steer, -this.params.maxSteer, this.params.maxSteer);
        const mass = this.params.mass;
        const wheelBase = this.params.wheelBase;
        const halfBase = wheelBase / 2;
        const rest = this.params.suspensionRest;
        const wheelRadius = this.params.wheelRadius;
        const wheelMassRatio = this.params.wheelMassRatio ?? 0.06;
        const wheelMass = Math.max(mass * wheelMassRatio, 1);
        const bodyMass = Math.max(mass - 2 * wheelMass, mass * 0.6);
        const tireK = this.params.tireK ?? this.params.suspensionK * 6;
        const tireC = this.params.tireC ?? this.params.suspensionC * 2;

        const frontX = this.state.pos.x + halfBase;
        const rearX = this.state.pos.x - halfBase;
        const pitchOffset = Math.sin(this.state.pitch) * halfBase;
        const bodyAnchorFrontY = this.state.bodyY + pitchOffset;
        const bodyAnchorRearY = this.state.bodyY - pitchOffset;
        const bodyAnchorFrontVel = this.state.bodyVel + this.state.pitchVel * halfBase;
        const bodyAnchorRearVel = this.state.bodyVel - this.state.pitchVel * halfBase;

        const frontGround = groundHeight(frontX);
        const rearGround = groundHeight(rearX);
        let frontCompression = rest - (bodyAnchorFrontY - this.state.wheelFrontY);
        let rearCompression = rest - (bodyAnchorRearY - this.state.wheelRearY);
        const frontRelVel = bodyAnchorFrontVel - this.state.wheelFrontVel;
        const rearRelVel = bodyAnchorRearVel - this.state.wheelRearVel;
        const frontSuspForce =
          this.params.suspensionK * frontCompression - this.params.suspensionC * frontRelVel;
        const rearSuspForce =
          this.params.suspensionK * rearCompression - this.params.suspensionC * rearRelVel;

        let frontTireForce = 0;
        const frontPen = frontGround - (this.state.wheelFrontY - wheelRadius);
        if (frontPen > 0) {
          frontTireForce = tireK * frontPen - tireC * this.state.wheelFrontVel;
          if (frontTireForce < 0) frontTireForce = 0;
        }
        let rearTireForce = 0;
        const rearPen = rearGround - (this.state.wheelRearY - wheelRadius);
        if (rearPen > 0) {
          rearTireForce = tireK * rearPen - tireC * this.state.wheelRearVel;
          if (rearTireForce < 0) rearTireForce = 0;
        }

        const frontWheelAcc =
          (frontTireForce - frontSuspForce - wheelMass * EARTH_G) / wheelMass;
        const rearWheelAcc =
          (rearTireForce - rearSuspForce - wheelMass * EARTH_G) / wheelMass;
        this.state.wheelFrontVel += frontWheelAcc * dt;
        this.state.wheelRearVel += rearWheelAcc * dt;
        this.state.wheelFrontY += this.state.wheelFrontVel * dt;
        this.state.wheelRearY += this.state.wheelRearVel * dt;

        const frontMinY = frontGround + wheelRadius;
        if (this.state.wheelFrontY < frontMinY) {
          this.state.wheelFrontY = frontMinY;
          this.state.wheelFrontVel = Math.max(this.state.wheelFrontVel, 0);
        }
        const rearMinY = rearGround + wheelRadius;
        if (this.state.wheelRearY < rearMinY) {
          this.state.wheelRearY = rearMinY;
          this.state.wheelRearVel = Math.max(this.state.wheelRearVel, 0);
        }

        const bodyForce = frontSuspForce + rearSuspForce - bodyMass * EARTH_G;
        this.state.bodyVel += (bodyForce / bodyMass) * dt;
        this.state.bodyY += this.state.bodyVel * dt;

        const pitchInertia = bodyMass * wheelBase * wheelBase * 0.25;
        const pitchTorque = (frontSuspForce - rearSuspForce) * halfBase;
        this.state.pitchVel += (pitchTorque / pitchInertia) * dt;
        this.state.pitchVel -= this.state.pitchVel * 0.4 * dt;
        this.state.pitch += this.state.pitchVel * dt;
        this.state.pitch = clamp(this.state.pitch, -0.35, 0.35);

        const minBodyY =
          Math.max(this.state.wheelFrontY, this.state.wheelRearY) + rest * 0.4;
        if (this.state.bodyY < minBodyY) {
          this.state.bodyY = minBodyY;
          this.state.bodyVel = Math.max(this.state.bodyVel, 0);
        }

        let frontLoad = Math.max(frontTireForce, 0);
        let rearLoad = Math.max(rearTireForce, 0);
        if (frontLoad + rearLoad > 0) {
          const accelLongPrev = this.state.accelLong || 0;
          const transfer = (mass * accelLongPrev * this.params.cgHeight) / wheelBase;
          frontLoad = Math.max(frontLoad - transfer, 0);
          rearLoad = Math.max(rearLoad + transfer, 0);
        }

        let u = this.state.vel.x;
        let v = this.state.vel.y;
        let r = this.state.yawRate;

        const uFront = u;
        const vFront = v + r * halfBase;
        const uRear = u;
        const vRear = v - r * halfBase;

        const speedFloor = 0.6;
        const slipAngleFront = Math.atan2(vFront, Math.max(Math.abs(uFront), speedFloor)) - steer;
        const slipAngleRear = Math.atan2(vRear, Math.max(Math.abs(uRear), speedFloor));

        const denomFront = Math.max(Math.abs(uFront), speedFloor);
        const denomRear = Math.max(Math.abs(uRear), speedFloor);
        let slipRatioFront =
          (this.state.wheelOmegaFront * wheelRadius - uFront) / denomFront;
        let slipRatioRear = (this.state.wheelOmegaRear * wheelRadius - uRear) / denomRear;
        slipRatioFront = clamp(slipRatioFront, -3, 3);
        slipRatioRear = clamp(slipRatioRear, -3, 3);

        const corneringFront = this.params.corneringFront;
        const corneringRear = this.params.corneringRear;
        const longStiffness = this.params.longStiffness;
        let { fx: fxFront, fy: fyFront } = resolveTireForces(
          slipRatioFront,
          slipAngleFront,
          frontLoad,
          localGrip,
          longStiffness,
          corneringFront
        );
        let { fx: fxRear, fy: fyRear } = resolveTireForces(
          slipRatioRear,
          slipAngleRear,
          rearLoad,
          localGrip,
          longStiffness,
          corneringRear
        );

        const wheelInertia = this.params.wheelInertia;
        const engineTorque = this.params.engineForce * this.params.throttle * wheelRadius;
        const brakeTorque = this.params.brakeForce * this.params.brake * wheelRadius;
        const brakeSignF = Math.sign(this.state.wheelOmegaFront || uFront || 1);
        const brakeSignR = Math.sign(this.state.wheelOmegaRear || uRear || 1);
        const torqueFront = -brakeTorque * brakeSignF - fxFront * wheelRadius;
        const torqueRear = engineTorque - brakeTorque * brakeSignR - fxRear * wheelRadius;
        this.state.wheelOmegaFront += (torqueFront / wheelInertia) * dt;
        this.state.wheelOmegaRear += (torqueRear / wheelInertia) * dt;
        this.state.wheelAngleFront += this.state.wheelOmegaFront * dt;
        this.state.wheelAngleRear += this.state.wheelOmegaRear * dt;
        const tau = Math.PI * 2;
        if (this.state.wheelAngleFront > tau || this.state.wheelAngleFront < -tau) {
          this.state.wheelAngleFront %= tau;
        }
        if (this.state.wheelAngleRear > tau || this.state.wheelAngleRear < -tau) {
          this.state.wheelAngleRear %= tau;
        }

        const fxTotal = fxRear + fxFront * Math.cos(steer) - fyFront * Math.sin(steer);
        const fyTotal = fyRear + fyFront * Math.cos(steer) + fxFront * Math.sin(steer);

        const dragForce = this.params.drag * u * Math.abs(u);
        const rollingForce = localRolling * Math.sign(u || 1);
        const slopeForce = mass * EARTH_G * groundSlope(this.state.pos.x);
        const fxResist = dragForce + rollingForce + slopeForce;
        const fxNet = fxTotal - fxResist;

        const axBody = fxNet / mass;
        const ayBody = fyTotal / mass;
        const ax = axBody + r * v;
        const ay = ayBody - r * u;
        const inertia = mass * wheelBase * wheelBase * 0.25;
        const yawAccel =
          (halfBase * (fyFront * Math.cos(steer) + fxFront * Math.sin(steer)) -
            halfBase * fyRear) /
          inertia;

        u += ax * dt;
        v += ay * dt;
        r += yawAccel * dt;

        this.state.heading += r * dt;
        const cosH = Math.cos(this.state.heading);
        const sinH = Math.sin(this.state.heading);
        let vx = u * cosH - v * sinH;
        let vy = u * sinH + v * cosH;
        this.state.pos.x += vx * dt;
        this.state.pos.y += vy * dt;

        const bounce = 0.25;
        if (this.state.pos.y < bounds.bottom) {
          this.state.pos.y = bounds.bottom;
          vy = Math.abs(vy) * bounce;
        }
        if (this.state.pos.y > bounds.top) {
          this.state.pos.y = bounds.top;
          vy = -Math.abs(vy) * bounce;
        }
        u = vx * cosH + vy * sinH;
        v = -vx * sinH + vy * cosH;

        const pitchOffset2 = Math.sin(this.state.pitch) * halfBase;
        frontCompression = rest - (this.state.bodyY + pitchOffset2 - this.state.wheelFrontY);
        rearCompression = rest - (this.state.bodyY - pitchOffset2 - this.state.wheelRearY);

        this.state.vel = vec(u, v);
        this.state.velWorld = vec(vx, vy);
        this.state.yawRate = r;
        this.state.speed = Math.hypot(vx, vy);
        this.state.accel = ax;
        this.state.accelLong = axBody;
        this.state.accelLat = ayBody;
        this.state.turnRadius = Math.abs(r) > 0.001 ? Math.abs(u / r) : 0;
        this.state.frontCompression = Math.max(frontCompression, 0);
        this.state.rearCompression = Math.max(rearCompression, 0);
        this.state.slipFront = slipRatioFront;
        this.state.slipRear = slipRatioRear;

        this.state.trail.push(vec(this.state.pos.x, this.state.pos.y));
        if (this.state.trail.length > 180) {
          this.state.trail.shift();
        }
      },
      render(ctx2d, dims) {
        const split = dims.height * 0.62;
        const gap = 14;
        const topRect = {
          x: dims.x,
          y: dims.y,
          width: dims.width,
          height: split - gap / 2,
        };
        const sideRect = {
          x: dims.x,
          y: dims.y + split + gap / 2,
          width: dims.width,
          height: dims.height - split - gap / 2,
        };

        const viewWidth = bounds.right - bounds.left;
        const viewHeight = bounds.top - bounds.bottom;
        const centerY = (bounds.bottom + bounds.top) / 2;
        const viewLeft = this.state.pos.x - viewWidth / 2;
        const viewRight = this.state.pos.x + viewWidth / 2;

        const viewTop = makeCenteredAroundView(
          topRect,
          viewWidth,
          viewHeight,
          0.9,
          vec(this.state.pos.x, centerY)
        );
        drawGrid(ctx2d, viewTop, 1, "rgba(31, 44, 51, 0.04)");

        sandZones.forEach((zone) => {
          const zoneLeft = Math.max(zone.start, viewLeft);
          const zoneRight = Math.min(zone.end, viewRight);
          if (zoneRight <= zoneLeft) return;
          const topLeft = viewTop.toScreen({ x: zoneLeft, y: bounds.top });
          const bottomRight = viewTop.toScreen({ x: zoneRight, y: bounds.bottom });
          ctx2d.fillStyle = "rgba(208, 185, 125, 0.25)";
          ctx2d.fillRect(
            topLeft.x,
            topLeft.y,
            bottomRight.x - topLeft.x,
            bottomRight.y - topLeft.y
          );
          drawSandGrains(
            ctx2d,
            viewTop,
            { left: zoneLeft, right: zoneRight, bottom: bounds.bottom, top: bounds.top },
            0.5,
            0.72,
            "rgba(170, 140, 90, 0.45)"
          );
        });

        const bottomLeft = viewTop.toScreen({ x: viewLeft, y: bounds.bottom });
        const topRight = viewTop.toScreen({ x: viewRight, y: bounds.top });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.25)";
        ctx2d.lineWidth = 1.5;
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        if (this.state.trail.length > 1) {
          ctx2d.strokeStyle = "rgba(90, 143, 123, 0.6)";
          ctx2d.lineWidth = 2;
          ctx2d.beginPath();
          this.state.trail.forEach((point, index) => {
            const screen = viewTop.toScreen(point);
            if (index === 0) {
              ctx2d.moveTo(screen.x, screen.y);
            } else {
              ctx2d.lineTo(screen.x, screen.y);
            }
          });
          ctx2d.stroke();
        }

        const carLength = 1.4;
        const carWidth = 0.7;
        const carScreen = viewTop.toScreen(this.state.pos);
        ctx2d.save();
        ctx2d.translate(carScreen.x, carScreen.y);
        ctx2d.rotate(-this.state.heading);
        ctx2d.fillStyle = "#c4714c";
        ctx2d.fillRect(
          -(carLength * viewTop.scale) / 2,
          -(carWidth * viewTop.scale) / 2,
          carLength * viewTop.scale,
          carWidth * viewTop.scale
        );
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.fillRect(
          carLength * viewTop.scale * 0.1,
          -(carWidth * viewTop.scale) / 4,
          carLength * viewTop.scale * 0.3,
          carWidth * viewTop.scale * 0.5
        );
        ctx2d.restore();

        const velVec = this.state.velWorld || vec(0, 0);
        drawArrow(ctx2d, carScreen, viewTop.vecToScreen(scale(velVec, 0.35)), "#1f4e5f");

        const sideScale = Math.min(
          sideRect.width / (viewWidth + 2),
          sideRect.height / (sideHeight + 1.4)
        );
        const sideCenterX = sideRect.x + sideRect.width / 2;
        const sideOriginX = sideCenterX - this.state.pos.x * sideScale;
        const sideOriginY = sideRect.y + sideRect.height - sideScale * 0.5;
        const viewSide = makeView(sideOriginX, sideOriginY, sideScale);

        const groundMin = -1.4;
        ctx2d.beginPath();
        const start = viewSide.toScreen({ x: viewLeft, y: groundMin });
        ctx2d.moveTo(start.x, start.y);
        for (let x = viewLeft; x <= viewRight; x += 0.25) {
          const point = viewSide.toScreen({ x, y: groundHeight(x) });
          ctx2d.lineTo(point.x, point.y);
        }
        const end = viewSide.toScreen({ x: viewRight, y: groundMin });
        ctx2d.lineTo(end.x, end.y);
        ctx2d.closePath();
        ctx2d.fillStyle = "rgba(90, 143, 123, 0.25)";
        ctx2d.fill();

        sandZones.forEach((zone) => {
          const zoneLeft = Math.max(zone.start, viewLeft);
          const zoneRight = Math.min(zone.end, viewRight);
          if (zoneRight <= zoneLeft) return;
          const left = viewSide.toScreen({ x: zoneLeft, y: groundMin });
          const right = viewSide.toScreen({ x: zoneRight, y: groundMin });
          const topLeft = viewSide.toScreen({ x: zoneLeft, y: groundHeight(zoneLeft) + 0.2 });
          ctx2d.fillStyle = "rgba(208, 185, 125, 0.35)";
          ctx2d.fillRect(left.x, topLeft.y, right.x - left.x, left.y - topLeft.y);
        });

        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.45)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        let groundStarted = false;
        for (let x = viewLeft; x <= viewRight; x += 0.3) {
          const point = viewSide.toScreen({ x, y: groundHeight(x) });
          if (!groundStarted) {
            ctx2d.moveTo(point.x, point.y);
            groundStarted = true;
          } else {
            ctx2d.lineTo(point.x, point.y);
          }
        }
        ctx2d.stroke();

        const halfBase = this.params.wheelBase / 2;
        const wheelRadius = this.params.wheelRadius;
        const frontX = this.state.pos.x + halfBase;
        const rearX = this.state.pos.x - halfBase;
        const frontCenterY = this.state.wheelFrontY;
        const rearCenterY = this.state.wheelRearY;

        const bodyCenter = viewSide.toScreen({ x: this.state.pos.x, y: this.state.bodyY });
        const bodyLength = 2.4;
        const bodyHeight = 0.6;
        ctx2d.save();
        ctx2d.translate(bodyCenter.x, bodyCenter.y);
        ctx2d.rotate(-this.state.pitch);
        ctx2d.fillStyle = "rgba(196, 113, 76, 0.9)";
        ctx2d.fillRect(
          -(bodyLength * viewSide.scale) / 2,
          -(bodyHeight * viewSide.scale) / 2,
          bodyLength * viewSide.scale,
          bodyHeight * viewSide.scale
        );
        ctx2d.restore();

        const frontWheel = viewSide.toScreen({ x: frontX, y: frontCenterY });
        const rearWheel = viewSide.toScreen({ x: rearX, y: rearCenterY });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
        ctx2d.beginPath();
        ctx2d.moveTo(frontWheel.x, frontWheel.y);
        ctx2d.lineTo(bodyCenter.x, bodyCenter.y);
        ctx2d.moveTo(rearWheel.x, rearWheel.y);
        ctx2d.lineTo(bodyCenter.x, bodyCenter.y);
        ctx2d.stroke();

        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(frontWheel.x, frontWheel.y, wheelRadius * viewSide.scale, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.beginPath();
        ctx2d.arc(rearWheel.x, rearWheel.y, wheelRadius * viewSide.scale, 0, Math.PI * 2);
        ctx2d.fill();
        const spoke = wheelRadius * viewSide.scale * 0.9;
        ctx2d.strokeStyle = "rgba(245, 247, 250, 0.7)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        ctx2d.moveTo(frontWheel.x, frontWheel.y);
        ctx2d.lineTo(
          frontWheel.x + Math.cos(this.state.wheelAngleFront) * spoke,
          frontWheel.y - Math.sin(this.state.wheelAngleFront) * spoke
        );
        ctx2d.moveTo(rearWheel.x, rearWheel.y);
        ctx2d.lineTo(
          rearWheel.x + Math.cos(this.state.wheelAngleRear) * spoke,
          rearWheel.y - Math.sin(this.state.wheelAngleRear) * spoke
        );
        ctx2d.stroke();

        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.25)";
        ctx2d.beginPath();
        ctx2d.moveTo(sideRect.x, sideRect.y + 0.5);
        ctx2d.lineTo(sideRect.x + sideRect.width, sideRect.y + 0.5);
        ctx2d.stroke();

        return viewTop;
      },
      getData() {
        return [
          { label: "Speed", value: this.state.speed, unit: "m/s" },
          { label: "Long accel", value: this.state.accelLong, unit: "m/s^2" },
          { label: "Lat accel", value: this.state.accelLat, unit: "m/s^2" },
          { label: "Yaw rate", value: this.state.yawRate, unit: "rad/s" },
          { label: "Front slip", value: this.state.slipFront, unit: "" },
          { label: "Rear slip", value: this.state.slipRear, unit: "" },
        ];
      },
    };
  }
  function makeOrbitScenario(config) {
    const electronCount = config.count || 1;
    const baseRadius = config.radius || 2;

    return {
      key: config.key,
      label: config.label,
      params: {
        k: config.k ?? 6,
        nucleusCharge: config.nucleusCharge ?? 8,
        electronCharge: config.electronCharge ?? -1,
        damping: config.damping ?? 0.02,
        mass: config.mass ?? 1,
      },
      controls: [
        { key: "k", label: "Coulomb k", min: 2, max: 12, step: 0.2, unit: "N*m^2/C^2" },
        { key: "damping", label: "Damping", min: 0, max: 0.2, step: 0.01, unit: "1/s" },
      ],
      state: {
        electrons: [],
        avgRadius: 0,
        avgSpeed: 0,
      },
      reset() {
        this.state.electrons = [];
        for (let i = 0; i < electronCount; i += 1) {
          const angle = (i / electronCount) * Math.PI * 2;
          const radius = baseRadius + i * 0.2;
          const speed = Math.sqrt(
            Math.abs(
              (this.params.k * this.params.nucleusCharge * this.params.electronCharge) /
                (this.params.mass * radius)
            )
          );
          this.state.electrons.push({
            pos: vec(Math.cos(angle) * radius, Math.sin(angle) * radius),
            vel: vec(-Math.sin(angle) * speed, Math.cos(angle) * speed),
          });
        }
        this.state.avgRadius = baseRadius;
        this.state.avgSpeed = 0;
      },
      update(dt) {
        const nucleus = vec(0, 0);
        const forces = this.state.electrons.map(() => vec(0, 0));

        this.state.electrons.forEach((electron, index) => {
          const rVec = sub(electron.pos, nucleus);
          const dist = Math.max(length(rVec), 0.2);
          const dir = scale(rVec, 1 / dist);
          const forceMag =
            (this.params.k * this.params.nucleusCharge * this.params.electronCharge) /
            (dist * dist);
          forces[index] = add(forces[index], scale(dir, forceMag));
        });

        for (let i = 0; i < this.state.electrons.length; i += 1) {
          for (let j = i + 1; j < this.state.electrons.length; j += 1) {
            const rVec = sub(this.state.electrons[i].pos, this.state.electrons[j].pos);
            const dist = Math.max(length(rVec), 0.2);
            const dir = scale(rVec, 1 / dist);
            const repMag =
              (this.params.k * this.params.electronCharge * this.params.electronCharge) /
              (dist * dist);
            forces[i] = add(forces[i], scale(dir, repMag));
            forces[j] = add(forces[j], scale(dir, -repMag));
          }
        }

        let radiusSum = 0;
        let speedSum = 0;

        this.state.electrons.forEach((electron, index) => {
          forces[index] = add(forces[index], scale(electron.vel, -this.params.damping));
          const acc = scale(forces[index], 1 / this.params.mass);
          electron.vel.x += acc.x * dt;
          electron.vel.y += acc.y * dt;
          electron.pos.x += electron.vel.x * dt;
          electron.pos.y += electron.vel.y * dt;

          radiusSum += length(electron.pos);
          speedSum += length(electron.vel);
        });

        const count = this.state.electrons.length || 1;
        this.state.avgRadius = radiusSum / count;
        this.state.avgSpeed = speedSum / count;
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, 8, 8, 0.8);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.05)");

        const nucleusScreen = view.toScreen({ x: 0, y: 0 });
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(nucleusScreen.x, nucleusScreen.y, 12, 0, Math.PI * 2);
        ctx2d.fill();

        this.state.electrons.forEach((electron) => {
          const screen = view.toScreen(electron.pos);
          ctx2d.fillStyle = "#1f4e5f";
          ctx2d.beginPath();
          ctx2d.arc(screen.x, screen.y, 7, 0, Math.PI * 2);
          ctx2d.fill();
        });

        return view;
      },
      getData() {
        return [
          { label: "Avg radius", value: this.state.avgRadius, unit: "m" },
          { label: "Avg speed", value: this.state.avgSpeed, unit: "m/s" },
          { label: "Nucleus charge", value: this.params.nucleusCharge, unit: "C" },
          { label: "Electron charge", value: this.params.electronCharge, unit: "C" },
          { label: "Coulomb k", value: this.params.k, unit: "N*m^2/C^2" },
        ];
      },
    };
  }

  function makeBondScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        k: config.k ?? 12,
        damping: config.damping ?? 0.2,
        restLength: config.restLength ?? 2,
      },
      controls: [
        { key: "mass", label: "Mass", min: 0.5, max: 2, step: 0.05, unit: "kg" },
        { key: "k", label: "Bond k", min: 5, max: 30, step: 0.5, unit: "N/m" },
        { key: "damping", label: "Damping", min: 0, max: 1, step: 0.05, unit: "1/s" },
        { key: "restLength", label: "Rest length", min: 1, max: 3, step: 0.1, unit: "m" },
      ],
      state: {
        posA: vec(0, 0),
        posB: vec(0, 0),
        velA: vec(0, 0),
        velB: vec(0, 0),
        force: vec(0, 0),
      },
      reset() {
        const half = this.params.restLength / 2;
        this.state.posA = vec(-half, 0);
        this.state.posB = vec(half, 0);
        this.state.velA = vec(0, 0);
        this.state.velB = vec(0, 0);
        this.state.force = vec(0, 0);
      },
      update(dt) {
        const delta = sub(this.state.posB, this.state.posA);
        const dist = Math.max(length(delta), 0.2);
        const dir = scale(delta, 1 / dist);
        const stretch = dist - this.params.restLength;
        const relVel = sub(this.state.velB, this.state.velA);
        const relSpeed = dot(relVel, dir);
        const springForce = scale(dir, this.params.k * stretch);
        const dampingForce = scale(dir, -this.params.damping * relSpeed);
        const force = add(springForce, dampingForce);

        const accA = scale(force, 1 / this.params.mass);
        const accB = scale(force, -1 / this.params.mass);

        this.state.velA.x += accA.x * dt;
        this.state.velA.y += accA.y * dt;
        this.state.velB.x += accB.x * dt;
        this.state.velB.y += accB.y * dt;

        this.state.posA.x += this.state.velA.x * dt;
        this.state.posA.y += this.state.velA.y * dt;
        this.state.posB.x += this.state.velB.x * dt;
        this.state.posB.y += this.state.velB.y * dt;

        this.state.force = force;
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, 6, 4, 0.8);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.05)");

        const a = view.toScreen(this.state.posA);
        const b = view.toScreen(this.state.posB);
        drawSpring(ctx2d, a, b, 6, 6);

        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(a.x, a.y, 10, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(b.x, b.y, 10, 0, Math.PI * 2);
        ctx2d.fill();

        drawForceArrow(view, this.state.posA, this.state.force, "#1f4e5f", 0.08, 80);

        return view;
      },
      getData() {
        return [
          { label: "Bond length", value: length(sub(this.state.posB, this.state.posA)), unit: "m" },
          { label: "Force", value: length(this.state.force), unit: "N" },
          { label: "Relative speed", value: length(sub(this.state.velB, this.state.velA)), unit: "m/s" },
          { label: "Mass", value: this.params.mass, unit: "kg" },
          { label: "Rest length", value: this.params.restLength, unit: "m" },
        ];
      },
    };
  }
  function makeBrownianScenario(config) {
    const bounds = { left: 0, right: 10, bottom: 0, top: 6 };

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        temperature: config.temperature ?? 2.5,
        drag: config.drag ?? 0.6,
      },
      controls: [
        { key: "temperature", label: "Temperature", min: 0.5, max: 5, step: 0.1, unit: "" },
        { key: "drag", label: "Drag", min: 0, max: 2, step: 0.05, unit: "1/s" },
      ],
      state: {
        pos: vec(5, 3),
        vel: vec(0, 0),
        energy: 0,
        trail: [],
      },
      reset() {
        this.state.pos = vec(5, 3);
        this.state.vel = vec(0, 0);
        this.state.energy = 0;
        this.state.trail = [];
      },
      update(dt) {
        const randomForce = vec(randomInRange(-1, 1), randomInRange(-1, 1));
        const dragForce = scale(this.state.vel, -this.params.drag);
        const force = add(scale(randomForce, this.params.temperature), dragForce);
        const acc = scale(force, 1 / this.params.mass);

        this.state.vel.x += acc.x * dt;
        this.state.vel.y += acc.y * dt;
        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;

        if (this.state.pos.x < bounds.left) {
          this.state.pos.x = bounds.left;
          this.state.vel.x *= -0.8;
        }
        if (this.state.pos.x > bounds.right) {
          this.state.pos.x = bounds.right;
          this.state.vel.x *= -0.8;
        }
        if (this.state.pos.y < bounds.bottom) {
          this.state.pos.y = bounds.bottom;
          this.state.vel.y *= -0.8;
        }
        if (this.state.pos.y > bounds.top) {
          this.state.pos.y = bounds.top;
          this.state.vel.y *= -0.8;
        }

        this.state.energy = 0.5 * this.params.mass * Math.pow(length(this.state.vel), 2);

        this.state.trail.push(vec(this.state.pos.x, this.state.pos.y));
        if (this.state.trail.length > 100) {
          this.state.trail.shift();
        }
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, 10, 6, 0.6);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.05)");

        const bottomLeft = view.toScreen({ x: bounds.left, y: bounds.bottom });
        const topRight = view.toScreen({ x: bounds.right, y: bounds.top });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.2)";
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        if (this.state.trail.length > 1) {
          ctx2d.strokeStyle = "rgba(90, 143, 123, 0.4)";
          ctx2d.beginPath();
          this.state.trail.forEach((point, index) => {
            const screen = view.toScreen(point);
            if (index === 0) {
              ctx2d.moveTo(screen.x, screen.y);
            } else {
              ctx2d.lineTo(screen.x, screen.y);
            }
          });
          ctx2d.stroke();
        }

        const particle = view.toScreen(this.state.pos);
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(particle.x, particle.y, 9, 0, Math.PI * 2);
        ctx2d.fill();
        return view;
      },
      getData() {
        return [
          { label: "Speed", value: length(this.state.vel), unit: "m/s" },
          { label: "Energy", value: this.state.energy, unit: "J" },
          { label: "Temperature", value: this.params.temperature, unit: "" },
          { label: "Drag", value: this.params.drag, unit: "1/s" },
          { label: "Mass", value: this.params.mass, unit: "kg" },
        ];
      },
    };
  }

  function makeQuantumWaveScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mode: config.mode ?? 2,
        frequency: config.frequency ?? 0.8,
        amplitude: config.amplitude ?? 1,
      },
      controls: [
        { key: "mode", label: "Mode", min: 1, max: 6, step: 1, unit: "" },
        { key: "frequency", label: "Frequency", min: 0.2, max: 2, step: 0.05, unit: "Hz" },
      ],
      state: {
        phase: 0,
      },
      reset() {
        this.state.phase = 0;
      },
      update(dt) {
        this.state.phase += 2 * Math.PI * this.params.frequency * dt;
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, 10, 4, 0.6);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.05)");

        const points = 120;
        ctx2d.strokeStyle = "rgba(31, 78, 95, 0.9)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        for (let i = 0; i <= points; i += 1) {
          const x = (i / points) * 10;
          const phase =
            (this.params.mode * Math.PI * x) / 10 + this.state.phase;
          const y = Math.sin(phase) * this.params.amplitude;
          const screen = view.toScreen({ x, y });
          if (i === 0) {
            ctx2d.moveTo(screen.x, screen.y);
          } else {
            ctx2d.lineTo(screen.x, screen.y);
          }
        }
        ctx2d.stroke();

        return view;
      },
      getData() {
        const wavelength = 10 / this.params.mode;
        const energy = this.params.frequency * this.params.mode;
        return [
          { label: "Mode", value: this.params.mode, unit: "" },
          { label: "Frequency", value: this.params.frequency, unit: "Hz" },
          { label: "Wavelength", value: wavelength, unit: "m" },
          { label: "Energy", value: energy, unit: "a.u." },
          { label: "Amplitude", value: this.params.amplitude, unit: "" },
        ];
      },
    };
  }
  function makeMeshScenario(config) {
    const rows = config.rows || 6;
    const cols = config.cols || 8;
    const spacing = config.spacing || 0.6;
    const meshWidth = (cols - 1) * spacing;
    const meshHeight = (rows - 1) * spacing;

    function nodeIndex(r, c) {
      return r * cols + c;
    }

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 0.6,
        k: config.k ?? 50,
        damping: config.damping ?? 0.6,
        gravity: config.gravity ?? 4,
        wind: config.wind ?? 0,
        viewZoom: config.viewZoom ?? 1,
      },
      controls: [
        { key: "mass", label: "Mass", min: 0.2, max: 1.5, step: 0.05, unit: "kg" },
        { key: "k", label: "Stiffness", min: 10, max: 120, step: 1, unit: "N/m" },
        { key: "damping", label: "Damping", min: 0, max: 1.5, step: 0.05, unit: "1/s" },
        { key: "gravity", label: "Gravity", min: 0, max: 8, step: 0.2, unit: "m/s^2" },
        { key: "wind", label: "Wind", min: -6, max: 6, step: 0.2, unit: "m/s^2" },
        { key: "viewZoom", label: "View zoom", min: 0.6, max: 2, step: 0.05, unit: "x" },
      ],
      state: {
        nodes: [],
        vels: [],
        anchors: [],
        pinned: [],
        springs: [],
        dragIndex: null,
        time: 0,
        cameraOffset: vec(0, 0),
        cameraDragStart: vec(0, 0),
        cameraOffsetStart: vec(0, 0),
        cameraDragging: false,
        viewScale: 1,
      },
      reset() {
        const width = (cols - 1) * spacing;
        const height = (rows - 1) * spacing;
        const startX = -width / 2;
        const startY = height / 2;

        this.state.nodes = [];
        this.state.vels = [];
        this.state.anchors = [];
        this.state.pinned = [];
        this.state.springs = [];
        this.state.dragIndex = null;
        this.state.time = 0;
        this.state.cameraOffset = vec(0, 0);
        this.state.cameraDragStart = vec(0, 0);
        this.state.cameraOffsetStart = vec(0, 0);
        this.state.cameraDragging = false;
        this.state.viewScale = 1;

        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const pos = vec(startX + c * spacing, startY - r * spacing);
            this.state.nodes.push(vec(pos.x, pos.y));
            this.state.vels.push(vec(0, 0));
            this.state.anchors.push(vec(pos.x, pos.y));
            const isPinned = config.pin ? config.pin(r, c, rows, cols) : false;
            this.state.pinned.push(isPinned);

            if (c + 1 < cols) {
              this.state.springs.push({
                a: nodeIndex(r, c),
                b: nodeIndex(r, c + 1),
                rest: spacing,
              });
            }
            if (r + 1 < rows) {
              this.state.springs.push({
                a: nodeIndex(r, c),
                b: nodeIndex(r + 1, c),
                rest: spacing,
              });
            }
            if (config.diagonals && r + 1 < rows && c + 1 < cols) {
              this.state.springs.push({
                a: nodeIndex(r, c),
                b: nodeIndex(r + 1, c + 1),
                rest: spacing * Math.SQRT2,
              });
              this.state.springs.push({
                a: nodeIndex(r + 1, c),
                b: nodeIndex(r, c + 1),
                rest: spacing * Math.SQRT2,
              });
            }
          }
        }

        if (config.impulse) {
          const centerIndex = nodeIndex(Math.floor(rows / 2), Math.floor(cols / 2));
          this.state.vels[centerIndex].y = config.impulse;
        }
      },
      update(dt) {
        this.state.time += dt;
        const forces = this.state.nodes.map(() => vec(0, 0));

        this.state.nodes.forEach((_, i) => {
          forces[i].x += this.params.wind;
          forces[i].y -= this.params.gravity;
        });

        this.state.springs.forEach((spring) => {
          const a = this.state.nodes[spring.a];
          const b = this.state.nodes[spring.b];
          const delta = sub(b, a);
          const dist = Math.max(length(delta), 0.01);
          const dir = scale(delta, 1 / dist);
          const stretch = dist - spring.rest;
          const force = scale(dir, this.params.k * stretch);
          forces[spring.a] = add(forces[spring.a], force);
          forces[spring.b] = add(forces[spring.b], scale(force, -1));
        });

        this.state.nodes.forEach((_, i) => {
          forces[i] = add(forces[i], scale(this.state.vels[i], -this.params.damping));
        });

        if (config.drive) {
          const driveIndex = config.drive.index ?? 0;
          const driveForce =
            config.drive.amplitude *
            Math.sin(this.state.time * config.drive.frequency * 2 * Math.PI);
          forces[driveIndex] = add(forces[driveIndex], vec(0, driveForce));
        }

        this.state.nodes.forEach((node, i) => {
          if (this.state.pinned[i]) {
            this.state.nodes[i] = vec(this.state.anchors[i].x, this.state.anchors[i].y);
            this.state.vels[i] = vec(0, 0);
            return;
          }
          if (this.state.dragIndex === i) {
            this.state.vels[i] = vec(0, 0);
            return;
          }
          const acc = scale(forces[i], 1 / this.params.mass);
          this.state.vels[i].x += acc.x * dt;
          this.state.vels[i].y += acc.y * dt;
          this.state.nodes[i].x += this.state.vels[i].x * dt;
          this.state.nodes[i].y += this.state.vels[i].y * dt;
        });
      },
      render(ctx2d, dims) {
        const view = makeCenteredAroundView(
          dims,
          meshWidth,
          meshHeight,
          0.8,
          this.state.cameraOffset,
          this.params.viewZoom
        );
        this.state.viewScale = view.scale;
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.04)");

        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
        ctx2d.lineWidth = 1.5;
        this.state.springs.forEach((spring) => {
          const a = view.toScreen(this.state.nodes[spring.a]);
          const b = view.toScreen(this.state.nodes[spring.b]);
          ctx2d.beginPath();
          ctx2d.moveTo(a.x, a.y);
          ctx2d.lineTo(b.x, b.y);
          ctx2d.stroke();
        });

        this.state.nodes.forEach((node, i) => {
          const screen = view.toScreen(node);
          ctx2d.fillStyle = this.state.pinned[i] ? "#c4714c" : "#1f4e5f";
          ctx2d.beginPath();
          ctx2d.arc(screen.x, screen.y, 4, 0, Math.PI * 2);
          ctx2d.fill();
        });

        return view;
      },
      getData() {
        let maxDisp = 0;
        let speedSum = 0;
        this.state.nodes.forEach((node, i) => {
          const disp = length(sub(node, this.state.anchors[i]));
          if (disp > maxDisp) {
            maxDisp = disp;
          }
          speedSum += length(this.state.vels[i]);
        });
        const avgSpeed = speedSum / (this.state.nodes.length || 1);
        return [
          { label: "Max displacement", value: maxDisp, unit: "m" },
          { label: "Avg speed", value: avgSpeed, unit: "m/s" },
          { label: "Stiffness", value: this.params.k, unit: "N/m" },
          { label: "Gravity", value: this.params.gravity, unit: "m/s^2" },
          { label: "Wind", value: this.params.wind, unit: "m/s^2" },
        ];
      },
      onPointerDown(info) {
        let nearest = null;
        let nearestDist = Infinity;
        this.state.nodes.forEach((node, i) => {
          const dist = length(sub(info.world, node));
          if (dist < nearestDist) {
            nearestDist = dist;
            nearest = i;
          }
        });
        if (nearest !== null && nearestDist < 0.3 && !this.state.pinned[nearest]) {
          this.state.dragIndex = nearest;
          this.state.cameraDragging = false;
          return;
        }
        this.state.cameraDragging = true;
        this.state.cameraDragStart = vec(info.screen.x, info.screen.y);
        this.state.cameraOffsetStart = vec(this.state.cameraOffset.x, this.state.cameraOffset.y);
      },
      onPointerMove(info) {
        if (this.state.dragIndex !== null) {
          this.state.nodes[this.state.dragIndex] = vec(info.world.x, info.world.y);
          this.state.vels[this.state.dragIndex] = vec(0, 0);
          return;
        }
        if (!this.state.cameraDragging) return;
        const scaleValue = this.state.viewScale || 1;
        const dx = info.screen.x - this.state.cameraDragStart.x;
        const dy = info.screen.y - this.state.cameraDragStart.y;
        this.state.cameraOffset = vec(
          this.state.cameraOffsetStart.x - dx / scaleValue,
          this.state.cameraOffsetStart.y + dy / scaleValue
        );
      },
      onPointerUp() {
        this.state.dragIndex = null;
        this.state.cameraDragging = false;
      },
    };
  }

  function makeBreakableWallScenario(config) {
    const bounds = { left: 0, right: 12, bottom: 0, top: 7 };
    const layout = config.layout || "wall";
    const blockW = config.blockW ?? 0.55;
    const blockH = config.blockH ?? 0.5;
    const gap = config.gap ?? 0.05;
    const wallX = config.wallX ?? 8.5;
    const ballRadius = 0.25;
    const debrisLimit = config.debrisLimit ?? 180;

    const materialMap = {
      brick: {
        fill: "rgba(176, 120, 90, 0.75)",
        stroke: "rgba(90, 60, 40, 0.5)",
        fragmentCount: 4,
        restitution: 0.35,
      },
      glass: {
        fill: "rgba(140, 200, 220, 0.35)",
        stroke: "rgba(180, 230, 245, 0.6)",
        fragmentCount: 9,
        restitution: 0.2,
      },
      concrete: {
        fill: "rgba(140, 140, 145, 0.6)",
        stroke: "rgba(90, 90, 95, 0.5)",
        fragmentCount: 4,
        restitution: 0.25,
      },
    };
    const material = materialMap[config.material] || materialMap.brick;

    function buildBlocks() {
      const blocks = [];
      const cols = config.cols ?? 6;
      const rows = config.rows ?? 5;
      const stepX = blockW + gap;
      const stepY = blockH + gap;
      const width = cols * stepX - gap;
      const left = wallX - width / 2 + blockW / 2;

      if (layout === "tower") {
        const towerCols = 2;
        const towerRows = 8;
        const towerWidth = towerCols * stepX - gap;
        const towerLeft = wallX - towerWidth / 2 + blockW / 2;
        for (let r = 0; r < towerRows; r += 1) {
          for (let c = 0; c < towerCols; c += 1) {
            blocks.push({
              x: towerLeft + c * stepX,
              y: blockH / 2 + r * stepY,
              w: blockW,
              h: blockH,
              alive: true,
            });
          }
        }
        return blocks;
      }

      if (layout === "pyramid") {
        for (let r = 0; r < rows; r += 1) {
          const colsInRow = rows - r;
          const rowWidth = colsInRow * stepX - gap;
          const rowLeft = wallX - rowWidth / 2 + blockW / 2;
          for (let c = 0; c < colsInRow; c += 1) {
            blocks.push({
              x: rowLeft + c * stepX,
              y: blockH / 2 + r * stepY,
              w: blockW,
              h: blockH,
              alive: true,
            });
          }
        }
        return blocks;
      }

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if (layout === "arch" && r < 2 && Math.abs(c - (cols - 1) / 2) < 1.2) {
            continue;
          }
          blocks.push({
            x: left + c * stepX,
            y: blockH / 2 + r * stepY,
            w: blockW,
            h: blockH,
            alive: true,
          });
        }
      }
      return blocks;
    }

    function spawnFragments(state, block, impactVel) {
      const pieces = config.fragmentCount ?? material.fragmentCount;
      const grid = Math.max(2, Math.round(Math.sqrt(pieces)));
      const fragW = block.w / grid;
      const fragH = block.h / grid;
      for (let r = 0; r < grid; r += 1) {
        for (let c = 0; c < grid; c += 1) {
          const x = block.x - block.w / 2 + fragW * (c + 0.5);
          const y = block.y - block.h / 2 + fragH * (r + 0.5);
          state.fragments.push({
            x,
            y,
            w: fragW * 0.9,
            h: fragH * 0.9,
            vel: vec(
              impactVel.x * 0.35 + randomInRange(-1.8, 1.8),
              impactVel.y * 0.35 + randomInRange(0.2, 2.4)
            ),
            rot: randomInRange(0, Math.PI * 2),
            rotVel: randomInRange(-4, 4),
            life: 0,
          });
        }
      }
      if (state.fragments.length > debrisLimit) {
        state.fragments.splice(0, state.fragments.length - debrisLimit);
      }
    }

    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        gravity: config.gravity ?? EARTH_G,
        drag: config.drag ?? 0.05,
        restitution: config.restitution ?? 0.5,
        breakSpeed: config.breakSpeed ?? 5,
        launchScale: config.launchScale ?? 4,
      },
      controls: [
        { key: "gravity", label: "Gravity", min: 1, max: 12, step: 0.2, unit: "m/s^2" },
        { key: "drag", label: "Drag", min: 0, max: 0.3, step: 0.01, unit: "1/s" },
        { key: "restitution", label: "Restitution", min: 0, max: 0.9, step: 0.05, unit: "" },
        { key: "breakSpeed", label: "Break speed", min: 2, max: 12, step: 0.2, unit: "m/s" },
        { key: "launchScale", label: "Launch scale", min: 1, max: 7, step: 0.1, unit: "m/s per m" },
      ],
      state: {
        pos: vec(1.5, 1.2),
        vel: vec(0, 0),
        acc: vec(0, 0),
        blocks: [],
        fragments: [],
        brokenCount: 0,
        lastImpact: 0,
        aiming: false,
        aimStart: null,
        aimCurrent: null,
      },
      reset() {
        this.state.pos = vec(1.5, 1.2);
        this.state.vel = vec(0, 0);
        this.state.acc = vec(0, 0);
        this.state.blocks = buildBlocks();
        this.state.fragments = [];
        this.state.brokenCount = 0;
        this.state.lastImpact = 0;
        this.state.aiming = false;
        this.state.aimStart = null;
        this.state.aimCurrent = null;
      },
      update(dt) {
        if (this.state.aiming) {
          this.state.acc = vec(0, 0);
          return;
        }

        const gravity = vec(0, -this.params.gravity);
        const drag = scale(this.state.vel, -this.params.drag);
        const net = add(gravity, drag);
        const acc = scale(net, 1 / this.params.mass);

        this.state.vel.x += acc.x * dt;
        this.state.vel.y += acc.y * dt;
        this.state.pos.x += this.state.vel.x * dt;
        this.state.pos.y += this.state.vel.y * dt;
        this.state.acc = acc;

        this.state.lastImpact = 0;

        if (this.state.pos.y - ballRadius < bounds.bottom) {
          this.state.pos.y = bounds.bottom + ballRadius;
          if (this.state.vel.y < 0) {
            this.state.vel.y = -this.state.vel.y * this.params.restitution;
            this.state.vel.x *= 0.92;
          }
        }
        if (this.state.pos.x - ballRadius < bounds.left) {
          this.state.pos.x = bounds.left + ballRadius;
          if (this.state.vel.x < 0) {
            this.state.vel.x = -this.state.vel.x * this.params.restitution;
          }
        }
        if (this.state.pos.x + ballRadius > bounds.right) {
          this.state.pos.x = bounds.right - ballRadius;
          if (this.state.vel.x > 0) {
            this.state.vel.x = -this.state.vel.x * this.params.restitution;
          }
        }

        let bestOverlap = Infinity;
        let bestAxis = null;
        let bestBlock = null;
        this.state.blocks.forEach((block) => {
          if (!block.alive) return;
          const dx = this.state.pos.x - block.x;
          const dy = this.state.pos.y - block.y;
          const overlapX = block.w / 2 + ballRadius - Math.abs(dx);
          const overlapY = block.h / 2 + ballRadius - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            const overlap = Math.min(overlapX, overlapY);
            if (overlap < bestOverlap) {
              bestOverlap = overlap;
              bestAxis = overlapX < overlapY ? "x" : "y";
              bestBlock = { block, dx, dy, overlapX, overlapY };
            }
          }
        });

        if (bestBlock) {
          const speed = length(this.state.vel);
          this.state.lastImpact = speed;
          if (speed > this.params.breakSpeed) {
            bestBlock.block.alive = false;
            this.state.brokenCount += 1;
            spawnFragments(this.state, bestBlock.block, this.state.vel);
          } else if (bestAxis === "x") {
            this.state.pos.x += Math.sign(bestBlock.dx) * bestBlock.overlapX;
            this.state.vel.x = -this.state.vel.x * this.params.restitution;
          } else {
            this.state.pos.y += Math.sign(bestBlock.dy) * bestBlock.overlapY;
            this.state.vel.y = -this.state.vel.y * this.params.restitution;
          }
        }

        for (let i = this.state.fragments.length - 1; i >= 0; i -= 1) {
          const frag = this.state.fragments[i];
          frag.vel.y -= this.params.gravity * 0.6 * dt;
          frag.vel.x -= frag.vel.x * 0.02;
          frag.vel.y -= frag.vel.y * 0.02;
          frag.x += frag.vel.x * dt;
          frag.y += frag.vel.y * dt;
          frag.rot += frag.rotVel * dt;
          frag.life += dt;

          if (frag.y - frag.h / 2 < bounds.bottom) {
            frag.y = bounds.bottom + frag.h / 2;
            if (frag.vel.y < 0) {
              frag.vel.y = -frag.vel.y * material.restitution;
              frag.vel.x *= 0.85;
            }
          }
          if (frag.x - frag.w / 2 < bounds.left) {
            frag.x = bounds.left + frag.w / 2;
            frag.vel.x = Math.abs(frag.vel.x) * material.restitution;
          }
          if (frag.x + frag.w / 2 > bounds.right) {
            frag.x = bounds.right - frag.w / 2;
            frag.vel.x = -Math.abs(frag.vel.x) * material.restitution;
          }

          if (frag.life > 10 || frag.y < bounds.bottom - 2) {
            this.state.fragments.splice(i, 1);
          }
        }
      },
      render(ctx2d, dims) {
        const view = makeCenteredView(dims, 12, 7, 0.8);
        drawGrid(ctx2d, view, 1, "rgba(31, 44, 51, 0.04)");

        const bottomLeft = view.toScreen({ x: bounds.left, y: bounds.bottom });
        const topRight = view.toScreen({ x: bounds.right, y: bounds.top });
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.25)";
        ctx2d.strokeRect(
          bottomLeft.x,
          topRight.y,
          topRight.x - bottomLeft.x,
          bottomLeft.y - topRight.y
        );

        this.state.blocks.forEach((block) => {
          if (!block.alive) return;
          const topLeft = view.toScreen({
            x: block.x - block.w / 2,
            y: block.y + block.h / 2,
          });
          const bottomRight = view.toScreen({
            x: block.x + block.w / 2,
            y: block.y - block.h / 2,
          });
          ctx2d.fillStyle = material.fill;
          ctx2d.fillRect(
            topLeft.x,
            topLeft.y,
            bottomRight.x - topLeft.x,
            bottomRight.y - topLeft.y
          );
          ctx2d.strokeStyle = material.stroke;
          ctx2d.strokeRect(
            topLeft.x,
            topLeft.y,
            bottomRight.x - topLeft.x,
            bottomRight.y - topLeft.y
          );
        });

        this.state.fragments.forEach((frag) => {
          const center = view.toScreen({ x: frag.x, y: frag.y });
          const alpha = clamp(1 - frag.life / 10, 0.1, 0.9);
          ctx2d.save();
          ctx2d.translate(center.x, center.y);
          ctx2d.rotate(frag.rot);
          ctx2d.fillStyle = material.fill.replace(
            /rgba\((\d+\s*,\s*\d+\s*,\s*\d+),\s*[\d.]+\)/,
            `rgba($1, ${alpha.toFixed(2)})`
          );
          ctx2d.fillRect(
            -(frag.w * view.scale) / 2,
            -(frag.h * view.scale) / 2,
            frag.w * view.scale,
            frag.h * view.scale
          );
          ctx2d.restore();
        });

        const ball = view.toScreen(this.state.pos);
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(ball.x, ball.y, ballRadius * view.scale, 0, Math.PI * 2);
        ctx2d.fill();

        if (this.state.aiming && this.state.aimStart && this.state.aimCurrent) {
          const start = view.toScreen(this.state.aimStart);
          const end = view.toScreen(this.state.aimCurrent);
          drawArrow(ctx2d, start, sub(end, start), "#1f4e5f");
        }

        return view;
      },
      getData() {
        const remaining = this.state.blocks.filter((block) => block.alive).length;
        return [
          { label: "Speed", value: length(this.state.vel), unit: "m/s" },
          { label: "Blocks left", value: remaining, unit: "" },
          { label: "Fragments", value: this.state.fragments.length, unit: "" },
          { label: "Broken", value: this.state.brokenCount, unit: "" },
          { label: "Last impact", value: this.state.lastImpact, unit: "m/s" },
          { label: "Break speed", value: this.params.breakSpeed, unit: "m/s" },
        ];
      },
      onPointerDown(info) {
        if (length(sub(info.world, this.state.pos)) < ballRadius + 0.2) {
          this.state.aiming = true;
          this.state.aimStart = vec(this.state.pos.x, this.state.pos.y);
          this.state.aimCurrent = vec(info.world.x, info.world.y);
          this.state.vel = vec(0, 0);
        }
      },
      onPointerMove(info) {
        if (!this.state.aiming) return;
        this.state.aimCurrent = vec(info.world.x, info.world.y);
      },
      onPointerUp() {
        if (!this.state.aiming || !this.state.aimStart || !this.state.aimCurrent) {
          return;
        }
        const launchVec = sub(this.state.aimStart, this.state.aimCurrent);
        this.state.vel = scale(launchVec, this.params.launchScale);
        this.state.aiming = false;
      },
    };
  }
  const vec3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add3 = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const sub3 = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const scale3 = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
  const length3 = (v) => Math.hypot(v.x, v.y, v.z);
  const normalize3 = (v) => {
    const len = length3(v) || 1;
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  };

  function createCameraState(config) {
    return {
      yaw: config?.yaw ?? 0.7,
      pitch: config?.pitch ?? 0.45,
      zoom: config?.zoom ?? 1,
      dragging: false,
      lastX: 0,
      lastY: 0,
    };
  }

  function startCameraDrag(camera, info) {
    camera.dragging = true;
    camera.lastX = info.screen.x;
    camera.lastY = info.screen.y;
  }

  function updateCameraDrag(camera, info) {
    if (!camera.dragging) return;
    const dx = info.screen.x - camera.lastX;
    const dy = info.screen.y - camera.lastY;
    camera.lastX = info.screen.x;
    camera.lastY = info.screen.y;
    camera.yaw += dx * 0.01;
    camera.pitch = clamp(camera.pitch + dy * 0.01, -1.2, 1.2);
  }

  function endCameraDrag(camera) {
    camera.dragging = false;
  }

  function rotateX(point, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return vec3(point.x, point.y * cos - point.z * sin, point.y * sin + point.z * cos);
  }

  function rotateY(point, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return vec3(point.x * cos + point.z * sin, point.y, -point.x * sin + point.z * cos);
  }

  function project3D(point, dims, scaleValue, cameraZ) {
    const depth = cameraZ / Math.max(cameraZ + point.z, 0.2);
    return {
      x: dims.x + dims.width / 2 + point.x * scaleValue * depth,
      y: dims.y + dims.height / 2 - point.y * scaleValue * depth,
      depth,
    };
  }

  function make3DView(dims, worldSize, camera) {
    const zoom = camera?.zoom ?? 1;
    const scaleValue = (Math.min(dims.width, dims.height) / (worldSize * 2)) * zoom;
    const cameraZ = worldSize * 2.4;
    const yaw = camera?.yaw ?? 0.7;
    const pitch = camera?.pitch ?? 0.45;
    return {
      scale: scaleValue,
      project(point) {
        let p = rotateY(point, yaw);
        p = rotateX(p, pitch);
        return project3D(p, dims, scaleValue, cameraZ);
      },
    };
  }

  function draw3DAxes(ctx2d, view, size) {
    const origin = view.project(vec3(0, 0, 0));
    const xAxis = view.project(vec3(size, 0, 0));
    const yAxis = view.project(vec3(0, size, 0));
    const zAxis = view.project(vec3(0, 0, size));

    ctx2d.strokeStyle = "rgba(31, 44, 51, 0.3)";
    ctx2d.lineWidth = 1.5;
    ctx2d.beginPath();
    ctx2d.moveTo(origin.x, origin.y);
    ctx2d.lineTo(xAxis.x, xAxis.y);
    ctx2d.moveTo(origin.x, origin.y);
    ctx2d.lineTo(yAxis.x, yAxis.y);
    ctx2d.moveTo(origin.x, origin.y);
    ctx2d.lineTo(zAxis.x, zAxis.y);
    ctx2d.stroke();
  }
  function make3DOrbitScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mu: config.mu ?? 10,
        damping: config.damping ?? 0.02,
      },
      controls: [
        { key: "mu", label: "Gravity mu", min: 4, max: 18, step: 0.2, unit: "m^3/s^2" },
        { key: "damping", label: "Damping", min: 0, max: 0.1, step: 0.005, unit: "1/s" },
      ],
      state: {
        pos: vec3(2.4, 0.2, 1.6),
        vel: vec3(0, 2.2, 1.4),
        trail: [],
        camera: createCameraState(config.camera),
      },
      reset() {
        this.state.pos = vec3(2.4, 0.2, 1.6);
        this.state.vel = vec3(0, 2.2, 1.4);
        this.state.trail = [];
      },
      update(dt) {
        const r = Math.max(length3(this.state.pos), 0.3);
        const acc = scale3(this.state.pos, -this.params.mu / (r * r * r));
        const damp = scale3(this.state.vel, -this.params.damping);
        const total = add3(acc, damp);
        this.state.vel = add3(this.state.vel, scale3(total, dt));
        this.state.pos = add3(this.state.pos, scale3(this.state.vel, dt));

        this.state.trail.push(vec3(this.state.pos.x, this.state.pos.y, this.state.pos.z));
        if (this.state.trail.length > 140) {
          this.state.trail.shift();
        }
      },
      render(ctx2d, dims) {
        const view = make3DView(dims, 6, this.state.camera);
        draw3DAxes(ctx2d, view, 2.5);

        if (this.state.trail.length > 1) {
          ctx2d.strokeStyle = "rgba(90, 143, 123, 0.6)";
          ctx2d.beginPath();
          this.state.trail.forEach((point, index) => {
            const p = view.project(point);
            if (index === 0) {
              ctx2d.moveTo(p.x, p.y);
            } else {
              ctx2d.lineTo(p.x, p.y);
            }
          });
          ctx2d.stroke();
        }

        const proj = view.project(this.state.pos);
        const radius = 0.18 * view.scale * proj.depth;
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
        ctx2d.fill();

        const center = view.project(vec3(0, 0, 0));
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(center.x, center.y, 6, 0, Math.PI * 2);
        ctx2d.fill();

        return view;
      },
      getData() {
        return [
          { label: "Distance", value: length3(this.state.pos), unit: "m" },
          { label: "Speed", value: length3(this.state.vel), unit: "m/s" },
          { label: "Gravity mu", value: this.params.mu, unit: "m^3/s^2" },
          { label: "Damping", value: this.params.damping, unit: "1/s" },
          { label: "Energy", value: 0.5 * Math.pow(length3(this.state.vel), 2), unit: "a.u." },
        ];
      },
      onPointerDown(info) {
        startCameraDrag(this.state.camera, info);
      },
      onPointerMove(info) {
        updateCameraDrag(this.state.camera, info);
      },
      onPointerUp() {
        endCameraDrag(this.state.camera);
      },
    };
  }

  function make3DTwoBodyScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mass1: config.mass1 ?? 2,
        mass2: config.mass2 ?? 1.5,
        mu: config.mu ?? 6,
      },
      controls: [
        { key: "mass1", label: "Mass A", min: 0.5, max: 4, step: 0.1, unit: "kg" },
        { key: "mass2", label: "Mass B", min: 0.5, max: 4, step: 0.1, unit: "kg" },
        { key: "mu", label: "Gravity mu", min: 2, max: 12, step: 0.2, unit: "m^3/s^2" },
      ],
      state: {
        pos1: vec3(-1.8, 0.4, 0.6),
        pos2: vec3(1.8, -0.4, -0.6),
        vel1: vec3(0, -1.3, 0.8),
        vel2: vec3(0, 1.3, -0.8),
        camera: createCameraState(config.camera),
      },
      reset() {
        this.state.pos1 = vec3(-1.8, 0.4, 0.6);
        this.state.pos2 = vec3(1.8, -0.4, -0.6);
        this.state.vel1 = vec3(0, -1.3, 0.8);
        this.state.vel2 = vec3(0, 1.3, -0.8);
      },
      update(dt) {
        const rVec = sub3(this.state.pos2, this.state.pos1);
        const dist = Math.max(length3(rVec), 0.4);
        const dir = scale3(rVec, 1 / dist);
        const forceMag = (this.params.mu * this.params.mass1 * this.params.mass2) / (dist * dist);
        const force = scale3(dir, forceMag);

        const acc1 = scale3(force, 1 / this.params.mass1);
        const acc2 = scale3(force, -1 / this.params.mass2);

        this.state.vel1 = add3(this.state.vel1, scale3(acc1, dt));
        this.state.vel2 = add3(this.state.vel2, scale3(acc2, dt));
        this.state.pos1 = add3(this.state.pos1, scale3(this.state.vel1, dt));
        this.state.pos2 = add3(this.state.pos2, scale3(this.state.vel2, dt));
      },
      render(ctx2d, dims) {
        const view = make3DView(dims, 6, this.state.camera);
        draw3DAxes(ctx2d, view, 2.5);

        const bodyA = view.project(this.state.pos1);
        const bodyB = view.project(this.state.pos2);
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(bodyA.x, bodyA.y, 0.22 * view.scale * bodyA.depth, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(bodyB.x, bodyB.y, 0.2 * view.scale * bodyB.depth, 0, Math.PI * 2);
        ctx2d.fill();

        return view;
      },
      getData() {
        return [
          { label: "Separation", value: length3(sub3(this.state.pos2, this.state.pos1)), unit: "m" },
          { label: "Speed A", value: length3(this.state.vel1), unit: "m/s" },
          { label: "Speed B", value: length3(this.state.vel2), unit: "m/s" },
          { label: "Mass A", value: this.params.mass1, unit: "kg" },
          { label: "Mass B", value: this.params.mass2, unit: "kg" },
        ];
      },
      onPointerDown(info) {
        startCameraDrag(this.state.camera, info);
      },
      onPointerMove(info) {
        updateCameraDrag(this.state.camera, info);
      },
      onPointerUp() {
        endCameraDrag(this.state.camera);
      },
    };
  }
  function make3DSpringScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        k: config.k ?? 8,
        damping: config.damping ?? 0.2,
        restLength: config.restLength ?? 2,
      },
      controls: [
        { key: "mass", label: "Mass", min: 0.5, max: 2, step: 0.1, unit: "kg" },
        { key: "k", label: "Spring k", min: 4, max: 16, step: 0.2, unit: "N/m" },
        { key: "damping", label: "Damping", min: 0, max: 0.6, step: 0.02, unit: "1/s" },
        { key: "restLength", label: "Rest length", min: 1, max: 3, step: 0.1, unit: "m" },
      ],
      state: {
        pos: vec3(2, 1, 1.2),
        vel: vec3(0, 0, 0),
        camera: createCameraState(config.camera),
      },
      reset() {
        this.state.pos = vec3(2, 1, 1.2);
        this.state.vel = vec3(0, 0, 0);
      },
      update(dt) {
        const anchor = vec3(0, 0, 0);
        const rVec = sub3(this.state.pos, anchor);
        const dist = Math.max(length3(rVec), 0.2);
        const dir = scale3(rVec, 1 / dist);
        const stretch = dist - this.params.restLength;
        const springForce = scale3(dir, -this.params.k * stretch);
        const dampingForce = scale3(this.state.vel, -this.params.damping);
        const force = add3(springForce, dampingForce);
        const acc = scale3(force, 1 / this.params.mass);

        this.state.vel = add3(this.state.vel, scale3(acc, dt));
        this.state.pos = add3(this.state.pos, scale3(this.state.vel, dt));
      },
      render(ctx2d, dims) {
        const view = make3DView(dims, 6, this.state.camera);
        draw3DAxes(ctx2d, view, 2.5);

        const anchorProj = view.project(vec3(0, 0, 0));
        const massProj = view.project(this.state.pos);
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.4)";
        ctx2d.lineWidth = 2;
        ctx2d.beginPath();
        ctx2d.moveTo(anchorProj.x, anchorProj.y);
        ctx2d.lineTo(massProj.x, massProj.y);
        ctx2d.stroke();

        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(massProj.x, massProj.y, 0.22 * view.scale * massProj.depth, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.fillStyle = "#c4714c";
        ctx2d.beginPath();
        ctx2d.arc(anchorProj.x, anchorProj.y, 6, 0, Math.PI * 2);
        ctx2d.fill();
        return view;
      },
      getData() {
        return [
          { label: "Distance", value: length3(this.state.pos), unit: "m" },
          { label: "Speed", value: length3(this.state.vel), unit: "m/s" },
          { label: "Spring k", value: this.params.k, unit: "N/m" },
          { label: "Rest length", value: this.params.restLength, unit: "m" },
          { label: "Damping", value: this.params.damping, unit: "1/s" },
        ];
      },
      onPointerDown(info) {
        startCameraDrag(this.state.camera, info);
      },
      onPointerMove(info) {
        updateCameraDrag(this.state.camera, info);
      },
      onPointerUp() {
        endCameraDrag(this.state.camera);
      },
    };
  }

  function make3DBoxScenario(config) {
    const halfSize = config.halfSize ?? 2.4;

    return {
      key: config.key,
      label: config.label,
      params: {
        count: config.count ?? 18,
        drag: config.drag ?? 0.02,
        restitution: config.restitution ?? 0.9,
      },
      controls: [
        { key: "count", label: "Particles", min: 8, max: 30, step: 1, unit: "" },
        { key: "drag", label: "Drag", min: 0, max: 0.1, step: 0.005, unit: "1/s" },
        { key: "restitution", label: "Restitution", min: 0.4, max: 1, step: 0.05, unit: "" },
      ],
      state: {
        particles: [],
        camera: createCameraState(config.camera),
      },
      reset() {
        this.state.particles = [];
        for (let i = 0; i < this.params.count; i += 1) {
          this.state.particles.push({
            pos: vec3(
              randomInRange(-halfSize, halfSize),
              randomInRange(-halfSize, halfSize),
              randomInRange(-halfSize, halfSize)
            ),
            vel: vec3(
              randomInRange(-1.5, 1.5),
              randomInRange(-1.5, 1.5),
              randomInRange(-1.5, 1.5)
            ),
          });
        }
      },
      update(dt) {
        this.state.particles.forEach((particle) => {
          particle.vel = add3(particle.vel, scale3(particle.vel, -this.params.drag * dt));
          particle.pos = add3(particle.pos, scale3(particle.vel, dt));

          if (particle.pos.x < -halfSize || particle.pos.x > halfSize) {
            particle.pos.x = clamp(particle.pos.x, -halfSize, halfSize);
            particle.vel.x *= -this.params.restitution;
          }
          if (particle.pos.y < -halfSize || particle.pos.y > halfSize) {
            particle.pos.y = clamp(particle.pos.y, -halfSize, halfSize);
            particle.vel.y *= -this.params.restitution;
          }
          if (particle.pos.z < -halfSize || particle.pos.z > halfSize) {
            particle.pos.z = clamp(particle.pos.z, -halfSize, halfSize);
            particle.vel.z *= -this.params.restitution;
          }
        });
      },
      render(ctx2d, dims) {
        const view = make3DView(dims, 6, this.state.camera);
        draw3DAxes(ctx2d, view, 2.5);

        const corners = [
          vec3(-halfSize, -halfSize, -halfSize),
          vec3(halfSize, -halfSize, -halfSize),
          vec3(halfSize, halfSize, -halfSize),
          vec3(-halfSize, halfSize, -halfSize),
          vec3(-halfSize, -halfSize, halfSize),
          vec3(halfSize, -halfSize, halfSize),
          vec3(halfSize, halfSize, halfSize),
          vec3(-halfSize, halfSize, halfSize),
        ];
        const projected = corners.map((corner) => view.project(corner));
        const edges = [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [4, 5],
          [5, 6],
          [6, 7],
          [7, 4],
          [0, 4],
          [1, 5],
          [2, 6],
          [3, 7],
        ];
        ctx2d.strokeStyle = "rgba(31, 44, 51, 0.3)";
        ctx2d.beginPath();
        edges.forEach(([a, b]) => {
          ctx2d.moveTo(projected[a].x, projected[a].y);
          ctx2d.lineTo(projected[b].x, projected[b].y);
        });
        ctx2d.stroke();

        const sorted = this.state.particles
          .map((particle) => ({ particle, proj: view.project(particle.pos) }))
          .sort((a, b) => a.proj.depth - b.proj.depth);

        sorted.forEach(({ particle, proj }) => {
          const radius = 0.16 * view.scale * proj.depth;
          ctx2d.fillStyle = "rgba(31, 78, 95, 0.8)";
          ctx2d.beginPath();
          ctx2d.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
          ctx2d.fill();
        });

        return view;
      },
      getData() {
        const avgSpeed =
          this.state.particles.reduce((sum, p) => sum + length3(p.vel), 0) /
          (this.state.particles.length || 1);
        return [
          { label: "Avg speed", value: avgSpeed, unit: "m/s" },
          { label: "Particles", value: this.params.count, unit: "" },
          { label: "Drag", value: this.params.drag, unit: "1/s" },
          { label: "Restitution", value: this.params.restitution, unit: "" },
          { label: "Box size", value: halfSize * 2, unit: "m" },
        ];
      },
      onParamChange(key) {
        if (key === "count") {
          this.reset();
        }
      },
      onPointerDown(info) {
        startCameraDrag(this.state.camera, info);
      },
      onPointerMove(info) {
        updateCameraDrag(this.state.camera, info);
      },
      onPointerUp() {
        endCameraDrag(this.state.camera);
      },
    };
  }

  function make3DOscillatorScenario(config) {
    return {
      key: config.key,
      label: config.label,
      params: {
        mass: config.mass ?? 1,
        kx: config.kx ?? 3,
        ky: config.ky ?? 4.5,
        kz: config.kz ?? 2.5,
        damping: config.damping ?? 0.1,
      },
      controls: [
        { key: "kx", label: "kX", min: 1, max: 6, step: 0.1, unit: "N/m" },
        { key: "ky", label: "kY", min: 1, max: 6, step: 0.1, unit: "N/m" },
        { key: "kz", label: "kZ", min: 1, max: 6, step: 0.1, unit: "N/m" },
        { key: "damping", label: "Damping", min: 0, max: 0.4, step: 0.02, unit: "1/s" },
      ],
      state: {
        pos: vec3(2.2, 1.2, -1.4),
        vel: vec3(0, 0, 0),
        camera: createCameraState(config.camera),
      },
      reset() {
        this.state.pos = vec3(2.2, 1.2, -1.4);
        this.state.vel = vec3(0, 0, 0);
      },
      update(dt) {
        const spring = vec3(
          -this.params.kx * this.state.pos.x,
          -this.params.ky * this.state.pos.y,
          -this.params.kz * this.state.pos.z
        );
        const damp = scale3(this.state.vel, -this.params.damping);
        const acc = scale3(add3(spring, damp), 1 / this.params.mass);
        this.state.vel = add3(this.state.vel, scale3(acc, dt));
        this.state.pos = add3(this.state.pos, scale3(this.state.vel, dt));
      },
      render(ctx2d, dims) {
        const view = make3DView(dims, 6, this.state.camera);
        draw3DAxes(ctx2d, view, 2.5);

        const proj = view.project(this.state.pos);
        ctx2d.fillStyle = "#1f4e5f";
        ctx2d.beginPath();
        ctx2d.arc(proj.x, proj.y, 0.22 * view.scale * proj.depth, 0, Math.PI * 2);
        ctx2d.fill();

        return view;
      },
      getData() {
        return [
          { label: "X", value: this.state.pos.x, unit: "m" },
          { label: "Y", value: this.state.pos.y, unit: "m" },
          { label: "Z", value: this.state.pos.z, unit: "m" },
          { label: "Speed", value: length3(this.state.vel), unit: "m/s" },
          { label: "Damping", value: this.params.damping, unit: "1/s" },
        ];
      },
      onPointerDown(info) {
        startCameraDrag(this.state.camera, info);
      },
      onPointerMove(info) {
        updateCameraDrag(this.state.camera, info);
      },
      onPointerUp() {
        endCameraDrag(this.state.camera);
      },
    };
  }

  const vortexCenter = vec(5, 3);
  const electricScenarios = [
    makeElectricFieldScenario({
      key: "electric-field",
      label: "Field Explorer (Dipole)",
      bounds: { left: -3.6, right: 3.6, bottom: -2.6, top: 2.6 },
      charges: [
        { pos: vec(-1.6, 0), charge: 6, chargeKey: "chargeA", draggable: true },
        { pos: vec(1.6, 0), charge: -6, chargeKey: "chargeB", draggable: true },
      ],
      chargeControls: [
        { key: "chargeA", label: "Charge A", value: 6 },
        { key: "chargeB", label: "Charge B", value: -6 },
      ],
      testPos: vec(0, 1.6),
      fieldSpacing: 0.8,
      fieldScale: 5e-6,
      softening: 0.25,
    }),
    makeElectricFieldScenario({
      key: "electric-quadrupole",
      label: "Quadrupole Field",
      bounds: { left: -3.6, right: 3.6, bottom: -2.6, top: 2.6 },
      charges: [
        { pos: vec(-1.6, 1.2), charge: 6, chargeKey: "qPos", draggable: true },
        { pos: vec(1.6, 1.2), charge: -6, chargeKey: "qNeg", draggable: true },
        { pos: vec(-1.6, -1.2), charge: -6, chargeKey: "qNeg", draggable: true },
        { pos: vec(1.6, -1.2), charge: 6, chargeKey: "qPos", draggable: true },
      ],
      chargeControls: [
        { key: "qPos", label: "Positive charge", value: 6 },
        { key: "qNeg", label: "Negative charge", value: -6 },
      ],
      testPos: vec(0, 0.4),
      fieldSpacing: 0.85,
      fieldScale: 4.5e-6,
      softening: 0.25,
    }),
    makeCapacitorScenario({
      key: "electric-capacitor",
      label: "Parallel Plate Capacitor",
      voltage: 3000,
      separation: 1.6,
      testCharge: 20,
      mass: 0.6,
    }),
    makeLorentzScenario({
      key: "electric-magnetic-orbit",
      label: "Magnetic Orbit",
      eField: 0,
      bField: 1.1,
      launchSpeed: 2.6,
      launchAngle: 0,
      charge: 3,
    }),
    makeLorentzScenario({
      key: "electric-exb",
      label: "E x B Drift",
      eField: 4,
      bField: 0.9,
      launchSpeed: 0.2,
      launchAngle: 0,
      charge: 2.5,
    }),
  ];

  const fluidScenarios = [
    makeParticleFluidScenario({
      key: "fluid-dam-break",
      label: "Dam Break (Particles)",
      bounds: { left: 0, right: 12, bottom: 0, top: 6 },
      particleRadius: 0.12,
      smoothingRadius: 0.6,
      seedSpacing: 0.24,
      maxParticles: 260,
      seeds: [
        { left: 0.8, right: 4.0, bottom: 0.6, top: 4.2 },
      ],
      obstacles: [
        { x: 7.2, y: 0.9, w: 0.8, h: 1.4 },
      ],
      params: { restDensity: 10, stiffness: 18, viscosity: 0.8 },
    }),
    makeParticleFluidScenario({
      key: "fluid-faucet",
      label: "Faucet Fill (Particles)",
      bounds: { left: 0, right: 10, bottom: 0, top: 6 },
      particleRadius: 0.11,
      smoothingRadius: 0.55,
      seedSpacing: 0.24,
      maxParticles: 280,
      seeds: [
        { left: 2, right: 8, bottom: 0.4, top: 1.2 },
      ],
      emitters: [
        { x: 5, y: 5.6, rateKey: "emitRate", speedKey: "emitSpeed", spread: 0.35, jitter: 0.12 },
      ],
      params: { emitRate: 32, emitSpeed: 4.2, restDensity: 9, stiffness: 16 },
      controls: [
        { key: "emitRate", label: "Emit rate", min: 0, max: 80, step: 1, unit: "1/s" },
        { key: "emitSpeed", label: "Emit speed", min: 1, max: 8, step: 0.2, unit: "m/s" },
      ],
    }),
    makeParticleFluidScenario({
      key: "fluid-channel",
      label: "Channel Flow (Particles)",
      bounds: { left: 0, right: 14, bottom: 0, top: 4.5 },
      particleRadius: 0.1,
      smoothingRadius: 0.5,
      seedSpacing: 0.22,
      maxParticles: 220,
      walls: { right: false, top: true, bottom: true, left: true },
      emitters: [
        {
          x: 0.8,
          y: 2.25,
          rateKey: "emitRate",
          speedKey: "emitSpeed",
          spread: 0.2,
          jitter: 0.18,
          angle: 0,
        },
      ],
      obstacles: [
        { x: 6.5, y: 2.25, w: 0.8, h: 1.4 },
        { x: 9.4, y: 1.1, w: 0.6, h: 0.6 },
      ],
      params: { emitRate: 26, emitSpeed: 3.6, flowForce: 1.2, restDensity: 9 },
      controls: [
        { key: "emitRate", label: "Emit rate", min: 0, max: 60, step: 1, unit: "1/s" },
        { key: "emitSpeed", label: "Emit speed", min: 1, max: 7, step: 0.2, unit: "m/s" },
        { key: "flowForce", label: "Flow force", min: 0, max: 4, step: 0.1, unit: "m/s^2" },
      ],
      forceField: (pos, time, params) => vec(params.flowForce, 0),
    }),
    makeParticleFluidScenario({
      key: "fluid-boat-basin",
      label: "Boat Basin (Particles)",
      bounds: { left: 0, right: 12, bottom: 0, top: 6 },
      particleRadius: 0.11,
      smoothingRadius: 0.55,
      seedSpacing: 0.24,
      maxParticles: 260,
      seeds: [
        { left: 0.8, right: 11.2, bottom: 0.6, top: 3.2 },
      ],
      obstacles: [
        { x: 9.1, y: 1.0, w: 1.2, h: 1.2, enabledKey: "obstacleOn" },
        { x: 2.4, y: 1.3, w: 0.8, h: 1.8, enabledKey: "obstacleOn" },
      ],
      floaters: [
        {
          x: 4.4,
          y: 4.4,
          radius: 0.45,
          mass: 7,
          drag: 0.35,
          buoyancyScale: 1.2,
          massKey: "boatMass",
          buoyancyKey: "boatBuoyancy",
          enabledKey: "boatOn",
          isBoat: true,
          label: "Boat",
        },
      ],
      params: {
        restDensity: 9,
        stiffness: 16,
        viscosity: 0.9,
        boatOn: true,
        obstacleOn: true,
        boatMass: 7,
        boatBuoyancy: 1.2,
      },
      controls: [
        { key: "boatOn", label: "Boat", type: "toggle", onLabel: "On", offLabel: "Off" },
        { key: "obstacleOn", label: "Obstacles", type: "toggle", onLabel: "On", offLabel: "Off" },
        { key: "boatMass", label: "Boat mass", min: 3, max: 14, step: 0.5, unit: "kg" },
        { key: "boatBuoyancy", label: "Buoyancy scale", min: 0.6, max: 1.6, step: 0.05, unit: "x" },
      ],
    }),
    makeParticleFluidScenario({
      key: "fluid-boat-channel",
      label: "Channel + Boat (Particles)",
      bounds: { left: 0, right: 14, bottom: 0, top: 4.5 },
      particleRadius: 0.1,
      smoothingRadius: 0.5,
      seedSpacing: 0.22,
      maxParticles: 240,
      walls: { right: true, top: true, bottom: true, left: true },
      emitters: [
        {
          x: 0.8,
          y: 2.25,
          rateKey: "emitRate",
          speedKey: "emitSpeed",
          spread: 0.2,
          jitter: 0.18,
          angle: 0,
        },
      ],
      obstacles: [
        { x: 7.6, y: 2.25, w: 0.8, h: 1.4, enabledKey: "obstacleOn" },
      ],
      floaters: [
        {
          x: 5.2,
          y: 3.4,
          radius: 0.4,
          mass: 6,
          drag: 0.32,
          buoyancyScale: 1.15,
          massKey: "boatMass",
          buoyancyKey: "boatBuoyancy",
          enabledKey: "boatOn",
          isBoat: true,
          label: "Boat",
        },
      ],
      params: {
        emitRate: 24,
        emitSpeed: 3.2,
        flowForce: 1.4,
        restDensity: 9,
        boatOn: true,
        obstacleOn: true,
        boatMass: 6,
        boatBuoyancy: 1.15,
      },
      controls: [
        { key: "emitRate", label: "Emit rate", min: 0, max: 60, step: 1, unit: "1/s" },
        { key: "emitSpeed", label: "Emit speed", min: 1, max: 7, step: 0.2, unit: "m/s" },
        { key: "flowForce", label: "Flow force", min: 0, max: 4, step: 0.1, unit: "m/s^2" },
        { key: "boatOn", label: "Boat", type: "toggle", onLabel: "On", offLabel: "Off" },
        { key: "obstacleOn", label: "Obstacle", type: "toggle", onLabel: "On", offLabel: "Off" },
        { key: "boatMass", label: "Boat mass", min: 3, max: 12, step: 0.5, unit: "kg" },
        { key: "boatBuoyancy", label: "Buoyancy scale", min: 0.6, max: 1.6, step: 0.05, unit: "x" },
      ],
      forceField: (pos, time, params) => vec(params.flowForce, 0),
    }),
    makeParticleFluidScenario({
      key: "fluid-vortex",
      label: "Vortex Tank (Particles)",
      bounds: { left: 0, right: 10, bottom: 0, top: 6 },
      particleRadius: 0.11,
      smoothingRadius: 0.55,
      seedSpacing: 0.26,
      maxParticles: 260,
      seeds: [
        { left: 1.2, right: 8.8, bottom: 0.6, top: 4.8 },
      ],
      params: { swirl: 3.2, pull: 2.4, restDensity: 9, stiffness: 15, viscosity: 0.7 },
      controls: [
        { key: "swirl", label: "Swirl", min: 0, max: 6, step: 0.1, unit: "m/s^2" },
        { key: "pull", label: "Center pull", min: 0, max: 6, step: 0.1, unit: "m/s^2" },
      ],
      forceField: (pos, time, params) => {
        const rel = sub(pos, vortexCenter);
        const dist = Math.max(length(rel), 0.25);
        const tangential = vec(-rel.y / dist, rel.x / dist);
        const inward = scale(rel, -params.pull / dist);
        return add(scale(tangential, params.swirl), inward);
      },
    }),
    makeWaterScenario({
      key: "fluid-buoy",
      label: "Wave Tank + Buoyancy",
      paddle: true,
      buoy: { x: 7.5, radius: 0.35 },
      lockDepth: true,
      depth: 2.6,
      paddleAmp: 0.6,
      paddleFreq: 0.35,
      surfaceTension: 12,
      surfaceDamping: 1.0,
      controls: [
        { key: "depth", label: "Water level", min: 1, max: 5, step: 0.1, unit: "m" },
        { key: "paddleAmp", label: "Wave height", min: 0, max: 1.2, step: 0.05, unit: "m" },
        { key: "paddleFreq", label: "Wave freq", min: 0.1, max: 1, step: 0.05, unit: "Hz" },
        { key: "buoyancy", label: "Buoyancy", min: 10, max: 40, step: 1, unit: "N" },
      ],
    }),
  ];

  const drivingScenarios = [
    makeDrivingScenario({
      key: "drive-accel",
      label: "Acceleration Run",
      throttle: 0.85,
      brake: 0,
      steer: 0,
      engineForce: 7600,
      drag: 0.26,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      terrain: { waveAmp: 0.05, waveFreq: 0.6 },
    }),
    makeDrivingScenario({
      key: "drive-brake",
      label: "Brake + Sand Patch",
      throttle: 0,
      brake: 0.85,
      steer: 0,
      speed: 18,
      engineForce: 0,
      brakeForce: 9800,
      drag: 0.35,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      sandZones: [{ start: 8, end: 14, grip: 0.45, rolling: 2.8 }],
      terrain: { waveAmp: 0.08, waveFreq: 0.5 },
    }),
    makeDrivingScenario({
      key: "drive-traction",
      label: "Low Grip Launch",
      throttle: 1,
      brake: 0,
      steer: 0.05,
      grip: 0.5,
      engineForce: 8400,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      sandZones: [{ start: 0, end: 6, grip: 0.3, rolling: 2.4 }],
      terrain: { waveAmp: 0.12, waveFreq: 0.7 },
    }),
    makeDrivingScenario({
      key: "drive-turn",
      label: "Turning Radius",
      throttle: 0.55,
      steer: 0.38,
      speed: 12,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      terrain: {
        waveAmp: 0.18,
        waveFreq: 0.5,
        waveAmp2: 0.08,
        waveFreq2: 1.1,
      },
    }),
    makeDrivingScenario({
      key: "drive-hill",
      label: "Bumpy Hill Run",
      throttle: 0.8,
      steer: 0,
      engineForce: 7200,
      drag: 0.38,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      terrain: {
        waveAmp: 0.35,
        waveFreq: 0.45,
        waveAmp2: 0.18,
        waveFreq2: 1.1,
        bumps: [
          { x: 6, width: 0.9, height: 0.4 },
          { x: 11, width: 1.1, height: 0.55 },
          { x: 16, width: 0.8, height: 0.35 },
        ],
      },
    }),
    makeDrivingScenario({
      key: "drive-sand",
      label: "Deep Sand Run",
      throttle: 0.75,
      steer: 0.08,
      engineForce: 7600,
      drag: 0.42,
      grip: 0.5,
      rolling: 34,
      suspensionK: 18000,
      suspensionC: 5200,
      bounds: { left: 0, right: 22, bottom: 0, top: 10 },
      sandZones: [{ start: -100000, end: 100000, grip: 0.35, rolling: 3.4 }],
      terrain: {
        waveAmp: 0.28,
        waveFreq: 0.5,
        waveAmp2: 0.14,
        waveFreq2: 1.0,
        bumps: [
          { x: 4, width: 1.2, height: 0.45 },
          { x: 8.5, width: 1.4, height: 0.55 },
          { x: 13.5, width: 1.1, height: 0.5 },
          { x: 18, width: 1.3, height: 0.6 },
        ],
      },
    }),
  ];
  const atomicScenarios = [
    makeOrbitScenario({
      key: "atom-bohr",
      label: "Bohr Orbit",
      count: 1,
      radius: 2.2,
    }),
    makeOrbitScenario({
      key: "atom-two-electron",
      label: "Two-Electron Repulsion",
      count: 2,
      radius: 2.4,
      k: 7,
    }),
    makeBondScenario({
      key: "atom-bond",
      label: "Molecular Bond",
      restLength: 2.2,
      k: 14,
    }),
    makeBrownianScenario({
      key: "atom-brownian",
      label: "Brownian Gas",
      temperature: 3.2,
      drag: 0.4,
    }),
  ];

  const meshScenarios = [
    makeMeshScenario({
      key: "mesh-ripple",
      label: "Mesh Ripple",
      gravity: 0,
      damping: 0.3,
      k: 70,
      diagonals: true,
      impulse: 2.5,
    }),
    makeMeshScenario({
      key: "mesh-cloth",
      label: "Cloth Drape",
      gravity: 5.5,
      damping: 0.7,
      k: 55,
      pin: (r, c, rows, cols) => r === 0 && (c === 0 || c === cols - 1),
    }),
    makeMeshScenario({
      key: "mesh-drum",
      label: "Drum Head",
      gravity: 0,
      damping: 0.4,
      k: 80,
      pin: (r, c, rows, cols) => r === 0 || c === 0 || r === rows - 1 || c === cols - 1,
      drive: {
        index: Math.floor((6 / 2) * 8 + 4),
        amplitude: 6,
        frequency: 1,
      },
    }),
  ];

  const destructionScenarios = [
    makeBreakableWallScenario({
      key: "destruct-wall",
      label: "Brittle Wall (Brick)",
      layout: "wall",
      breakSpeed: 4.5,
      material: "brick",
    }),
    makeBreakableWallScenario({
      key: "destruct-glass",
      label: "Glass Panel",
      layout: "wall",
      breakSpeed: 3,
      drag: 0.02,
      material: "glass",
    }),
  ];

  const threeDScenarios = [
    make3DOrbitScenario({
      key: "3d-orbit",
      label: "3D Orbit",
    }),
    make3DTwoBodyScenario({
      key: "3d-two-body",
      label: "3D Two-Body",
    }),
    make3DSpringScenario({
      key: "3d-spring",
      label: "3D Spring",
    }),
  ];

  registerCategory({ key: "fluid", label: "Fluid Dynamics" });
  registerCategory({ key: "driving", label: "Driving & Dynamics" });
  registerCategory({ key: "atomic", label: "Atomic & Molecular" });
  registerCategory({ key: "forms", label: "Materials & Structures" });
  registerCategory({ key: "destruction", label: "Fracture & Failure" });
  registerCategory({ key: "three-d", label: "3D Physics" });

  electricScenarios.forEach((scenario) => {
    registerExperiment("electric", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  fluidScenarios.forEach((scenario) => {
    registerExperiment("fluid", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  drivingScenarios.forEach((scenario) => {
    registerExperiment("driving", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  atomicScenarios.forEach((scenario) => {
    registerExperiment("atomic", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  meshScenarios.forEach((scenario) => {
    registerExperiment("forms", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  destructionScenarios.forEach((scenario) => {
    registerExperiment("destruction", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });

  threeDScenarios.forEach((scenario) => {
    registerExperiment("three-d", {
      key: scenario.key,
      label: scenario.label,
      create: () => createScenarioInstance(scenario),
    });
  });
})();
