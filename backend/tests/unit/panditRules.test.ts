import {
  addMonths,
  addWorkingDays,
  balances,
  chartBuckets,
  commissionAmount,
  commissionBase,
  customerCode,
  customerDisplayName,
  formatPanditCode,
  isDueForApproval,
  istDate,
  istParts,
  maskPan,
  maskUpi,
  monthlyRunDue,
  nextPayoutDate,
  normalizePanditCode,
  orderGroup,
  payoutCode,
  payoutMethodLabel,
  payoutPeriod,
  percentOf,
  planCommissionSync,
  rangeBounds,
  referralStatus,
  referralUrl,
  round2,
  rowsToMarkPaid,
  SyncInput,
  withdrawalProblem,
  withinAttribution,
} from "../../src/modules/pandit/pandit.rules";

/** A moment in India time; month is 1–12 here for readability. */
const ist = (y: number, m: number, d: number, h = 0) => istDate(y, m - 1, d, h);
const DAY = 24 * 60 * 60 * 1000;

describe("money", () => {
  it("rounds to the paisa, half away from zero", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(10)).toBe(10);
  });

  it("works commission out on items after the coupon, without GST or shipping", () => {
    expect(commissionBase({ subtotal: 1000, discount: 0 })).toBe(1000);
    expect(commissionBase({ subtotal: 1000, discount: 100 })).toBe(900);
  });

  it("takes returned items off along with their share of the coupon", () => {
    // ₹600 of items kept → 60% of the ₹100 coupon
    expect(commissionBase({ subtotal: 1000, discount: 100, returnedValue: 400 })).toBe(540);
    expect(commissionBase({ subtotal: 1000, discount: 100, returnedValue: 1000 })).toBe(0);
  });

  it("never goes below zero", () => {
    expect(commissionBase({ subtotal: 100, discount: 500 })).toBe(0);
    expect(commissionBase({ subtotal: 0, discount: 0 })).toBe(0);
  });

  it("applies the rate to the paisa", () => {
    expect(commissionAmount(899, 5)).toBe(44.95);
    expect(commissionAmount(333.33, 7.5)).toBe(25);
  });
});

describe("referral window", () => {
  it("counts every order when there is no limit", () => {
    expect(withinAttribution(ist(2020, 1, 1), ist(2030, 1, 1), 0)).toBe(true);
  });

  it("stops at the end of the limit", () => {
    const joined = ist(2026, 1, 31, 12);
    expect(withinAttribution(joined, ist(2027, 1, 30), 12)).toBe(true);
    expect(withinAttribution(joined, ist(2027, 2, 1), 12)).toBe(false);
  });

  it("keeps month-end dates inside the month", () => {
    expect(addMonths(new Date(Date.UTC(2026, 0, 31)), 1).toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });
});

describe("orderGroup()", () => {
  it("sorts every order status into the dashboard's three groups", () => {
    expect(orderGroup("NDR")).toBe("in_progress");
    expect(orderGroup("pending")).toBe("in_progress");
    expect(orderGroup("delivered")).toBe("delivered");
    expect(orderGroup("returned")).toBe("cancelled");
    expect(orderGroup("refunded")).toBe("cancelled");
  });
});

describe("planCommissionSync()", () => {
  const now = ist(2026, 11, 24, 15);
  const input = (over: Partial<SyncInput> = {}, commission: Partial<SyncInput["commission"]> = {}): SyncInput => ({
    orderStatus: "confirmed",
    base: 1000,
    now,
    approvalDays: 7,
    commission: { status: "pending", rate: 5, orderAmount: 1000, amount: 50, orderStatus: "confirmed", deliveredAt: null, ...commission },
    adjustment: null,
    ...over,
  });

  it("does nothing when the commission already matches the order", () => {
    expect(planCommissionSync(input())).toEqual([]);
  });

  it("copies a new order status", () => {
    expect(planCommissionSync(input({ orderStatus: "shipped" }))).toEqual([{ type: "set", fields: { orderStatus: "shipped" } }]);
  });

  it("starts the approval clock on delivery, once", () => {
    expect(planCommissionSync(input({ orderStatus: "delivered" }))).toEqual([
      { type: "set", fields: { orderStatus: "delivered", deliveredAt: now, expectedApprovalAt: new Date(now.getTime() + 7 * DAY) } },
    ]);
    expect(planCommissionSync(input({ orderStatus: "delivered" }, { orderStatus: "delivered", deliveredAt: ist(2026, 11, 20) }))).toEqual([]);
  });

  it("voids an unpaid commission when the order is cancelled or returned", () => {
    expect(planCommissionSync(input({ orderStatus: "cancelled" }))).toEqual([
      { type: "set", fields: { orderStatus: "cancelled" } },
      { type: "void", reason: "Order cancelled" },
    ]);
    expect(planCommissionSync(input({ orderStatus: "returned" }, { status: "approved", orderStatus: "delivered" }))).toEqual([
      { type: "set", fields: { orderStatus: "returned" } },
      { type: "void", reason: "Order returned" },
    ]);
  });

  it("lowers an unpaid commission after a partial return", () => {
    expect(planCommissionSync(input({ base: 600 }, { status: "approved" }))).toEqual([
      { type: "set", fields: { orderAmount: 600, amount: 30 } },
    ]);
  });

  it("takes back a paid commission with an adjustment, once", () => {
    const paid = { status: "paid" as const, orderStatus: "delivered" };
    expect(planCommissionSync(input({ orderStatus: "returned" }, paid))).toEqual([
      { type: "set", fields: { orderStatus: "returned" } },
      { type: "adjust", amount: -50 },
    ]);
    expect(
      planCommissionSync(
        input({ orderStatus: "returned", adjustment: { status: "approved", amount: -50 } }, { ...paid, orderStatus: "returned" })
      )
    ).toEqual([]);
  });

  it("asks the team when a settled adjustment is no longer enough", () => {
    const steps = planCommissionSync(
      input({ orderStatus: "returned", adjustment: { status: "paid", amount: -30 } }, { status: "paid", orderStatus: "returned" })
    );
    expect(steps).toHaveLength(1);
    expect(steps[0].type).toBe("alert");
  });

  it("leaves a void commission void", () => {
    expect(planCommissionSync(input({ orderStatus: "cancelled" }, { status: "void", orderStatus: "cancelled" }))).toEqual([]);
  });
});

describe("isDueForApproval()", () => {
  const now = ist(2026, 11, 24);
  const due = { status: "pending" as const, orderStatus: "delivered", expectedApprovalAt: ist(2026, 11, 23) };

  it("approves once the return window has passed", () => {
    expect(isDueForApproval(due, now, false)).toBe(true);
  });

  it("waits while a return is open, before the date, or when the order isn't delivered", () => {
    expect(isDueForApproval(due, now, true)).toBe(false);
    expect(isDueForApproval({ ...due, expectedApprovalAt: ist(2026, 11, 25) }, now, false)).toBe(false);
    expect(isDueForApproval({ ...due, orderStatus: "returned" }, now, false)).toBe(false);
    expect(isDueForApproval({ ...due, status: "approved" }, now, false)).toBe(false);
  });
});

describe("balances()", () => {
  it("takes payouts, sent or on their way, off what was earned", () => {
    expect(balances({ pending: 100, earned: 600, paidOut: 300, inPayout: 100 })).toEqual({
      total: 700, available: 200, pending: 100, withdrawn: 300, owed: 0,
    });
  });

  it("shows money taken back after payment as owed, never as a negative balance", () => {
    expect(balances({ pending: 0, earned: 200, paidOut: 300, inPayout: 0 })).toMatchObject({ available: 0, owed: 100 });
  });
});

describe("rowsToMarkPaid()", () => {
  const rows = [
    { id: "B", amount: 300, status: "approved" as const },
    { id: "A", amount: 300, status: "approved" as const },
  ];

  it("marks the oldest commissions the money covers", () => {
    expect(rowsToMarkPaid(rows, 200)).toEqual(["A"]);
    expect(rowsToMarkPaid(rows, 0)).toEqual(["B", "A"]);
    expect(rowsToMarkPaid(rows, 600)).toEqual([]);
  });

  it("settles everything once money taken back has been recovered", () => {
    const withAdjustment = [
      { id: "B", amount: 200, status: "approved" as const },
      { id: "ADJ", amount: -300, status: "approved" as const },
      { id: "A", amount: 300, status: "paid" as const },
    ];
    expect(rowsToMarkPaid(withAdjustment, -100)).toEqual(["B", "ADJ"]);
  });
});

describe("withdrawalProblem()", () => {
  const ok = { amount: 800, available: 1200, minimum: 500, enabled: true, methodVerified: true };

  it("accepts an amount between the minimum and the balance", () => {
    expect(withdrawalProblem(ok)).toBeNull();
    expect(withdrawalProblem({ ...ok, amount: 1200 })).toBeNull();
  });

  it("explains every refusal in plain words", () => {
    expect(withdrawalProblem({ ...ok, enabled: false })).toMatch(/paused/);
    expect(withdrawalProblem({ ...ok, amount: 0 })).toMatch(/Enter the amount/);
    expect(withdrawalProblem({ ...ok, amount: 600.555 })).toMatch(/paise/);
    expect(withdrawalProblem({ ...ok, amount: 400 })).toBe("Minimum withdrawal is ₹500.");
    expect(withdrawalProblem({ ...ok, amount: 1500 })).toBe("You can withdraw up to ₹1,200 right now.");
    expect(withdrawalProblem({ ...ok, methodVerified: false })).toMatch(/verified/);
  });
});

describe("India time and the payout schedule", () => {
  // 30 Nov 2026, 19:00 UTC is already 1 Dec, 00:30 in India
  const justAfterMidnight = new Date("2026-11-30T19:00:00Z");

  it("reads dates in India time", () => {
    expect(istParts(justAfterMidnight)).toMatchObject({ year: 2026, month: 11, day: 1, hour: 0 });
    expect(payoutPeriod(justAfterMidnight)).toBe("2026-12");
  });

  it("numbers payouts by year and month", () => {
    expect(payoutCode("scheduled", justAfterMidnight, 103)).toBe("PO-2612-0103");
    expect(payoutCode("withdrawal", ist(2026, 11, 24), 12)).toBe("WR-2611-0012");
  });

  it("knows when this month's payout is due", () => {
    expect(monthlyRunDue(justAfterMidnight, 1)).toBe(true);
    expect(monthlyRunDue(justAfterMidnight, 5)).toBe(false);
  });

  it("gives the next payout date", () => {
    expect(nextPayoutDate(ist(2026, 11, 24, 15), 1, true)).toEqual(ist(2026, 12, 1));
    expect(nextPayoutDate(ist(2026, 12, 1, 0), 1, false)).toEqual(ist(2026, 12, 1));
    expect(nextPayoutDate(ist(2026, 11, 3, 9), 5, false)).toEqual(ist(2026, 11, 5));
  });

  it("counts working days, skipping the weekend", () => {
    // Friday 27 Nov 2026 + 2 working days = Tuesday 1 Dec
    expect(addWorkingDays(ist(2026, 11, 27, 10), 2)).toEqual(ist(2026, 12, 1, 10));
  });
});

describe("rangeBounds()", () => {
  const now = ist(2026, 11, 24, 15);

  it("turns list filters into India-time dates", () => {
    expect(rangeBounds("7d", now)).toEqual({ start: ist(2026, 11, 18) });
    expect(rangeBounds("month", now)).toEqual({ start: ist(2026, 11, 1) });
    expect(rangeBounds("all", now)).toEqual({});
  });

  it("includes both custom dates", () => {
    expect(rangeBounds("custom", now, "2026-11-01", "2026-11-10")).toEqual({ start: ist(2026, 11, 1), end: ist(2026, 11, 11) });
    expect(rangeBounds("custom", now, "not-a-date")).toEqual({ start: undefined, end: undefined });
  });
});

describe("chartBuckets()", () => {
  const now = ist(2026, 11, 24, 15); // a Tuesday

  it("shows the last 14 days, ending today", () => {
    const days = chartBuckets("daily", now, ist(2025, 1, 1));
    expect(days).toHaveLength(14);
    expect(days[13]).toMatchObject({ label: "24", current: true, start: ist(2026, 11, 24) });
  });

  it("shows 12 weeks, Monday to Sunday", () => {
    const weeks = chartBuckets("weekly", now, ist(2025, 1, 1));
    expect(weeks).toHaveLength(12);
    expect(weeks[11]).toMatchObject({ label: "23 Nov", fullLabel: "23–29 Nov", current: true });
    expect(weeks[7].fullLabel).toBe("26 Oct – 1 Nov");
  });

  it("shows every month since joining, up to three years", () => {
    const months = chartBuckets("monthly", now, ist(2026, 3, 10));
    expect(months).toHaveLength(9);
    expect(months[0]).toMatchObject({ label: "Mar", fullLabel: "March 2026" });
    expect(months[8].current).toBe(true);
    expect(chartBuckets("monthly", now, ist(2015, 1, 1))).toHaveLength(36);
  });

  it("shows Indian financial years", () => {
    const years = chartBuckets("yearly", now, ist(2025, 2, 1));
    expect(years.map((y) => y.label)).toEqual(["FY 2024–25", "FY 2025–26", "FY 2026–27"]);
    expect(years[2]).toMatchObject({ current: true, start: ist(2026, 4, 1), end: ist(2027, 4, 1) });
  });
});

describe("codes and links", () => {
  it("makes and reads Pandit IDs", () => {
    expect(formatPanditCode(42)).toBe("NSP-1042");
    expect(normalizePanditCode("nsp1042")).toBe("NSP-1042");
    expect(normalizePanditCode(" NSP 1042 ")).toBe("NSP-1042");
    expect(normalizePanditCode("ABC-1")).toBeNull();
  });

  it("builds the referral link and the QR address", () => {
    expect(referralUrl("https://nityasamagri.in/", "NSP-1042")).toBe("https://nityasamagri.in/r/NSP1042");
    expect(referralUrl("https://nityasamagri.in", "NSP-1042", "qr")).toBe("https://nityasamagri.in/r/NSP1042?s=qr");
  });
});

describe("customer privacy", () => {
  it("shows a customer ID instead of contact details", () => {
    expect(customerCode("65f1c0a2b3c4d5e6f7a8b9c0")).toBe("NSC-A8B9C0");
  });

  it("shows first name and last initial only", () => {
    expect(customerDisplayName("Asha Sharma")).toBe("Asha S.");
    expect(customerDisplayName("Ramesh Kumar tiwari")).toBe("Ramesh T.");
    expect(customerDisplayName("Asha")).toBe("Asha");
    expect(customerDisplayName("राम शर्मा")).toBe("राम श.");
  });

  it("never shows a phone number, an email or the sign-up placeholder", () => {
    expect(customerDisplayName("New User")).toBe("Customer");
    expect(customerDisplayName("9876543210")).toBe("Customer");
    expect(customerDisplayName("asha@example.com")).toBe("Customer");
    expect(customerDisplayName("")).toBe("Customer");
  });

  it("names how far a referred customer has got", () => {
    expect(referralStatus(0)).toBe("registered");
    expect(referralStatus(1)).toBe("first_order");
    expect(referralStatus(4)).toBe("repeat");
    expect(percentOf(1, 3)).toBe(33.3);
    expect(percentOf(1, 0)).toBe(0);
  });
});

describe("masking bank, UPI and PAN", () => {
  it("shows only enough to recognise the account", () => {
    expect(maskUpi("ramesh@okaxis")).toBe("ra•••@okaxis");
    expect(maskPan("234F")).toBe("••••••234F");
    expect(payoutMethodLabel({ type: "bank", bankName: "SBI", accountLast4: "4821" })).toBe("SBI ••••4821");
    expect(payoutMethodLabel({ type: "bank", accountLast4: "4821" })).toBe("Bank ••••4821");
    expect(payoutMethodLabel({ type: "upi", upiId: "ramesh@okaxis" })).toBe("UPI ra•••@okaxis");
  });
});
