// src/modules/cart/cart.controller.ts
import { Request, Response } from "express";
import { asyncHandler } from "../../middlewares/async.middleware";
import * as cartService from "./cart.service";

// GET /api/v1/cart
export const get = asyncHandler(async (req: Request, res: Response) => {
  const cart = await cartService.getCart(req.user!.userId);
  res.json({ success: true, data: { cart } });
});

// POST /api/v1/cart/items
export const addOne = asyncHandler(async (req: Request, res: Response) => {
  const { cart, item } = await cartService.addItem(req.user!.userId, req.body);
  res.json({ success: true, data: { cart, item } });
});

// POST /api/v1/cart/items/bulk
export const addMany = asyncHandler(async (req: Request, res: Response) => {
  const data = await cartService.addItems(req.user!.userId, req.body.items);
  res.json({ success: true, data });
});

// PATCH /api/v1/cart/items/:id
export const update = asyncHandler(async (req: Request, res: Response) => {
  const cart = await cartService.updateItemQty(req.user!.userId, req.params.id, req.body.qty);
  res.json({ success: true, data: { cart } });
});

// DELETE /api/v1/cart/items/:id
export const remove = asyncHandler(async (req: Request, res: Response) => {
  const cart = await cartService.removeItem(req.user!.userId, req.params.id);
  res.json({ success: true, data: { cart } });
});

// POST /api/v1/cart/merge
export const merge = asyncHandler(async (req: Request, res: Response) => {
  const data = await cartService.mergeGuestCart(req.user!.userId, req.body);
  res.json({ success: true, data });
});

// DELETE /api/v1/cart
export const clear = asyncHandler(async (req: Request, res: Response) => {
  const cart = await cartService.clearCart(req.user!.userId);
  res.json({ success: true, data: { cart } });
});
