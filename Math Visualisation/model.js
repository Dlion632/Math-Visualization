// The data: where the point is, in world units. Knows nothing about drawing or input.
// Everyone may read Model.point, but only the methods here change it.
export const Model = {
    point: { x: 90, y: -120 },

    movePointTo(x, y) {
        this.point.x = x;
        this.point.y = y;
    }
};
