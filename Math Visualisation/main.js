"use strict";

const VectorApp = {
    // Holds constants / app settings that usually don’t change at runtime
    config: {
        worldGridSize: 50,         
        pointSize: 6,         
        pointColor: "#ff6b6b",
        vectorColor: "#4cc9f0",
        axisColor: "#4cc9f0",
        gridColor: "#334155",
        labelColor: "#cbd5e1"
    },

    // Holds dynamic values that change during execution
    state: {
        point: { x: 90, y: -120 },
        draggingPoint: false,
        draggingPan: false,
        lastPointer: null,
        pointerId: null,

        zoomLeft: 1,               // zoom factor still to apply (1 = nothing left)
        zoomPointer: null,         // where the latest wheel event happened, in CSS px
        zoomFrameRequested: false, // true while a zoomFrame() is waiting for the next frame

        cssWidth: 0,
        cssHeight: 0,
        dpr: 1
    },

    elements: {
        canvas: null,
        ctx: null,
        heading: null
    },

    viewport: {
        center: { x: 0, y: 0 },
        scale: 1   
    },

    setupElementsHandles() {
        this.elements.canvas = document.getElementById('canvas');
        this.elements.ctx = this.elements.canvas.getContext('2d');
        this.elements.heading = document.querySelector("#data-block h1");
    },

    init() {
        this.setupElementsHandles();
        this.attachEvents();
        this.setupCanvas();                 
        this.draw();                 
    },

    worldToScreen(worldPoint) {
        const { x: viewportCenterX, y: viewportCenterY } = this.viewport.center;
        const scale = this.viewport.scale;
        
        const screenX = (worldPoint.x - viewportCenterX) * scale + this.state.cssWidth / 2;
        const screenY = this.state.cssHeight / 2 - (worldPoint.y - viewportCenterY) * scale;
        return { x: screenX, y: screenY };
    },

    screenToWorld(screenPt) {
        const { x: viewportCenterX, y: viewportCenterY } = this.viewport.center;
        const scale = this.viewport.scale;

        const worldX = (screenPt.x - this.state.cssWidth / 2) / scale + viewportCenterX;
        const worldY = (this.state.cssHeight / 2 - screenPt.y) / scale + viewportCenterY;
        return { x: worldX, y: worldY };
    },

    clientToWorld(clientX, clientY) {
        const rect = this.elements.canvas.getBoundingClientRect();
        const cssX = clientX - rect.left;
        const cssY = clientY - rect.top;
        return this.screenToWorld({ x: cssX, y: cssY });
    },

    setupCanvas() {
        const canvas = this.elements.canvas;
        const rect = canvas.getBoundingClientRect();
        
        const cssW = Math.floor(rect.width);
        const cssH = Math.floor(rect.height);
        const dpr = window.devicePixelRatio || 1;

        this.state.cssWidth = cssW;
        this.state.cssHeight = cssH;
        this.state.dpr = dpr;

        canvas.width = Math.floor(cssW * dpr);  
        canvas.height = Math.floor(cssH * dpr);

        this.elements.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const desiredCells = 14;                        
        const pixelsPerCell = Math.min(cssW, cssH) / desiredCells;
        this.viewport.scale = pixelsPerCell / this.config.worldGridSize;
        this.draw();
    },

    clear() {
        const ctx = this.elements.ctx;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.elements.canvas.width, this.elements.canvas.height);
        ctx.restore();
    },

    draw() {
        this.clear();
        this.drawGridAndAxes();
        this.drawVector({ x: 0, y: 0 }, this.state.point);
        this.drawPoint(this.state.point);
        this.drawLabels();
    },

    drawGridAndAxes() {
        const ctx = this.elements.ctx;
        const bounds = this.worldBounds();

        // major grid lines in world units step = worldGridSize
        const g = this.config.worldGridSize;

        // vertical grid lines
        ctx.beginPath();
        ctx.lineWidth = Math.max(1 / this.state.dpr, 0.5); // visually ~1 device px
        ctx.strokeStyle = this.config.gridColor;

        // compute first vertical line at multiple of g
        let startX = Math.floor(bounds.left / g) * g;
        for (let x = startX; x <= bounds.right; x += g) {
            // skip axis (drawed separately)
            if (Math.abs(x) < 1e-9) continue;
            const p1 = this.worldToScreen({ x: x, y: bounds.bottom });
            const p2 = this.worldToScreen({ x: x, y: bounds.top });
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
        }

        // horizontal grid lines
        let startY = Math.floor(bounds.bottom / g) * g;
        for (let y = startY; y <= bounds.top; y += g) {
            if (Math.abs(y) < 1e-9) continue;
            const p1 = this.worldToScreen({ x: bounds.left, y: y });
            const p2 = this.worldToScreen({ x: bounds.right, y: y });
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
        }

        ctx.stroke();

        // axes (x=0 and y=0)
        ctx.beginPath();
        ctx.lineWidth = Math.max(2 / this.state.dpr, 1);
        ctx.strokeStyle = this.config.axisColor;

        // x-axis
        const xa1 = this.worldToScreen({ x: bounds.left, y: 0 });
        const xa2 = this.worldToScreen({ x: bounds.right, y: 0 });
        ctx.moveTo(xa1.x, xa1.y);
        ctx.lineTo(xa2.x, xa2.y);

        // y-axis
        const ya1 = this.worldToScreen({ x: 0, y: bounds.bottom });
        const ya2 = this.worldToScreen({ x: 0, y: bounds.top });
        ctx.moveTo(ya1.x, ya1.y);
        ctx.lineTo(ya2.x, ya2.y);

        ctx.stroke();
    },

    drawLabels() {
        // numeric tick labels and axis titles, in CSS px like every other drawing
        // (the dpr transform from setupCanvas turns them into bitmap pixels, so text stays sharp)
        const ctx = this.elements.ctx;
        const bounds = this.worldBounds();
        const g = this.config.worldGridSize;
        const buffer = 10; 

        ctx.save();
        ctx.fillStyle = this.config.labelColor;
        ctx.font = `14px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        for (let x = Math.floor(bounds.left / g) * g; x <= bounds.right; x += g) {
            if (x === 0) continue;
            const scr = this.worldToScreen({ x, y: 0 });
            // Only draw if within buffer
            if (scr.x > buffer && scr.x < this.state.cssWidth - buffer) {
                ctx.fillText(String(x), scr.x, scr.y + 12);
            }
        }

        // Y-axis labels
        for (let y = Math.floor(bounds.bottom / g) * g; y <= bounds.top; y += g) {
            if (y === 0) continue;
            const scr = this.worldToScreen({ x: 0, y });
            if (scr.y > buffer && scr.y < this.state.cssHeight - buffer) {
                ctx.fillText(String(y), scr.x + 18, scr.y);
            }
        }

        // Axis titles
        ctx.font = `bold 16px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = this.config.axisColor;
        // X title (bottom-right)
        const xt = this.worldToScreen({ x: bounds.right - g / 2, y: 0 });
        ctx.fillText("X", xt.x, xt.y - 22);

        // Y title (top-left)
        const yt = this.worldToScreen({ x: 0, y: bounds.top - g / 2 });
        ctx.fillText("Y", yt.x - 16, yt.y);

        ctx.restore();

    },

    drawVector(from, to, color = this.config.vectorColor) {
        const ctx = this.elements.ctx;
        // arrowhead size in CSS px, like the point radius: the same size on every screen and at every zoom
        const headCssPx = 12;
        const headWorld = headCssPx / this.viewport.scale; // the same length in world units
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const proj = headWorld * Math.cos(Math.PI / 6);

        const lineEnd = {
            x: to.x - proj * Math.cos(angle),
            y: to.y - proj * Math.sin(angle)
        };

        // draw line (in CSS px coordinates)
        const pFrom = this.worldToScreen(from);
        const pLineEnd = this.worldToScreen(lineEnd);

        ctx.beginPath();
        ctx.moveTo(pFrom.x, pFrom.y);
        ctx.lineTo(pLineEnd.x, pLineEnd.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(3 / this.state.dpr, 1);
        ctx.lineCap = "round";
        ctx.stroke();

        // arrowhead (filled triangle)
        const tip = this.worldToScreen(to);
        const a1 = {
            x: to.x - headWorld * Math.cos(angle - Math.PI / 6),
            y: to.y - headWorld * Math.sin(angle - Math.PI / 6)
        };
        const a2 = {
            x: to.x - headWorld * Math.cos(angle + Math.PI / 6),
            y: to.y - headWorld * Math.sin(angle + Math.PI / 6)
        };
        const pa1 = this.worldToScreen(a1);
        const pa2 = this.worldToScreen(a2);

        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(pa1.x, pa1.y);
        ctx.lineTo(pa2.x, pa2.y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    },

    drawPoint(worldPt) {
        // draw point as device-crisp circle; radius in CSS px but account for DPR for crispness
        const ctx = this.elements.ctx;
        const scr = this.worldToScreen(worldPt);
        ctx.save();
        // draw in CSS px (ctx currently set to DPR scaling) -> that's OK for circles
        ctx.beginPath();
        ctx.fillStyle = this.config.pointColor;
        ctx.arc(scr.x, scr.y, this.config.pointSize, 0, Math.PI * 2);
        ctx.fill();

        ctx.lineWidth = Math.max(1 / this.state.dpr, 0.5);
        ctx.strokeStyle = "#00000033";
        ctx.stroke();
        ctx.restore();
    },

    worldBounds() {
        const halfW = (this.state.cssWidth / 2) / this.viewport.scale;
        const halfH = (this.state.cssHeight / 2) / this.viewport.scale;
        return {
            left: this.viewport.center.x - halfW,
            right: this.viewport.center.x + halfW,
            top: this.viewport.center.y + halfH,
            bottom: this.viewport.center.y - halfH
        };
    },

    attachEvents() {
        // which element listens to which event; each handler is a method below
        const canvas = this.elements.canvas;

        // let the canvas receive touch drags instead of the browser scrolling or zooming the page
        canvas.style.touchAction = "none";

        canvas.addEventListener("pointerdown", (ev) => this.onPointerDown(ev));
        window.addEventListener("pointermove", (ev) => this.onPointerMove(ev));
        window.addEventListener("pointerup", (ev) => this.onPointerUp(ev));
        window.addEventListener("pointercancel", () => this.onPointerCancel());
        canvas.addEventListener("wheel", (ev) => this.onWheel(ev), { passive: false });
        window.addEventListener("resize", () => this.onResize());
    },

    // ---- pointer: one drag is pointerdown -> pointermove ... -> pointerup or pointercancel

    onPointerDown(ev) {
        // keep receiving this pointer's events even when it leaves the canvas
        this.elements.canvas.setPointerCapture(ev.pointerId);
        this.state.pointerId = ev.pointerId;

        if (this.isNearPoint(ev.clientX, ev.clientY)) {
            this.state.draggingPoint = true;
        } else {
            this.state.draggingPan = true;
        }
        this.state.lastPointer = { x: ev.clientX, y: ev.clientY };
    },

    onPointerMove(ev) {
        // ignore other pointers, and moves while nothing is being dragged
        if (this.state.pointerId !== ev.pointerId) return;
        if (!this.state.draggingPoint && !this.state.draggingPan) return;

        const previousPointer = this.state.lastPointer;

        // 1. how far the pointer moved since the previous event, in CSS px (canvas y grows downward)
        const pointerMoveX = ev.clientX - previousPointer.x;
        const pointerMoveY = ev.clientY - previousPointer.y;
        this.state.lastPointer = { x: ev.clientX, y: ev.clientY };

        if (this.state.draggingPoint) {
            this.movePointTo(ev.clientX, ev.clientY);
        } else {
            this.panCamera(pointerMoveX, pointerMoveY);
        }
    },

    onPointerUp(ev) {
        if (this.state.pointerId !== ev.pointerId) return;
        this.endDrag();
    },

    onPointerCancel() {
        this.endDrag();
    },

    endDrag() {
        // the browser releases the pointer capture by itself after pointerup and pointercancel
        this.state.draggingPoint = false;
        this.state.draggingPan = false;
        this.state.pointerId = null;
        this.state.lastPointer = null;
    },

    isNearPoint(clientX, clientY) {
        // distance between the press and the point, in CSS px
        const world = this.clientToWorld(clientX, clientY);
        const distanceX = (world.x - this.state.point.x) * this.viewport.scale;
        const distanceY = (world.y - this.state.point.y) * this.viewport.scale;
        return Math.hypot(distanceX, distanceY) <= this.config.pointSize * 1.5;
    },

    movePointTo(clientX, clientY) {
        const world = this.clientToWorld(clientX, clientY);
        this.state.point.x = world.x;
        this.state.point.y = world.y;
        this.draw();
    },

    panCamera(pointerMoveX, pointerMoveY) {
        // (step 1, the pointer move, is measured in onPointerMove)

        // 2. the same movement in world units (world y grows upward, so y flips)
        const worldMoveX = pointerMoveX / this.viewport.scale;
        const worldMoveY = -pointerMoveY / this.viewport.scale;

        // 3. the camera moves the opposite way, so the world appears to follow the pointer
        const cameraMoveX = -worldMoveX;
        const cameraMoveY = -worldMoveY;

        // 4. new camera = old camera + camera move
        this.viewport.center.x = this.viewport.center.x + cameraMoveX;
        this.viewport.center.y = this.viewport.center.y + cameraMoveY;

        this.draw();
    },

    // ---- wheel: every wheel event is one complete zoom step

    onWheel(ev) {
        // stop the browser from scrolling the page (needs { passive: false } in attachEvents)
        ev.preventDefault();

        // 1. turn the wheel movement into a zoom factor
        //    ev.deltaY: pixels scrolled in this event (negative = up, positive = down, about ±100 per mouse notch)
        //    every pixel up multiplies the scale by zoomPerPixel once, every pixel down divides by it once:
        //    n pixels up = zoomPerPixel multiplied n times = zoomPerPixel^n, n pixels down = zoomPerPixel^-n
        const zoomPerPixel = 1.0018;
        const zoomFactor = Math.pow(zoomPerPixel, -ev.deltaY);

        // 2. where the pointer is on the canvas, in CSS px
        const rect = this.elements.canvas.getBoundingClientRect();
        const pointerX = ev.clientX - rect.left;
        const pointerY = ev.clientY - rect.top;

        // don't zoom all at once: add this wheel step to the zoom still to do,
        // and let zoomFrame() spread it over the next few frames
        this.state.zoomLeft = this.state.zoomLeft * zoomFactor;
        this.state.zoomPointer = { x: pointerX, y: pointerY };
        if (!this.state.zoomFrameRequested) {
            this.state.zoomFrameRequested = true;
            requestAnimationFrame(() => this.zoomFrame());
        }
    },

    zoomFrame() {
        // runs once per screen frame (about 60 times a second) while there is zoom left to do
        this.state.zoomFrameRequested = false;
        const pointer = this.state.zoomPointer;

        // apply a quarter of the zoom still to do; factors multiply, so "a quarter" is the 4th root:
        // stepFactor × stepFactor × stepFactor × stepFactor = zoomLeft
        let stepFactor = Math.pow(this.state.zoomLeft, 0.25);

        // once less than 0.1 % is left, apply the rest in one go and stop
        const almostDone = Math.abs(this.state.zoomLeft - 1) < 0.001;
        if (almostDone) stepFactor = this.state.zoomLeft;

        this.zoomAtPointer(pointer.x, pointer.y, stepFactor);
        this.state.zoomLeft = this.state.zoomLeft / stepFactor;

        if (!almostDone) {
            this.state.zoomFrameRequested = true;
            requestAnimationFrame(() => this.zoomFrame());
        }
    },

    zoomAtPointer(pointerX, pointerY, zoomFactor) {
        // 3. the world point at the pointer, converted with the OLD scale
        const worldPointOldScale = this.screenToWorld({ x: pointerX, y: pointerY });

        // 4. new scale, kept between the limits
        const minScale = 0.02;
        const maxScale = 200;
        const newScale = this.viewport.scale * zoomFactor;
        this.viewport.scale = Math.max(minScale, Math.min(maxScale, newScale));

        // 5. the same pointer converted again: screenToWorld now uses the NEW scale (camera not moved yet)
        const worldPointNewScale = this.screenToWorld({ x: pointerX, y: pointerY });

        // 6. camera move that makes the pointer show worldPointOldScale again (old − new)
        const cameraMoveX = worldPointOldScale.x - worldPointNewScale.x;
        const cameraMoveY = worldPointOldScale.y - worldPointNewScale.y;

        // 7. new camera = old camera + camera move
        this.viewport.center.x = this.viewport.center.x + cameraMoveX;
        this.viewport.center.y = this.viewport.center.y + cameraMoveY;

        this.draw();
    },

    // ---- window resize

    onResize() {
        // wait until resizing pauses for 50 ms, then size the canvas again
        clearTimeout(this._resizeTimer);
        this._resizeTimer = setTimeout(() => this.setupCanvas(), 50);
    }
};

document.addEventListener("DOMContentLoaded", () => VectorApp.init());

