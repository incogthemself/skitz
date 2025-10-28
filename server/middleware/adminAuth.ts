import type { Request, Response, NextFunction } from "express";

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const adminKey = process.env.ADMIN_KEY || "admin-space-noir-2024";
  const providedKey = req.headers["x-admin-key"];

  if (providedKey !== adminKey) {
    return res.status(403).json({ 
      message: "Forbidden: Admin access required" 
    });
  }

  next();
}
