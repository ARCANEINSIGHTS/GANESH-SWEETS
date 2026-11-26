/**
 * Smooth clay-doodle stop-motion bakery background controller.
 * Loops Act 1 (Bread: Dough -> Roll -> Oven -> Fresh Bread)
 * and Act 2 (Cake: Base -> Frosting -> Sprinkles) with smooth transitions.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  for (const child of children) {
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function mountBakeryBackground() {
  const loginPage = document.querySelector(".login-page");
  if (!loginPage || document.getElementById("bakery-bg-layer")) return;

  const container = el("div", {
    id: "bakery-bg-layer",
    class: "bakery-bg-layer",
    "aria-hidden": "true",
  });

  const svg = el("svg", {
    class: "bakery-scene-svg",
    viewBox: "0 0 1440 900",
    preserveAspectRatio: "xMidYMid slice",
  });

  // Soft bakery wall, shelves, counter & doodle accents (theme-matched palette)
  const backdrop = el("g", { id: "bakery-backdrop" }, [
    // Warm soft lavender/cream bakery wall
    el("rect", { x: 0, y: 0, width: 1440, height: 610, fill: "#F0F0FA" }),

    // Subtle doodle wall motifs (whisk, rolling pin outline, stars, flour puffs)
    el("g", {
      stroke: "#7779D1",
      "stroke-width": 2.5,
      fill: "none",
      "stroke-linecap": "round",
      opacity: "0.35",
    }, [
      // Top-left doodle stars & flour dots
      el("path", { d: "M120 110 L126 124 L140 126 L129 135 L132 149 L120 141 L108 149 L111 135 L100 126 L114 124 Z" }),
      el("circle", { cx: 175, cy: 95, r: 4, fill: "#7779D1" }),
      el("circle", { cx: 192, cy: 112, r: 2.5, fill: "#373B75" }),

      // Top-right doodle bunting / pastry swirls
      el("path", { d: "M1180 95 Q1220 135 1260 95 Q1300 135 1340 95" }),
      el("circle", { cx: 1130, cy: 145, r: 5, fill: "#7779D1" }),
    ]),

    // Bakery wooden/clay shelf on left
    el("rect", { x: 70, y: 215, width: 280, height: 14, rx: 7, fill: "#7779D1", opacity: "0.55" }),
    // Cute jar on shelf
    el("rect", { x: 105, y: 155, width: 54, height: 60, rx: 10, fill: "#FFFFFF", stroke: "#373B75", "stroke-width": 3 }),
    el("rect", { x: 110, y: 145, width: 44, height: 12, rx: 5, fill: "#373B75" }),
    el("circle", { cx: 132, cy: 186, r: 11, fill: "#E66A15", opacity: "0.8" }),

    // Cute canister on shelf
    el("rect", { x: 185, y: 165, width: 48, height: 50, rx: 9, fill: "#FFFFFF", stroke: "#373B75", "stroke-width": 3 }),
    el("rect", { x: 189, y: 156, width: 40, height: 11, rx: 5, fill: "#7779D1" }),

    // Bakery counter table
    el("rect", { x: 0, y: 605, width: 1440, height: 295, fill: "#E4E5F7" }),
    el("rect", { x: 0, y: 595, width: 1440, height: 18, rx: 6, fill: "#373B75", opacity: "0.88" }),
  ]);

  // =========================================================================
  // ACT 1: BREAD MAKING (Left-Center Clay Stop-Motion Station)
  // =========================================================================
  const breadAct = el("g", { id: "act-bread", class: "bakery-act is-active" }, [
    // Cute Clay Oven on left-center
    el("g", { id: "clay-oven", transform: "translate(170, 325)" }, [
      // Oven outer body
      el("rect", {
        x: 0, y: 0, width: 250, height: 270, rx: 32,
        fill: "#FFFFFF", stroke: "#373B75", "stroke-width": 4.5,
      }),
      // Oven top trim
      el("path", {
        d: "M14 36 Q125 8 236 36",
        stroke: "#7779D1", "stroke-width": 6, fill: "none", "stroke-linecap": "round",
      }),
      // Oven window
      el("rect", {
        x: 36, y: 68, width: 178, height: 125, rx: 22,
        fill: "#FFF4E6", stroke: "#373B75", "stroke-width": 4,
      }),
      // Warm glow inside oven during bake phase
      el("rect", {
        id: "oven-glow",
        x: 40, y: 72, width: 170, height: 117, rx: 19,
        fill: "#F59E0B", opacity: "0.08",
      }),
      // Cute dial & handle
      el("circle", { cx: 72, cy: 228, r: 12, fill: "#7779D1", stroke: "#373B75", "stroke-width": 3 }),
      el("circle", { cx: 115, cy: 228, r: 12, fill: "#373B75" }),
      el("rect", { x: 155, y: 220, width: 62, height: 14, rx: 7, fill: "#373B75" }),
    ]),

    // Clay Work Surface & Animated Bread Stages (center-left / center)
    el("g", { id: "bread-station", transform: "translate(460, 445)" }, [
      // Clay board
      el("rect", {
        x: -20, y: 122, width: 320, height: 22, rx: 11,
        fill: "#7779D1", stroke: "#373B75", "stroke-width": 3,
      }),

      // Stage 1: Raw Dough Ball
      el("g", { id: "bread-stage-dough", class: "clay-float" }, [
        el("ellipse", {
          cx: 135, cy: 96, rx: 56, ry: 40,
          fill: "#FDE68A", stroke: "#373B75", "stroke-width": 3.5,
        }),
        // Cute clay eyes & smile
        el("circle", { cx: 120, cy: 92, r: 3.5, fill: "#292B40" }),
        el("circle", { cx: 150, cy: 92, r: 3.5, fill: "#292B40" }),
        el("path", { d: "M128 103 Q135 110 142 103", stroke: "#292B40", "stroke-width": 2.5, fill: "none", "stroke-linecap": "round" }),
      ]),

      // Stage 2: Rolled Dough + Clay Rolling Pin
      el("g", { id: "bread-stage-rolled", style: "opacity:0;" }, [
        el("ellipse", {
          cx: 135, cy: 108, rx: 95, ry: 22,
          fill: "#FDE68A", stroke: "#373B75", "stroke-width": 3.5,
        }),
        // Rolling pin
        el("g", { id: "rolling-pin", transform: "translate(135, 84)" }, [
          el("rect", { x: -68, y: -11, width: 136, height: 22, rx: 9, fill: "#E66A15", stroke: "#373B75", "stroke-width": 3 }),
          el("rect", { x: -94, y: -6, width: 26, height: 12, rx: 5, fill: "#373B75" }),
          el("rect", { x: 68, y: -6, width: 26, height: 12, rx: 5, fill: "#373B75" }),
        ]),
      ]),

      // Stage 3: Fresh Baked Golden Loaf
      el("g", { id: "bread-stage-baked", class: "clay-float", style: "opacity:0;" }, [
        el("path", {
          d: "M48 122 L48 84 Q48 42 135 42 Q222 42 222 84 L222 122 Z",
          fill: "#D97706", stroke: "#373B75", "stroke-width": 3.8,
        }),
        // Golden top crust highlight
        el("path", {
          d: "M64 78 Q135 50 206 78",
          stroke: "#FBBF24", "stroke-width": 8, fill: "none", "stroke-linecap": "round",
        }),
        // Score slashes
        el("path", { d: "M102 56 L92 78 M135 52 L135 78 M168 56 L178 78", stroke: "#78350F", "stroke-width": 3, "stroke-linecap": "round" }),
        // Steam wisps
        el("path", { d: "M95 26 Q88 12 96 0", stroke: "#7779D1", "stroke-width": 3, fill: "none", "stroke-linecap": "round", opacity: "0.7" }),
        el("path", { d: "M135 22 Q142 8 134 -4", stroke: "#7779D1", "stroke-width": 3, fill: "none", "stroke-linecap": "round", opacity: "0.7" }),
        el("path", { d: "M175 26 Q168 12 176 0", stroke: "#7779D1", "stroke-width": 3, fill: "none", "stroke-linecap": "round", opacity: "0.7" }),
      ]),
    ]),
  ]);

  // =========================================================================
  // ACT 2: CAKE MAKING (Right-Center Clay Stop-Motion Station)
  // =========================================================================
  const cakeAct = el("g", { id: "act-cake", class: "bakery-act" }, [
    el("g", { id: "cake-station", transform: "translate(860, 360)" }, [
      // Cute cake stand / plate
      el("ellipse", {
        cx: 145, cy: 232, rx: 135, ry: 22,
        fill: "#FFFFFF", stroke: "#373B75", "stroke-width": 3.8,
      }),
      el("path", {
        d: "M115 248 L175 248 L160 236 L130 236 Z",
        fill: "#7779D1", stroke: "#373B75", "stroke-width": 3,
      }),

      // Step A: Cake Base Sponge (appears first)
      el("g", { id: "cake-step-base", style: "opacity:0;" }, [
        el("rect", {
          x: 45, y: 146, width: 200, height: 74, rx: 18,
          fill: "#F3C68F", stroke: "#373B75", "stroke-width": 3.8,
        }),
        // Sponge air dots
        el("circle", { cx: 80, cy: 178, r: 3.5, fill: "#D99B52" }),
        el("circle", { cx: 125, cy: 194, r: 4, fill: "#D99B52" }),
        el("circle", { cx: 175, cy: 172, r: 3.5, fill: "#D99B52" }),
        el("circle", { cx: 210, cy: 192, r: 3, fill: "#D99B52" }),
      ]),

      // Step B: Frosting / Cream Layer & Drip (smoothly appears over base)
      el("g", { id: "cake-step-frosting", style: "opacity:0;" }, [
        el("path", {
          d: "M43 152 Q43 108 145 108 Q247 108 247 152 L247 174 Q228 192 212 172 Q194 196 174 174 Q152 198 132 172 Q108 195 88 172 Q66 192 43 172 Z",
          fill: "#FFFFFF", stroke: "#373B75", "stroke-width": 3.8,
        }),
        // Lavender tint accent stripe
        el("path", {
          d: "M58 134 Q145 118 232 134",
          stroke: "#7779D1", "stroke-width": 5, fill: "none", "stroke-linecap": "round",
        }),
      ]),

      // Step C: Sprinkles & Cherry/Candle Topping (smoothly pops in)
      el("g", { id: "cake-step-sprinkles", class: "clay-float", style: "opacity:0;" }, [
        // Colorful sprinkles
        el("rect", { x: 74, y: 122, width: 12, height: 5, rx: 2.5, fill: "#E66A15", transform: "rotate(-20 74 122)" }),
        el("rect", { x: 112, y: 116, width: 12, height: 5, rx: 2.5, fill: "#373B75", transform: "rotate(18 112 116)" }),
        el("rect", { x: 158, y: 118, width: 12, height: 5, rx: 2.5, fill: "#E66A15", transform: "rotate(-12 158 118)" }),
        el("rect", { x: 198, y: 124, width: 12, height: 5, rx: 2.5, fill: "#7779D1", transform: "rotate(24 198 124)" }),
        el("circle", { cx: 96, cy: 146, r: 4, fill: "#E66A15" }),
        el("circle", { cx: 186, cy: 148, r: 4, fill: "#373B75" }),

        // Cute cherry on top
        el("circle", { cx: 145, cy: 94, r: 16, fill: "#E11D48", stroke: "#373B75", "stroke-width": 3.5 }),
        el("path", { d: "M145 78 Q154 58 168 62", stroke: "#15803D", "stroke-width": 3.5, fill: "none", "stroke-linecap": "round" }),
      ]),
    ]),
  ]);

  svg.appendChild(backdrop);
  svg.appendChild(breadAct);
  svg.appendChild(cakeAct);
  container.appendChild(svg);
  loginPage.prepend(container);

  // References for smooth stop-motion step transitions
  const doughEl = document.getElementById("bread-stage-dough");
  const rolledEl = document.getElementById("bread-stage-rolled");
  const bakedEl = document.getElementById("bread-stage-baked");
  const ovenGlowEl = document.getElementById("oven-glow");

  const cakeBaseEl = document.getElementById("cake-step-base");
  const cakeFrostingEl = document.getElementById("cake-step-frosting");
  const cakeSprinklesEl = document.getElementById("cake-step-sprinkles");

  // Smooth CSS opacity transition helper
  function smoothFade(target, opacity, durationMs = 550) {
    if (!target) return;
    target.style.transition = `opacity ${durationMs}ms ease-in-out`;
    target.style.opacity = String(opacity);
  }

  function resetBreadSteps() {
    smoothFade(doughEl, 1, 450);
    smoothFade(rolledEl, 0, 450);
    smoothFade(bakedEl, 0, 450);
    if (ovenGlowEl) {
      ovenGlowEl.style.transition = "opacity 600ms ease";
      ovenGlowEl.style.opacity = "0.08";
    }
  }

  function resetCakeSteps() {
    smoothFade(cakeBaseEl, 0, 350);
    smoothFade(cakeFrostingEl, 0, 350);
    smoothFade(cakeSprinklesEl, 0, 350);
  }

  let timers = [];
  function schedule(fn, delay) {
    const id = window.setTimeout(fn, delay);
    timers.push(id);
  }

  function clearTimers() {
    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
  }

  // Full cycle: Bread Act (7.6s) -> Smooth Cross-fade -> Cake Act (7.6s) -> Smooth Cross-fade -> Repeat
  function runFullLoop() {
    clearTimers();

    // Start Bread Act
    resetBreadSteps();
    breadAct.classList.add("is-active");
    cakeAct.classList.remove("is-active");

    // 1. Dough -> Rolled
    schedule(() => {
      smoothFade(doughEl, 0, 500);
      smoothFade(rolledEl, 1, 600);
    }, 1800);

    // 2. Rolled -> Baking in oven (warm glow) -> Fresh Baked Bread
    schedule(() => {
      smoothFade(rolledEl, 0, 500);
      if (ovenGlowEl) {
        ovenGlowEl.style.transition = "opacity 650ms ease";
        ovenGlowEl.style.opacity = "0.55";
      }
    }, 3700);

    schedule(() => {
      if (ovenGlowEl) {
        ovenGlowEl.style.transition = "opacity 650ms ease";
        ovenGlowEl.style.opacity = "0.12";
      }
      smoothFade(bakedEl, 1, 650);
    }, 5200);

    // 3. Smooth transition to Cake Act
    schedule(() => {
      breadAct.classList.remove("is-active");
      cakeAct.classList.add("is-active");
      resetCakeSteps();

      // Cake Base sets
      schedule(() => smoothFade(cakeBaseEl, 1, 600), 350);
      // Frosting spreads smoothly
      schedule(() => smoothFade(cakeFrostingEl, 1, 650), 2200);
      // Sprinkles & cherry pop in smoothly
      schedule(() => smoothFade(cakeSprinklesEl, 1, 650), 4200);
    }, 7600);

    // Loop back smoothly
    schedule(runFullLoop, 15200);
  }

  runFullLoop();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountBakeryBackground);
} else {
  mountBakeryBackground();
}