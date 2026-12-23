"use strict";

// The data: where the point is, in world units. Knows nothing about drawing or input.
// Everyone may read Model.point, but only the methods here change it.
const Model = {
    point: { x: 90, y: -120 },

    movePointTo(x, y) {
        this.point.x = x;
        this.point.y = y;
    }
};

// Which part of the world we look at, and how close. Knows nothing about drawing or input.
// Everyone may read center and scale, but only the methods here change them.
const Camera = {
    center: { x: 0, y: 0 }, // the world point in the middle of the canvas
    scale: 1,               // how many CSS px one world unit takes

    // move the camera by a distance in world units
    moveBy(worldX, worldY) {
        this.center.x = this.center.x + worldX;
        this.center.y = this.center.y + worldY;
    },

    // multiply the scale, but stay between the limits
    zoomBy(zoomFactor) {
        const minScale = 0.02;
        const maxScale = 200;
        const newScale = this.scale * zoomFactor;
        this.scale = Math.max(minScale, Math.min(maxScale, newScale));
    },

    // set the scale directly (used when the canvas gets its size)
    setScale(newScale) {
        this.scale = newScale;
    }
};

// Turns the model into pixels: canvas, conversions between world and screen, drawing.
// Reads Model and Camera, but never changes them.
const View = {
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

    // the size of the canvas, measured in setupCanvas
    state: {
        cssWidth: 0,
        cssHeight: 0,
        dpr: 1
    },

    elements: {
        canvas: null,
        ctx: null,
        heading: null
    },

    setupElementsHandles() {
        this.elements.canvas = document.getElementById('canvas');
        this.elements.ctx = this.elements.canvas.getContext('2d');
        this.elements.heading = document.querySelector("#data-block h1");
    },

    worldToScreen(worldPoint) {
        const { x: viewportCenterX, y: viewportCenterY } = Camera.center;
        const scale = Camera.scale;
        
        const screenX = (worldPoint.x - viewportCenterX) * scale + this.state.cssWidth / 2;
        const screenY = this.state.cssHeight / 2 - (worldPoint.y - viewportCenterY) * scale;
        return { x: screenX, y: screenY };
    },

    screenToWorld(screenPt) {
        const { x: viewportCenterX, y: viewportCenterY } = Camera.center;
        const scale = Camera.scale;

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
        this.drawVector({ x: 0, y: 0 }, Model.point);
        this.drawPoint(Model.point);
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
        const headWorld = headCssPx / Camera.scale; // the same length in world units
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const proj = headWorld * Math.cos(Math.PI / 6);

        const lineEnd = {
            x: to.x - proj * Math.cos(angle),
            y: to.y - proj * Math.sin(angle)
        };

        // draw line (in CSS px coordinates)
        const pFrom = this.worldToScreen(from);
        const pLineEnd = this.worldToScreen(lineEnd);

        ctx.save(); // the round line ends are only for this line, not for the grid drawn next time
        ctx.beginPath();
        ctx.moveTo(pFrom.x, pFrom.y);
        ctx.lineTo(pLineEnd.x, pLineEnd.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(3 / this.state.dpr, 1);
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.restore();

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
        const halfW = (this.state.cssWidth / 2) / Camera.scale;
        const halfH = (this.state.cssHeight / 2) / Camera.scale;
        return {
            left: Camera.center.x - halfW,
            right: Camera.center.x + halfW,
            top: Camera.center.y + halfH,
            bottom: Camera.center.y - halfH
        };
    }
};

// Handles the input: changes Model or Camera, then asks View to draw.
const Controller = {
    // Holds the values of the drag that is going on right now
    state: {
        draggingPoint: false,
        draggingPan: false,
        lastPointer: null,
        pointerId: null
    },

    init() {
        View.setupElementsHandles();
        this.attachEvents();
        this.fitToWindow();
    },

    // used at the start and after every window resize
    fitToWindow() {
        View.setupCanvas();
        this.resetZoom(); // needs the canvas size, so it comes after setupCanvas
        View.draw();
    },

    // choose the scale that shows 14 grid cells along the shorter side of the canvas
    resetZoom() {
        const desiredCells = 14;
        const pixelsPerCell = Math.min(View.state.cssWidth, View.state.cssHeight) / desiredCells;
        Camera.setScale(pixelsPerCell / View.config.worldGridSize);
    },

    attachEvents() {
        // which element listens to which event; each handler is a method below
        const canvas = View.elements.canvas;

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
        View.elements.canvas.setPointerCapture(ev.pointerId);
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
            this.dragPointTo(ev.clientX, ev.clientY);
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
        const world = View.clientToWorld(clientX, clientY);
        const distanceX = (world.x - Model.point.x) * Camera.scale;
        const distanceY = (world.y - Model.point.y) * Camera.scale;
        return Math.hypot(distanceX, distanceY) <= View.config.pointSize * 1.5;
    },

    dragPointTo(clientX, clientY) {
        const world = View.clientToWorld(clientX, clientY);
        Model.movePointTo(world.x, world.y);
        View.draw();
    },

    panCamera(pointerMoveX, pointerMoveY) {
        // (step 1, the pointer move, is measured in onPointerMove)

        // 2. the same movement in world units (world y grows upward, so y flips)
        const worldMoveX = pointerMoveX / Camera.scale;
        const worldMoveY = -pointerMoveY / Camera.scale;

        // 3. the camera moves the opposite way, so the world appears to follow the pointer
        const cameraMoveX = -worldMoveX;
        const cameraMoveY = -worldMoveY;

        // 4. new camera = old camera + camera move
        Camera.moveBy(cameraMoveX, cameraMoveY);

        View.draw();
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
        const rect = View.elements.canvas.getBoundingClientRect();
        const pointerX = ev.clientX - rect.left;
        const pointerY = ev.clientY - rect.top;

        this.zoomAtPointer(pointerX, pointerY, zoomFactor);
    },

    zoomAtPointer(pointerX, pointerY, zoomFactor) {
        // 3. the world point at the pointer, converted with the OLD scale
        const worldPointOldScale = View.screenToWorld({ x: pointerX, y: pointerY });

        // 4. new scale (Camera keeps it between the limits)
        Camera.zoomBy(zoomFactor);

        // 5. the same pointer converted again: screenToWorld now uses the NEW scale (camera not moved yet)
        const worldPointNewScale = View.screenToWorld({ x: pointerX, y: pointerY });

        // 6. camera move that makes the pointer show worldPointOldScale again (old − new)
        const cameraMoveX = worldPointOldScale.x - worldPointNewScale.x;
        const cameraMoveY = worldPointOldScale.y - worldPointNewScale.y;

        // 7. new camera = old camera + camera move
        Camera.moveBy(cameraMoveX, cameraMoveY);

        View.draw();
    },

    // ---- window resize

    onResize() {
        // wait until resizing pauses for 50 ms, then fit everything to the new size
        clearTimeout(this._resizeTimer);
        this._resizeTimer = setTimeout(() => this.fitToWindow(), 50);
    }
};

document.addEventListener("DOMContentLoaded", () => Controller.init());

