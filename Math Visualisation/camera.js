// Which part of the world we look at, and how close. Knows nothing about drawing or input.
// Everyone may read center and scale, but only the methods here change them.
export const Camera = {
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
