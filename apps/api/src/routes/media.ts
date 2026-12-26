import { Router, type Request, type Response } from "express";
import { resolveDishMedia } from "../utils/dishImages.js";

export const mediaRouter = Router();

mediaRouter.get("/api/media/dish", (req: Request, res: Response) => {
  const rawName = typeof req.query.name === "string" ? req.query.name.trim() : "";
  const cuisine = typeof req.query.cuisine === "string" ? req.query.cuisine.trim() : undefined;
  if (!rawName) {
    res.status(400).json({
      code: "MISSING_DISH_NAME",
      message: "Dish name query parameter is required.",
    });
    return;
  }

  const resolved = resolveDishMedia(rawName, cuisine);
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).json(resolved);
});
