// src/modules/cart/cart.routes.ts
//
// A signed-in customer's own cart. Every route needs a login and only ever
// touches the cart of the person in the token.
import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import { IdParamSchema } from "../../utils/validators";
import { AddCartItemsSchema, CartItemInputSchema, MergeCartSchema, UpdateCartItemSchema } from "./cart.schema";
import * as cartController from "./cart.controller";

const router = Router();
const id = validate(IdParamSchema, "params");

router.use(authenticate);

router.get("/",               cartController.get);
router.delete("/",            cartController.clear);
router.post("/items",         validate(CartItemInputSchema), cartController.addOne);
router.post("/items/bulk",    validate(AddCartItemsSchema), cartController.addMany);
router.patch("/items/:id",    id, validate(UpdateCartItemSchema), cartController.update);
router.delete("/items/:id",   id, cartController.remove);
router.post("/merge",         validate(MergeCartSchema), cartController.merge);

export default router;
