import { Model } from "./model.js";
import { Camera } from "./camera.js";
import { View } from "./view.js";

// Handles the input: changes Model or Camera, then asks View to draw.
export const Controller = {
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
