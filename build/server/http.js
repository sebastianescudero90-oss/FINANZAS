import { ZodError } from "zod";
export class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export function asyncHandler(handler) {
    return (req, res, next) => {
        Promise.resolve(handler(req, res, next)).catch(next);
    };
}
export function handleError(error, _req, res, _next) {
    if (error instanceof ZodError) {
        res.status(400).json({ message: "Datos invalidos", issues: error.issues });
        return;
    }
    if (error instanceof HttpError) {
        res.status(error.status).json({ message: error.message });
        return;
    }
    console.error(error);
    res.status(500).json({ message: "Error interno del servidor" });
}
