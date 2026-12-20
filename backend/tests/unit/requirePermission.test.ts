import type { Request, Response } from "express";
import { requirePermission } from "../../src/middlewares/rbac.middleware";
import { User } from "../../src/database/models/User";

function accountIs(found: Record<string, unknown> | null) {
  jest
    .spyOn(User, "findById")
    .mockReturnValue({ select: () => ({ lean: async () => found }) } as unknown as ReturnType<typeof User.findById>);
}

async function run(sessionRole: string) {
  const next = jest.fn();
  const req = { user: { userId: "65f1c0a2b3c4d5e6f7a8b9c0", role: sessionRole } } as unknown as Request;
  await requirePermission("orders.view")(req, {} as Response, next);
  return next.mock.calls[0]?.[0] as { statusCode?: number } | undefined;
}

afterEach(() => jest.restoreAllMocks());

describe("requirePermission with one person holding several roles", () => {
  const staffAndCustomer = {
    role: "customer",
    roles: ["customer", "order_manager"],
    status: "active",
    permissions: ["orders.view"],
  };

  it("lets the admin-panel session of a staff member through", async () => {
    accountIs(staffAndCustomer);
    expect(await run("order_manager")).toBeUndefined();
  });

  it("refuses the same person's storefront (customer) session on an admin route", async () => {
    accountIs(staffAndCustomer);
    expect((await run("customer"))?.statusCode).toBe(403);
  });

  it("refuses a Pandit session on an admin route", async () => {
    accountIs({ ...staffAndCustomer, roles: ["customer", "pandit", "order_manager"] });
    expect((await run("pandit"))?.statusCode).toBe(403);
  });

  it("refuses a token for a staff role the account no longer holds", async () => {
    accountIs({ role: "customer", roles: ["customer"], status: "active", permissions: ["orders.view"] });
    expect((await run("admin"))?.statusCode).toBe(403);
  });

  it("refuses a blocked account", async () => {
    accountIs({ ...staffAndCustomer, status: "blocked" });
    expect((await run("order_manager"))?.statusCode).toBe(403);
  });
});
