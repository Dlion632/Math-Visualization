import { Model } from "./model.js";
import { Camera } from "./camera.js";

// Turns the model into pixels: canvas, conversions between world and screen, drawing.
// Reads Model and Camera, but never changes them.
export const View = {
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
